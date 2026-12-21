'use strict';
function note(id,entry) {
  return {id,topic:'図書室',source:'human',scope:'library',recipients:['guide','staff'],
    referenceStatus:'verified',decisionStatus:'uncommitted',expired:false,localPermission:true,...entry};
}
function room(data) {
  const {entries,...brief}=data;
  return {...brief,notes:entries.map((e,i)=>note(i+1,e))};
}
module.exports={note,room};
