import assert from 'node:assert/strict';
import test from 'node:test';
import { VitaCoreClient, normalizeOrigin, parseMcpPayload } from './client.ts';
import { McpClientError } from './types.ts';

test('normalizeOrigin trims whitespace, adds scheme, and strips trailing slash', () => {
  assert.equal(normalizeOrigin('https://vitacore.example.org/'), 'https://vitacore.example.org');
  assert.equal(normalizeOrigin('  vitacore.example.org/admin  '), 'https://vitacore.example.org');
  assert.equal(normalizeOrigin('http://192.168.1.10:8080/'), 'http://192.168.1.10:8080');
});

test('cloudflare_access mode attaches Origin, Sec-Fetch-Site, credentials=include, and omits API key', async () => {
  let capturedInit: RequestInit | undefined;
  let capturedUrl = '';
  const client = new VitaCoreClient({
    baseUrl: 'https://vitacore.example.org/',
    authMode: 'cloudflare_access',
    apiKey: 'should-not-be-sent',
    fetchImpl: async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(JSON.stringify({ configured_mode: 'default', effective_mode: 'default', modes: [], overview: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });

  await client.getRuntimeMode();
  assert.equal(capturedUrl, 'https://vitacore.example.org/admin/api/runtime-mode');
  assert.equal(capturedInit?.credentials, 'include');
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers['Origin'], 'https://vitacore.example.org');
  assert.equal(headers['Sec-Fetch-Site'], 'same-origin');
  assert.equal(headers['X-Admin-Api-Key'], undefined);
  assert.equal(headers['Authorization'], undefined);
});

test('cloudflare_access mode turns HTML login redirect into unauthorized error', async () => {
  const client = new VitaCoreClient({
    baseUrl: 'https://vitacore.example.org',
    authMode: 'cloudflare_access',
    fetchImpl: async () =>
      new Response('<html><title>Sign in</title></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
  });

  await assert.rejects(
    () => client.getRuntimeMode(),
    (err: unknown) => err instanceof McpClientError && err.kind === 'unauthorized'
  );
});

test('api_key mode sends X-Admin-Api-Key to /admin/api/* and X-Memory-Api-Key to /mcp', async () => {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const client = new VitaCoreClient({
    baseUrl: 'http://192.168.1.50:8080',
    authMode: 'api_key',
    apiKey: 'secret-key-123',
    fetchImpl: async (input, init) => {
      calls.push({
        url: String(input),
        headers: init?.headers as Record<string, string>,
      });
      if (String(input).endsWith('/mcp')) {
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'recall_memory' }] } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ configured_mode: 'work', effective_mode: 'work', modes: [], overview: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });

  await client.getRuntimeMode();
  const tools = await client.listTools();

  assert.equal(tools.length, 1);
  assert.equal(calls[0].headers['X-Admin-Api-Key'], 'secret-key-123');
  assert.equal(calls[0].headers['Origin'], undefined);
  assert.equal(calls[1].headers['X-Memory-Api-Key'], 'secret-key-123');
  assert.equal(calls[1].headers['X-Admin-Api-Key'], undefined);
});

test('parseMcpPayload parses both plain JSON and SSE text/event-stream payloads', () => {
  const jsonEnv = parseMcpPayload<{ ok: boolean }>(
    '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}',
    'application/json'
  );
  assert.equal(jsonEnv.result?.ok, true);

  const sseEnv = parseMcpPayload<{ ok: boolean }>(
    'event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n',
    'text/event-stream'
  );
  assert.equal(sseEnv.result?.ok, true);
});

test('cloudflare_access mode with transferred token sends cf-access-token, Cookie, and credentials=omit', async () => {
  let capturedInit: RequestInit | undefined;
  const client = new VitaCoreClient({
    baseUrl: 'https://vitacore.example.org',
    authMode: 'cloudflare_access',
    cfAccessToken: 'cf.jwt.value',
    fetchImpl: async (_input, init) => {
      capturedInit = init;
      return new Response(JSON.stringify({ configured_mode: 'default', effective_mode: 'default', modes: [], overview: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });

  await client.getRuntimeMode();
  assert.equal(capturedInit?.credentials, 'omit');
  const headers = capturedInit?.headers as Record<string, string>;
  assert.equal(headers['Origin'], 'https://vitacore.example.org');
  assert.equal(headers['Sec-Fetch-Site'], 'same-origin');
  assert.equal(headers['cf-access-token'], 'cf.jwt.value');
  assert.equal(headers['Cookie'], 'CF_Authorization=cf.jwt.value');
  assert.equal(headers['X-Admin-Api-Key'], undefined);
});

test('model library filters by run and retains expected version and mode when saving', async () => {
  const requests: [string, RequestInit | undefined][] = [];
  const client = new VitaCoreClient({
    baseUrl: 'https://vitacore.example.org', authMode: 'api_key', apiKey: 'test',
    fetchImpl: async (input, init) => {
      requests.push([String(input), init]);
      return Response.json({ items: [], ok: true });
    },
  });
  await client.getModels('work', 'tenant', 'run');
  const edit = { model_page_id: 'id', expected_version: 3, is_pinned_briefing: true };
  await client.editModel(edit, 'work', 'tenant');
  assert.match(requests[0][0], /mental-models\?mode=work&tenant_id=tenant&dream_run_id=run$/);
  assert.match(requests[1][0], /mental-models\?mode=work&tenant_id=tenant$/);
  assert.equal(requests[1][1]?.method, 'PUT');
  assert.deepEqual(JSON.parse(String(requests[1][1]?.body)), edit);
});
