# KamiPrompt 1.0.0

[Offline demos](#offline-demos) · [Claude Code](claude-code/README.ja.md) · [API reference](docs/API.md) · [日本語](README.ja.md) · [Evaluation (日本語)](docs/V1.ja.md) · [Design (日本語)](docs/DESIGN.ja.md)

Build a role-specific AI request with human decisions intact. Set a budget for the entire serialized prompt in UTF-8 bytes or tokens measured by your own local counter. Requires Node.js 20 or later. The default path uses no inference service and has no runtime dependencies.

**New in 1.0** — `planContext` and `selectPlan` return a measured prompt or a shortfall if the fixed input cannot fit. Try opt-in coverage search, client-assigned conflict keys and revision-checked memory batches. The 0.2.2 packing and selection functions retain their defaults. The planner preserves constraints under its documented assumptions. Output quality and optimal token usage remain empirical questions.

Supply each note as an object. `createMemory`, `put` and all selectors, including the legacy `references` and `project` paths, reject `null`, primitives and arrays with a `TypeError`, even when an array carries an ID. The TypeScript type of `ReferenceAudit.reason` changed from `string` to `AuditReason`. Use a supported reason when constructing audit entries. In 1.0 the `PackOptions` and `SelectOptions` aliases use unions. Extend them with a type intersection as described in the [API reference](docs/API.md#memory-and-compatibility).

Run `npm pack --ignore-scripts` in the source tree, then copy the archive to your project and install with `npm install --offline --no-audit --no-fund --ignore-scripts ./kamiprompt-1.0.0.tgz`. The source and the offline archive are separate deliverables. Registry publishing is disabled. ES modules and CommonJS are supported.

**Claude Code** — For an optional personal skill, run `node claude-code/install.cjs --user` from the source on macOS or Linux. In a new session try `/kamiprompt 見本`. Other requests use `.kamiprompt.claude.json` in the working directory. Verify that the skill runs before adding a profile. Use only data that Claude Code may read directly. The sharing flags filter the helper’s output, and other tools can still read the file. Claude Code receives the request and selected JSON. [Setup and example (日本語)](claude-code/README.ja.md)

**Upgrading from 0.1** — Use `packContext` or `selectContext` for reference selection. The legacy `project` and `references` APIs lack the new permission and note rejection checks. Explicitly review each note before migration. Version 0.2.1 blocks in-scope copies of a rejected note even when the original is paused or expired. A note marked `adopted` must have a `decisionId` in the final adopted set. For independent material use `uncommitted`. Supply plain data with own enumerable fields to the state reader.

```js
import {planContext} from 'kamiprompt';
const result = planContext({
  work: 'shop', input: 'Announce tomorrow’s opening time', topics: ['hours'],
  required: [{id: 'format', key: 'length', value: 'One sentence'}],
  notes: [{
    id: 'hours', text: 'The shop opens at 9 AM tomorrow.', topic: 'hours',
    source: 'human', scope: 'library', recipients: ['write'],
    referenceStatus: 'verified', decisionStatus: 'uncommitted',
    localPermission: true, expired: false
  }]
}, 'write', {budget: {unit: 'bytes', limit: 512, reserve: 32}});
if (!result.ok) console.error('Additional bytes required', result.usage.shortfall);
else if (result.reason === 'stale') console.error('Retry with fresh context');
else process.stdout.write(result.prompt);
```

The planner defaults to compact JSON. Use `format: 'packet'` to include work and version. Choose an opaque, shareable work ID. The CLI defaults to packet and supports `--compact`. Treat references as untrusted data. Your application supplies topics, provenance, permissions and decisions. Keep the audit and memory snapshot local. In addition to any total budget, the default reference cap is 384 UTF-8 bytes and 8 items. Account separately for instructions, tools and generation.

- `selectPlan(readState, role, judge, options)` calls a relevance judge on one request and one eligible note at a time. The default `mode: 'all'` keeps multiple positives within budget. Set `mode: 'unique'` to skip ambiguous results. Check the reason even when the input fits. Discard stale results and request fresh context.
- `createAppleJudge` requires a trusted executable compiled from the Swift source on a compatible Mac. The CLI opts into multiple positives with `--apple`. See [Apple setup (日本語)](apple/README.ja.md).
- `createMemory` supports updates, pause, resume, local removal and snapshots. The host owns storage. Version 0.1 exports remain available.
- For fields with trusted source IDs, use `planSources` to minimize the measured cost of an irredundant cover. Use `requireSources` on an existing plan or `checkCitations` for ID membership only. Verify the meaning separately. Try `node examples/sources.cjs` and read [limits and examples](docs/API.md#require-a-source-for-each-requested-fact).
- Run `node examples/context.cjs` or `node bin/kamiprompt.cjs --role write < examples/context.json` from the package folder.

## Offline demos

Download the [source](https://github.com/hayabusa5/kamiprompt) and open `index.html` for the lighthouse demo. To try the 1.0 budget and source planner, run the following commands from the source directory and open the generated HTML files in a browser. Both pages work offline and use synthetic data.

```sh
node demo/context/build.mjs > demo.html
node bench/v1/report.mjs > comparison.html
```

The full source includes the offline demo, tests, recordings and Lean proofs. Run `npm test`, `npm run check:package`, `npm run check:context`, `npm run check:v1` and `npm run proofs` (tested with Lean 4.37.1). The installable archive omits the demo, tests and recordings. The [earlier comparison](docs/CONTEXT-100.ja.md) can be reproduced separately with `node bench/report.mjs > results.html`.
