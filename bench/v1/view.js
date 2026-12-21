'use strict';
(()=>{
const $=id=>document.getElementById(id);
const data=JSON.parse($('recordings').textContent);
const methods={
  search:{default:'登録順',rank4:'従来検索 4件',top2:'従来検索 2件',bounded:'従来検索 384 B',
    coverage:'被覆検索 384 B',all:'全8件',apple:'Apple個別判定',coveredApple:'被覆検索 ＋ Apple'},
  order:{'rank-evidence':'検索順・番号先','rank-text':'検索順・本文先',
    'reverse-evidence':'逆順・番号先','reverse-text':'逆順・本文先',
    'coverage-evidence':'被覆検索・番号先','coverage-text':'被覆検索・本文先'},
  citations:{},groups:{},
  alternatives:{first:'登録順',fewest:'資料数最少',bytes:'バイト最小',tokens:'単独トークン最小'}
};
for(const [key,label] of Object.entries(methods.order)){
  if(key.startsWith('reverse'))continue;
  const name=label.replace('検索順','従来');
  methods.citations[key+'-raw']=name+'・検査前';
  methods.citations[key+'-checked']=name+'・検査後';
}
for(const [method,title] of [['rank','従来'],['coverage','被覆']]){
  methods.groups[method+'-plain']=title+'・ID検査';
  for(const [policy,label] of [['fields','項目別'],['count','件数'],['split','文から推定'],['drop','索引欠落']])
    methods.groups[method+'-'+policy]=title+'・'+label+'（試算）';
}
methods.groups['index-fields']='列索引・項目別（実測）';
const kinds={all:'全100問',direct:'直接の質問',paraphrase:'言い換え',multi:'根拠2件',joint:'1メモに2項目',
  single:'根拠1件',pair:'根拠2件',triple:'3項目',absent:'記載なし',partial:'一部のみ記載'};
const defaults={search:['bounded','coverage','all'],order:['rank-evidence','rank-text','pair'],
  citations:['rank-evidence-raw','rank-text-checked','all'],groups:['rank-plain','index-fields','all'],
  alternatives:['first','bytes','all']};
const descriptions={
  alternatives:'同じ事実を記した表と文章から、必要な全項目がそろう組み合わせを選びます。100問すべてに答えがあります。単独計数は送信JSONだけ、総入力は共通指示などを含む生成時の計測です。各回答欄には検査前の原文も表示します。',
  groups:'列索引・項目別はアプリがすでに持つ項目名で出典を調べた実測です。従来・被覆のID検査以外は同じ記録での試算。文から推定は質問だけで区切りを推定し、索引欠落は5番の資料の対応を外しています。生成を省略した場合の入力は0です。',
  search:'B はUTF-8バイトです。全体384 Bの2方式では短縮JSON全体を同じ上限に収めています。被覆検索はまだ選んでいない語を含むメモを優先します。',
  order:'同じ候補を選んだ後で順番だけを逆にした場合と、回答の本文・根拠番号の生成順を変えた場合を比べます。被覆検索は候補自体も変わります。',
  citations:'検査前と検査後は同じ応答を使います。引用が空ならホストが「情報不足」と表示します。2つの質問の片方しか答えがない場合も、両方に答えられないため見送りが正解です。'
};
const format=n=>n.toLocaleString('ja-JP');
const options=(id,pairs,choice)=>{
  $(id).replaceChildren(...pairs.map(([key,title])=>new Option(title,key)));
  if(choice!==undefined)$(id).value=choice;
};
function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
const norm=s=>s.normalize('NFKC').toLowerCase().trim();
const sum=(items,f)=>items.reduce((n,r)=>n+Number(f(r)),0);
const out=x=>$(x).value;
let set='search',group=[],filtered=[];
function chapter(id){
  set=id;
  const minimum=set==='alternatives';
  for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.id===id));
  const [a,b,part]=defaults[set];
  options('first',Object.entries(methods[id]),a);
  options('second',Object.entries(methods[id]),b);
  const types=new Set(data[id].map(t=>t.kind));
  options('kind',Object.entries(minimum?{...kinds,single:'1項目',pair:'2項目'}:kinds)
    .filter(([k])=>k==='all'||types.has(k)),part);
  $('filter').querySelector('[value=skip]').hidden=id!=='groups';
  $('filter').querySelector('[value=cost]').hidden=!minimum;
  $('filter').querySelector('[value=trade]').hidden=!minimum;
  $('filter').querySelector('[value=miss]').hidden=minimum;
  $('units').textContent=minimum?'資料数は延べ件数、組み合わせは1問ごとの選択肢の合計です。':'正解回収と余分は延べメモ数。';
  const header=document.querySelectorAll('thead th');
  const titles=minimum?['引用一致','資料数','組み合わせ']:['完全一致','正解回収','余分'];
  titles.forEach((name,i)=>header[i+2].textContent=name);
  $('find').placeholder={search:'例　講習会',order:'例　予約本',citations:'例　編集室',groups:'例　試奏会',alternatives:'例　公園'}[set];
  $('find').value='';
  $('filter').value='all';
  render(true);
}
function count(key){
  const list=group.map(t=>t.results[key]);
  const row={};
  for(const k of ['ok','exact','extra','hits','bytes','bare','judging','answering','failed','cited','documents','choices'])
    row[k]=sum(list,r=>r[k]??0);
  row.errors=sum(list,r=>!!r.error);
  row.sent=sum(list,r=>r.action!=='skip');
  row.tokens=row.judging+row.answering;
  return row;
}
function metric(label,a,b,up,unit){
  const box=node('div',undefined,'stat'),value=node('div',undefined,'value');
  value.append(node('span',format(a)+' →'),node('strong',format(b)));
  const d=b-a;
  const delta=d===0?'変化なし':(d>0?'＋':'−')+format(Math.abs(d))+unit;
  box.append(node('b',label),value,node('div',delta,d===0?'delta':up===(d>0)?'delta good':'delta bad'));
  return box;
}
function render(reset=false){
  const a=out('first'),b=out('second');
  group=data[set].filter(t=>out('kind')==='all'||t.kind===out('kind'));
  const total=new Map(Object.keys(methods[set]).map(k=>[k,count(k)]));
  const x=total.get(a),y=total.get(b);
  $('scope').textContent=(set==='search'?25:20)+'場面　'+group.length+'問を集計　A → B';
  const minimum=set==='alternatives';
  $('metrics').replaceChildren(metric('回答合格',x.ok,y.ok,true,'問'),
    minimum?metric('送信したバイト数',x.bytes,y.bytes,false,' B'):metric('選択完全一致',x.exact,y.exact,true,'問'),
    minimum?metric('単独トークン',x.bare,y.bare,false,''):metric('余分なメモ',x.extra,y.extra,false,'件'),
    metric('総入力トークン',x.tokens,y.tokens,false,''));
  const win=sum(group,t=>!t.results[a].ok&&t.results[b].ok);
  const loss=sum(group,t=>t.results[a].ok&&!t.results[b].ok);
  const same=group.length-win-loss;
  const gaps=x.failed+x.errors+y.failed+y.errors;
  $('caution').textContent=descriptions[set]+(gaps?' 総入力は利用量が返らなかった失敗分を除きます。':'');
  $('bar').replaceChildren(...group.map((_,i)=>node('i',undefined,i<win?'win':i<win+same?'same':'loss')));
  $('labels').replaceChildren(node('span','改善 '+win,'good'),node('span','同じ '+same),node('span','悪化 '+loss,'bad'));
  $('table').replaceChildren(...[...total].map(([k,values])=>{
    const tr=node('tr',undefined,k===a||k===b?'mark':undefined);
    const title=node('th',(k===a&&k===b?'A・B ':k===a?'A ':k===b?'B ':'')+methods[set][k]);
    title.scope='row';tr.append(title);
    const details=minimum?['cited','documents','choices']:['exact','hits','extra'];
    for(const key of ['ok',...details,'bytes','bare','judging','answering','sent','failed','errors'])
      tr.append(node('td',format(values[key])));
    return tr;
  }));
  if(reset)$('filter').value=loss?'loss':win?'win':'all';
  filter();
}
function matches(q,a,b){
  switch(out('filter')){
    case 'win':return !a.ok&&b.ok;
    case 'loss':return a.ok&&!b.ok;
    case 'miss':return b.hits<q.gold.length;
    case 'swap':return a.ids.join()!==b.ids.join()&&[...a.ids].sort().join()===[...b.ids].sort().join();
    case 'same':return a.prompt&&a.prompt===b.prompt&&a.ok!==b.ok;
    case 'skip':return b.action==='skip';
    case 'cost':return b.bare>a.bare;
    case 'trade':return b.bytes<a.bytes&&b.bare>a.bare;
    case 'fail':return a.failed||a.error||b.failed||b.error;
    default:return true;
  }
}
function filter(){
  const needle=norm(out('find'));
  filtered=group.filter(q=>{
    const a=q.results[out('first')],b=q.results[out('second')];
    return matches(q,a,b)&&(!needle||norm([q.id,q.q,...q.notes,a.text,b.text,a.raw,b.raw].join('\n')).includes(needle));
  });
  options('question',filtered.map((q,i)=>[String(i),q.id+'　'+q.q]),'0');
  $('question').disabled=!filtered.length;
  display();
}
function note(q,id){
  const correct=q.needs?q.needs.some(g=>g.includes(id)):q.gold.includes(id);
  const row=node('div',undefined,correct?'note match':'note');
  row.append(node('b',(correct?'✓ ':'')+'#'+id),node('span',q.notes[id-1]));
  return row;
}
function card(q,letter,key){
  const r=q.results[key];
  const box=node('article',undefined,r.ok?'card':'card lost'),head=node('div',undefined,'cardhead');
  head.append(node('b',letter+'　'+methods[set][key]),node('span',r.ok?'合格':'不合格'));
  box.append(head,node('p',r.text??(r.error?'回答生成に失敗':'形式エラーのため保留'),'answer'));
  const detail=r.error?'処理失敗 '+r.error:r.action==='invalid'?'引用の形式に不備':
    r.ok?'':!r.cited?'必要な根拠が入力にないか、引用が不一致':
    ['absent','partial'].includes(q.kind)?'規定の「情報不足」以外の回答':'回答本文が内容審査で不合格';
  box.append(node('p','引用　'+(r.refs?.length?r.refs.map(i=>'#'+i).join('、'):'なし'),'meta'));
  if(detail)box.append(node('p',detail,'bad'));
  if(r.action==='abstain')box.append(node('p','引用が空のため、アプリが本文を保留しました。','meta'));
  if(r.action==='missing')box.append(node('p','引用が要件を満たさず、本文を保留しました。','meta'));
  if(r.action==='skip'){
    box.append(node('p','出典の不足で生成を省略。入力・出力ともに0です。','meta'));
    return box;
  }
  if(r.raw){
    const raw=node('details');
    raw.append(node('summary','検査前の原文を確認'),node('p',r.raw));
    box.append(raw);
  }
  box.append(node('h4','入力したメモ　'+r.ids.length+'件'));
  if(r.ids.length)for(const id of r.ids)box.append(note(q,id));
  else box.append(node('p','参考メモなし','meta'));
  box.append(node('p',r.bytes+' B ・ 単独 '+r.bare+' トークン','meta'));
  const amount=r.answering===undefined?'未取得':format(r.answering);
  box.append(node('p','回答入力 '+amount+' ／ 判定入力 '+format(r.judging)+'（'+r.calls+'回）','meta'));
  if(r.failed)box.append(node('p','判定失敗でメモの使用を中止','bad'));
  const prompt=node('details');
  prompt.append(node('summary','送信したJSONを見る'),node('pre',r.prompt));
  box.append(prompt);
  return box;
}
function display(){
  const i=Number(out('question')),q=filtered[i];
  $('prev').disabled=!q||i===0;$('next').disabled=!q||i===filtered.length-1;
  $('case').hidden=!q;
  $('result').textContent=q?(i+1)+' / '+filtered.length+'問　'+q.id+'　'+(q.canonical?q.canonical.length+'項目':kinds[q.kind]):
    '一致する問題はありません。条件を変更してください。';
  if(!q)return;
  $('title').textContent=q.q;
  $('gold').replaceChildren(node('strong',q.kind==='partial'?'一部の根拠のみ。全体の正解は「情報不足」':
    q.gold.length?'正解のメモ（✓）':'正解は「情報不足」'));
  for(const id of q.gold)$('gold').append(note(q,id));
  if(q.canonical){
    $('gold').replaceChildren(node('strong','答えに必要な事実（資料の組み合わせは'+q.results.first.choices+'通り）'));
    for(const [i,s] of q.canonical.entries())
      $('gold').append(node('p',s+'　出典候補 '+q.needs[i].map(n=>'#'+n).join('、')));
  }
  $('noteCount').textContent='候補の全'+q.notes.length+'メモ';
  $('comparison').replaceChildren(card(q,'A',out('first')),card(q,'B',out('second')));
  $('notes').replaceChildren(...q.notes.map(t=>node('li',t)));
}
for(const id of ['first','second','kind'])$(id).addEventListener('change',()=>render(true));
for(const b of document.querySelectorAll('nav button'))b.addEventListener('click',()=>chapter(b.id));
$('swap').addEventListener('click',()=>{
  const old=out('first');$('first').value=out('second');$('second').value=old;
  render(true);
});
$('filter').addEventListener('change',filter);
$('find').addEventListener('input',filter);
$('question').addEventListener('change',display);
for(const [id,d] of [['prev',-1],['next',1]])$(id).addEventListener('click',()=>{
  $('question').selectedIndex+=d;display();
});
chapter('search');
})();
