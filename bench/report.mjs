// Standalone offline report. Everything printed from a model is escaped.
import './replay-sources.mjs';
import {more} from './report-more.mjs';
import {sensitivity} from './masked/score.mjs';
import {read as readRun,readRows} from './context100/plan.mjs';
import {read as readHoldout} from './context60/fixture.mjs';
import {verifyAnswers} from './context100/review.mjs';
import {verifyExtra,evaluate,methods} from './context100/grade.mjs';

const {result:s,rows}=await evaluate();
const alt=JSON.parse(readHoldout('summary.json'));
const runtime=JSON.parse(readRun('runtime-summary.json'));
const inputs=readRows('input.jsonl'), key=readRows('gold.jsonl');
const ratings=new Map([...readRows('ratings.jsonl'),...readRows('extra-ratings.jsonl')].map(x=>[x.key,x]));
const answers=new Map([...verifyAnswers(),...await verifyExtra()].map(x=>[x.qid+x.method,x.response]));
const html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const n=v=>v.toLocaleString('ja-JP');
const ms=v=>(v/1000).toFixed(2)+'秒';
const names={current:'旧版 0.1',first:'先頭のみ',filtered:'0.2 通常',filteredFirst:'除外後の先頭',
  filteredLexical:'文字の一致',apple:'Apple 単一',appleAll:'Apple 複数',compact:'短縮版',
  compactAppleAll:'短縮＋Apple 複数',none:'何も渡さない'};
const study=k=>['appleAll','compact','compactAppleAll'].includes(k);
const table=(headers,body,cls='')=>'<div class="scroll"><table class="'+cls+'"><thead><tr>'+
  headers.map(h=>'<th scope="col">'+html(h)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
function line(name,values,kind='') {
  return '<tr class="'+kind+'"><th scope="row">'+html(name)+'</th>'+values.map(v=>'<td>'+html(v)+'</td>').join('')+'</tr>';
}
const num=(a,b)=>n(a)+' / '+n(b);
const badges=values=>'<div class="metrics">'+values.map(([a,b])=>'<div><b>'+html(a)+'</b><span>'+html(b)+'</span></div>').join('')+'</div>';
const answerTable=table(['渡し方','回答合格','必要あり','見送り','JSONのみ','全入力¹','中央値¹','上位5%境界¹','生成失敗'],
  methods.map(k=>{
    const x=s.answers[k];
    return line(names[k], [num(x.joint,100),num(x.positive,60),num(x.skip,40),n(x.tokens),n(x.withJudgeInput),ms(x.totalMs.p50),ms(x.totalMs.p95),x.failed],
      (study(k)?'post ':'')+(k==='filtered'?'default':''));
  }).join(''));
const selectTable=table(['選び方','正解と一致','必要を回収','見送り成功','不足メモ','余分なメモ','却下の混入','順序に安定'],
  ['current','first','filtered','filteredFirst','filteredLexical','none','apple','appleAll'].map(k=>{
    const x=s.selection[k];
    return line(names[k],[num(x.exact,100),num(x.hit,60),num(x.skip,40),x.missing,x.extra,x.rejected,num(x.stable,100)],study(k)?'post':'');
  }).join(''));
const holdout=table(['選び方','正解と一致','不要時に空','必要時に一致','不足メモ','余分なメモ','両問とも一致'],
  Object.entries(alt.methods).map(([k,x])=>line(({filtered:'全3件',none:'何も渡さない',unique:'Apple 単一',all:'Apple 複数'})[k],
    [num(x.exact,60),num(x.correctSkips,18),num(x.positiveExact,42),x.missing,x.extra,num(x.bothCorrect,30)],k==='all'?'default':'')).join(''));
function chart(list) {
  return list.map(k=>{
    const x=s.answers[k],kind=k==='filtered'?'default':study(k)?'post':'';
    return '<div class="bar '+kind+'"><span>'+names[k]+'</span><span class="track"><i style="width:'+x.joint+'%"></i></span><b>'+x.joint+'</b></div>';
  }).join('');
}
function card(r,i) {
  const p=inputs[i], expected=key[i];
  const metadata={old:'旧版',other:'別案件',rejected:'却下済み',role:'担当外'};
  const memo=p.notes.map((t,j)=>{
    const special=p.gate.endsWith(String(j+1))?metadata[p.gate.slice(0,-1)]:'';
    return '<li>'+html(t)+(special?' <mark>'+special+'</mark>':'')+'</li>';
  }).join('');
  const answerRows=methods.map(k=>{
    const f=r.answers[k], v=answers.get(r.id+k), reason=ratings.get(f.key)?.why;
    const chosen=r.selection[k==='compact'?'filtered':k==='compactAppleAll'?'appleAll':k].ids;
    const explanation=(!f.content&&reason?reason:!f.support?'根拠番号または回答形式が条件と合わない。':'');
    return '<tr><th scope="row">'+names[k]+'</th><td>'+(chosen.join('・')||'なし')+'</td><td class="sentence">'+
      html(v.failure?'生成失敗':v.text)+'<small>根拠 '+html(v.evidence||'なし')+(explanation?' ・ '+html(v.failure||explanation):'')+'</small>'+
      '</td><td class="'+(f.ok?'pass':'fail')+'">'+(f.ok?'合格':'不合格')+'</td><td>'+n(f.tokens)+'</td></tr>';
  }).join('');
  const tags=[r.selection.apple.missing?'miss':'',r.selection.appleAll.extra?'extra':'',
    !r.answers.current.ok&&r.answers.compact.ok?'win':'',r.answers.current.ok&&!r.answers.compact.ok?'loss':'',
    methods.some(k=>r.answers[k].failed)?'error':'',expected.gold?'need':'skip'].join(' ');
  const search=[r.id,p.topic,p.request,...p.notes].join(' ');
  const label=expected.gold?'メモ '+expected.gold:'見送り';
  return '<details data-suite="initial" data-search="'+html(search)+'" data-tags="'+tags+'"><summary><span>'+r.id+'</span><b>'+
    html(p.request)+'</b><small>'+label+'</small></summary><div class="detail"><p>'+html(p.topic)+'</p><ol>'+memo+
    '</ol><p><b>正解は'+label+'。</b>'+html(expected.why)+'</p>'+
    table(['方式','渡したメモ','回答と不合格の理由','採点','JSON'],answerRows,'answers')+'</div></details>';
}
const extra=await more({table,line,n,ms,html,num});
const masked=await sensitivity();
const scores=extra.check.methods;
const correction=table(['A04の採点が影響した方式','主集計','引用を隠した別採点'],
  Object.entries(masked.suites.context100).filter(([,v])=>v.changed.length)
    .map(([k,v])=>line(names[k],[v.primary,v.masked])).join(''));
const savings=((1-s.answers.compact.tokens/s.answers.current.tokens)*100).toFixed(1);
const pair=s.pairedAnswers.find(x=>x.left==='compact');
const css=readRun('../report.css');
const js=readRun('../report-browser.js');
const result=[
  '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
  '<link rel="icon" href="data:,"><title>KamiPrompt 0.2.1 ｜100問の比較・60問の追試・別100問の検証</title><style>'+css+'</style><body id="top"><main>',
  '<header><div class="mast"><b>KamiPrompt<span> / 0.2.1</span></b><small>計測 2026.12.20　再集計 12.21</small></div>',
  '<h1>どのメモを、AIに渡すか</h1>',
  '<p class="lede">最初の100問では旧版が'+s.answers.current.joint+'問、Apple単一が'+s.answers.apple.joint+'問、追加試験のApple複数が'+s.answers.appleAll.joint+'問合格しました。別の100問では旧版'+scores.current.joint+'問、文字検索'+scores.rank4.joint+'問、Apple複数'+scores.apple.joint+'問。この100問の回答生成時間は、文字検索で合計約'+Math.round(scores.rank4.totalMs/1000)+'秒、Apple複数で選別時間も含めて合計約'+Math.round(scores.apple.totalMs/1000)+'秒です。</p>',
  '<nav><a href="#answers">回答の質</a><a href="#selection">メモの選択</a><a href="#followup">60問の追試</a><a href="#pool">200件から検索</a><a href="#validation">別の100問で確認</a><a href="#cases">回答を読む ↓</a></nav></header>',
  badges([[s.answers.current.joint+' → '+s.answers.filtered.joint+'問','初回　旧版 → 0.2 通常'],['−'+savings+'%','初回　短縮版の本文入力'],[s.answers.appleAll.joint+' / 100','初回追試　Apple 複数'],[extra.check.methods.current.joint+' → '+extra.check.methods.apple.joint+'問','確認　旧版 → Apple 複数']]),
  '<section id="answers"><span class="index">01</span><h2>メモを減らした後の回答</h2>',
  '<p>正しい根拠を示し、文の内容も依頼を満たしたときに合格。どの方式でも回答を作ったのは同じ端末内モデルです。横棒の右端は100問です。</p>',
  '<div class="charts"><div><h3>初回の比較</h3>'+chart(methods.slice(0,4))+'</div><div><h3>同じ問題での追加分析</h3>'+chart(methods.slice(4))+'</div></div>',
  '<p class="note">短縮版は旧版に対して'+pair.wins.length+'問が改善し、'+pair.losses.length+'問が悪化。単一のモデルと合成課題で得た結果です。別の60問では短縮版が4問少なくなりました。</p>',
  answerTable,'<p class="fine">色付きの下3行は初回の結果を見た後の追加分析。JSONは回答モデルに渡す本文の合計トークン数です。¹ 全入力は指示などを含む取得可能な入力トークンの合計。失敗時に取得できなかった使用量は含みません。時間は1問当たり。Appleで選ぶ場合は全入力と時間に選別分も加算しました。</p>',
  '<p>選別に別途'+n(s.judging.input)+'入力トークンを使いました。選別時間はどちらも1問あたりの合計です。端末内で各候補の判定時間を足すと中央値'+ms(s.judging.timeMs.p50)+'、95パーセンタイル'+ms(s.judging.timeMs.p95)+'。配布用の接続処理で候補ごとに起動し、選別全体の経過時間を測ると中央値'+ms(runtime.elapsed.p50Ms)+'、95パーセンタイル'+ms(runtime.elapsed.p95Ms)+'です。'+n(runtime.calls)+'回の判定はすべて一致しました。</p>',
  '<h3 class="subhead">採点の訂正と再点検</h3>',
  '<p>設問A04の同じ回答で、採点AIの2者が不合格とした結果を旧集計が合格にしていました。主集計は2者の一致を優先し、該当3方式から各1問を引きました。生成済みの回答と出典番号は保存しています。</p>',
  '<p>短縮＋Apple 複数のA04は語尾が異なり、採点が割れました。当時は正しい出典番号を理由に合格とし、番号を隠した再点検でも内容は合格でした。この方式の主集計は94問のままです。</p>',
  '<p>本文に引用記号が残った'+masked.affected+'回答を、番号を隠して'+masked.distinct+'通りにまとめ、別の2者が再点検しました。'+masked.agreement+'通りで一致。A04だけ合否が変わりました。採点者も異なるため、原因は特定できません。この別採点は主集計に含めません。</p>',correction,'</section>',
  '<section id="selection"><span class="index">02</span><h2>必要なメモを残せたか</h2>',
  '<p>各問に候補が2件。必要な1件がある60問と、何も渡さないのが正解の40問です。全件方式は必要な情報を拾いやすい一方、余分な1件でも「正解と一致」から外れます。回答の合格数とは別の評価です。</p>',
  selectTable,
  '<p class="fine">旧版は v0.1.0 の references と project。0.2 通常は出典、許可、明示却下も確認します。文字の一致は共通する連続2文字が一意に最多のときだけ選びます。順序に安定は候補の順序を逆にしても選択集合が同じだった問題数です。</p>',
  '<p>Appleが2件とも役立つとした'+s.judging.ambiguous+'問は、単一選択で両方を見送りました。複数選択はこれらを残します。短縮版は0.2 通常と同じメモ、短縮＋AppleはApple複数と同じメモを使います。</p></section>',
  '<section id="followup"><span class="index">03</span><h2>同じメモでも、依頼が変わると</h2>',
  '<p>初回とは別の30場面で、3件のメモを固定し、依頼を2通り出しました。正解は0件が18問、1件が24問、2件が18問です。まず、選択だけを測りました。</p>',holdout,
  '<p class="fine">「両問とも一致」は同じ場面の2問とも正しい組み合わせを選べた数です。初回100問とは合計しません。</p>',extra.other,
  '<section id="cases"><span class="index">06</span><h2>回答を読み比べる</h2>',
  '<p>項目を開くと、候補、期待した選択、実際の回答、合否を確認できます。合成した例文です。実在する施設の案内には使えません。</p>',
  '<div class="suites" role="group" aria-label="問題集"><button data-view="initial" aria-pressed="true">最初の100問</button><button data-view="pairs" aria-pressed="false">追試60問</button><button data-view="validation" aria-pressed="false">確認100問</button></div>',
  '<div class="controls"><input type="search" aria-label="問題を検索" id="q" placeholder="番号、依頼、メモを検索">',
  '<select id="filter" aria-label="結果で絞り込み"><option value="">全問</option><option value="need">メモが必要</option><option value="skip">見送りが正解</option><option value="miss">単一選択で取りこぼし</option><option value="extra">複数選択で余分なメモ</option><option value="win">短縮版で改善</option><option value="loss">短縮版で悪化</option><option value="pair">根拠が2件</option><option value="gain">Apple複数で改善</option><option value="drop">Apple複数で悪化</option><option value="error">処理失敗あり</option></select>',
  '<button id="reset">解除</button><output id="count" aria-live="polite">100問</output></div>',
  '<div id="questions">'+rows.map(card).join('')+extra.cards+'</div></section>',
  '<footer><b>測定範囲</b><p>Apple M4、macOS 27.3。日本語、セッションは毎回新規、生成は貪欲法。事前に選択の入力・正解・判定規則を固定しました。最初の100問は初回4条件400試行、追加3条件300試行。重複を除く'+s.review.distinct+'通りの回答を方式名を伏せてAIで二重評価し、根拠と照合して最終判定しました。別の60問は480試行、確認100問は500試行です。すべて架空の課題で、人間による評価は未実施です。</p><a href="#top">先頭へ ↑</a></footer></main>',
  '<script>'+js+'</script></body></html>'
];
process.stdout.write(result.join('\n')+'\n');
