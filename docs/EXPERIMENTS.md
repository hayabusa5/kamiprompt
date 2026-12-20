# What reached the model? What came back?

[日本語](EXPERIMENTS.ja.md) · [Overview](../README.md) · [Protocol](PROTOCOL.md)

## A failure you can inspect

In [English case 02](../bench/matched.en.jsonl#L3-L4), the selected subject is a navy lighthouse. Both versions send one note. The first note on the topic is from a different project. It asks for a sailboat at dusk, which the author has already rejected.

| | First topic match | Source and scope checked |
| --- | --- | --- |
| Note | Build around the sailboat at dusk. | Reserve the upper frame for the beam. |
| Reply excerpt | Position the sailboat at dusk to frame the departure moment. | Reserve the upper frame for the beam. |
| Rejected phrase returned | Yes | No |
| Four literal targets retained | No | No |

The second answer says “vertically 9 by 16” where the target was “vertical 9 by 16”. That counts as a miss even if the meaning is close. The [Japanese picture book example](../bench/matched.jsonl#L33-L34) illustrates a different problem. The chestnut disappeared but the requirement to draw no animals was also absent from the reply.

## Run and scoring

Recorded on 2026-12-20 with Apple Foundation Models, `SystemLanguageModel.default`, on arm64 macOS 27.3 (26C62). The [Swift runner](../bench/measure.swift) opens a fresh session for each prompt, uses greedy sampling and caps responses at 216 tokens. It counts the prompt and reply separately with the model's token counter. These are text counts. Private system instructions, cache behavior and service charges are outside this measurement. Elapsed times include cold starts and are diagnostic only. The exact model asset revision was not recorded.

The [Japanese](../bench/cases.json) and [English](../bench/cases.en.json) fixtures describe the same 18 fictional situations with localized wording. They include 12 initial cases and six additional cases. Requests aim for about 100 Japanese characters or 45 English words. The two sets are related and should not be treated as 36 independent tasks.

Each row stores project, goal, original words, two requirements, adopted option, rejected option, unused option, vocabulary, question and supplement. The [prompt builder](../bench/jobs.mjs) rotates format order. The [test](../tests/recordings.test.mjs) reads targets directly from the fixture columns.

- **Fixed** counts literal occurrences of the three required or adopted values, at most one per value per reply. The maximum is 162 per format.
- **Role** counts replies containing the exact phrase for that role.
- **All four** requires both requirements, the adopted option and the role phrase, with neither unwanted phrase. Each comparison is a case-sensitive substring search. Negation can still match. Paraphrases and capitalization can miss.
- **Unwanted** counts replies containing either the rejected phrase or the unused phrase. This check only detects two known strings.
- **No reply** gives zero hits. All attempts remain in the main table. The note comparisons separately report complete pairs.

## 1. How much context does each role need?

Each row is 18 cases × three roles. `full` includes all role fields, choices and synthetic history. `routed` keeps the shared fields and one role field. `shared` omits all role fields, deliberately withholding a requested phrase. `labeled` adds one instruction to the routed text, asking for fixed phrases first and the suggestion second.

| Language | Format | Input tokens | Output tokens | Fixed | Role | All four / 54 | No reply |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Japanese | full | 12,618 | 3,044 | 119 | 51 | 25 | 0 |
| Japanese | routed | 7,392 | 2,571 | 122 | 53 | 29 | 0 |
| Japanese | shared | 6,945 | 2,557 | 137 | 1 | 1 | 0 |
| Japanese | labeled | 8,580 | 2,366 | 126 | 50 | 29 | 0 |
| English | full | 9,882 | 2,024 | 93 | 44 | 10 | 0 |
| English | routed | 6,124 | 1,880 | 107 | 42 | 13 | 1 |
| English | shared | 5,778 | 2,001 | 109 | 4 | 3 | 0 |
| English | labeled | 7,096 | 2,487 | 125 | 46 | 14 | 1 |

The full and routed inputs each contained every target phrase. No format returned an exact unwanted phrase in this run. The routed prompts used 41.4% fewer input tokens in Japanese and 38.0% fewer in English. This depends on how much history is in the baseline.

The extra formatting instruction cost about 16% more input in both languages. In Japanese it gained 13 all-four matches and lost 13 on different prompts. In English it gained six and lost five. On the six additional cases, routed and labeled scored 6 vs 5 in Japanese and 3 vs 3 in English, each out of 18. There is little support here for always adding that sentence.

The host's merge preserved all 162 fixed values per language across the 54 handoffs. This check concerns the structured records. It says nothing about the quality of the model's prose.

[Japanese outputs](../bench/answers.jsonl) · [English outputs](../bench/answers.en.jsonl)

## 2. Can an unrelated note bring a rejected idea back?

The [note builder](../bench/references.mjs) uses the exploration role only. It rotates three same-topic notes. One is applicable, one is a human note from a different project containing the rejected phrase, and one is an unreviewed model note containing the unused phrase. Only the text of the selected notes reaches the model. Each input asks the model to treat them as optional.

The first run compares all three notes with the eligible one. The follow-up keeps one note on each side to control for count. The first match is the eligible note in six of the 18 cases by construction. This simple baseline does not represent a trained retriever. The two sides also differ in wording and relevance. These trials cannot isolate the effect of each rule.

| Language | Notes sent | Input tokens | Usable hint marker / 18 | All four / 18 | No reply | Unwanted in complete pairs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Japanese | All three | 3,215 | 15 | 5 | 0 | 3 / 18 |
| Japanese | First one | 2,868 | 4 | 6 | 0 | 4 / 18 |
| Japanese | Checked one | 2,875 | 15 | 8 | 0 | 0 / 18 |
| English | All three | 2,648 | 11 | 1 | 0 | 4 / 17 |
| English | First one | 2,388 | 4 | 1 | 1 | 4 / 17 |
| English | Checked one | 2,410 | 10 | 2 | 1 | 0 / 17 |

The marker is a short exact phrase from the usable hint. Its presence does not prove correct use. At one note each, the input totals differ by just seven Japanese tokens and 22 English tokens. The checked arm was run separately in each comparison. Its recorded outputs and missing-answer pattern matched, so it is shown once per language. The two runs are not independent evidence.

**Missing attempts.** The initial English run stopped at a model error. The runner was updated to record failures, then the full English set was measured from the beginning with unchanged prompts. The saved runs contain five `LanguageModelError/2` results with an unsafe-content warning. Two occurred in case 05, article, on the integration role. Three occurred in case 13, paper sea, across the note comparisons. English case 13 therefore contributes no complete note pair. The archived input counts still include it. There were 571 responses across 576 attempts in the retained runs.

[Japanese three vs one](../bench/references.jsonl) · [Japanese one vs one](../bench/matched.jsonl) · [English three vs one](../bench/references.en.jsonl) · [English one vs one](../bench/matched.en.jsonl)

## Reproduce the tables

Use Node.js 20+. No dependencies are required. Without a flag the runner only builds prompts and counts UTF-8 bytes. A replay checks row order, IDs and SHA-256 of the rebuilt prompts, then scores the stored outputs. Tokens and elapsed time are read from the recordings. Input hashes check consistency with the prompt builder and cannot authenticate the model or its responses.

```sh
npm test
node bench/run.mjs
node bench/run.mjs --replay
node bench/run.mjs --references --replay
node bench/run.mjs --matched --replay
node bench/run.mjs --en --replay
node bench/run.mjs --en --references --replay
node bench/run.mjs --en --matched --replay
```

To inspect a prompt, run the following from the repository root. Use `false` for Japanese.

```sh
node --input-type=module -e "import {makeJobs} from './bench/jobs.mjs'; console.log(makeJobs(true).find(j=>j.id==='1-explore-routed').prompt)"
```

A fresh measurement requires a compatible Mac, Swift toolchain with the Foundation Models framework and token counter, and an available on-device model. Replace `--replay` with `--measure`. New files go to the ignored `output/` folder. Supply a matching path after `--replay` to inspect a fresh run. The browser data is generated from the archived reference trials with `node bench/recordings.mjs`.

These are single runs on one model. More evidence would require other models, naturally occurring notes, repeated trials and blind review of the actual creative output. The [geometry illustration](../README.md) does not enter the scoring or predict these token counts.
