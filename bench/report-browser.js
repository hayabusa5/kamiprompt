'use strict';
const byId=id=>document.getElementById(id);
const cases=[...document.querySelectorAll('#questions details')];
const views=[...document.querySelectorAll('button[data-view]')];
const q=byId('q'), mode=byId('filter');
const normalize=t=>t.normalize('NFKC').toLowerCase().trim();
let view='initial';
function filterQuestions() {
  const term=normalize(q.value);
  let found=0;
  for(const item of cases) {
    item.hidden=item.dataset.suite!==view || !normalize(item.dataset.search).includes(term) ||
      (!!mode.value&&!item.dataset.tags.split(' ').includes(mode.value));
    if (item.hidden) item.open=false;
    else found++;
  }
  byId('count').textContent=found?found+'問':'該当なし';
}
function switchSuite(next){
  view=next;
  for(const button of views) button.setAttribute('aria-pressed',String(button.dataset.view===view));
  for(const option of mode.options){
    const x=option.value;
    const off=view==='initial'?['pair','gain','drop'].includes(x):['miss','extra','win','loss'].includes(x);
    option.hidden=option.disabled=off;
  }
  q.value='';
  mode.value='';
  for(const item of cases) item.open=false;
  filterQuestions();
}
for(const button of views) button.addEventListener('click',()=>switchSuite(button.dataset.view));
q.addEventListener('input',filterQuestions);
mode.addEventListener('change',filterQuestions);
byId('reset').addEventListener('click',()=>switchSuite(view));
switchSuite('initial');
