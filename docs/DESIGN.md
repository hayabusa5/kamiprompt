# A postcard and a creative brief

A reader can choose a lighthouse, change the light and follow each word to the next role. The illustration gives immediate feedback on a choice. The brief shows exactly which elements will survive confirmation. Both postcards are drawn locally in [Canvas](../demo/art.js).

Three layouts were considered. A wiring diagram made routing clear but hid the choice itself. A script with margin notes suited editing but asked readers to imagine the result. The chosen travel-print layout puts the picture beside the actual brief. The separate handoff view shows the exclusions and unfiltered packet. The geometry view has its own units.

The design pairs a paper background with ink, vermilion marks and system fonts. Text remains selectable. Status is conveyed through symbols and labels as well as color. A dark palette, responsive columns, keyboard focus and reduced motion are supported. No external fonts or assets are fetched.

# 一枚の指示書を三人に手渡す

灯台の光や列車の色を選び直すと、紙面のどこが書き換わり、どんな言葉が次の担当に渡るのかを、その場で見比べる。

| 方向 | 配色と書体 | 形と動き |
| --- | --- | --- |
| 採用・旅の版画と校正刷り | 紙、濃い青緑、朱色。明朝と角ゴシック | 横長の版画の下に選択肢を置く。採用した箇所に印をつけ、指示書を更新 |
| 配線図 | 紺色と白。角ゴシック | 三つの端点に情報が渡る道を引き直す |
| 台本の余白 | 灰色と墨。明朝 | 台本の左右に候補を並べ、移動を最小限にする |

## 紙と文字

背景は #f7f4ec、紙は #fffdf7、墨は #153635、補足は #526460、朱色は #af3f29。見出しにヒラギノ明朝、本文にヒラギノ角ゴシックと同系書体を使う。間隔は4・8・12・16・24・32・48・64ピクセル。暗い画面では背景を #132322、文字を #f3efe2 にする。選択は色と記号で示す。

## 操作の順序

1. 一つの場面で、別案から光や動きを選ぶ。未選択のまま残す操作と、明示的に却下する操作を区別する。
2. 紙色の指示書に、必須と本人の採用だけを載せる。確定後に遅れた候補を受け取っても、指示書を守る。
3. 三つの役へ渡す本文と、送らない項目の理由を開示する。図では論文の共有コストと実際の文字データ量を分ける。

端末内で完結させる。入力を記録しない。見栄えだけの数値、色だけの状態表示、文字の画像化、外部のフォントや配信サービスを避ける。
