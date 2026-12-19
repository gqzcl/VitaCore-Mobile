import { VitaCoreClient } from './client';
import type {
  AdminMemoriesSnapshot,
  DreamInspectResult,
  ExtractionConfig,
  ExtractionEdit,
  ForgetMemoryInput,
  ForgetResult,
  GraveyardEntry,
  HealthCheckResult,
  InsightResult,
  KBAppendEntryResult,
  KBEntryKind,
  KBListProposalsResult,
  KBProposalStatus,
  KBRecordDetail,
  KBRecordWriteResult,
  KBReviewProposalResult,
  KBSearchReq,
  KBSearchResult,
  KBTaxonomyResult,
  MaskLessonReviewRequest,
  MaskLessonReviewResponse,
  MaskLessonsResponse,
  MasksConfig,
  PersonaMode,
  PersonaOverview,
  PersonaRepoState,
  RecallOptions,
  RecallPacket,
  RecordInsightInput,
  RuntimeModeState,
} from './types';

function arr<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

export class VitaCoreService {
  readonly client: VitaCoreClient;
  readonly tenantId: string;

  constructor(client: VitaCoreClient, tenantId = 'default') {
    this.client = client;
    this.tenantId = tenantId.trim() || 'default';
  }

  private get t(): string | undefined {
    return this.tenantId === 'default' ? undefined : this.tenantId;
  }

  checkHealth(): Promise<HealthCheckResult> {
    return this.client.checkHealth();
  }

  getRuntimeMode(): Promise<RuntimeModeState> {
    return this.client.getRuntimeMode(undefined, this.t);
  }

  setRuntimeMode(mode: string): Promise<RuntimeModeState> {
    return this.client.setRuntimeMode(mode);
  }

  getPersonaOverview(): Promise<PersonaOverview> {
    return this.client.getPersonaOverview();
  }

  getPersonaRepo(): Promise<PersonaRepoState> {
    return this.client.getPersonaRepo();
  }

  async diagnose(): Promise<{
    health: HealthCheckResult;
    mcpServerName?: string;
    mcpVersion?: string;
    toolCount?: number;
    error?: string;
  }> {
    const health = await this.client.checkHealth();
    if (!health.ok) {
      return { health, error: health.error?.message };
    }
    try {
      const init = await this.client.initialize();
      const tools = await this.client.listTools();
      return {
        health,
        mcpServerName: init.serverInfo?.name,
        mcpVersion: init.serverInfo?.version,
        toolCount: tools.length,
      };
    } catch (err) {
      return {
        health,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async recall(
    query: string,
    mode: PersonaMode,
    options: RecallOptions = {}
  ): Promise<RecallPacket> {
    const { result } = await this.client.callTool<RecallPacket>('recall_memory', {
      ...options,
      query,
      mode,
      include_graveyard: true,
      tenant_id: this.t,
    });
    return {
      ...result,
      explicit_facts: arr(result.explicit_facts),
      subconscious_hints: arr(result.subconscious_hints),
      graveyard_warnings: arr(result.graveyard_warnings),
      pinned_mental_models: arr(result.pinned_mental_models),
      observations: arr(result.observations),
    };
  }

  async deadEnds(query: string): Promise<GraveyardEntry[]> {
    const { result } = await this.client.callTool<{ entries: GraveyardEntry[] | null }>(
      'check_dead_ends',
      {
        query,
        max_results: 30,
        tenant_id: this.t,
      }
    );
    return arr(result.entries);
  }

  async dream(runId?: string): Promise<DreamInspectResult | null> {
    try {
      const { result } = await this.client.callTool<DreamInspectResult>('dream_inspect', {
        dream_run_id: runId?.trim() || undefined,
        tenant_id: this.t,
        include_human_diary: true,
      });
      return result?.run ? result : null;
    } catch (err) {
      if (err instanceof Error && (err as { kind?: string }).kind === 'unauthorized') {
        throw err;
      }
      return null;
    }
  }

  async decideDream(
    runId: string,
    action: 'accept' | 'partial_accept' | 'reject',
    exclude: string[] = []
  ): Promise<void> {
    await this.client.callTool('dream_decide', {
      dream_run_id: runId,
      tenant_id: this.t,
      action,
      exclude_proposal_ids: action === 'partial_accept' ? exclude : undefined,
    });
  }

  async triggerDream(from?: string, to?: string): Promise<string> {
    const { result } = await this.client.callTool<{ job_id: string }>('dream_trigger', {
      from: from?.trim() || undefined,
      to: to?.trim() || undefined,
      tenant_id: this.t,
    });
    return result.job_id;
  }

  async rememberFull(input: RecordInsightInput): Promise<InsightResult> {
    const { result } = await this.client.callTool<InsightResult>('record_insight', {
      ...input,
      valid_from: input.valid_from?.trim() || undefined,
      valid_to: input.valid_to?.trim() || undefined,
    });
    return result;
  }

  async forget(input: ForgetMemoryInput): Promise<ForgetResult> {
    const { result } = await this.client.callTool<ForgetResult>('memory_forget', {
      ...input,
    });
    return result;
  }

  async kbListCategories(): Promise<KBTaxonomyResult> {
    const { result } = await this.client.callTool<KBTaxonomyResult>('kb_list_categories', {
      tenant_id: this.t,
      tag_limit: 50,
    });
    return {
      ...result,
      categories: arr(result.categories),
      top_tags: arr(result.top_tags),
    };
  }

  async kbSearch(req: KBSearchReq): Promise<KBSearchResult> {
    const { result } = await this.client.callTool<KBSearchResult>('kb_search', {
      ...req,
      tenant_id: this.t,
    });
    return { ...result, items: arr(result.items) };
  }

  async kbGetRecord(
    code: string,
    mode: PersonaMode,
    opts?: { include_versions?: boolean }
  ): Promise<KBRecordDetail> {
    const { result } = await this.client.callTool<KBRecordDetail>('kb_get_record', {
      record_code: code,
      include_links: true,
      include_versions: opts?.include_versions ?? false,
      mode,
      tenant_id: this.t,
    });
    return {
      ...result,
      outgoing_links: arr(result.outgoing_links),
      incoming_links: arr(result.incoming_links),
      entries: arr(result.entries),
      versions: arr(result.versions),
    };
  }

  async kbCreateRecord(input: {
    category_slug?: string;
    record_code?: string;
    title: string;
    summary?: string;
    body_markdown: string;
    tags?: string[];
    status?: string;
    scope_domain?: string;
    metadata?: Record<string, unknown>;
    related_codes?: string[];
    change_note?: string;
  }): Promise<KBRecordWriteResult> {
    const { result } = await this.client.callTool<KBRecordWriteResult>('kb_create_record', {
      ...input,
      tenant_id: this.t,
    });
    return result;
  }

  async kbAppendEntry(input: {
    record_code: string;
    entry_kind: KBEntryKind;
    entry_text: string;
  }): Promise<KBAppendEntryResult> {
    const { result } = await this.client.callTool<KBAppendEntryResult>('kb_append_entry', {
      ...input,
      tenant_id: this.t,
    });
    return result;
  }

  async kbListProposals(
    status?: KBProposalStatus | '',
    mode?: PersonaMode
  ): Promise<KBListProposalsResult> {
    const { result } = await this.client.callTool<KBListProposalsResult>('kb_list_proposals', {
      status: status || undefined,
      active_mode: mode,
      tenant_id: this.t,
    });
    return { ...result, proposals: arr(result.proposals) };
  }

  async kbReviewProposal(
    proposalId: string,
    action: 'approve' | 'reject',
    reviewNote?: string
  ): Promise<KBReviewProposalResult> {
    const { result } = await this.client.callTool<KBReviewProposalResult>('kb_review_proposal', {
      proposal_id: proposalId,
      action,
      review_note: reviewNote?.trim() || undefined,
      tenant_id: this.t,
    });
    return result;
  }

  async adminMemories(
    filter: {
      scope?: string;
      channel?: string;
      trust_state?: string;
      q?: string;
      limit?: number;
      include_quarantined?: boolean;
    } = {}
  ): Promise<AdminMemoriesSnapshot> {
    const snap = await this.client.getAdminMemories({ ...filter, tenant_id: this.t });
    return {
      ...snap,
      episodes: arr(snap.episodes),
      edges: arr(snap.edges),
      candidate_facts: arr(snap.candidate_facts),
      candidate_episodes: arr(snap.candidate_episodes),
      edit_proposals: arr(snap.edit_proposals),
    };
  }

  adminUpdateEpisode(payload: {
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
  }) {
    return this.client.updateAdminEpisode({ ...payload, tenant_id: this.t });
  }

  adminDeleteEpisode(episodeId: string, tombstone: boolean, reason?: string) {
    return this.client.deleteAdminEpisode(episodeId, tombstone, this.t, reason);
  }

  adminUpdateEdge(payload: {
    edge_id: string;
    action: 'approve' | 'reject' | 'update';
    allow_untrusted_bypass?: boolean;
    reason?: string;
    fact_sentence?: string;
    object_value?: string;
    is_object_entity?: boolean;
    scope_domain?: string;
  }) {
    return this.client.updateAdminEdge({ ...payload, tenant_id: this.t });
  }

  adminReviewProposal(proposalId: string, action: 'approve' | 'reject') {
    return this.client.reviewAdminProposal({
      tenant_id: this.t,
      proposal_id: proposalId,
      action,
    });
  }

  async getMasks(): Promise<MasksConfig> {
    const res = await this.client.getMasks();
    return {
      revision: res?.revision ?? '',
      masks: arr(res?.masks),
      bindings: res?.bindings ?? { aurabot: '', hakimipara: '' },
    };
  }

  saveMasks(payload: MasksConfig): Promise<MasksConfig> {
    return this.client.saveMasks(payload);
  }

  async getMaskLessons(): Promise<MaskLessonsResponse> {
    const res = await this.client.getMaskLessons();
    return { items: arr(res?.items) };
  }

  reviewMaskLesson(payload: MaskLessonReviewRequest): Promise<MaskLessonReviewResponse> {
    return this.client.reviewMaskLesson(payload);
  }

  getExtraction(): Promise<ExtractionConfig> {
    return this.client.getExtraction();
  }

  saveExtraction(edit: ExtractionEdit): Promise<ExtractionConfig> {
    return this.client.saveExtraction(edit);
  }

  testExtraction(edit: ExtractionEdit): Promise<{ ok: boolean; latency_ms: number }> {
    return this.client.testExtraction(edit);
  }
}
