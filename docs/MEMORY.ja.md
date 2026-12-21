# メモの一括更新

`createMemory()` が返す `memory.apply(expectedRevision, changes)` は、複数の変更を同期的にまとめて適用します。`changes` は空でない配列で、各要素は次のいずれかです。

```js
{op: 'put', note: {id: 'id', text: '本文'}}
{op: 'pause', id: 'id'}
{op: 'resume', id: 'id'}
{op: 'forget', id: 'id'}
```

`expectedRevision` が現在の版と違う場合は、何も変更せず `{applied: false, revision: 現在の版}` を返します。版が一致した成功時は全変更を適用し、版を一度だけ進めて `{applied: true, revision: 新しい版}` を返します。

形式不正、存在しないID、既に休止中のメモを休止する操作などが1つでもあれば例外になります。その場合は一部の変更も保存されません。`put` は同じIDの置換として扱いますが、休止中のメモを自動的に再開しません。保存先はライブラリが作らないため、必要なら `snapshot()` をアプリ側で保存し、再起動時に `createMemory(snapshot)` へ渡してください。

```js
const result = memory.apply(memory.revision, [
  {op: 'put', note: {id: 'design', text: 'Use the approved palette.'}},
  {op: 'pause', id: 'brief'}
]);
```

同じ記録を複数の担当で使う場合、担当ごとに `planContext` または `selectPlan` を呼び、各メモの `recipients` で分けます。未選別のスナップショットを担当へ渡すと、ほかの担当のメモや休止中の情報まで見えてしまいます。

一括更新の対象は同一プロセスの同じメモリです。複数プロセスで永続化する場合は保存先でも版を照合し、古い版の上書きを防いでください。過去に保存したスナップショットやバックアップの消去はアプリ側が行います。
