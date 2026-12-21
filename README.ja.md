# KamiPrompt 1.0.0

[ブラウザで試す](#ブラウザで試す) · [使い方](docs/CONTEXT.ja.md) · [API仕様（英語）](docs/API.md) · [比較結果](docs/V1.ja.md) · [設計と先行研究](docs/DESIGN.ja.md) · [Claude Code](claude-code/README.ja.md) · [Apple の設定](apple/README.ja.md) · [English](README.md)

短い依頼に、本人が決めた条件と担当に必要な参考メモを添えるライブラリです。Node.js 20 以降で動作し、外部パッケージや API キーは不要です。

**1.0でできること**　必須条件を残し、実際に渡すJSON全体をUTF-8バイト数または指定したトークン計数器で測ります。必須部分だけで上限を超えると、送信用の文字列を作らず不足量を返します。複数の論点を拾う検索、同じ項目で競合するメモの保留、記憶の一括更新を追加しました。

**必要な出典が決まっている場合**　`planSources` は各項目を満たす資料の組み合わせを比べ、指定の単位で最小の入力を選びます。`requireSources` で既存の入力と回答の出典を調べることもできます。[使える条件と限界](docs/CONTEXT.ja.md#必要な項目がすべてそろうときだけ答える)

**何が保証されるか**　判定と検索が終わった後の優先順を前提に、必須条件の保持、採用順、上限と再統合の性質をLeanで検証しています。モデルの回答、意味の保存、任意の文章の最短トークン数は保証しません。比較実験では必要な根拠を落とした例や回答が悪化した例も集計します。

**以前の版から使う方へ**　参考メモの選別には `packContext` または `selectContext` を使います。旧版の `project` と `references` は互換用で、追加の許可やメモの却下を検査しません。0.2.1 では、明示却下した文が休止・期限切れ後に別のメモから戻る問題を修正しました。採用済みのメモは確定した選択肢に結び付けてください。[移行の手順](docs/CONTEXT.ja.md#以前の版からの移行)

**Claude Code で試す**　macOS または Linux で `node claude-code/install.cjs --user` を実行し、新しいセッションで `/kamiprompt 見本` と入力します。導入を確認してから、Claude Code が直接読んでもよい資料だけを設定してください。[設定と見本](claude-code/README.ja.md)

## 最初の一回

[公開リポジトリ](https://github.com/hayabusa5/kamiprompt)の「Code」から「Download ZIP」を選び、展開したフォルダで実行します。特定の版を再現する場合は、そのコミットのソースを使ってください。

```sh
node examples/budget.cjs
node examples/sources.cjs
node bin/kamiprompt.cjs --role write --compact --input-bytes 512 < examples/context.json
node examples/search.cjs '開館時間と休館日'
```

1行目で、上限に収まる場合と不足する場合を確認できます。2行目は受付時刻と会場の出典がそろった場合と保留する場合です。3行目は次の AI に渡す短い JSON だけを出力します。4行目は質問だけで資料を検索します。いずれもモデルを呼びません。

## アプリから使う

ソースのルートで `npm pack --ignore-scripts` を実行し、できたファイルをアプリのフォルダに移してインストールします。npm レジストリへの公開は行っていません。

```sh
npm install --offline --no-audit --no-fund --ignore-scripts ./kamiprompt-1.0.0.tgz
```

```js
const {planContext} = require('kamiprompt');
const result = planContext({
  work: 'shop', input: '明日の営業時間を知らせて',
  required: [{id: 'language', key: '文体', value: '日本語で一文'}]
}, 'write', {budget: {unit: 'bytes', limit: 512, reserve: 32}});
if (!result.ok) console.error('不足バイト数', result.usage.shortfall);
else if (result.reason === 'stale') console.error('最新の情報で再試行してください');
else process.stdout.write(result.prompt);
```

- `planContext` は担当別の送信文字列だけを測ります。判定器と併用する場合は `selectPlan` を使います。監査記録はアプリに残します。サービス側の追加指示やツール定義も別途計測してください。
- 0.2.2 の `packContext` と `selectContext` も使えます。こちらの上限は参考メモの配列だけに適用します。
- `searchLimit` は許可範囲の中から依頼文に似たメモを探すためのオプションです。言い換えを取りこぼす場合があります。
- `selectContext` は任意の判定器を追加します。Apple の端末内モデルは対応する Mac で選べます。複数の根拠を許す `mode: 'all'` が既定です。
- `packet` は `work` と `version` を含みます。作品名や個人名を送らないよう `work` には共有してよい識別子を指定してください。`compact` 形式ではこの2項目を省きます。上限を指定した関数では、選んだ形式の文字列が `prompt` に入ります。
- `createMemory` でメモを更新、一時停止、再開、削除できます。`apply` で[複数の更新を一括適用](docs/MEMORY.ja.md)できます。保存先と承認はアプリが管理します。
- 0.1 の API も使えます。従来の記録を新しい選別に使う前に出典・許可を確認してください。メモ本文が必須条件に昇格することはありません。

## ブラウザで試す

ソース一式の `index.html` を開くと、インストールなしで灯台の採否を試せます。1.0の入力上限と出典選択を試すには、次のコマンドで図書室のページを作り、できた HTML ファイルをブラウザで開きます。

```sh
node demo/context/build.mjs > KamiPromptを試す.html
```

質問、担当、予算を変えて、採用された資料と実際に渡す JSON を確認できます。「雨具の貸し出し」を選ぶと、同じ言葉を含む本の案内が紛れ込む例を試せます。画面の最後では、イベントの受付時刻と会場を掲載する資料を切り替え、両方そろう最小の入力を確認できます。入力した内容をページは保存しません。Apple での判定は CLI 側で試せます。

## 検査

ソース一式には、旧版の灯台のデモと説明（index.html、DEMO.ja.md）、記録の再集計、Lean の検査もあります。配布用 tgz はライブラリと使用例、手順、比較の要約に絞っています。

```sh
npm test
npm run check:context
npm run check:v1
npm run check:package
npm run proofs
node demo/context/build.mjs > demo.html
node bench/v1/report.mjs > comparison.html
node bench/report.mjs > results.html
```

ソースのルートで実行します。証明の検査には Lean 4.37.1 を使用しました。証明の対象と前提は formal/Context.ja.md にあります。記録の検査は保存済みの応答を使うため、Apple のモデルは不要です。comparison.html は1.0の実験、results.html は[以前の比較](docs/CONTEXT-100.ja.md)です。再測定の手順はソースの bench/README.ja.md にあります。
