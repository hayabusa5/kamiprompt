# KamiPrompt 0.2.2

[日本語](README.ja.md) · [Context guide in Japanese](docs/CONTEXT.ja.md) · [Evaluation in Japanese](docs/CONTEXT-100.ja.md)

Prepare local, role-specific AI requests with fixed decisions and a separate budget for references. Requires Node.js 20 or later. No runtime dependencies, account or inference service is needed for the default path.

**Changes in 0.2.2** — Repeating an unchanged decision preserves its revision, pending requests and replies. When a note has a valid but different version for the same work, `references`, `packContext` and `selectContext` now report `revision` in the audit. Check both `scope` and `revision` if your code previously counted all scope exclusions. Eligibility is unchanged for valid notes.

Supply each note as an object. `createMemory`, `put` and all selectors, including the legacy `references` and `project` paths, reject `null`, primitives and arrays with a `TypeError`, even when an array carries an ID. The TypeScript type of `ReferenceAudit.reason` changed from `string` to `AuditReason`. Use a supported reason when constructing audit entries.

Run `npm pack --ignore-scripts` in the source tree, then copy the archive to your project and install with `npm install --offline --no-audit --no-fund --ignore-scripts ./kamiprompt-0.2.2.tgz`. This project distributes source through GitHub. Registry publishing is disabled. ES modules and CommonJS are supported.

**Upgrading from 0.1** — Use `packContext` or `selectContext` for reference selection. The legacy `project` and `references` APIs lack the new permission and note rejection checks. Explicitly review each note before migration. Version 0.2.1 blocks in-scope copies of a rejected note even when the original is paused or expired. A note marked `adopted` must have a `decisionId` in the final adopted set. For independent material use `uncommitted`. Supply plain data with own enumerable fields to the state reader.

```js
import {packContext} from 'kamiprompt';
const result = packContext({
  work: 'shop', input: 'Announce tomorrow’s opening time', topics: ['hours'],
  required: [{id: 'format', key: 'length', value: 'One sentence'}],
  notes: [{
    id: 'hours', text: 'The shop opens at 9 AM tomorrow.', topic: 'hours',
    source: 'human', scope: 'library', recipients: ['write'],
    referenceStatus: 'verified', decisionStatus: 'uncommitted',
    localPermission: true, expired: false
  }]
}, 'write');
console.log(JSON.stringify(result.packet));
```

The standard packet includes work and version. Use an opaque, shareable work ID. For compact output without these fields use result.prompt or the CLI flag `--compact`. Compact output can hurt multi-part answers. Treat references as untrusted data. Your application supplies topics, provenance, permissions and decisions. Keep the audit and memory snapshot local. Required and adopted items are outside the reference budget. The default limit is 384 UTF-8 bytes of serialized references and 8 items. Neither is a limit on the entire prompt or on tokens.

- `selectContext(readState, role, judge, options)` calls a relevance judge on one request and one eligible note at a time. The default `mode: 'all'` keeps multiple positives within budget. Set `mode: 'unique'` to skip ambiguous results. Check the reason before using any result. Discard stale results and request fresh context.
- `createAppleJudge` requires a trusted executable compiled from the Swift source on a compatible Mac. The CLI opts into multiple positives with `--apple`. See [Apple setup](apple/README.ja.md).
- `createMemory` supports updates, pause, resume, local removal and snapshots. The host owns storage. Version 0.1 exports remain available.
- Run `node examples/context.cjs` or `node bin/kamiprompt.cjs --role write < examples/context.json` from the package folder.

The full source also contains the original offline demo (index.html and DEMO.md), tests, recordings and Lean proofs. From that tree run `npm test`, `npm run check:context`, and `npm run proofs` (tested with Lean 4.37.1). Rebuild the self-contained comparison page with `node bench/report.mjs > results.html`. The small distribution archive omits the demo, tests and recordings.
