// 사용법: node scripts/solve-levels.mjs [레벨번호,레벨번호...]
// 퍼즐 레벨을 헤드리스로 풀어 풀이 가능 여부, 기준 발수(par), 1발 클리어 각도 수를 출력한다.
// 발사 각도 73개(펄스는 지점 49개)를 빔 서치(폭 8)로 탐색한다. 레벨을 고친 뒤 levels.js 의 par 를 갱신할 때 쓴다.
import { Game } from '../src/game.js';
import { LEVELS } from '../src/levels.js';
const sound = { click(){}, fire(){}, explode(){}, pulse(){}, full(){}, clear(){}, fail(){} };
const feel = { reduced:false, addTrauma(){}, hitstop(){} };
const ANG = []; for (let i=0;i<=72;i++) ANG.push(-Math.PI+0.17 + i*(Math.PI-0.34)/72);
const PULSES = []; for (let x=90;x<=450;x+=60) for (let y=180;y<=600;y+=60) PULSES.push([x,y]);
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
function run(li, actions){
  const g = new Game(sound, feel); g.setMode('puzzle'); g.setLevel(li);
  for (let i=0;i<240;i++) g.step(1/60);
  for (const a of actions){
    if (g.status!=='playing') break;
    if (a[0]==='f') { if(!g.fire(Math.cos(a[1]),Math.sin(a[1]))) return null; } else { if(!g.pulseAt(a[1],a[2])) return null; }
    let n=0, idle=0;
    while (n++<1500){ g.step(1/60); const busy=g.volleyActive||g.chainBusy||g.pulse.active; idle = busy?0:idle+1; if (idle>40) break; }
  }
  const targets = g.cores.filter(c=>c.type!=='gem').length;
  return { targets, status:g.status, score:g.score, shots:g.shotsLeft, pulses:g.pulses };
}
const fires = (seq)=>seq.filter(a=>a[0]==='f').length;
for (let li=0; li<LEVELS.length; li++){
  if (only && !only.includes(li+1)) continue;
  const L=LEVELS[li]; const t0=Date.now();
  let beam=[[]], best=null, first=null;
  for (let depth=0; depth<L.shots+L.pulses && !best; depth++){
    const next=[];
    for (const pre of beam){
      const base=run(li,pre); if(!base||base.status!=='playing') continue;
      const cand=[]; if (base.shots>0) for (const a of ANG) cand.push(['f',a]); if (base.pulses>0) for (const p of PULSES) cand.push(['p',p[0],p[1]]);
      for (const a of cand){ const seq=[...pre,a]; const r=run(li,seq); if(!r) continue;
        if (r.status==='clear'){ if(!best || fires(seq)<fires(best.seq)) best={seq,r}; } else next.push({seq,r}); }
    }
    next.sort((a,b)=>a.r.targets-b.r.targets || fires(a.seq)-fires(b.seq) || b.r.score-a.r.score);
    beam = next.slice(0,8).map(x=>x.seq);
  }
  let one=0; for (const a of ANG){ const r=run(li,[['f',a]]); if (r && r.status==='clear') one++; }
  const fmt = s=>s.map(a=>a[0]==='f'?'f'+(a[1]*180/Math.PI).toFixed(0):'p('+a[1]+','+a[2]+')').join(' ');
  console.log(`${L.name} | shots ${L.shots} pulses ${L.pulses} | ${best?`par ${fires(best.seq)} via [${fmt(best.seq)}]`:'UNSOLVED'} | 1발 클리어 ${one}/73 | ${Date.now()-t0}ms`);
}
