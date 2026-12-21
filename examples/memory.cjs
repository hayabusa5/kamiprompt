'use strict';

const {createMemory}=require('../src/index.js');

const memory=createMemory({notes:[{id:'brief',text:'Keep the title short.'}]});
const result=memory.apply(memory.revision,[
  {op:'put',note:{id:'deadline',text:'Review before Friday.'}},
  {op:'pause',id:'brief'}
]);
console.log(result);
console.log(memory.snapshot());
