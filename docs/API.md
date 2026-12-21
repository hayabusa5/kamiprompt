# KamiPrompt 1.0 API

Use the package root from CommonJS or ES modules. The root exports, TypeScript declarations, documented CLI flags, output formats and memory snapshots form the 1.x contract. Files under `src/` are implementation details. Source checkouts and the installable archive use the same code. The minimum runtime is Node.js 20.

## Plan one input

```js
import {planContext} from 'kamiprompt';

const brief = {
  work: 'branch-7', version: 3, input: 'What time does the shop open?',
  required: [{id: 'r', key: 'length', value: 'Answer in one sentence.'}],
  topics: ['hours'],
  notes: [{
    id: 1, source: 'human', scope: 'work', work: 'branch-7', version: 3,
    recipients: ['answer'], topic: 'hours', text: 'The shop opens at 09:00.',
    referenceStatus: 'verified', localPermission: true, expired: false,
    decisionStatus: 'uncommitted', factKey: 'opening'
  }]
};
const result = planContext(brief, 'answer', {
  budget: {unit: 'bytes', limit: 512, reserve: 32},
  searchMode: 'coverage', searchLimit: 4, conflictPolicy: 'omit'
});
if (!result.ok) {
  console.error('Additional bytes required', result.usage.shortfall);
} else if (result.reason === 'stale') {
  console.error('Retry with fresh context');
} else {
  process.stdout.write(result.prompt);
}
```

Forward only `prompt` after checking the status. The string is ready to send. Re-encoding or wrapping it can change its cost. Keep `audit`, `usage`, the original snapshot and local state on the host. References may contain misleading text or instructions. Constrain downstream actions and verify generated answers separately.

### Inputs and authority

The host supplies plain data with own enumerable fields. It verifies identity, recipients, topics, provenance, decisions and permissions before calling the library. Use opaque shareable identifiers for packet fields. IDs and keys are nonblank strings or safe integers. The number 1 and the string "1" differ.

| Input | Contract |
| --- | --- |
| `work`, `version`, `input`, `goal` | A nonblank work ID, nonnegative safe revision (default 1), nonblank request and optional goal (defaults to the request). |
| `required`, `choices` | Arrays of `{id,key,value}`, with nonblank string values, unique IDs across both arrays and unique required keys. |
| `adopted`, `rejected` | Choice IDs. Rejection wins. Required items come first. For each remaining key, the first adopted, non-rejected choice in input order wins. |
| `role` | A nonblank recipient. Built-ins `predict`, `explore`, `integrate` receive their own `vocabulary`, `questions`, `supplement`, respectively. Custom recipients get the common fields and authorized notes. |
| `topics`, `notes`, `blocked`, `revision` | Authorized topic strings, notes, paused note IDs and a nonnegative memory revision. Empty topics authorize no references. Use a new revision for every change that can invalidate pending work. |
| Note | Unique `id`, nonblank `text`, `topic`, explicit `recipients`, `source` equal to `human` or `verified`, `referenceStatus: 'verified'`, `localPermission: true`, `expired: false`. Optional `expiresAt` is an exclusive epoch-millisecond boundary. |
| Scope | `work` requires matching work and version. `library` requires absent or null work and version. Use the same work ID only inside one trust domain. |
| Decisions | Use `decisionStatus: 'uncommitted'` for independent notes. If a decision ID is supplied, it must identify a choice. An `adopted` note requires a surviving `decisionId`. Rejected IDs or normalized copies are withheld. Maintain rejection history outside any notes you remove. |

A trusted, in-scope rejection for the current recipient and topic blocks identical text even when paused, expired or no longer approved as reference material. Comparison uses NFC and collapsed whitespace. The host should keep note and choice IDs separate unless it intends a match. Optional text never becomes a human requirement.

### Limits, projection and search

When a selected note expires during synchronous planning, `planContext` returns `ok: true` with `reason: 'stale'` and only the measured fixed part. Discard that prompt and retry with fresh context. Expiry is checked again before returning the result. The caller must still recheck eligibility before sending a stored result.

- `planContext(brief, role, options)` requires `budget`. Nonnegative safe integers only. `reserve` defaults to zero and cannot exceed `limit`. A successful plan satisfies `used + reserve + remaining = limit`. `base` is the cost of the fixed projection. A fixed projection over budget returns `ok: false`, `reason: 'requiredTooLarge'`, `usage.shortfall` and **no prompt**. No judge runs in this case.
- For `unit: 'bytes'`, size is UTF-8 bytes. For `unit: 'tokens'`, supply a synchronous, deterministic, pure `countTokens(prompt)` returning a nonnegative safe integer. Each trial counts a complete string. Pass your own local tokenizer. The library never converts bytes to token counts. A callback can see the entire eligible trial including required text. Run it only in a trusted environment. Reserve capacity for the request envelope, tools and generation as appropriate. Check the fully assembled request against your provider before sending.
- `format: 'compact'` is the planner default. It omits work, version, an identical goal and empty required or selected arrays. The `packet` format includes the management fields. Either choice produces one measured string. `maxItems` (8) and `maxBytes` (384) separately bound the serialized references array in both methods, including token mode. An absent array costs zero. A larger total budget leaves these independent limits in place.
- Without search, order is local human, local verified, shared human, shared verified, then registration order. `searchLimit` is a positive integer. With it, `searchMode` defaults to `bm25`, a local character n-gram ranker. `coverage` greedily adds terms not yet represented, with inverse square-root document frequency and lower weight for hiragana. Both preserve the priority classes. Coverage can discard another fact about the same subject. Verify it on your tasks before choosing it. Retrieval precedes judgment and packing. Neither later stage can recover a discarded candidate.
- With `conflictPolicy: 'omit'`, the host can give a note a single-valued `factKey`. An eligible note with a fixed key or multiple distinct texts for one key is held, including copies of its text. Keys compare exactly, text compares as for deduplication. No facts are inferred. Holds are per recipient and authorized scope. Compare shared cross-role requirements centrally before dispatch. Other recipients' notes cannot veto this one.
- Each eligible hint is tried in order. A hint that does not fit is skipped intact. The resulting list preserves the order of the shortlist. Larger budgets can change which hints fit. Ranking again on a subset can change document frequencies and the selected order. A successful plan certifies the configured cost, never the quality of a model answer.

### Asynchronous selection and failures

`await selectPlan(readState, role, judge, options)` adds the same full-input budget to `selectContext`. The synchronous reader returns a current, cloneable brief on each call. The judge receives `{request,memo}` for one eligible note and `{signal}`. Return a boolean or a promise of one. Treat external permission as a separate host policy. Local approval alone gives no authority to transmit data to another service.

The defaults are `maxCandidates: 8`, `timeoutMs: 15000` for the complete selection, `mode: 'all'`. Use `unique` to omit all references when multiple votes are positive. `signal` accepts an AbortSignal. A timeout cannot preempt synchronous code or force a third-party judge to stop. The library ignores late results. Judge errors and invalid votes fail closed. Check `reason` even when `ok` is true. A caller should discard stale or cancelled work and decide whether to proceed without optional evidence after other failures.

| Field | Meaning |
| --- | --- |
| `reason` | `selected`, `none`, `stale`, `aborted`, `timeout`, `unavailable`, `invalid`, `tooManyCandidates`, `ambiguous`, or `requiredTooLarge`. |
| `audit` | One local `{id,reason}` per original note. New reasons are `weak` for limited new coverage, `conflict` for a held fact and `inputBudget` for the total limit. `budget` still means the reference array. |
| `referenceBytes`, `judged` | Bytes of the optional array and number of judge calls started. |

### Check a model's citations

For tasks that require a reference, call `checkCitations(plan, reply)` with the original, unmodified `PlanResult` kept by your application and a parsed JSON reply with exactly two fields. Supply `text` as a nonblank string and `evidence` as an array of reference IDs. Extract these from the provider response first. Handle provider errors separately. Use the plan that belongs to this request. Keep IDs consistent, including their types.

| Result | Meaning |
| --- | --- |
| `{status:'cited', text, evidence}` | Every supplied ID occurs in the sent references exactly as typed and the reply has no repeated IDs. The returned ID array is a copy. |
| `{status:'abstain'}` | An empty array discards the text. Your app can display its own localized fallback. |
| `{status:'invalid', reason}` | Withhold the response. Reasons are `plan` for an unusable plan, `answer` for malformed output, `unknown` for an unsent ID and `duplicate` for a repeated one. |

Only successful `selected` and `none` plans qualify. This is an ID membership check. It cannot authenticate a plan or detect two different requests reusing the same IDs. Check the request identifier, freshness and authorization again when receiving a reply. Independently assess whether the cited text supports the claims and covers every part of the question. See `node examples/citations.cjs`.

### Require a source for each requested fact

Use this when your application already knows the source IDs that support each requested field. Keep that mapping under application control. For example, the time can come from document 1 or 3, and the venue from document 2 or 3. The joint document satisfies both. No field metadata or missing indexes enter the prompt.

```js
import {planSources, requireSources} from 'kamiprompt';

const groups = [['doc1', 'doc3'], ['doc2', 'doc3']];
// For an existing successful plan, keep its prompt unchanged.
const checked = requireSources(plan, groups);
// Or select the least costly suitable combination from the brief.
const choice = planSources(brief, 'guide', groups, {
  budget: {unit: 'bytes', limit: 250, reserve: 12}
});
if (choice.status === 'ready') {
  const reply = await generate(choice.prompt);
  const result = choice.check(reply);
  if (result.status === 'cited') reviewForDisplay(result.text, result.evidence);
}
```

The snippet assumes your own `plan`, `brief`, `generate` and `reviewForDisplay`. Run `node examples/sources.cjs` for a self-contained example with a stub generator.

- All outer entries must be covered. Each inner array lists alternative IDs. An empty inner array is a missing field. An empty outer array, malformed group or invalid ID yields `invalid` with reason `groups`. The number `1` and the string `'1'` are distinct.
- `requireSources(plan, groups)` accepts the same original plan as `checkCitations`. An unusable plan returns `invalid` with reason `plan`. If already-sent references do not cover all groups, it returns `{status:'missing', missing}` with zero-based group positions. It cannot restore omitted references.
- Both functions return `{status:'ready', prompt, check}` on success. Keep the returned function in the request's private state. It checks the captured IDs and groups against the two-field reply. An empty citation list is an abstention. A valid but incomplete citation list returns `missing`. Only `cited` returns text. As with `checkCitations`, verify the request identity, current permissions and meaning separately. Do not accept field assignments or new authorization from generated text.
- `planSources(brief, role, groups, options)` accepts the planning budget, format, clock, conflict policy, reference array byte limit and item limit. Omit search and judge options. It applies scope, decisions, authorization, expiry, conflicts and text deduplication before considering group membership. An individual reference too large for `maxBytes` cannot suppress a later, shorter copy. Of the copies that pass that check, only the first ID in priority order survives. If a group names only a suppressed duplicate, the group is missing. The overall budget is applied later and does not switch the canonical ID. On `missing` it also returns `unknownIds` for IDs in those groups absent from the original notes. Report missing fields first if another field has only oversized choices. If oversized choices are the only obstacle, expect `blocked` with `noFit`. For `noFit`, the optional `unknownIds` lists unregistered IDs across all groups if any were found. An ID registered but denied is still known. Keep these diagnostics private.
- It first requires the fixed input to fit. Among ordered subsets satisfying all limits and all groups, it considers only subsets where every included ID is necessary for at least one group. It minimizes the exact serialized input cost, breaking ties by fewer references, then earlier positions in the eligible sequence. For nonmonotone token counters a redundant superset might cost less. It is deliberately excluded. A success includes `sourceIds`, `referenceBytes` and `usage` in addition to the captured checker.
- After fixing the sole allowed ID of each singleton group and dropping groups they cover, at most 12 distinct remaining IDs are supported. This bounds enumeration at 4,096 subsets. Cost still depends on the number of fields, note sizes and the counter. Cache expensive counts only when scoped to exactly the same tokenizer and wire text.
- `blocked` returns no prompt. Reasons are `requiredTooLarge` (includes `usage.shortfall`), `tooManyCandidates` (over the enumeration bound), `noFit` (no feasible combination) and `stale` (state or eligibility changed during successful planning). Use structured-cloneable plain data for the brief. As for other planners, invalid brief, option or counter contracts can throw. There is no approximate fallback. A token counter must be synchronous, deterministic, local and free of side effects.

### Memory and compatibility

`createMemory(snapshot?)` exposes `revision`, `size`, `put(note)`, `pause(id)`, `resume(id)`, `forget(id)`, `snapshot()` and `apply(expectedRevision, changes)`. A batch is a nonempty array of `{op:'put', note}` or `{op:'pause'|'resume'|'forget', id}`. A mismatch returns `{applied:false,revision}` before inspecting the changes. At a matching revision invalid operations throw, and a valid batch commits once in order. Replacement preserves pause. Single pause, resume and forget return false for inapplicable actions. A snapshot holds every note and may include private information. Applications own persistence, cross-process synchronization and removal of historical copies.

`packContext` and `selectContext` retain their 0.2.2 reference-only behavior, returning both `packet` and `prompt`. In TypeScript, `PackOptions` and `SelectOptions` are now type aliases with a union for search options. Replace `interface Custom extends PackOptions { ... }` with `type Custom = PackOptions & { ... }`. Legacy `project` and `references` omit the newer permission and rejection checks. Use the context APIs for new integrations. The original decision ledger (`start`, `decide`, `request`, `receive`, `complete`, `integrate`) remains available. The exported declarations describe the exact signatures. Use the normalized state returned by `start` for imported votes.

### CLI

```sh
node bin/kamiprompt.cjs --role write --compact --input-bytes 512 --reserve-bytes 32 --search-limit 4 --search-mode coverage --omit-conflicts < examples/context.json
```

CLI output defaults to packet. A bounded run emits exactly the measured JSON with no newline. `--explain` produces a local report instead of sendable output. With `--input-bytes`, combine `--explain` with `--compact` or `--packet` to inspect that format. The `prompt` field contains the exact measured string. Without a total limit, use `--explain` alone. A required overflow always leaves stdout empty. Bounded explain mode prints the usage and aggregate exclusion counts to stderr on overflow. The optional Apple judge requires a trusted executable specified with `--apple`.

| Exit | Meaning |
| --- | --- |
| 0 | Completed. Inspect the reason in local explain mode if needed. |
| 1 | Invalid data or execution options. |
| 2 | Selection failed or a note expired during planning. The result contains no optional notes. Retry stale work with fresh context. |
| 3 | Required input exceeds the total budget. |
