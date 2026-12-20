/* Two original, deterministic postcard studies. All coordinates are local to this print. */
'use strict';
function drawPrint(canvas, scene, hue, light) {
  const W=1200,H=520, night=light==='night', dawn=light==='dawn';
  canvas.width=1800; canvas.height=780;
  const g=canvas.getContext('2d', {willReadFrequently:true});
  g.scale(1.5,1.5);
  let seed=394;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const paper=night?'#d5d5bc':'#fff1ca', ink=night?'#0b202d':'#113c40';
  const deep=night?'#112c3e':'#1c5658', foam=night?'#75aaa8':'#9ecab9';
  const paint=hue==='red'?'#c4452b':hue==='blue'?'#16465b':'#7d8a77';
  const sun=night?'#ffe2a3':dawn?'#eb6036':'#eff8df';
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  function disc(x,y,r,c){g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=c;g.fill()}
  function path(pts,c,width=0){
    g.beginPath();g.moveTo(...pts[0]);
    for (const p of pts.slice(1))g.lineTo(...p);
    if(width){g.strokeStyle=c;g.lineWidth=width;g.stroke()}
    else {g.closePath();g.fillStyle=c;g.fill()}
  }
  const start=night?'#0e2b43':dawn?'#97c4bd':'#84babe';
  const sky=g.createLinearGradient(0,0,0,340);
  sky.addColorStop(0,start);sky.addColorStop(.7,night?'#46657c':dawn?'#ffdab0':'#dce5ca');
  sky.addColorStop(1,night?'#d7927d':dawn?'#f8b47f':'#f4e6c5');
  rect(0,0,W,H,sky);
  const sx=scene==='rail'?790:322, sy=night?119:192;
  if(night)for(let i=0;i<125;i++) {const x=random()*W,y=random()*235;disc(x,y,random()*1.55+.4,paper)}
  disc(sx,sy,night?58:94,sun);
  for(let l=0;l<14;l++){
    g.globalAlpha=night?.08:.29;
    let x=random()*W-120, y=50+random()*203;
    for(let i=0;i<10;i++) {
      const w=random()*165;
      rect(x+random()*155,y+random()*10,w,random()*2+1,paper);
    }
  }
  g.globalAlpha=1;
  function ridge(y,amp,c,phase) {
    const pts=[[0,H]];
    for(let x=0;x<=W;x+=4){
      const f=x/135+phase;
      pts.push([x,y-amp*(Math.sin(f)+.43*Math.cos(f*2.7)+.17*Math.cos(f*4.2)+.07*Math.sin(f*12)) - random()*6]);
    }
    path([...pts,[W,H]],c);
  }
  ridge(277,37,night?'#495c72':'#82aaa0',1);
  ridge(313,45,night?'#30495f':'#4e8782',2);
  ridge(337,35,night?'#253c50':'#33716e',1.6);
  function pine(x,y,h,c){
    rect(x-h*.018,y-h,h*.036,h,c);
    for(let k=0;k<6;k++){
      const t=k*.117,w=h*(.061+t*.26);
      path([[x,y-h+h*t],[x-w,y-h+h*(t+.32)],[x,y-h+h*(t+.27)],[x+w,y-h+h*(t+.32)]],c);
    }
  }
  function ocean(startY) {
    const sea=g.createLinearGradient(0,startY,0,H);
    sea.addColorStop(0,night?'#497287':'#438986');
    sea.addColorStop(1,deep);rect(0,startY,W,H-startY,sea);
    for(let i=0;i<650;i++){
      let f=random(),x=random()*W,y=startY+f*(H-startY);
      g.globalAlpha=.1+random()*.55;
      rect(x,y,random()*(10+f*94),1+random()*2,random()<.72?foam:ink);
    }
    for (let i=0;i<120;i++){
      const dy=random()*(H-startY),x=sx+(random()-.5)*(35+.91*dy);
      g.globalAlpha=.2+random()*.61;rect(x,startY+dy,3+random()*38,1+random()*3,i%4===0?sun:paper);
    }
    g.globalAlpha=1;
  }
  if(scene==='coast'){
    ocean(325);
    path([[0,269],[88,272],[190,313],[241,329],[244,335],[0,343]],deep);
    path([[0,321],[172,335],[230,345],[146,349],[160,352],[0,356]],ink);
    for(let i=0;i<45;i++){const x=random()*178;pine(x,284+x*.21,12+random()*34,deep)}
    const cliff=[[427,520],[487,489],[513,461],[592,442],[652,406],[705,398],[749,362],[840,346],[934,338],[1036,306],[1200,273]];
    path([...cliff,[1200,H]],ink);
    path([...cliff,[1200,367],[1015,386],[840,415],[759,407],[562,484]],deep);
    path([[656,405],[750,358],[947,333],[1101,311],[849,359],[779,378],[786,395],[739,389]],night?'#74765c':'#d4a455');
    for(let i=0;i<86;i++){const x=941+random()*290,y=351-(x-940)*.21;pine(x,y,16+random()*(29+(x-945)*.25),i%4?ink:deep)}
    for(let i=0;i<135;i++){let x=514+random()*690,y=501-(x-514)*.2+random()*135;g.globalAlpha=random()*.58;path([[x,y],[x+18,y-4],[x+34+random()*41,y-14],[x+15,y+2]],i%5===0?'#cea36a':deep)}
    g.globalAlpha=1;
    g.save();g.translate(833,0);
    const lit=night?'#ffdd85':'#fce8a2';
    g.globalAlpha=night?.34:.17;
    path([[-18,119],[-656,99],[-656,231],[-18,139]],lit);
    g.globalAlpha=1;
    // The lantern, gallery railings and masonry are drawn separately.
    path([[-34,160],[34,160],[55,351],[-54,351]],paper);
    path([[12,160],[34,160],[55,351],[20,351]],night?'#808f8b':'#b5bca2');
    for(const [y,w] of [[183,36],[269,45]]){
      path([[-w,y],[w,y],[w+4,y+39],[-w-4,y+39]],paint);
      g.globalAlpha=.19;path([[13,y],[w,y],[w+4,y+39],[17,y+39]],ink);g.globalAlpha=1;
    }
    for(let y=195;y<305;y+=42){rect(-6,y,10,16,ink);rect(-5,y+2,6,11,lit)}
    rect(-12,322,22,29,ink);disc(-1,322,11,ink);
    rect(-52,151,104,10,ink);path([[-49,161],[-36,174],[36,174],[49,161]],deep);
    rect(-27,108,54,40,ink);rect(-23,114,47,28,lit);
    for(let i=-12;i<22;i+=12)rect(i,113,2,31,deep);
    rect(-34,104,68,6,ink);path([[-34,104],[0,79],[34,104]],paint);
    rect(-2,60,4,23,ink);disc(0,75,5,ink);
    rect(-50,136,100,3,ink);for(let i=-50;i<=50;i+=10)rect(i,136,2,16,ink);
    rect(50,311,95,34,paper);path([[38,313],[61,290],[134,290],[155,313]],paint);
    rect(92,297,8,-18,ink);for(let x=61;x<143;x+=22)rect(x,322,11,14,ink);
    g.restore();
    for(let i=0;i<6;i++){let x=473+i*39,y=108+Math.sin(i*.86)*17+i*3;path([[x,y],[x+10,y+5],[x+19,y-3]],ink,2.6)}
  } else {
    ocean(356);
    for(let i=0;i<60;i++){let x=random()*W;pine(x,379,15+random()*59,deep)}
    g.save();g.translate(0,21);g.rotate(-.034);
    for(let x=-70;x<1250;x+=218){
      rect(x,330,26,213,ink);
      g.beginPath();g.moveTo(x+24,350);g.lineTo(x+24,460);
      g.bezierCurveTo(x+24,350,x+218,350,x+218,460);g.lineTo(x+218,348);
      g.fillStyle=ink;g.fill();
    }
    rect(0,329,1240,25,ink);rect(0,330,1230,4,paper);
    for(let x=0;x<1260;x+=14)rect(x,324,7,5,ink);
    for (let car=0;car<3;car++){
      const x=202+car*219;
      rect(x,254,213,63,paint);rect(x,249,213,8,ink);rect(x+31,241,56,8,deep);
      rect(x,265,213,31,paper);rect(x,305,213,4,paper);
      for(let j=0;j<9;j++)rect(x+6+j*23,269,17,22,j%4===1?ink:night?'#efa448':deep);
      for (const a of [28,179]){rect(x+a-15,316,32,5,ink);disc(x+a,318,8,ink)}
    }
    disc(853,303,5,sun);g.restore();
    for(let i=0;i<70;i++){const x=random()*W;pine(x,548,14+random()*40+Math.pow(Math.abs(x-600)/600,3)*186,ink)}
  }
  // Granulation follows the print, and is identical between selections.
  const img=g.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<img.data.length;i+=4){
    const delta=(random()-.5)*19;
    for(let j=0;j<3;j++)img.data[i+j]+=delta;
  }
  g.putImageData(img,0,0);
}
