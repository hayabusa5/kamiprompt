# KamiPrompt

**[日本語で読む](README.ja.md)** · [Run the comparison](docs/EXPERIMENTS.md) · [Connect a model](docs/PROTOCOL.md) · [Lean checks](formal/README.md)

**You chose the lighthouse. Why did the sailboat come back?**

In a recorded trial with a fictional brief, the author picked a navy lighthouse and rejected a sailboat. A note from another project still told the model to feature the boat. The reply brought it back.

KamiPrompt keeps a creative brief in the author's hands. It records required details and decisions, sends each AI role a different view, and keeps late suggestions out of the confirmed brief. The demo lets you inspect the exact text on both sides of a handoff.

![KamiPrompt showing a dawn illustration, selectable lighthouse colors and the resulting creative brief](docs/preview.png)

## Try it offline

Download the repository, extract it and open **`index.html`** in a modern browser. Keep the folders next to it. No build, server, account or API key is required.

1. Choose **Vermilion lighthouse**, reject the navy option with **×**, then change the light. Watch the picture and the brief update together.
2. Click **Confirm brief** and **Simulate a late reply**. Check what stayed fixed. Use **Edit again** to make another decision.
3. Open **Handoffs**. Switch between roles, inspect both JSON packets, then expand **Compare 18 recorded cases**. In case 02, compare the two notes and the two real model replies.
4. Choose **日本語** for the Japanese trials, or try **Your own idea** to supply two alternatives.

The pictures and choices are local examples. The browser makes no model calls or uploads. Your edits stay in memory until reload. Copy writes the brief to your clipboard. Changing the interface language preserves a brief you have already edited.

## What changed in the measurements?

We ran paired prompts on one Apple on-device model with 18 fictional briefs in each language. Each brief went to three roles. The prompts included instructions and a compact JSON packet.

| Language | Input tokens with history → per role | Change | Replies matching all four targets, out of 54 |
| --- | ---: | ---: | ---: |
| Japanese | 12,618 → 7,392 | −41.4% | 25 → 29 |
| English | 9,882 → 6,124 | −38.0% | 10 → 13 |

The four targets were two requirements, the chosen option and the role's own phrase. A reply also had to omit two unwanted phrases. Matching is case-sensitive. Even the shorter prompts often lost a phrase. **The host assembles the confirmed text directly from recorded decisions.**

In a separate stress test, both sides sent **one** note. Taking the first topic match brought back an unwanted phrase in 4/18 Japanese and 4/17 English pairs. Checking the note's source and scope gave 0/18 and 0/17. The test deliberately included distracting notes. One English pair had no answers. Across all six runs, the archive includes five unanswered attempts out of 576.

[Read the full results, controls and limitations](docs/EXPERIMENTS.md). This small test measures exact phrases and input size. It cannot establish creative quality, real-world failure rates or the same effect on another model.

## Run it yourself

Node.js 20 or later is enough to test the code and replay the recordings. No package installation is needed.

```sh
node examples/handoff.cjs
npm test
node bench/run.mjs --en --replay
node bench/run.mjs --en --matched --replay
```

Omit `--en` to replay Japanese. Use `--references` in place of `--matched` to compare three topic matches against one checked note. Only `--measure` requests new model output. [See requirements and all commands](docs/EXPERIMENTS.md).

## What comes from arithmetic tensor geometry?

[OpenAI's Arithmetic tensor geometry](https://github.com/openai/math/tree/main/preprints/Arithmetic-tensor-geometry-December-11-2026) motivated a question. **Which recipients actually need to share each piece of information?** KamiPrompt uses explicit field rules to answer it. In **Geometry**, a separate interactive example computes the shared-index cost for up to three sites. For an index with eight possible values at the three corners of a unit equilateral triangle, the geometric contribution is half the convex hull perimeter times the binary logarithm of eight, or **1.5 × 3 = 4.5**. Sending that index to just two corners gives **1 × 3 = 3**.

The paper proves a lower bound in its tensor setting. The token counts above came from the model's tokenizer. No bound on language model prompts is claimed.

Role-specific context selection has precedents such as [RCR-Router](https://arxiv.org/abs/2508.04903). [manuscriptAI](https://github.com/dzyla/manuscriptAI) lets authors accept or reject AI edits. [Tensor-RAG](https://github.com/AlexTDO/Tensor-RAG/blob/main/tensor-rag-v0.3-parallel.py#L103-L142) considers provenance and can abstain. KamiPrompt uses simpler, explicit eligibility rules. Its contribution is a small, inspectable combination of creative choices, role-specific handoffs, revision checks and recorded failures.

[Protocol and trust boundaries](docs/PROTOCOL.md) · [Source](src/kamiprompt.js) · [What the six Lean theorems cover](formal/README.md)
