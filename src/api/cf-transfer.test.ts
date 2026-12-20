import assert from 'node:assert/strict';
import test from 'node:test';
import nacl from 'tweetnacl';
import {
  buildTransferAuthUrl,
  createTransferSession,
  decodeBase64Any,
  decryptTransferPayload,
  discoverAccessAppInfo,
  encodeBase64,
  encodeBase64UrlPadded,
} from './cf-transfer.ts';
import { McpClientError } from './types.ts';

test('encodeBase64UrlPadded and decodeBase64Any round-trip 32-byte keys with padding', () => {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = (i * 7 + 3) & 0xff;
  const b64url = encodeBase64UrlPadded(bytes);
  assert.equal(b64url.length, 44);
  assert.ok(b64url.endsWith('='));
  assert.doesNotMatch(b64url, /[+/]/);
  assert.deepEqual(decodeBase64Any(b64url), bytes);
});

test('discoverAccessAppInfo parses cf-access-metadata JWT and validates hostname', async () => {
  const payload = {
    type: 'match',
    hostname: 'vitacore.example.org',
    auth_domain: 'myteam.cloudflareaccess.com',
    aud: 'a'.repeat(64),
  };
  const headerB64 = encodeBase64UrlPadded(new TextEncoder().encode('{"alg":"RS256"}'));
  const payloadB64 = encodeBase64UrlPadded(new TextEncoder().encode(JSON.stringify(payload)));
  const fakeJwt = `${headerB64}.${payloadB64}.sig`;

  const info = await discoverAccessAppInfo('https://vitacore.example.org/', async () =>
    new Response(null, {
      status: 302,
      headers: { 'cf-access-metadata': fakeJwt },
    })
  );
  assert.equal(info.aud, 'a'.repeat(64));
  assert.equal(info.authDomain, 'myteam.cloudflareaccess.com');
  assert.equal(info.storeBaseUrl, 'https://login.cloudflareaccess.org/');

  await assert.rejects(
    () =>
      discoverAccessAppInfo('https://other.example.org', async () =>
        new Response(null, {
          status: 302,
          headers: { 'cf-access-metadata': fakeJwt },
        })
      ),
    (err: unknown) => err instanceof McpClientError && err.kind === 'forbidden'
  );
});

test('buildTransferAuthUrl produces exact cloudflared edge_token_transfer query params', () => {
  const pubKey = 'abc_def-123=';
  const aud = 'b'.repeat(64);
  const authUrl = buildTransferAuthUrl('https://vitacore.example.org/', aud, pubKey);
  const parsed = new URL(authUrl);
  assert.equal(parsed.origin, 'https://vitacore.example.org');
  assert.equal(parsed.pathname, '/cdn-cgi/access/cli');
  assert.equal(parsed.searchParams.get('token'), pubKey);
  assert.equal(parsed.searchParams.get('aud'), aud);
  assert.equal(parsed.searchParams.get('send_org_token'), 'true');
  assert.equal(parsed.searchParams.get('edge_token_transfer'), 'true');
  assert.equal(parsed.searchParams.get('close_interstitial'), 'true');
  const redirectUrl = parsed.searchParams.get('redirect_url');
  assert.ok(redirectUrl);
  const inner = new URL(redirectUrl);
  assert.equal(inner.origin, 'https://vitacore.example.org');
  assert.equal(inner.searchParams.get('token'), pubKey);
  assert.equal(inner.searchParams.get('aud'), aud);
});

test('createTransferSession and decryptTransferPayload complete E2EE NaCl box round-trip', () => {
  const clientSeed = nacl.randomBytes(32);
  const session = createTransferSession(
    'https://vitacore.example.org',
    'c'.repeat(64),
    'https://login.cloudflareaccess.org/',
    () => clientSeed
  );

  // Simulate Cloudflare loginhelper encrypting { app_token, org_token } to client's public key
  const serverKeyPair = nacl.box.keyPair();
  const nonce = nacl.randomBytes(24);
  const plaintext = new TextEncoder().encode(
    JSON.stringify({ app_token: 'app.jwt.token', org_token: 'org.jwt.token' })
  );
  const clientPub = decodeBase64Any(session.publicKeyB64Url);
  const boxed = nacl.box(plaintext, nonce, clientPub, serverKeyPair.secretKey);
  const combined = new Uint8Array(nonce.length + boxed.length);
  combined.set(nonce, 0);
  combined.set(boxed, nonce.length);

  const decrypted = decryptTransferPayload(
    encodeBase64(combined),
    encodeBase64UrlPadded(serverKeyPair.publicKey),
    session.secretKey
  );
  assert.equal(decrypted.appToken, 'app.jwt.token');
  assert.equal(decrypted.orgToken, 'org.jwt.token');
});
