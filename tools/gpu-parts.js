(async(label)=>{const R=game.renderer,gl=R.getContext(),X=gl.getExtension('EXT_disjoint_timer_query_webgl2'),P=game.post;game.paused=true;await new Promise(r=>setTimeout(r,120));
const one=()=>new Promise(async res=>{const q=gl.createQuery();gl.beginQuery(X.TIME_ELAPSED_EXT,q);R.info.reset();P.render(0);gl.endQuery(X.TIME_ELAPSED_EXT);const t=performance.now();const chk=()=>{if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){const v=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);res(v)}else if(performance.now()-t>1500)res(NaN);else setTimeout(chk,2)};setTimeout(chk,2)});
const med=async(n=7)=>{const v=[];await one();for(let i=0;i<n;i++)v.push(await one());v.sort((a,b)=>a-b);return v[n>>1]};
const base=await med(11);const out=[['ALL',base]];
const kids=game.scene.children.filter(c=>c.visible&&!c.isLight);const groups={};for(const c of kids){const k=(c.name||c.type).replace(/[-_ ]?\d+$/,'');(groups[k]||(groups[k]=[])).push(c)}
for(const k in groups){groups[k].forEach(c=>c.visible=false);out.push(['-'+k+' x'+groups[k].length,base-await med(5)]);groups[k].forEach(c=>c.visible=true)}
const au=R.shadowMap.autoUpdate;R.shadowMap.autoUpdate=false;out.push(['-shadow pass',base-await med(5)]);R.shadowMap.autoUpdate=au;
kids.forEach(c=>c.visible=false);out.push(['only post + empty scene',await med(5)]);kids.forEach(c=>c.visible=true);
const o0=R.getRenderTarget;const s=new game.THREE.Vector2();R.getDrawingBufferSize(s);game.paused=false;
return label+' '+s.x+'x'+s.y+' q'+game.quality+' combo '+game.run.combo+' t'+game.realTime.toFixed(1)+'\n'+out.sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+v.toFixed(2)+' ms').slice(0,22).join('\n');})
