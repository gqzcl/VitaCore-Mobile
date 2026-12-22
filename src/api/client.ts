import {
  McpClientError,
  type AdminMemoriesSnapshot,
  type ManagedModel,
  type ModelEdit,
  type AuthMode,
  type ExtractionConfig,
  type ExtractionEdit,
  type ForgetResult,
  type HealthCheckResult,
  type HealthStatus,
  type MaskLessonReviewRequest,
  type MaskLessonReviewResponse,
  type MaskLessonsResponse,
  type MasksConfig,
  type McpInitializeResult,
  type McpResourceContent,
  type McpToolInfo,
  type MemoryEditProposalRecord,
  type MemoryEpisodeRecord,
  type MemoryUpdateResult,
  type PersonaOverview,
  type PersonaRepoState,
  type RuntimeModeState,
} from './types';

interface JsonRpcErrorPayload {
  code: number;
  message: string;
  data?: unknown;
}

interface JsonRpcEnvelope<T> {
  jsonrpc: string;
  id?: number | string | null;
  result?: T;
  error?: JsonRpcErrorPayload;
}

interface CallToolEnvelope<T> {
  content?: Array<{ type?: string; text?: string }>;
  structuredContent?: T;
  isError?: boolean;
}

interface ReadResourceEnvelope {
  contents?: Array<{
    uri?: string;
    mimeType?: string;
    text?: string;
  }>;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface VitaCoreClientOptions extends RequestOptions {
  baseUrl: string;
  authMode: AuthMode;
  apiKey?: string;
  cfAccessToken?: string;
  fetchImpl?: typeof fetch;
}

const MCP_PROTOCOL_VERSION = '2025-03-26';
const DEFAULT_TIMEOUT_MS = 15_000;

export function normalizeOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new McpClientError('invalid_response', '请输入服务器地址');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new McpClientError('invalid_response', `无效的服务器地址：${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new McpClientError('invalid_response', '仅支持 http:// 或 https:// 地址');
  }
  if (!parsed.hostname) {
    throw new McpClientError('invalid_response', `无效的主机名：${rawUrl}`);
  }
  return `${parsed.protocol}//${parsed.host}`;
}

export class VitaCoreClient {
  readonly origin: string;
  readonly authMode: AuthMode;
  private apiKey: string;
  private cfAccessToken: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly externalSignal?: AbortSignal;
  private nextId = 1;

  constructor(options: VitaCoreClientOptions) {
    this.origin = normalizeOrigin(options.baseUrl);
    this.authMode = options.authMode;
    this.apiKey = (options.apiKey ?? '').trim();
    this.cfAccessToken = (options.cfAccessToken ?? '').trim();
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.externalSignal = options.signal;
  }

  setApiKey(key: string): void {
    this.apiKey = key.trim();
  }

  setCfAccessToken(token: string): void {
    this.cfAccessToken = token.trim();
  }

  hasApiKey(): boolean {
    return this.apiKey.length > 0;
  }

  async checkHealth(options?: RequestOptions): Promise<HealthCheckResult> {
    const started = Date.now();
    const elapsed = () => Math.max(0, Date.now() - started);
    try {
      return await this.request(
        '/healthz',
        {
          method: 'GET',
          headers: this.buildBaseHeaders({ Accept: 'application/json' }),
        },
        async (response) => {
          if (this.isCloudflareRedirect(response)) {
            return {
              ok: false,
              statusText: 'access_required',
              latencyMs: elapsed(),
              error: this.cloudflareExpiredError(response.status),
            };
          }
          if (!response.ok) {
            return {
              ok: false,
              statusText: `HTTP ${response.status}`,
              latencyMs: elapsed(),
              error: new McpClientError(
                'disconnected',
                `健康检查返回 HTTP ${response.status}`,
                { httpStatus: response.status }
              ),
            };
          }
          const contentType = response.headers.get('content-type') ?? '';
          if (this.authMode === 'cloudflare_access' && contentType.includes('text/html')) {
            return {
              ok: false,
              statusText: 'access_required',
              latencyMs: elapsed(),
              error: this.cloudflareExpiredError(response.status),
            };
          }
          const payload = (await response.json()) as HealthStatus;
          const status = typeof payload?.status === 'string' ? payload.status : 'unknown';
          return {
            ok: status === 'ok',
            statusText: status || 'unknown',
            latencyMs: elapsed(),
            payload,
          };
        },
        options
      );
    } catch (err) {
      return {
        ok: false,
        statusText: 'unreachable',
        latencyMs: elapsed(),
        error: classifyTransportError(err, this.origin),
      };
    }
  }

  async initialize(options?: RequestOptions): Promise<McpInitializeResult> {
    return this.rpc<McpInitializeResult>(
      'initialize',
      {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: 'vitacore-mobile',
          version: '1.0.0',
        },
      },
      options
    );
  }

  async listTools(options?: RequestOptions): Promise<McpToolInfo[]> {
    const res = await this.rpc<{ tools?: McpToolInfo[] }>('tools/list', {}, options);
    return Array.isArray(res.tools) ? res.tools : [];
  }

  async callTool<T>(
    name: string,
    args: Record<string, unknown> = {},
    options?: RequestOptions & { keepEmptyArgs?: readonly string[] }
  ): Promise<{ result: T; summaryText?: string }> {
    const envelope = await this.rpc<CallToolEnvelope<T>>(
      'tools/call',
      { name, arguments: compactArgs(args, options?.keepEmptyArgs) },
      options
    );

    const summaryText = extractFirstText(envelope.content);
    if (envelope.isError) {
      throw classifyToolOrRpcError(summaryText || `工具 ${name} 调用失败`);
    }
    if (envelope.structuredContent !== undefined) {
      return { result: envelope.structuredContent, summaryText };
    }
    if (summaryText !== undefined) {
      try {
        return { result: JSON.parse(summaryText) as T, summaryText };
      } catch {
        throw new McpClientError(
          'invalid_response',
          `工具 ${name} 未返回可解析的 JSON 结果`,
          { detail: summaryText }
        );
      }
    }
    throw new McpClientError('invalid_response', `工具 ${name} 返回空响应`);
  }

  async readResource(uri: string, options?: RequestOptions): Promise<McpResourceContent> {
    const envelope = await this.rpc<ReadResourceEnvelope>('resources/read', { uri }, options);
    const item = Array.isArray(envelope.contents) ? envelope.contents[0] : undefined;
    if (!item || typeof item.text !== 'string') {
      throw new McpClientError('not_found', `资源 ${uri} 无内容或不存在`);
    }
    return { uri: item.uri ?? uri, mimeType: item.mimeType, text: item.text };
  }

  getPersonaOverview(options?: RequestOptions): Promise<PersonaOverview> {
    return this.adminJson<PersonaOverview>('/admin/api/persona/overview', { method: 'GET' }, options);
  }

  getPersonaRepo(options?: RequestOptions): Promise<PersonaRepoState> {
    return this.adminJson<PersonaRepoState>('/admin/api/persona', { method: 'GET' }, options);
  }

  getRuntimeMode(options?: RequestOptions, tenantId?: string): Promise<RuntimeModeState> {
    const cleanTenant = tenantId?.trim();
    const path = cleanTenant
      ? `/admin/api/runtime-mode?tenant_id=${encodeURIComponent(cleanTenant)}`
      : '/admin/api/runtime-mode';
    return this.adminJson<RuntimeModeState>(path, { method: 'GET' }, options);
  }

  setRuntimeMode(mode: string, options?: RequestOptions): Promise<RuntimeModeState> {
    return this.adminJson<RuntimeModeState>(
      '/admin/api/runtime-mode',
      { method: 'PUT', body: JSON.stringify({ mode }) },
      options
    );
  }

  getModels(mode: string, tenant?: string, run?: string) {
    const query = new URLSearchParams({ mode });
    if (tenant) query.set('tenant_id', tenant);
    if (run) query.set('dream_run_id', run);
    return this.adminJson<{ items: ManagedModel[] }>(`/admin/api/mental-models?${query}`, { method: 'GET' });
  }

  editModel(edit: ModelEdit, mode: string, tenant?: string) {
    const query = new URLSearchParams({ mode });
    if (tenant) query.set('tenant_id', tenant);
    return this.adminJson<{ ok: boolean }>(`/admin/api/mental-models?${query}`, {
      method: 'PUT', body: JSON.stringify(edit),
    });
  }

  getAdminMemories(
    params: {
      tenant_id?: string;
      scope?: string;
      channel?: string;
      trust_state?: string;
      q?: string;
      limit?: number;
      include_quarantined?: boolean;
    } = {},
    options?: RequestOptions
  ): Promise<AdminMemoriesSnapshot> {
    const qs = new URLSearchParams();
    if (params.tenant_id) qs.set('tenant_id', params.tenant_id);
    if (params.scope) qs.set('scope', params.scope);
    if (params.channel) qs.set('channel', params.channel);
    if (params.trust_state) qs.set('trust_state', params.trust_state);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.include_quarantined) qs.set('include_quarantined', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.adminJson<AdminMemoriesSnapshot>(`/admin/api/memories${suffix}`, { method: 'GET' }, options);
  }

  updateAdminEpisode(
    payload: {
      tenant_id?: string;
      episode_id: string;
      action?: 'update' | 'approve' | 'reject';
      summary_text?: string;
      scope_domain?: string;
      disclosure_channel?: string;
      importance_score?: number;
      arousal_score?: number;
      is_pinned?: boolean;
      reason?: string;
      create_tombstone?: boolean;
    },
    options?: RequestOptions
  ): Promise<MemoryEpisodeRecord> {
    return this.adminJson<MemoryEpisodeRecord>(
      '/admin/api/memories/episode',
      { method: 'PUT', body: JSON.stringify(payload) },
      options
    );
  }

  deleteAdminEpisode(
    episodeId: string,
    tombstone: boolean,
    tenantId?: string,
    reason?: string,
    options?: RequestOptions
  ): Promise<ForgetResult> {
    const qs = new URLSearchParams({ episode_id: episodeId });
    if (tombstone) qs.set('tombstone', 'true');
    if (tenantId) qs.set('tenant_id', tenantId);
    if (reason) qs.set('reason', reason);
    return this.adminJson<ForgetResult>(
      `/admin/api/memories/episode?${qs.toString()}`,
      { method: 'DELETE' },
      options
    );
  }

  updateAdminEdge(
    payload: {
      tenant_id?: string;
      edge_id: string;
      action: 'approve' | 'reject' | 'update';
      allow_untrusted_bypass?: boolean;
      reason?: string;
      fact_sentence?: string;
      object_value?: string;
      is_object_entity?: boolean;
      scope_domain?: string;
    },
    options?: RequestOptions
  ): Promise<MemoryUpdateResult | Record<string, unknown>> {
    return this.adminJson<MemoryUpdateResult | Record<string, unknown>>(
      '/admin/api/memories/edge',
      { method: 'PUT', body: JSON.stringify(payload) },
      options
    );
  }

  reviewAdminProposal(
    payload: { tenant_id?: string; proposal_id: string; action: 'approve' | 'reject' },
    options?: RequestOptions
  ): Promise<MemoryEditProposalRecord> {
    return this.adminJson<MemoryEditProposalRecord>(
      '/admin/api/memories/proposal',
      { method: 'PUT', body: JSON.stringify(payload) },
      options
    );
  }

  getMasks(options?: RequestOptions): Promise<MasksConfig> {
    return this.adminJson<MasksConfig>('/admin/api/masks', { method: 'GET' }, options);
  }

  saveMasks(payload: MasksConfig, options?: RequestOptions): Promise<MasksConfig> {
    return this.adminJson<MasksConfig>(
      '/admin/api/masks',
      { method: 'PUT', body: JSON.stringify(payload) },
      options
    );
  }

  getMaskLessons(options?: RequestOptions): Promise<MaskLessonsResponse> {
    return this.adminJson<MaskLessonsResponse>('/admin/api/mask-lessons', { method: 'GET' }, options);
  }

  reviewMaskLesson(
    payload: MaskLessonReviewRequest,
    options?: RequestOptions
  ): Promise<MaskLessonReviewResponse> {
    return this.adminJson<MaskLessonReviewResponse>(
      '/admin/api/mask-lessons',
      { method: 'PUT', body: JSON.stringify(payload) },
      options
    );
  }

  getExtraction(options?: RequestOptions): Promise<ExtractionConfig> {
    return this.adminJson<ExtractionConfig>('/admin/api/extraction', { method: 'GET' }, options);
  }

  saveExtraction(edit: ExtractionEdit, options?: RequestOptions): Promise<ExtractionConfig> {
    return this.adminJson<ExtractionConfig>(
      '/admin/api/extraction',
      { method: 'PUT', body: JSON.stringify(edit) },
      options
    );
  }

  testExtraction(
    edit: ExtractionEdit,
    options?: RequestOptions
  ): Promise<{ ok: boolean; latency_ms: number }> {
    return this.adminJson<{ ok: boolean; latency_ms: number }>(
      '/admin/api/extraction/test',
      { method: 'PUT', body: JSON.stringify(edit) },
      { ...options, timeoutMs: options?.timeoutMs ?? 25_000 }
    );
  }

  private buildBaseHeaders(extra: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...extra };
    if (this.authMode === 'cloudflare_access') {
      headers['Origin'] = this.origin;
      headers['Sec-Fetch-Site'] = 'same-origin';
      if (this.cfAccessToken) {
        headers['cf-access-token'] = this.cfAccessToken;
        headers['Cookie'] = `CF_Authorization=${this.cfAccessToken}`;
      }
    }
    return headers;
  }

  private buildAdminHeaders(): Record<string, string> {
    const headers = this.buildBaseHeaders({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    if (this.authMode === 'api_key' && this.apiKey) {
      headers['X-Admin-Api-Key'] = this.apiKey;
    }
    return headers;
  }

  private buildMcpHeaders(): Record<string, string> {
    const headers = this.buildBaseHeaders({
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    });
    if (this.authMode === 'api_key' && this.apiKey) {
      headers['X-Memory-Api-Key'] = this.apiKey;
    }
    return headers;
  }

  private isCloudflareRedirect(response: Response): boolean {
    if (this.authMode !== 'cloudflare_access') return false;
    const url = (response.url ?? '').toLowerCase();
    return url.includes('cloudflareaccess.com') || url.includes('/cdn-cgi/access/');
  }

  private cloudflareExpiredError(httpStatus?: number): McpClientError {
    return new McpClientError(
      'unauthorized',
      'Cloudflare Access 会话已过期，请重新登录',
      { httpStatus }
    );
  }

  private async adminJson<T>(
    path: string,
    init: RequestInit,
    options?: RequestOptions
  ): Promise<T> {
    return this.request(
      path,
      { ...init, headers: this.buildAdminHeaders() },
      async (response) => {
        if (this.isCloudflareRedirect(response)) {
          throw this.cloudflareExpiredError(response.status);
        }
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
        const raw = await safeReadText(response);

        if (
          this.authMode === 'cloudflare_access' &&
          (contentType.includes('text/html') || raw.includes('Access session required'))
        ) {
          throw this.cloudflareExpiredError(response.status);
        }

        let parsed: Record<string, unknown> | null = null;
        try {
          const val: unknown = raw ? JSON.parse(raw) : null;
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            parsed = val as Record<string, unknown>;
          }
        } catch {
          parsed = null;
        }
        const serverMsg = typeof parsed?.error === 'string' ? parsed.error : raw.trim();

        if (response.status === 401) {
          if (this.authMode === 'cloudflare_access') {
            throw this.cloudflareExpiredError(401);
          }
          throw new McpClientError(
            'unauthorized',
            serverMsg || '认证失败 (HTTP 401)：请检查 PAVO_ADMIN_API_KEY。',
            { httpStatus: 401 }
          );
        }
        if (response.status === 403) {
          if (this.authMode === 'cloudflare_access' && raw.includes('Access session required')) {
            throw this.cloudflareExpiredError(403);
          }
          throw new McpClientError(
            'forbidden',
            serverMsg || '权限不足 (HTTP 403)：需要人类管理员权限。',
            { httpStatus: 403 }
          );
        }
        if (!response.ok) {
          throw new McpClientError(
            'tool_error',
            serverMsg || `管理接口返回 HTTP ${response.status}`,
            { httpStatus: response.status, detail: raw }
          );
        }
        if (!parsed) {
          throw new McpClientError('invalid_response', '管理接口未返回有效 JSON 对象', {
            detail: raw.slice(0, 240),
          });
        }
        return parsed as unknown as T;
      },
      options
    );
  }

  private async rpc<T>(
    method: string,
    params: Record<string, unknown>,
    options?: RequestOptions
  ): Promise<T> {
    return this.request(
      '/mcp',
      {
        method: 'POST',
        headers: this.buildMcpHeaders(),
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: this.nextId++,
          method,
          params,
        }),
      },
      (response) => this.readRpcResponse<T>(response, method),
      options
    );
  }

  private async readRpcResponse<T>(response: Response, method: string): Promise<T> {
    if (this.isCloudflareRedirect(response)) {
      throw this.cloudflareExpiredError(response.status);
    }
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    const rawBody = await safeReadText(response);

    if (
      this.authMode === 'cloudflare_access' &&
      (contentType.includes('text/html') || rawBody.includes('Access session required'))
    ) {
      throw this.cloudflareExpiredError(response.status);
    }
    if (response.status === 401) {
      if (this.authMode === 'cloudflare_access') {
        throw this.cloudflareExpiredError(401);
      }
      throw new McpClientError(
        'unauthorized',
        '认证失败 (HTTP 401)：请检查 API Key。',
        { httpStatus: 401 }
      );
    }
    if (response.status === 403) {
      if (this.authMode === 'cloudflare_access' && rawBody.includes('Access session required')) {
        throw this.cloudflareExpiredError(403);
      }
      throw new McpClientError(
        'forbidden',
        '访问被拒绝 (HTTP 403)：权限不足或来源校验未通过。',
        { httpStatus: 403 }
      );
    }
    if (!response.ok) {
      throw new McpClientError(
        'disconnected',
        `MCP 端点返回异常状态 HTTP ${response.status}`,
        { httpStatus: response.status, detail: rawBody.slice(0, 240) }
      );
    }

    const envelope = parseMcpPayload<T>(rawBody, contentType);
    if (envelope.error) {
      throw classifyToolOrRpcError(
        envelope.error.message || `JSON-RPC 错误 (${envelope.error.code})`,
        envelope.error.code
      );
    }
    if (envelope.result === undefined || envelope.result === null) {
      throw new McpClientError('invalid_response', `方法 ${method} 返回缺少 result 字段`);
    }
    return envelope.result;
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    readResponse: (response: Response) => T | Promise<T>,
    options?: RequestOptions
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? this.timeoutMs;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    const linkedSignals: AbortSignal[] = [];
    if (this.externalSignal) linkedSignals.push(this.externalSignal);
    if (options?.signal) linkedSignals.push(options.signal);
    for (const sig of linkedSignals) {
      if (sig.aborted) {
        clearTimeout(timer);
        throw new McpClientError('disconnected', '请求已取消');
      }
      sig.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const fetchInit: RequestInit = {
        ...init,
        signal: controller.signal,
        credentials:
          this.authMode === 'cloudflare_access' && !this.cfAccessToken ? 'include' : 'omit',
      };
      const response = await this.fetchImpl(`${this.origin}${path}`, fetchInit);
      return await readResponse(response);
    } catch (err) {
      if (timedOut) {
        throw new McpClientError('disconnected', `请求超时（${timeoutMs} ms）`);
      }
      if (controller.signal.aborted) {
        throw new McpClientError('disconnected', '请求已取消');
      }
      throw classifyTransportError(err, this.origin);
    } finally {
      clearTimeout(timer);
      for (const sig of linkedSignals) {
        sig.removeEventListener('abort', onExternalAbort);
      }
    }
  }
}

export function compactArgs(
  args: Record<string, unknown>,
  keepEmpty: readonly string[] = []
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue;
    if (!keepEmpty.includes(k) && (v === '' || (Array.isArray(v) && v.length === 0))) continue;
    out[k] = v;
  }
  return out;
}

function extractFirstText(content?: Array<{ type?: string; text?: string }>): string | undefined {
  if (!Array.isArray(content)) return undefined;
  for (const item of content) {
    if (typeof item?.text === 'string') {
      return item.text;
    }
  }
  return undefined;
}

export function parseMcpPayload<T>(rawBody: string, contentType: string): JsonRpcEnvelope<T> {
  try {
    let candidate: string | undefined;
    if (contentType.includes('text/event-stream')) {
      for (const line of rawBody.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trimStart();
        if (data.startsWith('{')) candidate = data;
      }
    }
    const envelope: unknown = JSON.parse(candidate ?? rawBody);
    if (envelope === null || typeof envelope !== 'object' || Array.isArray(envelope)) {
      throw new Error('Invalid JSON-RPC envelope');
    }
    return envelope as JsonRpcEnvelope<T>;
  } catch {
    throw new McpClientError(
      'invalid_response',
      '服务端返回的响应不是合法的 JSON-RPC 载荷',
      { detail: rawBody.slice(0, 240) }
    );
  }
}

function classifyTransportError(err: unknown, origin: string): McpClientError {
  if (err instanceof McpClientError) return err;
  if (err instanceof Error && err.name === 'AbortError') {
    return new McpClientError('disconnected', '请求已取消');
  }
  const msg = err instanceof Error ? err.message : String(err);
  return new McpClientError('disconnected', `无法连接 ${origin}：${msg}`, { detail: msg });
}

function classifyToolOrRpcError(message: string, rpcCode?: number): McpClientError {
  const lower = message.toLowerCase();
  if (
    lower.includes('no rows in result set') ||
    lower.includes('resource not found') ||
    lower.includes('not found') ||
    rpcCode === -32002
  ) {
    return new McpClientError('not_found', message, { rpcCode, detail: message });
  }
  return new McpClientError(rpcCode !== undefined ? 'rpc_error' : 'tool_error', message, {
    rpcCode,
    detail: message,
  });
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return '';
  }
}
