import {samples as pairs,rows as pairRows} from './context60/fixture.mjs';
import {inspect,evaluate60} from './answers60/score.mjs';
import {records as pairRecords} from './answers60/plan.mjs';
import {prepare,scoreOrder} from './order60/score.mjs';
import {records as orderRecords} from './order60/plan.mjs';
import {compareJoint} from './joint/score.mjs';
import {diagnose} from './validation100/paired.mjs';
import {evaluateValidation} from './validation100/score.mjs';
import {records as validationRecords,arms} from './validation100/plan.mjs';
import {semantic} from './pool100/semantic.mjs';
import {replayPool} from './pool100/replay.mjs';

export function retentionText({requiredKept,answers},n){
  return '必須条件を保持した指示は'+n(requiredKept)+' / '+n(answers)+'件でした。';
}

export async function more({table,line,n,ms,html,num}){
  const {result:check,rows}=await evaluateValidation();
  const {vsCurrent:diagnostics,appleVsSearch:compared}=diagnose(rows);
  const follow=await evaluate60(),order=await scoreOrder();
  const pool=await replayPool(),embeddings=semantic();
  const vnames={current:'旧版 0.1',standard:'0.2 通常',rank4:'検索上位4',apple:'Apple 複数',rank4Apple:'検索上位4＋Apple'};
  const cnames={current:'旧版 0.1',compact:'短縮',appleAll:'Apple 複数',compactAppleAll:'短縮＋Apple 複数',
    last:'依頼を末尾',repeat:'冒頭と末尾',lastApple:'末尾＋Apple',repeatApple:'冒頭と末尾＋Apple'};
  const verifyTable=table(['渡し方','回答合格','直接','言い換え','根拠2件','見送り','4問とも合格','改善','悪化','失敗'],
    arms.map(k=>{
      const r=check.methods[k],b=r.byKind;
      return line(vnames[k],[num(r.joint,100),b.direct,b.paraphrase,b.pair,b.missing,num(r.fullScenes,25),
        k==='current'?'—':r.wins.length,k==='current'?'—':r.losses.length,r.failed],
        k==='standard'?'default':'');
    }).join(''));
  const recallTable=table(['渡し方','必要を回収','余分なメモ','却下の混入','選択が一致','判定回数','JSONのみ','全入力','1問の時間の中央値'],
    arms.map(k=>{
      const r=check.methods[k];
      return line(vnames[k],[num(r.hit,100),r.extra,r.rejected,num(r.exact,100),r.judgeCalls,
        n(r.json),n(r.withJudgeInput),ms(r.medianMs)],k==='standard'?'default':'');
    }).join(''));
  const table60=table(['渡し方','回答合格','見送り','根拠1件','根拠2件','両問とも合格','JSONのみ','全入力','合計時間'],
    Object.entries({...follow.methods,...order.methods}).map(([k,v])=>
      line(cnames[k],[num(v.joint,60),num(v.byNeeded[0],18),num(v.byNeeded[1],24),num(v.byNeeded[2],18),num(v.both,30),
        n(v.json),n(v.withJudgeInput),ms(v.totalMs)],order.methods[k]?'post':'')).join(''));
  const pnames={stored:'記録順',rank1:'上位1',rank4:'上位4',rank8:'上位8',apple1:'上位1＋Apple',apple4:'上位4＋Apple',apple8:'上位8＋Apple'};
  const poolTable=table(['探し方','選別前に回収','最終的に回収','余分なメモ','見送り成功','集合が一致','判定回数'],
    Object.entries(pool.methods).map(([k,v])=>line(pnames[k],[num(v.inPool,60),num(v.hit,60),v.extra,
      num(v.skip,40),num(v.exact,100),v.calls])).join(''));
  const embTable=table(['探し方','上位1','上位4','上位8'],[
    line('文字の重み付け',embeddings.limits.map(k=>num(pool.methods['rank'+k].inPool,60))),
    ...Object.entries(embeddings.metrics).map(([method,m])=>line(({mean:'文章の平均ベクトル',tokens:'語ごとの最大類似度',
      combined:'意味検索2方式の順位を統合'})[method],m.map(v=>num(v,60))))
  ].join(''));
  const batched=await compareJoint();
  const labels={context100:'最初の100問',context60:'追試60問',validation100:'確認100問'};
  const orderEffects=table(['問題集','両方向成功時の選択差','正順だけ失敗','逆順だけ失敗','両方失敗','失敗を含む出力差'],
    Object.entries(batched).map(([k,b])=>line(labels[k],[num(b.changed.length,b.comparable),
      b.orderFailures.forwardOnly.length,b.orderFailures.reverseOnly.length,b.orderFailures.both.length,
      num(b.outputChanged.length,b.joint.calls)])).join(''));
  const batchTable=table(['問題集','判定の単位','選択が一致','必要を回収','余分','失敗','入力','選別の合計時間'],
    Object.entries(batched).map(([k,b])=>['singleCalls','joint','reverse'].map((mode,i)=>{
      const v=b[mode];
      return line(labels[k],[['1件ずつ','一括','一括・逆順'][i],num(v.correct,k==='context60'?60:100),
        num(v.found,v.need),v.extra,v.errors,n(v.input),ms(v.ms)],i?'post':'');
    }).join('')).join(''));
  const other=[
    '<h3 class="subhead">同じ60問で、回答も確認する</h3>',
    '<p>必要な情報が2件なら、どちらか一方だけを答えても通りません。通常形式の47問に対し、短縮だけの方式は43問でした。下4行は同じメモを使い、依頼の位置と繰り返しだけを変えた後続の探索です。</p>',
    table60,'<p class="fine">回答用の入力は同じ端末内モデルで計測。複数の根拠番号を出す形式に変えたため、最初の100問と点数は合算できません。4方式ずつ計480回答。二つの試験の計'+n(follow.distinct+order.novel)+'種類の文を二重採点しました。</p></section>',
    '<section id="pool"><span class="index">04</span><h2>話題を教えず、200件から探す</h2>',
    '<p>最初の100問のメモをまとめ、版や権限などで除外した後の180件から依頼文で探します。上位8件に入らなかった正解は、後のAIにも選べません。調べたのは元の根拠を回収できたかで、別の設問に同等の情報があっても出所が違えば余分としました。</p>',
    poolTable,'<p class="fine">1・4件の判定は上位8件の実測を再利用しています。最終的な参考配列は384バイト以内。記録順の選別前は、全許可メモ中にある正解の総数です。</p>',
    '<h3 class="subhead">端末内の日本語ベクトルで探した場合</h3>',
    '<p>同じ180件で検索直後の回収数を比較しました。下3行は研究用で、通常の処理には組み込んでいません。見送りの判定や回答生成はこの表に含みません。</p>',embTable,'</section>',
    '<section id="validation"><span class="index">05</span><h2>条件を固定し、別の100問で確認</h2>',
    '<p>新たな25場面に4問ずつ。1問につき8件の候補から、本人が却下した1件と範囲外の1件を除きます。直接の質問、言い換え、根拠2件、見送りは各25問。最初の100問と合算しません。</p>',
    verifyTable,'<p class="fine">改善・悪化は旧版との比較。失敗は選別または回答時のエラーがあった設問数です。検索とAppleを組み合わせた条件では、同じ候補の判定記録を使いました。</p>',
    recallTable,'<p class="note">'+retentionText(check,n)+'設問ごとに同じ回答をまとめた'+check.distinct+'件をAIで二重採点し、'+check.agreement+'件で一致。残りは根拠と文を照合しました。各場面の4問は同じ情報を共有するため、独立な試行とは見なせません。</p>',
    '<h3 class="subhead">文字検索と Apple の差はどこにあるか</h3>',
    '<p>文字検索から Apple 複数に替えると'+compared.gains+'問改善、'+compared.drops+'問悪化しました。場面ごとの合格数で比べると、改善'+compared.up+'、悪化'+compared.down+'、同点'+compared.tied+'です。どちらが優れるかを断定できる差ではありません。</p>',
    '<p>根拠が2件必要な25問のうち、2件とも渡せたのは文字検索で'+diagnostics.rank4.bothDelivered+'問、Apple 複数で'+diagnostics.apple.bothDelivered+'問。それでも合格はそれぞれ'+diagnostics.rank4.bothPassed+'問、'+diagnostics.apple.bothPassed+'問でした。</p>',
    '<h3 class="subhead">まとめて判定すれば速くなるか</h3>',
    '<p>ここからは結果を見た後の追加分析です。個別判定をまとめると時間は短くなりました。確認試験で正順と逆順の両方に成功した'+batched.validation100.comparable+'問のうち'+batched.validation100.changed.length+'問で採否が変わりました。失敗による見送りも含めた出力差を別に示します。通常の判定は1件ずつ行います。</p>',
    orderEffects,
    batchTable,'<p class="fine">判定単独の実測です。選択が一致した件数は必要なメモだけを正しく残せた問数です。この試験では回答は生成していません。エラーと不正な番号は見送って不合格にしました。</p></section>'
  ].join('\n');
  const fmt=nums=>nums.join('・')||'なし';
  const short=(suite,id,request,notes,expected,variants,tags)=>{
    const label=expected.length?'メモ '+fmt(expected):'見送り';
    const metadata={rejected:'却下済み',other:'別案件',old:'旧版',role:'担当外'};
    const memo=notes.map(note=>{
      const txt=typeof note==='string'?note:note.text;
      return '<li>'+html(txt)+(metadata[note.gate]?' <mark>'+metadata[note.gate]+'</mark>':'')+'</li>';
    }).join('');
    const search=[id,request,...notes.map(x=>x.text??x)].join(' ');
    const answers=variants.map(([name,f])=>{
      const v=f.answer;
      const why=f.failed?'処理失敗':!f.support?'根拠番号または回答形式が不一致':!f.content?'内容が依頼を満たしていない':'';
      return '<tr><th scope="row">'+html(name)+'</th><td>'+fmt(f.chosen)+'</td><td class="sentence">'+html(v.failure||v.text)+
        '<small>根拠 '+html(fmt(v.evidence??[]))+(why?' ・ '+why:'')+'</small></td><td class="'+
        (f.ok?'pass':'fail')+'">'+(f.ok?'合格':'不合格')+'</td><td>'+n(f.tokens)+'</td></tr>';
    }).join('');
    return '<details hidden data-suite="'+suite+'" data-search="'+html(search)+'" data-tags="'+tags.join(' ')+'"><summary><span>'+
      html(id)+'</span><b>'+html(request)+'</b><small>'+label+'</small></summary><div class="detail"><ol>'+memo+
      '</ol><p><b>正解は'+label+'。</b></p>'+table(['方式','渡したメモ','回答と参照した根拠','採点','JSON'],answers,'answers')+'</div></details>';
  };
  const flags=(gold,a,x,all)=>[gold.length?'need':'skip',gold.length===2?'pair':'',!a.ok&&x.ok?'gain':'',
    a.ok&&!x.ok?'drop':'',all.some(v=>v.failed)?'error':''];
  const newCards=validationRecords('input.jsonl').map(({questions,notes})=>questions.map(q=>{
    const r=rows[q.id],g=r.current.gold;
    return short('validation',q.id,q.request,notes,g,arms.map(k=>[vnames[k],r[k]]),
      flags(g,r.current,r.apple,Object.values(r)));
  }).join('')).join('');
  const scored=new Map([...pairRecords('ratings.jsonl'),...orderRecords('ratings.jsonl')].map(x=>[x.key,x.pass]));
  const pitems=[...(await inspect()).items,...(await prepare()).items];
  const pkey=pairRows('gold.jsonl');
  const pairCards=pairs.map((p,i)=>{
    const v=pitems.filter(x=>x.idx===i);
    const byMethod=Object.fromEntries(v.map(x=>[x.method,{...x,chosen:(JSON.parse(x.body).references??[]).map(n=>n.id),
      failed:!!x.answer.failure,content:!!scored.get(x.key),ok:x.support&&scored.get(x.key)}]));
    const g=pkey[i].gold;
    return short('pairs',p.id,p.request,p.notes,g,Object.entries(cnames).map(([k,n])=>[n,byMethod[k]]),
      flags(g,byMethod.current,byMethod.appleAll,v));
  }).join('');
  return {other,cards:newCards+pairCards,check};
}
