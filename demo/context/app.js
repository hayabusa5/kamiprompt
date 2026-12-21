// The document is standalone. User strings only enter text nodes.
const $=id=>document.getElementById(id);
const label={used:'採用',budget:'容量を超過',limit:'件数の上限',rank:'上位4件の外',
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
  const ranked=$('search').value==='rank';
  const result=input?packContext({...base,input,...snapshot},$('role').value,{
    maxBytes,...(ranked?{searchLimit:4}:{})
  }):null;
  $('amount').textContent=maxBytes+' バイト';
  $('add').disabled=!$('new').value.trim();
  $('fixed').replaceChildren();
  $('used').replaceChildren();
  $('goal').textContent=input||'質問を入力してください。';
  $('message').textContent='';
  $('change').textContent=message;
  $('alert').hidden=true;
  $('copy').disabled=!result;
  const packet=result?.packet;
  if(packet) {
    for(const entry of packet.required)putText('必須',entry);
    for(const entry of packet.selected)putText('採用済み',entry);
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
  if(result&&!refs.length)$('used').append(element('p',maxBytes?'条件に合い、上限に収まるメモはありません。':'上限がゼロなので、参考メモは渡しません。','hint'));
  if(input==='雨具の貸し出しはあるか'&&refs.some(n=>n.id===1)){
    $('alert').textContent='質問は雨具ですが、「貸し出し」で本の案内も一致しました。文字検索の弱点です。下のメモ1を休止して、渡す内容の違いを見てください。';
    $('alert').hidden=false;
  }
  const output=result?($('compact').checked?result.prompt:JSON.stringify(packet)):'';
  $('json').textContent=output;
  $('total').textContent='入力全体 '+new TextEncoder().encode(output).length+' バイト';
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
for(const id of ['request','role','bytes','search','compact'])$(id).addEventListener('input',()=>render());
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
