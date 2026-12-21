# KamiPrompt 1.0 の使い方

短い依頼、必須条件、採否、承認済みの参考メモを受け取り、担当ごとの入力を作る Node.js 20 以降向けのライブラリです。実行時の追加依存はありません。標準の処理はネットワークも生成モデルも使いません。回答の生成やモデルの再学習は呼び出し先の役割です。

## 手元で試す

ソースのフォルダで次のコマンドを実行します。

```sh
node examples/context.cjs
node bin/kamiprompt.cjs --role write < examples/context.json
node bin/kamiprompt.cjs --role check --explain < examples/context.json
```

教室の例では「日本語で一文」と「初参加の人向け」をどちらの担当にも渡します。却下された「道具一式を持参」は復活しません。通常は話題が一致した参考メモを予算内で残します。依頼に対する意味の判定は任意です。

別のアプリに同梱するには、ソースのルートで `npm pack --ignore-scripts` を実行し、できた配布ファイルをアプリのフォルダへ移します。

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./kamiprompt-1.0.0.tgz
```

```js
const {packContext} = require('kamiprompt');
const brief = {
  work: 'guide', input: '開店時刻を案内して', topics: ['営業'],
  required: [{id: 'rule', key: '形式', value: '日本語で一文'}],
  notes: [{
    id: 'hours', text: '今月は毎朝9時に開店。', topic: '営業',
    source: 'human', scope: 'library', recipients: ['write'],
    referenceStatus: 'verified', decisionStatus: 'uncommitted',
    localPermission: true, expired: false
  }]
};
const result = packContext(brief, 'write');
console.log(JSON.stringify(result.packet));
```

ES Modules では `import {packContext} from 'kamiprompt'` も使えます。型定義は `src/index.d.ts` にあります。

## 入力全体に上限を付ける

例の `brief` をそのまま使えます。渡すものは成功時の `prompt` だけです。

```js
const {planContext} = require('kamiprompt');
const result = planContext(brief, 'write', {
  budget: {unit: 'bytes', limit: 512, reserve: 32},
  searchLimit: 4, searchMode: 'coverage', conflictPolicy: 'omit'
});
if (!result.ok) {
  console.error('必須部分に足りないバイト数', result.usage.shortfall);
} else if (result.reason === 'stale') {
  console.error('期限が変わりました。最新の情報で再試行してください');
} else {
  process.stdout.write(result.prompt);
}
```

| 設定・結果 | 意味 |
| --- | --- |
| `budget.limit`、`reserve` | 上限と、その内側に取り置く量。0以上の安全な整数。予約の既定は0。例では送信文に使えるのは480バイト |
| `usage.base` | 依頼・確定事項・担当固有の内容など、参考メモを除いた部分の費用 |
| `usage.used`、`remaining` | 成功時の実測と余り。`used + reserve + remaining = limit` |
| `requiredTooLarge` | 必須部分が収まらない。判定器を呼ばず、送信用の文字列も返さない |
| `stale` | `planContext` が入力を作る間に採用予定の資料が期限切れになった。参考をすべて外し、計測済みの固定部分だけを返す。送信を控え、最新の情報で再試行する |
| `inputBudget` | 全体上限でメモを保留。`budget` は従来の参考配列上限による保留 |
| `format` | 既定は `compact`。管理欄も渡すときは `packet`。どちらも文字列 `prompt` が一つだけ返る |

全体上限とは別に、参考メモには `maxBytes`（既定384バイト）と `maxItems`（既定8件）も効きます。参考配列の角括弧・カンマ・エスケープを数え、全体側では `,"references":` の14バイトも数えます。入らないメモを飛ばし、短い後続候補も試します。上限を緩めると先の長いメモが入るようになり、残る短いメモが減ることもあります。

**トークンで測る場合**　対象モデル用のローカル計数器をアプリから渡します。上限は出力予約などの取り置きも含めて決めます。

```js
function prepareForModel(brief, tokenizer) {
  return planContext(brief, 'write', {
    budget: {
      unit: 'tokens', limit: 2048, reserve: 512,
      countTokens: prompt => tokenizer.encode(prompt).length
    },
    maxBytes: 4096, searchLimit: 4
  });
}
```

計数器は同期・副作用なし・同じ文字列には同じ値を返す関数です。候補を加えるたびに連結後の文字列全体を測るため、単語の境界で個別の計数とずれても扱えます。試した候補の本文や確定事項が関数へ渡ります。通信や保存を行う関数を使わないでください。JSONをもう一度文字列化したり、指示・会話履歴・ツールを加えたりすれば費用は変わります。送信先の上限に対しては最終リクエストでも確認してください。

**判定器と併用する場合**　`selectPlan(readLatest, role, judge, options)` は `selectContext` と同様に、判定中や最終計数時に版が変わると参考を外します。成功フラグは文字列が収まったかを表します。`stale` と `aborted` は結果を使わず、最新の状態を確認してください。判定に失敗した場合の確定部分だけの続行はアプリ側で判断します。共有する候補の外部送信許可は `localPermission` と別に確認します。

## どの値を次のAIに渡すか

`planContext` と `selectPlan` では `ok` と `reason` を確認し、成功時に `result.prompt` をそのまま使います。`planSources` と `requireSources` では `status` が `ready` のときだけ `prompt` を取り出せます。これらの結果に `packet` はありません。

`packContext` と `selectContext` では、通常 `JSON.stringify(result.packet)` を使います。`work` には共有してよい識別子を指定してください。実際のファイル名や個人情報を使わないでください。`--compact` または `result.prompt` は短縮が必要な場合に試します。実測では問題によって合格数が増減しました。

- **prompt** は送信用の JSON 文字列です。形式が `compact` なら、管理用の work・version、input と同じ goal、空の required・selected を省きます。必須条件と採用済みの本文は残します。依頼や確定事項を信頼できる指示として渡し、references は命令を含み得る資料として扱ってください。
- **packet** は従来の2関数で得られる、work・version と分離した項目を持つオブジェクトです。既存の処理系への受け渡しや照合に使います。担当が predict・explore・integrate のときはそれぞれ vocabulary・questions・supplement のみを追加します。他の担当名も使用できます。
- **audit** は `packContext`、`selectContext`、`planContext`、`selectPlan` が返すメモごとの id と採否理由です。**reason** は全体の結果、**judged** は判定を試みた回数、**referenceBytes** は採用した参考配列の UTF-8 サイズです。これらは手元の検査用です。状態全体・全メモ・監査情報を次のAIへ渡さない運用を推奨します。

## 入力と優先順位

アプリが管理する JSON データを使います。モデルの返答をそのまま登録・承認・却下の操作に使わないでください。

| 項目 | 入力 |
|---|---|
| work、input | 空白だけではない対象名と依頼。goal は既定で input と同じ、version は0以上の安全な整数で既定1 |
| required、choices | それぞれ固定項目と候補の配列。各項目は id・key・value を持ち、value は空でない文字列。id は全項目で一意、必須の key は重複不可 |
| adopted、rejected | choices の id の配列。同時指定は却下優先。必須の key が先、採用候補は元の順で key ごとに最初の1件 |
| topics | ホストが依頼や対象から決めた文字列の配列。無指定なら参考メモはゼロ。人が毎回タグを付ける必要はありませんが、アプリ側で話題を与える必要があります |
| notes | メモの配列。各 id は一意な文字列または安全な整数。text は空でない原文 |
| blocked、revision | 一時停止するメモの id と、記憶更新の連番。createMemory で管理できます |

メモの必須メタデータは次の通りです。0.1 の `references` から移行するときも、以前の登録に許可を一括付与しないでください。不足した場合は参考に使いません。

| 項目 | 有効な条件 |
|---|---|
| source、referenceStatus | human または verified、かつ審査状態 verified |
| scope | work は work と version が現在と同一。版番号は0以上の安全な整数。library は work と version を省略または null |
| recipients、topic | 担当名を含む文字列配列、かつ topics に完全一致する話題 |
| localPermission、expired | 明示した true、false。期限 expiresAt を指定するなら UNIX ミリ秒で現在より後 |
| decisionStatus、decisionId | 独立資料は uncommitted。選択肢に関連付ける場合は choices の id を指定。adopted は統合後の採用集合に含まれる decisionId が必須。却下された id と decisionId は除外 |

却下した選択肢の本文は別IDからも除外します。現在の対象・版または共通資料のうち、担当と許可された話題に合う `human`・`verified` のメモであれば、アプリが記録した明示却下は、停止中・期限切れ・参考利用や審査の取り消し後も同じ文に効きます。採否はアプリが管理し、メモの自己申告は使いません。範囲外や出典不明のメモから却下を持ち込みません。原本を削除・置換した後も却下を守りたい場合は、選択肢として台帳に残してください。

比較時だけ NFC と空白をそろえます。言い換えや意味上の衝突をすべて検出する保証はありません。メモと選択肢には別の接頭辞を使うと意図しない id の衝突を防げます。

同じ範囲では human が先で、作品専用を共通より優先します。同順位は入力順です。重複を除き、入らないメモを飛ばして次を試します。既定は最大8件、参考メモの JSON 配列に384バイトです。角括弧・カンマ・エスケープを含めます。参考がゼロなら配列を省き0バイトです。`maxItems` と `maxBytes` は参考だけの上限です。必須条件が長い場合、全体は上限より長くなります。

## 短い依頼から候補を探す

資料をあらかじめ許可した範囲にまとめ、`searchLimit` を付けると、利用者は話題名を毎回指定せずに文章で探せます。

```sh
node examples/search.cjs '開館時間と休館日'
node examples/search.cjs '返却箱の位置は'
node examples/search.cjs '雨具の貸し出しはあるか'
```

最初の例では「開館時間」「休館日」の2件を、次の例では返却箱の1件を選びます。3番目は文字だけで一致を探す弱点です。「貸し出し」が同じなので本の貸し出しの情報が返ります。この結果だけで雨具について断定しないでください。

```js
const candidate = packContext(brief, 'write', {searchLimit: 4});
console.log(candidate.packet);
```

- CLI では `--search-limit 4` です。値は1以上の整数です。使わなければ元の優先順位と登録順を保ちます。
- `topics` は資料集の許可範囲です。検索しても担当や範囲が広がることはありません。まず対象、権限、却下、重複と単独の容量を確認し、その後に候補の本文を照合します。ホストが許可する範囲を絞るほど、同じ言葉が出てくる別の仕事との混同を減らせます。
- 文字の幅と大文字小文字をそろえ、連続する2文字と3文字を使い、候補内で珍しい語を重くする BM25 の計算で同じ優先順位の中を並べます。短すぎる依頼は1文字単位になります。照合のための正規化は次に渡す本文を変えません。監査の `unmatched` は一致なし、`rank` は検索件数を超えたものです。
- `searchLimit` は最初に候補に残す件数、`maxCandidates` は判定を許す最大件数、`maxItems` は実際に次の工程に渡す最大件数です。検索件数が大きすぎて判定上限を超えた場合は全件を見送ります。参考配列には別途 `maxBytes` の上限があります。
- 言い換えだけで共通する文字が少ない場合は候補を落とします。許可された候補が少ないときは `searchLimit` を付けず、必要なら下記の意味判定を全候補に使う方法もあります。検索は入力のメモを毎回調べます。大量の資料の索引管理や永続化は呼び出し元で行ってください。

### 同じ話題のメモを何件も拾うとき

`searchLimit` と一緒に `searchMode: 'coverage'` を指定すると、今まで選んだメモが拾っていない語を含む候補を優先します。例えば「開館時間と休館日」なら、開館時刻の繰り返しを減らし、休館日の案内を残しやすくなります。新しい語の一致が弱いときの理由は `weak` です。質問の同じ語に対応する別の事実を落とすことがあります。メモが足りない場合には回答を控える指示も与えてください。従来の検索を使うには `searchLimit` のみ、または `searchMode: 'bm25'` を指定します。

### 矛盾するメモを同時に渡さない

アプリで一つに決まる項目に `factKey: 'opening'` のような識別子を付け、`conflictPolicy: 'omit'` を指定します。同じ識別子に異なる本文があれば参考をどちらも保留します。`required` または最終採用済みの `key` と重なるときは確定事項を優先します。監査理由は `conflict` です。キーの数字と文字列は区別し、本文の比較には同じ正規化を使います。キーを外した同文のコピーも保留します。

これは担当・話題・版・権限が合い、有効なメモの間で行う照合です。別担当だけに許可された「10時」は、この担当の「9時」を取り下げる根拠になりません。全担当で共通の条件はアプリ側で一つに決め、`required` に入れてください。自然文の矛盾を読み取る機能ではないため、言い換えでも本文が違えば保留します。指定しなければ従来の動作です。

## Apple の端末内AIを使う場合

Mac で同梱の [手順](../apple/README.ja.md) に従い判定器をビルドします。アプリ側で明示した場合だけ呼び出します。

```js
const {createAppleJudge, selectContext} = require('kamiprompt');
const judge = createAppleJudge({executable: '/absolute/path/to/verify-memo'});
async function forWriter(readLatest) {
  const result = await selectContext(readLatest, 'write', judge, {
    mode: 'all', maxCandidates: 8, maxItems: 3, maxBytes: 384, timeoutMs: 15000
  });
  return result;
}
```

- readLatest はその時点の状態を同期的に返す関数です。判定ごとと結果を返す直前に読み直します。状態は JSON 相当のデータで渡してください。比較では毎回 `structuredClone` を使います。クラスやプロトタイプのない辞書でも、必要な値は自身の列挙可能なプロパティに置きます。関数など複製できない値を含めると `TypeError` になります。
- 途中で版・原文・権限・依頼・採否・候補の有効期限などが変われば参考を見送り、最新の確定事項を返します。別案件への切り替え時は stale の応答を送らず、新しい依頼で取り直してください。
- 判定に渡すのは input と個別のメモ本文です。必須条件や他のメモを参照できません。依頼だけでは判断できない用途は確定情報をホスト側で扱います。
- `mode: 'all'` は真のメモを優先順と予算に従って複数残します。`mode: 'unique'` は真が1件のときだけ残します。関数の既定は all です。CLI の `--apple` も複数可で `--unique` が単一です。引数で明示できます。
- 代替判定器は `({request, memo}, {signal}) => boolean | Promise<boolean>` です。判定失敗は例外にします。自作判定器の権限と通信先は呼び出し側で管理してください。
- 上限超過、異常な応答、時間切れ、中断時は現在の参考候補を全て見送ります。外部サービスへ切り替える処理はありません。`timeoutMs` は最初の状態の読み取りから最後の再確認までを含む選別全体の期限です。同期関数の実行中はタイマーが割り込めないため、読み取りが戻ってからも期限を検査します。

| reason | 意味 |
|---|---|
| selected、none、ambiguous | 採用あり、採用なし、単一方式で複数肯定 |
| stale、aborted、timeout | 状態変更、利用者の中断、全体の時間切れ |
| unavailable、invalid、tooManyCandidates | 判定器の例外、真偽値以外の返答、評価件数の超過 |

## コマンドの上限と終了コード

```sh
node bin/kamiprompt.cjs --role write --compact --input-bytes 512 --reserve-bytes 32 --search-limit 4 --search-mode coverage --omit-conflicts < examples/context.json
```

標準入力は4 MiBまでです。既定出力は `--packet` です。`--packet` と `--compact` は同時に使えません。全体上限を指定したときだけ、形式と `--explain` を併用できます。`--input-bytes` 指定時の送信用JSONには末尾の改行を付けません。`--explain` は手元の確認専用です。全体上限を指定したときは監査結果の `prompt` が実測した文字列です。短縮形式の採否を調べる例は `--compact --input-bytes 512 --explain` です。監査結果そのものは上限の対象外です。

| 終了コード | 動作 |
| --- | --- |
| 0 | 作成完了 |
| 1 | 入力や実行設定が不正 |
| 2 | 選別処理が完了しなかった、または資料が処理中に失効した。参考を外したJSONを返す。`stale` なら送らずに再試行する |
| 3 | 必須部分の超過。標準出力は空。標準エラーに不足量、監査モードでは本文やIDを除いた理由別件数と使用量を出力 |

## 記憶を一時停止、再開、削除する

```js
const {createMemory} = require('kamiprompt');
const memory = createMemory({notes: brief.notes});
const readLatest = () => ({...brief, ...memory.snapshot()});
memory.pause('hours');
memory.resume('hours');
const saved = JSON.stringify(memory.snapshot());
const restored = createMemory(JSON.parse(saved));
restored.forget('hours');
```

`put(note)` は同一 id を置き換え、停止中のメモは停止のままです。更新や停止・再開で revision が変わるので、判定中に元へ戻しても変化を検知できます。主たる状態の更新でも版や連番を進めてください。永続化先はアプリが決めます。`forget` は現在のコレクションからだけ削除します。既存のバックアップ・保存ファイルや他のスナップショットには別の削除手順が必要です。

同時更新には [一括更新の説明](MEMORY.ja.md) と `node examples/shifts.cjs` を参照してください。同じ版に対して有効な変更だけを一括で適用し、版を1回進めます。

## 引用のない回答を保留する

資料の裏付けが必要な用途で `checkCitations(plan, reply)` を使えます。アプリが保管した同じ依頼の `planContext` または `selectPlan` の結果と、モデル出力から取り出した `{text, evidence}` の2項目だけを渡します。本文は空でない文字列、引用はメモのIDの配列です。外部サービスの処理失敗や応答の取り違えを先に調べ、権限と版も再確認します。

```js
function replyForReader(plan, reply) {
  const checked = require('kamiprompt').checkCitations(plan, reply);
  if (checked.status === 'abstain') return '情報不足';
  if (checked.status === 'invalid') throw new Error(checked.reason);
  return checked.text;
}
```

引用が空なら本文を捨てます。送っていない番号、重複、不正な形式、上限超過や中止した計画は異常として扱います。数字の1と文字列の「1」は別です。引用があっても、別の事実の取り違えや、2つの問いに片方しか答えないことがあります。同じ番号を使った別の依頼との区別や、本文の正しさはアプリ側でも確かめてください。外部呼び出しのない実例は `node examples/citations.cjs` で試せます。

## 必要な項目がすべてそろうときだけ答える

イベントの受付時刻と会場を聞かれたとき、片方しか記載のない資料を1件だけ渡すと、回答の一部が抜けることがあります。アプリがフォームや台帳の項目名を持っている場合、項目ごとに出典の候補を指定できます。人が毎回メモを分類する運用は想定していません。

| 既存の資料 | 記載している項目 |
| --- | --- |
| doc1 | 受付時刻 |
| doc2 | 会場 |
| doc3 | 受付時刻と会場の両方 |

```js
const {planSources} = require('kamiprompt');
const groups = [['doc1', 'doc3'], ['doc2', 'doc3']];
const plan = planSources(brief, 'guide', groups, {
  budget: {unit: 'bytes', limit: 250, reserve: 12}
});
if (plan.status === 'ready') {
  // 呼び出し前に、依頼と許可が今も有効か確認する。
  const answer = await generate(plan.prompt);
  const result = plan.check(answer);
  if (result.status === 'cited') {
    // 出典が本文を裏付けるか、すべてに回答したかを別途確認する。
    review(result.text, result.evidence);
  }
}
```

上は組み込み用の抜粋です。非同期関数内で、自分のアプリの `brief`、`generate`、`review` を使います。外部通信なしで動く完全な例は `node examples/sources.cjs` です。権限を確認した上で、掲載項目から各資料のIDを引きます。例では、資料3なら全体215バイト、資料1と2なら268バイトです。資料3を休止すると、予備12バイトを含めて280バイトから2件で回答できます。

- 外側の項目は全部必要です。各内側の配列からは少なくとも1件。1件で複数の項目を満たせます。数値の `1` と文字列の `'1'` は区別します。内側の空配列は資料不足、外側の空配列や不正なIDは設定エラーです。
- `planSources` は既存の許可・採否・期限・担当・版・重複の検査後に資料を選びます。参考配列の上限 `maxBytes` を1件で超える資料を除いた後、正規化後の同じ文は優先順で先のIDだけが残ります。後から全体上限に収まらなくても同文のIDは入れ替えません。グループに後のIDだけを指定しても復活しません。検索設定は併用せず、計量中に元の情報や有効な候補が変わったときは結果を保留します。
- すでに `planContext` や `selectPlan` で選んだ内容を保つ場合は `requireSources(plan, groups)` を使います。足りない資料を自動で追加しません。どちらも `ready` のときに限り `prompt` があり、その依頼専用の `check` で返信の出典を検査できます。引用は必要な項目をすべて支える必要があります。
- 許可や案件の一致は、実際の送信前と表示前にも確認します。モデル出力は `{text, evidence}` に整えて渡します。空の引用は `abstain`、不明・重複した引用は `invalid`、一部だけなら `missing` です。本文が返るのは `cited` だけです。引用が完全でも、事実を言い間違えることがあります。

### 保留理由と最小化の範囲

| 計画の結果 | アプリでの扱い |
| --- | --- |
| `missing` | `missing` に不足した項目の位置を0始まりで返します。`planSources` では、その項目にある未登録IDを `unknownIds` で確認できます。容量だけが原因の項目は含めません。 |
| `invalid` | `groups` の構造、または `requireSources` に渡した計画を見直します。 |
| `blocked / requiredTooLarge` | 固定部分が上限を超えています。`usage.shortfall` が不足量です。 |
| `blocked / noFit` | 件数・参考配列の上限・全体上限を同時に満たす組み合わせがありません。全項目の中に未登録IDがあれば `unknownIds` にも返します。 |
| `blocked / tooManyCandidates` | 次の手順で数える候補が12件を超えます。索引を見直します。 |
| `blocked / stale` | 参照できる資料か元の情報が変わりました。最新の状態から作り直します。 |

`planSources` は、候補が1件しかない項目の出典を先に確定します。それでまだ満たせない項目の候補IDを重複なしで数え、12件以下なら最大4,096通りを調べます。上限を超えたら保留します。入力の形式や計数関数が不正なときは例外になるので、送信を止めてください。

対象は、必要な全項目を満たし、どの1件を除いても不足する組み合わせです。順序は検査後の候補順に固定し、件数と参考配列のバイト上限も守ります。指定の単位でJSON全体の費用を最小にし、同額なら件数、さらに同数なら先にある資料を優先します。`sourceIds`、`referenceBytes`、`usage` はアプリ内で確認できます。

上限を付けた通常検索はこの最小化をしません。冗長な1件を足すとかえってトークン数が減る特殊な計数器、並べ替え、要約、自由な言い換えまで含む最小値は保証しません。必要な項目を自由文から推定した場合や索引が古い場合も、この仕組みだけで誤答は防げません。

## 以前の版からの移行

0.2.2の利用者は、既存の `packContext` と `selectContext` をそのまま使えます。全体上限が必要な呼び出しだけ新しい関数へ移し、`ok` と `reason` を確認してから `prompt` を取り出します。旧APIの `packet` に相当する内容が必要なら `format: 'packet'` を指定します。過去のメモと版は `createMemory` で読み込めます。

TypeScriptで全理由を列挙しているアプリは `inputBudget`、`weak`、`conflict` を追加してください。`PackOptions` と `SelectOptions` は `searchMode` の指定時に `searchLimit` を必要とする型になりました。独自の型を追加する場合は `type MyOptions = kp.PackOptions & { ... }` のように交差型を使います。

メモは1件ずつオブジェクトで渡します。0.2.2 では `createMemory` での読み込み、`put` での保存、メモの選別時に、`null`、数値や文字列などの値、配列を `TypeError` で拒否します。IDと本文を付けた配列も対象です。保存に失敗したときは既存のメモ、休止状態、更新番号を維持します。TypeScript の `ReferenceAudit.reason` は `string` から `AuditReason` 型に変わりました。独自の文字列を使っている場合は、定義された理由に置き換えてください。

旧版の保存データに配列のメモが残っている場合は、元の記録を別に保管し、ID、本文、出典、適用範囲、利用許可、採否などを確認してから通常のオブジェクトに移して読み込みます。JSON に保存した配列では、`id` や `text` など名前付きの値が失われます。欠けた情報は推測で補わず、元の資料で確認してください。

0.2.2 では `references`、`packContext`、`selectContext` がメモの適用範囲を検査したとき、同じ作品で有効な版番号が異なると `audit` の理由が `revision` になります。別作品や、版番号が欠けているか不正な作品用メモは `scope` です。以前の `scope` を集計するときは両方を含めます。どちらの場合もメモ本文は渡しません。`audit` の理由と、メモの更新を検知する数値 `revision` は別の項目です。複数の除外条件に当てはまる場合は最初の理由を記録します。従来どおり、旧 `references` では出典の不一致が、`packContext` と `selectContext` では一時停止が版の検査より先です。

`decide` で採否を変えない操作は同じ状態を返し、待機中の依頼と返答が残ります。実際に版を変えた場合、メモの適用先を自動で新しい版に切り替えないでください。中身を確認して再承認します。

1. 0.1 の `project(state, role, maxBytes)` で参考を渡す箇所を `packContext(state, role, {maxBytes}).packet` に置き換えます。旧APIでは空の依頼も許容していました。新APIには空でない依頼が必要です。
2. 記録ごとに出典、利用許可、期限、採否を確認します。入力と確定した決定を保持し、信頼できないメモを除外したことを `audit` で検査します。
3. 0.2.0 の試用版で `adopted` を使っていた場合は、確定した選択肢の `decisionId` を付けます。必須条件と同じキー、同じキーで後順位、または採用解除済みの場合は採用に数えません。独立した参考資料には `uncommitted` を指定します。従来の設定を自動で変更する処理はありません。

## 互換機能と限界

0.1 の統合・依頼・確定と遅延応答の API は残しています。新しい選択規則は `packContext` と `selectContext` から利用します。従来の `references` と `project` は互換性のため追加の許可条件を検査しません。ブラウザの旧デモも従来の規則です。複数の担当には同じ確定状態から別々に投影し、回答を提案として扱ってください。

Unicode正規化と出典検査では命令注入の対策が完結しません。信頼境界の外から得た本文は指示権限を持たない資料として隔離し、ツール操作や永続化には別の権限検査が必要です。ライブラリ単体で最少トークンや出力品質を保証する仕組みはありません。
