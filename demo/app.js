'use strict';
(() => {
  const kp=KamiPrompt, $=id=>document.getElementById(id);
  const elem=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  const langParam=new URLSearchParams(location.search).get('lang');
  let lang=['ja','en'].includes(langParam)?langParam:(navigator.language.startsWith('ja')?'ja':'en');
  let t=words[lang], current='coast', page='edit', role='explore', record=1;
  const states={}, undo={}, waiting={}, shared=new Set(kp.roles);
  let artKey='', composing=false;
  const active=()=>states[current];
  const say=text=>{$('message').textContent=text; $('manual').hidden=true};
  function sample(name) {
    const coast=name==='coast', a=coast?t.basics:t.valley;
    const work=coast?t.workCoast:t.workRail;
    return kp.start({work, goal:a[0], input:a[1],
      required:[{id:1,key:'format',value:a[2]},{id:2,key:'limit',value:a[3]}],
      choices:[{id:'blue',key:'subject',value:a[4]},{id:'red',key:'subject',value:a[5]},
        {id:'dawn',key:'light',value:a[6]},{id:'night',key:'light',value:a[7]}],
      adopted:[coast?'blue':'red','dawn'], rejected:[], vocabulary:[a[8]], questions:[a[9]], supplement:a[10],
      topics:['contrast'], notes:[
        {id:'margin',source:'verified',scope:'library',topic:'contrast',recipients:['explore'],text:a[11]},
        {id:'earlier',source:'human',scope:'work',work,version:0,topic:'contrast',recipients:kp.roles,text:t.previousNote},
        {id:'other',source:'human',scope:'work',work:coast?t.workRail:t.workCoast,version:1,topic:'contrast',recipients:kp.roles,text:a[12]},
        {id:'guess',source:'model',scope:'library',topic:'contrast',recipients:kp.roles,text:a[13]}]});
  }
  function install(name,data){
    states[name]=data;
    undo[name]=[];
  }
  function change(action,value) {
    let s=active();
    if(action==='seal' && !s.sealed){
      const issued=kp.request(s,'explore');
      waiting[current]=issued.ticket;
      s=issued.state;
    }
    const next=kp.decide(s,action,value);
    if(next===s)return;
    if(action!=='seal' && action!=='reopen'){
      undo[current].push(s);
      if(undo[current].length>60)undo[current].shift();
    }
    states[current]=next;
    say(action==='seal'?t.sealed:'');
    renderEdit();
  }
  function makeButton(title,pressed,handler){
    const b=elem('button',title);b.type='button';
    b.setAttribute('aria-pressed',String(pressed));
    b.addEventListener('click',handler);
    return b;
  }
  function renderChoices(s){
    const root=$('pick'), prior=document.activeElement?.id;
    root.replaceChildren();
    for(const key of new Set(s.choices.map(x=>x.key))){
      const row=elem('div',undefined,'pickrow');
      row.append(elem('h3',t[key]));
      for(const choice of s.choices.filter(c=>c.key===key)){
        const {id,value}=choice, yes=s.adopted.includes(id), no=s.rejected.includes(id);
        const pair=elem('div',undefined,'pair'+(yes?' yes':no?' no':''));
        const pick=makeButton(value,yes,()=>change(yes?'clear':'adopt',id));
        pick.id='adopt-'+id;
        pick.prepend(elem('span', yes?'✓':'', 'tick'));
        pick.setAttribute('aria-label',value+' · '+(yes?t.remove:t.yes));
        const reject=makeButton(no?'↶':'×',no,()=>change(no?'clear':'reject',id));
        reject.id='reject-'+id;reject.title=(no?t.restore:t.reject)+' · '+value;
        reject.setAttribute('aria-label',reject.title);
        pick.disabled=reject.disabled=!!s.sealed;
        pair.append(pick,reject);row.append(pair);
      }
      root.append(row);
    }
    if(prior && root.contains($(prior)))$(prior).focus({preventScroll:true});
  }
  function renderEdit() {
    const s=active(), locked=!!s.sealed;
    const custom=current.startsWith('custom'), packet=kp.project(s,'integrate');
    $('view').hidden=custom;
    $('art').classList.toggle('plain',custom);
    const subject=s.adopted.find(x=>['blue','red'].includes(x));
    const light=s.adopted.find(x=>['dawn','night'].includes(x));
    const key=[current,subject,light].join('-');
    if(!custom && key!==artKey)drawPrint($('view'),current,subject,light);
    artKey=key;
    $('view').setAttribute('aria-label', [current==='coast'?t.coastLabel:t.railLabel,...packet.selected.map(x=>x.value)].join(' · '));
    $('caption').textContent=custom?t.noArt:s.work;
    renderChoices(s);
    $('sheet').classList.toggle('sealed',locked);
    $('stamp').textContent=(locked?t.locked:t.editing)+' · '+String(s.version).padStart(2,'0');
    $('input').readOnly=locked;
    if(!composing && $('input').value!==s.input)$('input').value=s.input;
    $('goal').textContent=s.goal;
    $('required').replaceChildren(...packet.required.map(x=>elem('li',x.value)));
    $('chosen').replaceChildren(...packet.selected.map(x=>elem('li',x.value)));
    if(!packet.selected.length)$('chosen').append(elem('li',t.nothing,'muted none'));
    $('confirm').textContent=locked?t.unlock:t.lock;
    $('undo').disabled=locked||!undo[current].length;
    $('pickHint').textContent=locked?t.protected:t.hint;
    $('manual').value=(s.sealed||kp.complete(s)).text;
    $('scene').replaceChildren(...Object.keys(states).map(name=>new Option(name.startsWith('custom')?states[name].work:t[name],name)));
    $('scene').value=current;
  }
  $('scene').addEventListener('change',e=>{current=e.target.value;say('');renderEdit()});
  $('undo').onclick=()=>{
    const s=active();
    if(s.sealed||!undo[current].length)return;
    const old=undo[current].pop();
    states[current]={...old, version:s.version+1, serial:s.serial, pending:{}, replies:{}};
    say(''); renderEdit();
  };
  $('input').oncompositionstart=()=>{composing=true;$('confirm').disabled=true};
  $('input').oncompositionend=()=>{composing=false;$('confirm').disabled=false;change('input',$('input').value)};
  $('input').oninput=()=>{if(!composing)change('input',$('input').value)};
  $('confirm').onclick=()=>{if(!composing)change(active().sealed?'reopen':'seal')};
  $('late').onclick=()=>{
    // Exercise a real ticket against a sealed state or a disposable, superseded copy.
    const s=active();
    let target=s, ticket=waiting[current];
    if(!s.sealed){
      const issued=kp.request(s,'explore');
      target=kp.decide(issued.state,'input',s.input+' ');
      ticket=issued.ticket;
    }
    const result=kp.receive(target,ticket,'Late suggestion');
    if(result!==target)throw new Error('Stale proposal accepted');
    say(s.sealed?t.kept:t.stale);
  };
  $('copy').onclick=async()=>{
    const s=active(), text=(s.sealed||kp.complete(s)).text;
    try {
      await navigator.clipboard.writeText(text);
      if(active()===s)say(t.copied);
    } catch {
      if(active()!==s)return;
      say(t.manual); $('manual').value=text;$('manual').hidden=false;$('manual').select();
    }
  };
  $('compose').onclick=()=>{$('error').textContent='';$('modal').showModal()};
  $('cancel').onclick=()=>$('modal').close();
  $('custom').onsubmit=e=>{
    e.preventDefault();
    const form=new FormData(e.target);
    const [idea,fixed,a,b]=['idea','fixed','a','b'].map(k=>String(form.get(k)).trim());
    if(!idea||!fixed||!a||!b||a===b){$('error').textContent=t.invalid;return}
    const name='custom'+(1+Object.keys(states).filter(k=>k.startsWith('custom')).length);
    current=name;
    install(name,kp.start({work:t.pin+' '+name.slice(6),goal:t.customGoal,input:idea,
      required:[{id:1,key:'condition',value:fixed}],
      choices:[{id:'A',key:'option',value:a},{id:'B',key:'option',value:b}],
      vocabulary:[t.customVocab],questions:[t.customCheck],supplement:t.customExtra}));
    $('modal').close();e.target.reset();say('');renderEdit();$('adopt-A').focus();
  };
  function renderRoute(){
    const s=active(), p=kp.project(s,role);
    const selected=new Set(p.selected.map(x=>x.id));
    const rejected=new Set(s.rejected);
    const audit=kp.references(s,role).audit;
    const all={work:s.work,version:s.version,goal:s.goal,input:s.input,required:s.required,
      selected:p.selected, rejected:s.choices.filter(c=>rejected.has(c.id)),
      unselected:s.choices.filter(c=>!selected.has(c.id)&&!rejected.has(c.id)),
      vocabulary:s.vocabulary,questions:s.questions,supplement:s.supplement};
    if(s.notes?.length)all.references=s.notes.map(({id,source,text})=>({id,source,text}));
    $('allPacket').textContent=JSON.stringify(all,null,2);
    $('roles').replaceChildren(...kp.roles.map(r=>makeButton(t[r],r===role,()=>{
      role=r;renderRoute();$('roles').children[kp.roles.indexOf(r)].focus({preventScroll:true});
    })));
    $('roleTask').textContent=t[role+'Task'];
    const size=kp.bytes(p).toLocaleString(lang)+' B';
    $('weight').textContent=size;
    $('fields').replaceChildren();
    function field(key, text) {
      const div=elem('div',undefined,'field');
      div.append(elem('strong',t[key]),elem('span',text||'—'));
      $('fields').append(div);
    }
    field('work',p.work+' · '+t.version+' '+p.version);
    field('goal',p.goal);field('original',p.input);
    field('required',p.required.map(x=>x.value).join(' / '));
    field('chosen',p.selected.map(x=>x.value).join(' / '));
    const key=kp.fields[role];field(key,[p[key]].flat().join(' / '));
    if(p.references)field('references',p.references.map(x=>x.text).join(' / '));
    $('packet').textContent=JSON.stringify(p,null,2);
    $('audit').replaceChildren();
    function outside(text,reason){
      const li=elem('li');li.append(elem('span',text),elem('small',t[reason]));$('audit').append(li);
    }
    for(const c of s.choices)if(!selected.has(c.id))outside(c.value,rejected.has(c.id)?'rejected':'unselected');
    for(const r of kp.roles)if(r!==role)outside(t[kp.fields[r]],'recipient');
    for(const row of audit)if(row.reason!=='used')outside(s.notes.find(x=>x.id===row.id).text,row.reason);
    $('allBytes').textContent=kp.bytes(all).toLocaleString(lang)+' B';
    $('roleBytes').textContent=size;
    renderRecord();
  }
  function renderRecord(){
    const records=recordings[lang], row=records[record], policy=$('policy').value;
    const get=(r,key)=>key==='scoped' && policy==='first' && r.matched ? r.matched : r[key];
    const paired=records.filter(r=>get(r,policy).output && get(r,'scoped').output);
    const count=key=>paired.filter(r=>r.forbidden.some(word=>get(r,key).output.includes(word))).length;
    $('example').replaceChildren(...records.map((r,i)=>
      new Option(String(i+1).padStart(2,'0')+' · '+r.name,String(i))));
    $('example').value=String(record);
    $('before').textContent=t[policy==='first'?'first':'topicOnly'];
    $('findings').textContent=t.summary+'　'+count(policy)+' / '+paired.length+' → '+count('scoped')+' / '+paired.length;
    $('missingPairs').textContent=paired.length===records.length?'':t.paired+' '+(records.length-paired.length);
    $('wanted').textContent=t.desired+'　'+row.expected.join(' ・ ');
    function show(key,side,target){
      const {notes,output,failure}=get(row,key);
      $(side+'Notes').replaceChildren(...notes.map(n=>elem('li',n)));
      $(side+'Notes').setAttribute('aria-label',t.refs);
      // Mark exact phrases only. Never interpret a reply as HTML.
      let parts=[failure?t.noReply:output];
      for(const word of row.forbidden){
        parts=parts.flatMap(p=>typeof p!=='string'?[p]:p.split(word).flatMap((piece,i)=>i?[elem('mark',word),piece]:[piece]));
      }
      $(target).replaceChildren(...parts);
      const missing=row.expected.filter(word=>!output.includes(word));
      $(side+'Score').textContent=failure?failure:missing.length?t.missing+'　'+missing.join(' ・ '):t.allFound;
    }
    show(policy,'before','topic');
    show('scoped','after','scoped');
  }
  $('example').onchange=e=>{record=Number(e.target.value);renderRecord()};
  $('policy').onchange=renderRecord;
  function renderMath(){
    const points=[[220,36],[100,36+120*Math.sqrt(3)],[340,36+120*Math.sqrt(3)]];
    const selected=[], ns='http://www.w3.org/2000/svg';
    function svg(tag,props){
      const el=document.createElementNS(ns,tag);
      for(const [k,v] of Object.entries(props))el.setAttribute(k,v);
      return el;
    }
    $('sites').replaceChildren();$('vertices').replaceChildren();
    kp.roles.forEach((r,i)=>{
      const active=shared.has(r), [x,y]=points[i];
      if(active)selected.push(points[i]);
      const b=makeButton(t[r],active,()=>{
        if(active)shared.delete(r);else shared.add(r);
        renderMath();
        const controls=Array.from($('sites').children);
        (controls[i].disabled?controls.find(c=>!c.disabled):controls[i]).focus({preventScroll:true});
      });
      b.disabled=active && shared.size===1; $('sites').append(b);
      const circle=svg('circle',{cx:x,cy:y,r:9,class:active?'in':'out'});
      const label=svg('text',{x,y:i===0?y-20:y+27,'text-anchor':'middle'});
      label.textContent=t[r];$('vertices').append(circle,label);
    });
    $('hull').setAttribute('points',selected.map(x=>x.join(',')).join(' '));
    const n=Number($('alphabet').value), sites=selected.map(([x,y])=>[(x-100)/240,(y-36)/240]);
    const show=num=>Number(num.toFixed(5)).toLocaleString(lang);
    $('cost').textContent=show(kp.price(sites,2))+' × '+Math.log2(n)+' = '+show(kp.price(sites,n));
    $('formula').textContent=t.formula+'\n'+[null,t.one,t.two,t.three][sites.length];
  }
  $('alphabet').onchange=renderMath;
  function showPage(name,move){
    page=name;
    document.querySelectorAll('main > section').forEach(s=>{s.hidden=s.id!==page});
    document.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(page===b.dataset.page)));
    if(page==='route')renderRoute();else if(page==='math')renderMath();else renderEdit();
    if(move){const h=$(page).querySelector('h1');h.tabIndex=-1;h.focus({preventScroll:true});scrollTo(0,0)}
  }
  function language(next){
    lang=next;t=words[lang];document.documentElement.lang=lang;
    document.title='KamiPrompt · '+t.heading;
    $('ja').setAttribute('aria-pressed',String(lang==='ja'));$('en').setAttribute('aria-pressed',String(lang==='en'));
    document.querySelectorAll('[data-t]').forEach(el=>el.textContent=t[el.dataset.t]);
    for(const key of ['coast','rail']){
      if(!states[key] || states[key].version===1 && !states[key].sealed)install(key,sample(key));
    }
    say('');showPage(page,false);
  }
  $('ja').onclick=()=>language('ja');$('en').onclick=()=>language('en');
  document.querySelectorAll('[data-page],[data-go]').forEach(b=>b.onclick=()=>showPage(b.dataset.page||b.dataset.go,true));
  language(lang);
})();
