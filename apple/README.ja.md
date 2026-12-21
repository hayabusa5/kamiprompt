# Apple関連性判定アダプター

`createAppleJudge` は、macOSのApple Foundation Modelsで作った実行ファイルを、KamiPromptの参考メモ判定器として呼び出すための薄いローカルアダプターです。

## Mac で使う

Foundation Models に対応した SDK、Swift コンパイラ、利用可能な日本語の端末内モデルを用意します。パッケージ直下で実行してください。検査した環境は macOS 27.3、Swift 6.4.4、Apple M4 です。

```sh
mkdir -p build
xcrun swiftc apple/VerifyMemo.swift -o "$PWD/build/verify-memo"
node bin/kamiprompt.cjs --role write --apple "$PWD/build/verify-memo" --explain < examples/context.json
```

CLI は肯定した候補を予算内で複数残します。`--unique` を追加すると、肯定がちょうど1件の場合だけ残します。確認後は `--explain` を外すと通常形式の JSON だけを受け取れます。`--compact` を付けると管理用の欄などを省きます。

インストールしたアプリから直接試す場合は、管理下の実行ファイルの絶対パスを指定します。

```js
import {createAppleJudge} from 'kamiprompt';
const judge = createAppleJudge({executable: '/absolute/path/to/verify-memo'});
const controller = new AbortController();
const useful = await judge(
  {request: '雨の例文を作る', memo: '雨の日は駅の床が濡れる'},
  {signal: controller.signal}
);
console.log(useful);
```

## 契約

- 実行ファイルは存在し、実行権限を持つ絶対パスだけを受け付けます。PATH検索、引数、シェル、ネットワークは使いません。
- 1回の起動にJSON Linesを1行だけ送り、`{"request":"…","memos":["…"]}` の1件だけを入力します。メモは1個です。
- 出力は1行だけのJSONで、`sequence` が `1`、入力行のSHA-256 `inputHash` が一致する必要があります。この照合は入力の取り違えを検出します。実行ファイルの安全性やメモの使用許可はホストで確認してください。
- 成功した1行だけを検査し、`useful: true`なら`true`、`useful: false`なら`false`を返します。余計な行、未知のフィールド、ハッシュ・順序・型の不一致、異常な数値、失敗レコード、終了異常、過剰出力は一般エラーとして`reject`します。失敗本文とstderrは呼び出し側へ返しません。
- `timeoutMs`の既定値は15秒です。`AbortSignal`の中断または時間切れ、stdinの切断、プロセス異常では子プロセスを強制終了・回収し、同じ一般エラーを`reject`します。クライアントはこのエラーを捕捉して全候補を見送ってください。

## Apple側の条件

`apple/VerifyMemo.swift`をAppleのFoundation Models対応環境でコンパイルし、端末内モデルと日本語ロケールが利用可能な実行ファイルを用意してください。Apple Intelligence非対応端末、モデル未ダウンロード、非対応地域では判定できません。これはローカル実行の任意アダプターであり、既定のKamiPrompt統合や参考情報の出典検査を置き換えません。
