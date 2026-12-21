declare namespace api {
  type Id = string | number;
  type Role = 'predict' | 'explore' | 'integrate';
  type ItemValue = string | number;

  interface Item {
    id: Id;
    key: Id;
    value: ItemValue;
  }

  interface BriefItem extends Item {
    value: string;
  }

  interface MemoryNote {
    id: Id;
    source?: string;
    scope?: string;
    work?: string | null;
    version?: number | null;
    topic?: string;
    text: string;
    recipients?: string[];
    referenceStatus?: string;
    localPermission?: boolean;
    expired?: boolean;
    expiresAt?: number | null;
    /** Use uncommitted for standalone material. Adopted requires a surviving decisionId. */
    decisionStatus?: string;
    /** Refers to a choice, never to a required item. */
    decisionId?: Id | null;
    /** Host-defined key of a single-valued fact. Requires conflictPolicy: 'omit'. */
    factKey?: Id | null;
    [key: string]: unknown;
  }

  interface Brief {
    work: string;
    version?: number;
    input: string;
    goal?: string;
    required?: BriefItem[];
    choices?: BriefItem[];
    adopted?: Id[];
    rejected?: Id[];
    vocabulary?: string[];
    questions?: string[];
    supplement?: string;
    topics?: string[];
    notes?: MemoryNote[];
    blocked?: Id[];
    /** Counter for changes to the memory store. Note eligibility uses work and version. */
    revision?: number;
    [key: string]: unknown;
  }

  interface StartInput extends Brief {
    goal: string;
  }

  interface Complete {
    work: string;
    version: number;
    parts: Item[];
    text: string;
  }

  interface Ticket {
    work: string;
    version: number;
    role: Role;
    serial: number;
  }

  interface State extends Brief {
    version: number;
    goal: string;
    required: BriefItem[];
    choices: BriefItem[];
    adopted: Id[];
    rejected: Id[];
    vocabulary?: string[];
    questions?: string[];
    supplement?: string;
    sealed: Complete | null;
    pending: Partial<Record<Role, Ticket>>;
    serial: number;
    replies: Partial<Record<Role, string>>;
  }

  interface RequestResult {
    state: State;
    ticket: Ticket;
  }

  interface ProjectedPacket {
    work: string;
    version: number;
    goal: string;
    input: string;
    required: Item[];
    selected: Item[];
    vocabulary?: string[];
    questions?: string[];
    supplement?: string;
    references?: ReferenceHint[];
    [key: string]: unknown;
  }

  interface ReferenceHint {
    id: Id;
    source: 'human' | 'verified';
    text: string;
  }

  /** revision means the work matches but a valid numeric version differs. */
  type AuditReason = 'used' | 'source' | 'scope' | 'revision' | 'recipient' | 'topic'
    | 'empty' | 'duplicate' | 'budget' | 'blocked' | 'unverified' | 'permission'
    | 'expired' | 'rejected' | 'decision' | 'limit' | 'rank' | 'unmatched' | 'irrelevant'
    | 'inputBudget' | 'weak' | 'conflict'
    | 'aborted' | 'tooManyCandidates' | 'timeout' | 'stale' | 'unavailable' | 'invalid' | 'ambiguous';

  interface ReferenceAudit {
    id: Id;
    reason: AuditReason;
  }

  interface ReferenceSelection {
    hints: ReferenceHint[];
    audit: ReferenceAudit[];
  }

  interface PackResult {
    packet: ProjectedPacket;
    prompt: string;
    referenceBytes: number;
    judged: number;
    reason: 'selected' | 'none' | 'aborted' | 'tooManyCandidates' | 'timeout' | 'stale' | 'unavailable' | 'invalid' | 'ambiguous';
    audit: ReferenceAudit[];
  }

  type SearchOptions =
    | {searchMode?: undefined; searchLimit?: number}
    | {searchMode: 'bm25' | 'coverage'; searchLimit: number};
  type PackOptions = SearchOptions & {
    maxBytes?: number;
    maxItems?: number;
    conflictPolicy?: 'omit';
    clock?: () => number;
  };

  type SelectOptions = PackOptions & {
    maxCandidates?: number;
    mode?: 'unique' | 'all';
    timeoutMs?: number;
    signal?: AbortSignal;
  };

  type InputBudget = { limit: number; reserve?: number | undefined } & (
    | {unit: 'bytes'; countTokens?: undefined}
    | {unit: 'tokens'; countTokens: (prompt: string) => number}
  );

  type PlanOptions = PackOptions & {
    budget: InputBudget;
    /** The default is compact. The result contains one measured string. */
    format?: 'compact' | 'packet';
  };
  type SelectPlanOptions = PlanOptions & SelectOptions;

  interface BaseUsage {
    unit: 'bytes' | 'tokens';
    limit: number;
    reserve: number;
    base: number;
  }
  type PlanResult = Pick<PackResult,'judged'|'audit'|'referenceBytes'> & (
    | {ok: true; reason: PackResult['reason']; prompt: string;
       usage: BaseUsage & {used: number; remaining: number}}
    | {ok: false; reason: 'requiredTooLarge'; usage: BaseUsage & {shortfall: number}}
  );

  /** ID membership only. A valid citation need not support the answer. */
  type CheckedAnswer =
    | {status: 'cited'; text: string; evidence: Id[]}
    | {status: 'abstain'}
    | {status: 'invalid'; reason: 'answer' | 'unknown' | 'duplicate'};
  type CitationResult = CheckedAnswer | {status: 'invalid'; reason: 'plan'};

  /** All groups must be covered. An empty outer list returns invalid at runtime. */
  type SourceGroups = readonly (readonly Id[])[];
  interface MissingSources {status: 'missing'; missing: number[]}
  interface ReadySources {
    readonly status: 'ready';
    readonly prompt: string;
    readonly check: (answer: unknown) => CheckedAnswer | MissingSources;
  }
  type SourcePlan = ReadySources
    | MissingSources
    | {status: 'invalid'; reason: 'plan' | 'groups'};
  type SourceOptions = Pick<PlanOptions,'clock'|'conflictPolicy'|'maxItems'|'maxBytes'|'format'|'budget'> &
    {searchLimit?: never; searchMode?: never};
  type SourceSelection =
    | (ReadySources & {readonly usage: BaseUsage & {used: number; remaining: number};
       readonly sourceIds: Id[]; readonly referenceBytes: number})
    | (MissingSources & {unknownIds: Id[]})
    | {status: 'invalid'; reason: 'groups'}
    | {status: 'blocked'; reason: 'tooManyCandidates' | 'stale'}
    | {status: 'blocked'; reason: 'noFit'; unknownIds?: Id[]}
    | {status: 'blocked'; reason: 'requiredTooLarge'; usage: BaseUsage & {shortfall: number}};

  interface JudgeInput {
    request: string;
    memo: string;
  }

  interface JudgeOptions {
    signal: AbortSignal;
  }

  type Judge = (input: JudgeInput, options: JudgeOptions) => boolean | Promise<boolean>;
  /** Returns structured-cloneable data with own enumerable fields, synchronously. */
  type ReadState = () => Brief;

  interface MemorySnapshot {
    revision: number;
    notes: MemoryNote[];
    blocked: Id[];
  }

  type MemoryChange =
    | {op: 'put'; note: MemoryNote}
    | {op: 'pause' | 'resume' | 'forget'; id: Id};
  interface Memory {
    readonly size: number;
    readonly revision: number;
    /** Non-empty batch. A stale revision returns applied:false. At the current
     * revision invalid operations throw, even where a single method returns false. */
    apply(expectedRevision: number, changes: readonly MemoryChange[]): {applied: boolean; revision: number};
    snapshot(): MemorySnapshot;
    put(note: MemoryNote): number;
    pause(id: Id): boolean;
    resume(id: Id): boolean;
    forget(id: Id): boolean;
  }

  interface MemoryOptions {
    notes?: MemoryNote[];
    blocked?: Id[];
    revision?: number;
  }

  interface AppleJudgeOptions {
    executable: string;
    timeoutMs?: number;
  }

  type AppleJudge = (input: JudgeInput, options?: {signal?: AbortSignal}) => Promise<boolean>;

}

interface KamiPromptApi {
  readonly roles: readonly api.Role[];
  readonly fields: Readonly<Record<api.Role, 'vocabulary' | 'questions' | 'supplement'>>;
  readonly bytes: (value: unknown) => number;
  readonly integrate: (required: api.Item[], choices: api.Item[], adopted: api.Id[], rejected: api.Id[]) => api.Item[];
  readonly project: (state: api.State, role: api.Role, maxBytes?: number) => api.ProjectedPacket;
  readonly references: (state: api.Brief & {version:number}, role: api.Role, maxBytes?: number) => api.ReferenceSelection;
  readonly complete: (state: api.State) => api.Complete;
  readonly start: (data: api.StartInput) => api.State;
  /** Use the current state returned by the API. Pass imported decisions through start() first. */
  readonly decide: (state: api.State, action: 'seal' | 'reopen' | 'input' | 'adopt' | 'reject' | 'clear', value?: string | api.Id) => api.State;
  readonly request: (state: api.State, role: api.Role) => api.RequestResult;
  readonly receive: (state: api.State, ticket: api.Ticket, text: string) => api.State;
  readonly price: (points: [number, number][], alphabet: number) => number;
  readonly packContext: (brief: api.Brief, role: string, options?: api.PackOptions) => api.PackResult;
  readonly planContext: (brief: api.Brief, role: string, options: api.PlanOptions) => api.PlanResult;
  readonly selectPlan: (readState: api.ReadState, role: string, judge: api.Judge, options: api.SelectPlanOptions) => Promise<api.PlanResult>;
  readonly selectContext: (readState: api.ReadState, role: string, judge: api.Judge, options?: api.SelectOptions) => Promise<api.PackResult>;
  readonly createAppleJudge: (options: api.AppleJudgeOptions) => api.AppleJudge;
  readonly createMemory: (options?: api.MemoryOptions) => api.Memory;
  readonly checkCitations: (plan: api.PlanResult, answer: unknown) => api.CitationResult;
  readonly requireSources: (plan: api.PlanResult, groups: api.SourceGroups) => api.SourcePlan;
  readonly planSources: (brief: api.Brief, role: string, groups: api.SourceGroups, options: api.SourceOptions) => api.SourceSelection;
}

declare const api: KamiPromptApi;

export = api;
