# 実験記録を確かめる

配布用 tgz ではなくソース一式を使います。以下はすべてパッケージのルートで実行します。集計や HTML の生成には Node.js 20 以降があれば十分です。応答の再生成は必要ありません。

```sh
npm run check:context
node bench/report.mjs > results.html
node bench/validation100/paired.mjs
node bench/run.mjs --replay
```

最初のコマンドは記録用ファイルの SHA-256、入力、出力と採点の対応、メモの選別と各集計値を確認します。2つ目はブラウザで開ける単独ファイルを作ります。3つ目は同じ4問を共有する場面ごとの補足分析。4つ目は旧版のデモ用の試験記録の再生です。どれも外部サービスへ通信しません。

## 読む順番

| フォルダ | 調べた内容 | 主な資料 |
|---|---|---|
| context100 | 前の24問で決めた方式と現行版を新しい100問で比較 | protocol.md、answer-protocol.md、exploratory.md、summary.json、rows.jsonl |
| context60 | 30場面で2問ずつ出し、必要な根拠が複数ある場合を確認 | protocol.md、summary.json |
| answers60、order60 | 上の60問の回答、短縮と配置の影響 | 各 protocol.md、summary.json |
| pool100 | 最初の200メモから検索し、元と同じ根拠を回収する割合 | protocol.md、semantic.md、summary.json、semantic-summary.json |
| validation100 | 改良内容を先に固定し、別の25場面100問で再確認 | protocol.md、protocol-lock.json、blind-check.json、summary.json |
| joint | 選別をまとめた場合の追加分析。正順と逆順を別に実測 | protocol.md、summary.json |
| masked | 本文の出典番号を隠した追加の内容点検 | protocol.md、lock.json、ratings.jsonl、summary.json |

- input.jsonl は合成した問題とメモ、gold.jsonl は期待する番号です。回答や判定をする端末内モデルに正解を渡しません。初回と追加、別の問題集を合算した正答率は出しません。
- observed.jsonl は選別の実測、answers.jsonl は回答、input-counts.jsonl は本文のハッシュとトークン数、ratings.jsonl は方式名を伏せた回答文への評価です。初回の追加分析には extra- が付きます。回答は同一設問内の同文をまとめ、根拠の番号は別に採点します。
- 判定のやり直しや更新による数値のすり替えを避けるため、問題と方式の固定用ファイルと、実測後の照合表 recordings-context.json を分けています。照合表だけで過去の取得日時や機器、採点の正しさを証明することはできません。
- 場面ごとの検査では正解数が何問増えたかで正負を判断し、同点を除いた両側の正確符号検定を補足します。同じ問題で複数方式を見た事後の記述で、母集団の性能を保証しません。

## 0.2.1 での再検査

初回の `context100/ratings-v020.jsonl` は当時の判定をそのまま保存したものです。主集計の `ratings.jsonl` は、採点の2者が一致したのに最終判定だけが異なったA04の1行を訂正しました。設問IDと元の回答文から計算したキーで関連付け、同じ3方式だけの変化を検査します。試験の固定後に作った照合表は更新しています。入力原文、モデルの回答、採点者の投票、試験前の固定ファイルは変更していません。

初回100問、別60問、確認100問は、実測時の [0.1 の統合処理](baseline/kamiprompt.js)（ab7465b）、[0.2.0 の選別処理](baseline/context.js)、[文字検索](baseline/search.js) を使って再生します。`baseline` は合成した試験データの再現専用です。旧版には修正前の動作が残っています。アプリでは現行の `src` を使ってください。配布用 tgz に実験コードは入りません。

`npm run check:context` と結果ページの作成は、まず旧版の3ファイルを `validation100/protocol-lock.json`、再生用コードを `validation100/replay-lock.json` と照合します。計画ファイルを変更した試験では `original` に当時の計画をテキストで保存し、試験ごとの固定値と照合します。判定・回答に渡す入力も当時の固定値と一致する必要があります。過去の観測が残っている試験で `--freeze` による更新はしないでください。

現行版の検査は別に `npm test` で行います。`tests/replay.test.mjs` では同じ260問に対して記録済みの個別判定を再利用し、現行版と実測版の選別結果を比較します。不一致が出た場合は変更の意図を確認し、新旧の結果を区別してください。これは現在のモデルで回答を生成し直す試験ではありません。

0.2.2 では同じ作品の版違いを示す監査理由が `scope` から `revision` に変わりました。260問のうち該当するメモは初回の4件と確認試験の32件です。試験では問題に記録した版違いの印からこの36件を特定し、理由だけを読み替えます。採否、依頼本文、ほかの監査内容、個別判定の順序は実測版との一致を検査します。

一括判定の `changed` は両方向が有効な `comparable` 件のうち採否が変わった設問です。`orderFailures` は正順のみ、逆順のみ、両方の失敗に分けます。`outputChanged` は失敗による見送りを含む出力差です。

`node bench/masked/plan.mjs` は方式とメモ番号を隠した37件を出力します。`node bench/masked/score.mjs` は該当する60回答の内容評価だけを置き換えた補足集計を表示します。主集計に含めません。機械検査は元の回答の根拠番号と、前後空白を除いた「情報不足」を使います。採点表示は今回の回答に現れた引用形式を対象に処理し、任意の文章から識別情報を消せる保証はありません。

## Mac で任意の再計測を行う

試験時は日本語が使える Apple の端末内モデル、macOS 27.3、Swift 6.4.4 を使用しました。SDK と利用可能なモデルが必要です。電力、時間、OS の違いに注意してください。以下は保存済みの記録に手を加えず、新しい出力を build/ に置く例です。

```sh
mkdir -p build
xcrun swiftc apple/VerifyMemo.swift -o build/verify-memo
xcrun swiftc bench/context100/Respond.swift -o build/answer-one
xcrun swiftc bench/answers60/Respond.swift -o build/answer-many
node bench/context100/plan.mjs | build/verify-memo > build/initial.jsonl
node bench/device-check.mjs "$PWD/build/verify-memo" > build/runtime.jsonl
node bench/context60/fixture.mjs | build/verify-memo > build/pairs.jsonl
node bench/pool100/plan.mjs | build/verify-memo > build/pool.jsonl
node bench/validation100/plan.mjs | build/verify-memo > build/validation.jsonl
```

上の方法では各行を別のセッションで実行します。device-check では配布用の判定器を毎回別プロセスで起動します。次のコマンドの入力は**保存した選択結果**で固定してあり、直前に取り直した判定は使用しません。

```sh
node bench/context100/stages.mjs --respond | build/answer-one --respond > build/answers-initial.jsonl
node bench/context100/explore.mjs --respond | build/answer-one --respond > build/answers-extra.jsonl
node bench/answers60/plan.mjs | build/answer-many --respond > build/answers-pairs.jsonl
node bench/order60/plan.mjs | build/answer-many --respond > build/answers-order.jsonl
node bench/validation100/plan.mjs --answers | build/answer-many --respond > build/answers-validation.jsonl
```

本文だけのトークン数を測る場合はパイプの右側の引数を `--count` に変え、出力先を変えます。再生成した文には別途採点が必要です。元の根拠と回答を対応付けたまま、途中の記録だけを新しい結果に差し替えないでください。

日本語の埋め込みが端末にある場合、検索だけを比較できます。最後の2行はメモを一括提示する探索で、個別に判定する標準の処理とは分けています。

```sh
xcrun swiftc bench/pool100/Embed.swift -o build/embed
node bench/pool100/semantic.mjs --input | build/embed > build/embedding.json
xcrun swiftc bench/joint/Choose.swift -o build/choose
node bench/joint/plan.mjs | build/choose > build/combined.jsonl
```
