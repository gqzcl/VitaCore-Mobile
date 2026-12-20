import nacl from 'tweetnacl';
import { normalizeOrigin } from './client';
import { McpClientError } from './types';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const TRANSFER_STORE_URL = 'https://login.cloudflareaccess.org/';
const FED_TRANSFER_STORE_URL = 'https://login.fed.cloudflareaccess.org/';
const TRANSFER_UA = 'cloudflared/2026.1.0';
const NONCE_BYTES = 24;

export interface AccessAppInfo {
  aud: string;
  authDomain: string;
  hostname: string;
  storeBaseUrl: string;
}

export interface TransferSession {
  publicKeyB64Url: string;
  secretKey: Uint8Array;
  authUrl: string;
  pollUrl: string;
}

export interface TransferTokens {
  appToken: string;
  orgToken?: string;
}

/**
 * Standard base64 encoder implemented purely in JS so it works identically
 * in Hermes (no Buffer) and Node.js.
 */
export function encodeBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += hasB ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += hasC ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

/**
 * URL-safe base64 WITH '=' padding, matching Go's base64.URLEncoding.EncodeToString
 * used by cloudflared's E2EE token transfer protocol.
 */
export function encodeBase64UrlPadded(bytes: Uint8Array): string {
  return encodeBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Decodes standard base64 or base64url strings, with or without padding.
 */
export function decodeBase64Any(input: string): Uint8Array {
  const cleaned = input.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!cleaned) return new Uint8Array(0);
  const padLen = (4 - (cleaned.length % 4)) % 4;
  const padded = cleaned + '='.repeat(padLen);
  const out: number[] = [];

  for (let i = 0; i < padded.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(padded[i]);
    const c2 = BASE64_CHARS.indexOf(padded[i + 1]);
    const ch3 = padded[i + 2];
    const ch4 = padded[i + 3];
    const c3 = ch3 === '=' ? -1 : BASE64_CHARS.indexOf(ch3);
    const c4 = ch4 === '=' ? -1 : BASE64_CHARS.indexOf(ch4);
    if (c1 < 0 || c2 < 0 || (ch3 !== '=' && c3 < 0) || (ch4 !== '=' && c4 < 0)) {
      throw new Error('Invalid base64 character');
    }
    const n = (c1 << 18) | (c2 << 12) | ((c3 < 0 ? 0 : c3) << 6) | (c4 < 0 ? 0 : c4);
    out.push((n >> 16) & 0xff);
    if (c3 >= 0) out.push((n >> 8) & 0xff);
    if (c4 >= 0) out.push(n & 0xff);
  }
  return new Uint8Array(out);
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  let encoded = '';
  for (let i = 0; i < bytes.length; i++) {
    encoded += `%${bytes[i].toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(encoded);
}

export function resolveTransferStoreUrl(authDomain: string): string {
  const lower = authDomain.trim().toLowerCase();
  if (lower.endsWith('.fed.cloudflareaccess.com')) {
    return FED_TRANSFER_STORE_URL;
  }
  return TRANSFER_STORE_URL;
}

/**
 * Discovers the Cloudflare Access application protecting `rawOrigin` using the
 * same `cf-access-metadata-request: true` handshake as `cloudflared`.
 */
export async function discoverAccessAppInfo(
  rawOrigin: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<AccessAppInfo> {
  const origin = normalizeOrigin(rawOrigin);
  const expectedHost = new URL(origin).hostname.toLowerCase();

  const requestMeta = async (method: 'HEAD' | 'GET') =>
    fetchImpl(`${origin}/`, {
      method,
      redirect: 'manual',
      credentials: 'omit',
      headers: {
        'cf-access-metadata-request': 'true',
        'User-Agent': TRANSFER_UA,
      },
    });

  let resp: Response;
  try {
    resp = await requestMeta('HEAD');
    if (!resp.headers.get('cf-access-metadata')) {
      resp = await requestMeta('GET');
    }
  } catch (err) {
    throw new McpClientError(
      'disconnected',
      `无法探测 Cloudflare Access 应用信息：${err instanceof Error ? err.message : String(err)}`
    );
  }

  const rawJwt = resp.headers.get('cf-access-metadata') ?? '';
  if (!rawJwt) {
    throw new McpClientError(
      'invalid_response',
      '该域名未返回 cf-access-metadata 信息，请确认是否已启用 Cloudflare Access。'
    );
  }

  const parts = rawJwt.split('.');
  if (parts.length < 2) {
    throw new McpClientError('invalid_response', '无效的 Cloudflare Access 元数据 JWT');
  }

  let claims: {
    type?: string;
    hostname?: string;
    auth_domain?: string;
    aud?: string;
  };
  try {
    const payloadStr = decodeUtf8(decodeBase64Any(parts[1]));
    claims = JSON.parse(payloadStr) as typeof claims;
  } catch {
    throw new McpClientError('invalid_response', '解析 Cloudflare Access 元数据失败');
  }

  if (claims.type !== 'match') {
    throw new McpClientError('invalid_response', '未匹配到对应的 Cloudflare Access 应用');
  }
  if (!claims.aud || !claims.auth_domain || !claims.hostname) {
    throw new McpClientError('invalid_response', 'Cloudflare Access 元数据缺少必要字段');
  }
  if (claims.hostname.toLowerCase() !== expectedHost) {
    throw new McpClientError(
      'forbidden',
      `Access 应用域名 (${claims.hostname}) 与当前配置 (${expectedHost}) 不一致`
    );
  }

  return {
    aud: claims.aud,
    authDomain: claims.auth_domain,
    hostname: claims.hostname,
    storeBaseUrl: resolveTransferStoreUrl(claims.auth_domain),
  };
}

export function buildTransferAuthUrl(
  rawOrigin: string,
  aud: string,
  publicKeyB64Url: string
): string {
  const origin = normalizeOrigin(rawOrigin);
  const inner = new URL(origin);
  inner.searchParams.set('token', publicKeyB64Url);
  inner.searchParams.set('aud', aud);

  const outer = new URL(`${origin}/cdn-cgi/access/cli`);
  outer.searchParams.set('token', publicKeyB64Url);
  outer.searchParams.set('aud', aud);
  outer.searchParams.set('redirect_url', inner.toString());
  outer.searchParams.set('send_org_token', 'true');
  outer.searchParams.set('edge_token_transfer', 'true');
  outer.searchParams.set('close_interstitial', 'true');
  return outer.toString();
}

export function createTransferSession(
  rawOrigin: string,
  aud: string,
  storeBaseUrl: string,
  randomBytes32: () => Uint8Array
): TransferSession {
  const secretSeed = randomBytes32();
  if (secretSeed.length !== 32) {
    throw new Error('randomBytes32 must return exactly 32 bytes');
  }
  const keyPair = nacl.box.keyPair.fromSecretKey(secretSeed);
  const publicKeyB64Url = encodeBase64UrlPadded(keyPair.publicKey);
  const base = storeBaseUrl.endsWith('/') ? storeBaseUrl : `${storeBaseUrl}/`;
  return {
    publicKeyB64Url,
    secretKey: keyPair.secretKey,
    authUrl: buildTransferAuthUrl(rawOrigin, aud, publicKeyB64Url),
    pollUrl: `${base}transfer/${publicKeyB64Url}`,
  };
}

export function decryptTransferPayload(
  base64Body: string,
  servicePublicKeyB64Url: string,
  secretKey: Uint8Array
): TransferTokens {
  const data = decodeBase64Any(base64Body);
  if (data.length <= NONCE_BYTES) {
    throw new McpClientError('invalid_response', '传输载荷过短，无法解密登录凭证');
  }
  const nonce = data.slice(0, NONCE_BYTES);
  const ciphertext = data.slice(NONCE_BYTES);
  const senderPublicKey = decodeBase64Any(servicePublicKeyB64Url);
  if (senderPublicKey.length !== nacl.box.publicKeyLength) {
    throw new McpClientError('invalid_response', '服务公钥长度无效');
  }

  const opened = nacl.box.open(ciphertext, nonce, senderPublicKey, secretKey);
  if (!opened) {
    throw new McpClientError('invalid_response', '端到端解密登录凭证失败，请重试登录');
  }

  const parsed = JSON.parse(decodeUtf8(opened)) as {
    app_token?: string;
    org_token?: string;
  };
  if (!parsed?.app_token) {
    throw new McpClientError('invalid_response', '解密结果缺少 app_token');
  }
  return {
    appToken: parsed.app_token,
    orgToken: parsed.org_token || undefined,
  };
}

export async function pollTransferOnce(
  pollUrl: string,
  secretKey: Uint8Array,
  opts: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<TransferTokens | null> {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = opts.timeoutMs ?? 35_000;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) {
      clearTimeout(timer);
      throw new McpClientError('disconnected', '已取消登录等待');
    }
    opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const resp = await fetchImpl(pollUrl, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        'User-Agent': TRANSFER_UA,
      },
      signal: controller.signal,
    });

    if (resp.status >= 500) {
      const text = await resp.text().catch(() => '');
      throw new McpClientError('disconnected', `Cloudflare 登录中转服务异常 (${resp.status})${text ? `: ${text.slice(0, 120)}` : ''}`);
    }
    if (resp.status !== 200) {
      return null;
    }

    const body = (await resp.text()).trim();
    if (!body) return null;
    const servicePubKey = resp.headers.get('service-public-key') ?? '';
    if (!servicePubKey) {
      throw new McpClientError('invalid_response', '登录中转响应缺少 service-public-key 头');
    }
    return decryptTransferPayload(body, servicePubKey, secretKey);
  } catch (err) {
    if (timedOut) return null;
    if (err instanceof McpClientError) throw err;
    if (controller.signal.aborted) {
      throw new McpClientError('disconnected', '已取消登录等待');
    }
    return null;
  } finally {
    clearTimeout(timer);
    if (opts.signal) {
      opts.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
