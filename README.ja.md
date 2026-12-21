# KamiPrompt 0.2.2

[使い方と入力項目](docs/CONTEXT.ja.md) · [端末内の判定を使う](apple/README.ja.md) · [比較結果](docs/CONTEXT-100.ja.md) · [English](README.md)

短い依頼に、本人が決めた条件と担当に必要な参考メモを添えるライブラリです。Node.js 20 以降で動作し、外部パッケージや API キーは不要です。

**0.2.2 の変更**　採用・却下・解除を繰り返しても判断が変わらなければ、版、待機中の依頼、受け取った返答を保ちます。`references`、`packContext`、`selectContext` の監査で、同じ作品の有効な版番号が異なる場合の理由が `scope` から `revision` に変わりました。以前の `scope` を集計するコードでは両方を確認してください。正しい形式のメモの採否は変わりません。

メモは1件ずつオブジェクトで渡してください。`createMemory` での読み込み、`put` での保存、メモの選別（旧 `references` と `project` を含む）では、`null`、数値や文字列などの値、配列は `TypeError` になります。配列にIDを付けても使えません。TypeScript の `ReferenceAudit.reason` は `string` から `AuditReason` 型に変わりました。独自の文字列を代入している場合は定義済みの理由を使ってください。

**以前の版から使う方へ**　参考メモの選別には `packContext` または `selectContext` を使います。旧版の `project` と `references` は互換用で、追加の許可やメモの却下を検査しません。0.2.1 では、明示却下した文が休止・期限切れ後に別のメモから戻る問題を修正しました。採用済みのメモは確定した選択肢に結び付けてください。[移行の手順](docs/CONTEXT.ja.md#以前の版からの移行)

## 最初の一回

ソースを展開したフォルダで実行します。

```sh
node examples/context.cjs
node bin/kamiprompt.cjs --role write < examples/context.json
node examples/search.cjs '開館時間と休館日'
```

1行目で、どの参考メモを採用したかを確認できます。2行目では次の AI に渡す通常形式の JSON だけを出力します。重複項目を省くなら `--compact` を付けます。3行目は質問だけで資料を検索します。いずれもモデルを呼びません。

## アプリから使う

ソースのルートで `npm pack --ignore-scripts` を実行し、できたファイルをアプリのフォルダに移してインストールします。npm レジストリへの公開は行っていません。

```sh
npm install --offline --no-audit --no-fund --ignore-scripts ./kamiprompt-0.2.2.tgz
```

```js
const {packContext} = require('kamiprompt');
const result = packContext({
  work: 'shop', input: '明日の営業時間を知らせて',
  required: [{id: 'language', key: '文体', value: '日本語で一文'}]
}, 'write');
console.log(JSON.stringify(result.packet));
```

- `packContext` は担当、版、許可、採否、話題と予算から指示を作ります。通常は `packet`、短縮したいときは `prompt` を選べます。確定事項は参考メモの上限に含めません。
- `searchLimit` は許可範囲の中から依頼文に似たメモを探すためのオプションです。言い換えを取りこぼす場合があります。
- `selectContext` は任意の判定器を追加します。Apple の端末内モデルは対応する Mac で選べます。複数の根拠を許す `mode: 'all'` が既定です。
- `packet` は `work` と `version` を含みます。作品名や個人名を送らないよう `work` には共有してよい識別子を指定してください。`prompt` ではこの2項目を省きます。
- `createMemory` でメモを更新、一時停止、再開、削除できます。保存先と承認はアプリが管理します。
- 0.1 の API も使えます。従来の記録を新しい選別に使う前に出典・許可を確認してください。メモ本文が必須条件に昇格することはありません。

## ブラウザで試す

ソース一式から、図書室のメモを使う体験用ページを作れます。完成した HTML ファイルをブラウザで開きます。

```sh
node demo/context/build.mjs > KamiPromptを試す.html
```

質問、担当、予算を変えて、採用された資料と実際に渡す JSON を確認できます。「雨具の貸し出し」を選ぶと、同じ言葉を含む本の案内が紛れ込む例を試せます。画面に入力した内容をアプリは保存しません。Apple での判定は CLI 側で試せます。

## 検査

ソース一式には、旧版の灯台のデモと説明（index.html、DEMO.ja.md）、記録の再集計、Lean の検査もあります。配布用 tgz はライブラリと使用例、手順、比較の要約に絞っています。

```sh
npm test
npm run check:context
npm run proofs
node bench/report.mjs > results.html
```

最後の4コマンドはソースのルートで実行します。証明の検査には Lean 4.37.1 を使用しました。証明の対象と前提は formal/Context.ja.md にあります。記録の検査は保存済みの応答を使うため、Apple のモデルは不要です。再測定の手順はソースの bench/README.ja.md にあります。
