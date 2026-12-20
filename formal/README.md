# Decision merge in Lean 4

[English overview](../README.md) · [日本語の概要](../README.ja.md)

[The model](KamiPrompt.lean) puts required items first. It then keeps only adopted, non-rejected choices, using the first available item per key in the original candidate order. IDs, keys and values are natural numbers in this model.

## Check the correspondence

Run with Node.js 20+ and Lean 4 on the path. Tested with Lean 4.37.1. Set `LEAN` to the path of the executable if necessary.

```sh
node formal/check.mjs
```

[The checker](check.mjs) treats warnings as errors, checks the axiom reports of six theorems and compares 1,536 Lean examples with JavaScript. The examples cover three required lists, two candidate orders, 16 adoption masks and 16 rejection masks. The only permitted axiom dependencies are `propext`, `Classical.choice` and `Quot.sound`.

| Theorem | Statement |
| --- | --- |
| `required_preserved` | The required list remains the exact prefix. |
| `fresh_origin` | Each added item comes from the input list and avoids blocked keys. |
| `keys_once` | Added items have distinct keys. |
| `only_adopted` | Every extra item was adopted, was never simultaneously rejected and uses a non-required key. |
| `rejected_absent` | A rejected ID is absent if no required item has that ID. |
| `projection_safe` | Filtering candidates without removing any eligible adopted candidate preserves the merge. |

The Lean statements apply to arbitrary lists under their stated hypotheses. Equivalence with JavaScript is checked on a finite set. These checks cover the merge only. They make no claims about note relevance, concurrent storage, a language model's interpretation, token optimality or mathematical bounds for prompts.

## 日本語

必須条件を最初に残し、採用済みで却下されていない候補から、同じ項目の最初の一つだけを追加します。モデル上のID・項目・値は自然数です。

リポジトリ直下で上記のコマンドを実行します。Node.js 20以上とLean 4が必要です。Lean 4.37.1で検査しました。`lean` が実行パスにない場合は、環境変数 `LEAN` に実行ファイルを指定します。

6定理について、必須列の保持、追加項目の出所と重複の排除、採用・却下の扱い、有効な採用候補をすべて残したときの統合結果の不変性を検査します。警告をエラーとして扱い、上記3つ以外の公理への依存を認めません。

Leanの定理はそれぞれの仮定を満たす任意のリストが対象です。JavaScriptとの照合は、必須3通り、順序2通り、採用16通り、却下16通りの計1,536件です。参考メモの妥当性、並行する保存処理、自然言語の意味、トークンの最小性、プロンプトに対する数学的下限は対象に含みません。
