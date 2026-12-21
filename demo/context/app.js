// The document is standalone. User strings only enter text nodes.
const $=id=>document.getElementById(id);
const label={used:'採用',budget:'容量を超過',limit:'件数の上限',rank:'上位4件の外',
  weak:'新しい一致が少ない',conflict:'内容が競合',inputBudget:'入力全体の上限',
  scope:'対象外',revision:'別の版',recipient:'担当外',topic:'話題が違う',duplicate:'重複',expired:'期限切れ',
  blocked:'休止中',unmatched:'語句が不一致',rejected:'却下済み'};
const element=(tag,text,cls)=>{
  const el=document.createElement(tag);
  el.textContent=text;
  if(cls) el.className=cls;
  return el;
};
const {notes,...base}=room(data);
let memory,serial;
function reset(){
  memory=createMemory({notes});
  serial=notes.length;
  $('request').value=base.input;
  $('role').value='guide';
  $('search').value='rank';
  $('bytes').value=384;
  $('inputBytes').value=512;
  $('compact').checked=false;
  $('new').value='';
  $('details').open=false;
  render();
}
function putText(name,item){
  const row=element('div','','item');
  row.append(element('span',name),element('p',item.value));
  $('fixed').append(row);
}
function action(title,n,verb){
  const b=element('button',title);
  b.type='button';
  b.setAttribute('aria-label','メモ'+n.id+'を'+title);
  b.dataset.action=verb;
  b.id=verb+'-'+n.id;
  b.addEventListener('click',()=>{
    memory[verb](n.id);
    render('メモ'+n.id+'を'+(verb==='forget'?'外しました。':title+'しました。'));
    const next=verb==='forget'?$('new'):$(verb==='pause'?'resume-'+n.id:'pause-'+n.id);
    next?.focus({preventScroll:true});
  });
  return b;
}
function showLibrary(snapshot,audit){
  const byId=new Map(audit.map(x=>[x.id,x.reason]));
  const items=snapshot.notes.map(n=>{
    const reason=byId.get(n.id);
    const row=element('div','','entry');
    row.dataset.memo=String(n.id);
    row.dataset.reason=reason??'waiting';
    const status=element('div','','status');
    status.append(element('span',String(n.id).padStart(2,'0')),element('b',label[reason]??'依頼待ち'));
    const buttons=element('div','','actions');
    buttons.append(snapshot.blocked.includes(n.id)?action('再開',n,'resume'):action('休止',n,'pause'),
      action('外す',n,'forget'));
    row.append(status,element('p',n.text),buttons);
    return row;
  });
  $('all').replaceChildren(...items);
}
function render(message=''){
  const input=$('request').value.trim();
  const snapshot=memory.snapshot();
  const maxBytes=Number($('bytes').value);
  const limit=Number($('inputBytes').value), mode=$('search').value;
  const result=input?planContext({...base,input,...snapshot},$('role').value,{
    budget:{unit:'bytes',limit},format:$('compact').checked?'compact':'packet',maxBytes,
    ...(mode==='all'?{}:{searchLimit:4,searchMode:mode==='rank'?'bm25':'coverage'})
  }):null;
  $('ceiling').textContent=limit+' バイト';
  $('amount').textContent=maxBytes+' バイト';
  $('add').disabled=!$('new').value.trim();
  $('fixed').replaceChildren();
  $('used').replaceChildren();
  $('goal').textContent=input||'質問を入力してください。';
  $('message').textContent='';
  $('change').textContent=message;
  $('alert').hidden=true;
  $('copy').disabled=!result?.ok;
  const output=result?.ok?result.prompt:'';
  const packet=output?JSON.parse(output):null;
  const u=result?.usage;
  const over=result?.ok===false;
  $('status').textContent=!result?'入力待ち':over?'入力を作れません':'入力全体';
  $('capacity').textContent=!result?'':over?u.shortfall+' バイト不足':u.used+' / '+limit+' バイト';
  $('breakdown').textContent=!result?'':over?'依頼と確定事項だけで '+u.base+' バイト必要です。':
    '必須部分 '+u.base+(u.used>u.base?'　メモ配列 '+result.referenceBytes+' ＋ 欄名など 14':'')+'　残り '+u.remaining+' バイト';
  const pct=value=>limit?Math.min(value*100/limit,100)+'%':over?'100%':'0%';
  $('baseBar').style.width=pct(u?.base??0);
  $('baseBar').parentElement.classList.toggle('over',over);
  $('extraBar').style.width=result?.ok?pct(u.used-u.base):'0%';
  if(packet) {
    for(const entry of packet.required??[])putText('必須',entry);
    for(const entry of packet.selected??[])putText('採用済み',entry);
  }
  const refs=packet?.references??[];
  $('count').textContent='参考メモ '+refs.length+' 件';
  const bytes=result?.referenceBytes??0;
  $('size').textContent=bytes+' / '+maxBytes+' バイト';
  $('meter').style.width=(maxBytes?bytes*100/maxBytes:0)+'%';
  for(const n of refs){
    const row=element('div','','item');
    row.append(element('span','メモ '+n.id),element('p',n.text));
    $('used').append(row);
  }
  if(over){
    $('alert').textContent='確定事項を削らずに止めました。'+($('compact').checked?'全体の上限を広げてください。':'全体の上限を広げるか、依頼の重複や管理項目を省いてください。');
    $('alert').hidden=false;
  }
  if(result?.ok&&!refs.length)$('used').append(element('p',maxBytes?'条件に合い、上限に収まるメモはありません。':'上限がゼロなので、参考メモは渡しません。','hint'));
  if(input==='雨具の貸し出しはあるか'&&refs.some(n=>n.id===1)){
    $('alert').textContent='質問は雨具ですが、「貸し出し」で本の案内も一致しました。文字検索の弱点です。下のメモ1を休止して、渡す内容の違いを見てください。';
    $('alert').hidden=false;
  }
  $('json').textContent=output;
  $('total').textContent=output?'入力全体 '+u.used+' バイト':'コピーできる入力はありません';
  showLibrary(snapshot,result?.audit??[]);
}
function add(){
  const text=$('new').value.trim();
  if(!text)return;
  memory.put(note(++serial,{text}));
  $('new').value='';
  render('メモ'+serial+'を追加しました。');
  $('new').focus();
}
$('add').addEventListener('click',add);
$('new').addEventListener('input',()=>{$('add').disabled=!$('new').value.trim();});
$('new').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)add();});
$('reset').addEventListener('click',()=>reset());
for(const button of document.querySelectorAll('[data-question]'))button.addEventListener('click',()=>{
  $('request').value=button.dataset.question;
  render();
});
for(const id of ['request','role','bytes','inputBytes','search','compact'])$(id).addEventListener('input',()=>render());
$('copy').addEventListener('click',async()=>{
  const text=$('json').textContent;
  if(!text)return;
  try{
    await navigator.clipboard.writeText(text);
    if(text===$('json').textContent)$('message').textContent='入力をコピーしました。';
  }catch{
    if(text!==$('json').textContent)return;
    const range=document.createRange();
    range.selectNodeContents($('json'));
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $('message').textContent='選択した入力をコピーしてください。';
  }
});
reset();

const inputs=sources.catalog.map(({text},i)=>{
  const row=element('label',''),box=document.createElement('input');
  box.type='checkbox';
  row.append(box,element('b','資料'+(i+1)),element('span',text));
  $('catalog').append(row);
  box.addEventListener('change',showSources);
  return box;
});
$('event').textContent=sources.request.input;
function showSources(){
  const mask=inputs.reduce((n,el,i)=>n+(el.checked?1<<i:0),0),cap=Number($('cap').value);
  const chosen=sources.cases[mask].filter(r=>r.limit<=cap).at(-1);
  const ready=chosen.status==='ready';
  $('capLabel').value=cap+' バイト';
  $('choiceState').className=ready?'':'hold';
  $('choiceState').textContent=ready?'両方の出典がそろいました':'入力を保留しました';
  $('wire').hidden=!ready;
  $('wireJson').textContent=chosen.prompt??'';
  const display=ids=>'資料'+ids.map(id=>1+sources.catalog.findIndex(c=>c.id===id)).join('＋');
  const items=['受付時刻','会場'];
  $('why').textContent=ready?display(chosen.ids)+'を採用。入力は'+chosen.used+'バイトで、予備を除き'+(cap-12-chosen.used)+'バイト残ります。':
    chosen.reason==='requiredTooLarge'?'依頼と必須条件だけで上限を超えます。':
    chosen.status==='missing'?chosen.missing.map(i=>items[i]).join('と')+'の出典がありません。':
      '上限内に二つの答えがそろわないため、送信を止めます。';
  $('meters').replaceChildren();
  for(const option of [4,3]){
    const candidate=sources.cases[option].at(-1);
    const best=ready&&chosen.ids.join()===candidate.ids.join();
    const status=(mask&option)!==option?'使用不可':candidate.used+12>cap?'上限超過':best?'採用':'予算内';
    const row=element('div','',best?'source-cost best':'source-cost');
    const label=element('div','','meter-label'),track=element('div','','track');
    const bar=element('i','');
    bar.style.width=(candidate.used/400*100)+'%';
    track.append(bar);
    label.append(element('span',display(candidate.ids)+' ・ '+status),element('span',candidate.used+' バイト'));
    row.append(label,track);
    $('meters').append(row);
  }
}
function resetSources(){
  for(const box of inputs)box.checked=true;
  $('cap').value='250';
  $('wire').open=false;
  showSources();
}
$('cap').addEventListener('input',showSources);
$('again').addEventListener('click',resetSources);
resetSources();
