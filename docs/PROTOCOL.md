# How a brief survives a late reply

[日本語](PROTOCOL.ja.md) · [Overview](../README.md) · [Runnable example](../examples/handoff.cjs)

A director wants one line of captions and picks a navy lighthouse. A suggestion about a sailboat arrives after confirmation. The final brief comes from the director's recorded choices, so the boat stays out.

## Put the host in charge

The [module](../src/kamiprompt.js) works as CommonJS in Node.js and as `KamiPrompt` in a classic browser script. No model runs inside it. The host owns the current state. Treat each returned state as immutable.

```js
const kp = require('./src/kamiprompt.js')
let state = kp.start({
  work: 'Coast',
  goal: 'Show a departure',
  input: 'Turn the light toward us at the chorus',
  required: [{id: 1, key: 'captions', value: 'One line of captions'}],
  choices: [
    {id: 2, key: 'scene', value: 'Navy lighthouse'},
    {id: 3, key: 'scene', value: 'Sailboat at dusk'}
  ],
  questions: ['Can you read the captions?']
})
state = kp.decide(state, 'adopt', 2)
state = kp.decide(state, 'reject', 3)
console.log(kp.project(state, 'explore'))
```

Use distinct item IDs across required items and choices. An ID identifies one proposal. A key groups mutually exclusive proposals. Two requirements with the same key are rejected at input. Text is preserved verbatim. Use `start` to validate and normalize imported decisions. The lower-level `integrate` function also accepts integer values for comparison with Lean.

Pass the latest state returned by `start`, `decide`, `request(...).state` or `receive` to `decide`. Use `start` once when restoring saved decisions. Editing the decision arrays directly can leave two choices selected for the same key. Calling `start` on every action discards pending requests and replies.

| Human action | Effect |
| --- | --- |
| `adopt` | Replace a previous choice with the same key. Required keys are protected. |
| `reject` | Record an explicit rejection and remove the choice from the selected list. |
| `clear` | Return one choice to undecided. |
| `input` | Replace the author's words. |
| `seal` | Record a snapshot in `state.sealed` and close pending requests. |
| `reopen` | Start a new revision with the recorded choices. |

Changing a decision or the input advances the revision and clears outstanding requests and replies. Adopting an adopted choice, rejecting a rejected choice or clearing an unselected choice returns the same state, preserving the revision, requests and replies. A sealed state accepts only `reopen`. The demo's undo also advances the revision. An imported list can contain conflicting votes. Rejection takes precedence, and the first eligible choice in the original list wins a tie.

## Pass the smallest useful packet

All recipients get project, revision, goal, original input, requirements and selected choices. Each recipient can receive one extra field.

| Recipient | Field | Type |
| --- | --- | --- |
| `predict` | `vocabulary` | List of terms |
| `explore` | `questions` | List of issues |
| `integrate` | `supplement` | Text |

The host may also attach notes to the state. A note is eligible only if all of these hold.

- Its source is `human` or `verified`. The host assigns this metadata.
- A `work` note matches the exact project **and revision**. A `library` note has no project or revision and was deliberately approved for reuse.
- Its `recipients` include the role and its exact `topic` occurs in the state's `topics`.
- Its text is nonblank and fits the reference budget.

`kp.references(state, role, maxBytes)` returns `hints` and an `audit` of each inclusion or exclusion. The default budget of 384 UTF-8 bytes covers the compact JSON array of hints, including IDs and sources. It applies only to that array. Matching project notes rank ahead of library notes. Within each scope human notes come first, then original order breaks ties. Repeated text is skipped. A note that does not fit is skipped whole. With no eligible note, `project` omits `references`.

When the revision changes, a `work` note approved for the previous revision no longer applies. The audit reports `revision` for the same project with a valid earlier or later version. A version must be a nonnegative safe integer. Notes from another project and project notes with missing or invalid versions receive `scope`. To reuse a note, review its contents for the current revision and update its `version` after approval.

The audit records the first exclusion that applies. The legacy `references` function checks the source before the version. In `packContext` and `selectContext`, a paused note gets `blocked` before the version is checked. These checks retain their existing order.

Store the originating project, version, approval and role when a decision is made. Requiring the author to tag every request would add unnecessary work. Review old personal notes before making them reusable across projects.

## Handle concurrent work

```js
async function ask(role, send) {
  const issued = kp.request(state, role)
  state = issued.state
  const answer = await send(kp.project(state, role))
  state = kp.receive(state, issued.ticket, answer)
}
```

Retain the exact ticket in the host callback and read the **latest** state after the await. A new request supersedes an older one for the same role. Other roles can still finish. A ticket is an in-memory object tied to its issuing draft. A copied or serialized ticket cannot be replayed. Reissue requests after a restart. Never trust a ticket, source label or decision supplied by a model.

A valid reply lives in `state.replies[role]` as a suggestion. Only human actions change the selection. Read `kp.complete(state)` for a draft or `state.sealed` after confirmation. The returned `parts` hold the structured decisions. The plain text adds the goal and original input above them.

## Limits

The host is trusted to keep state private, supply accurate metadata and render model text as text. The rules filter structured IDs. A phrase repeated in the author's words, an eligible note or a paraphrase can still influence a model. Review any generated prose. A distributed host needs its own persistent revision checks, access control and recovery across restarts.

[Formal scope](../formal/README.md) · [Measurements](EXPERIMENTS.md)
