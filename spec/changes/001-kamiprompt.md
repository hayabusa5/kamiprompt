# A brief that retains human decisions

Decision record · 2026-12-20

Keep this experiment self-contained. The local demo stores no user input after a reload. The separate benchmark records only fictional tasks. Preserve required text and human choices, route role-specific fields and reject replies to closed requests. Test geometry, packet size, model responses and deterministic merging separately.

The initial plan used 12 Japanese tasks plus six checks. The follow-up added a one-note comparison to hold note count constant, then localized the cases into English. The same model was used throughout. The comparison includes attempts that returned no text. [Methods and results](../../docs/EXPERIMENTS.md)

# 採用した言葉を守る小さな実験

2026-12-20

## なぜ

人が一度決めた条件を、後から届く提案が消すことがある。別の担当へ何を渡したか、誰の判断が清書に残ったかを見えるようにする。

## 決めたこと

- 依存のない部品とローカルで開く見本、架空課題の比較を一緒に配布する。外部への送信と履歴の保存はしない。
- 必須項目と採用分は確定記録から作る。見送り、未選択、用途外の参考を区別する。異なる版と確定後の提案を受け付けない。
- 情報を誰に渡すかと、その情報を送る量を分けて示す。数学の例、実データ量、モデルの回答、清書の保証を別に検査する。
- 12題の従来形式で比較し、別の6題で書式の変更を再確認する。語句が一致しても、意味の正しさや映像の良さは採点しない。

## 検査

採否の組み合わせ、回答の到着順、参考の出所と適用先、条件の原文保持、共有先ごとの費用、架空課題での実測を点検する。画面は日英両方で選択と取り消しを試す。

## 追試

件数の差を除くためメモを1件ずつ渡す比較を加え、同じ題材で英語版も計測した。どちらも同じ端末内モデルを使い、返答がなかった試行も残した。[測定と結果](../../docs/EXPERIMENTS.ja.md)
