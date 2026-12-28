const $=id=>document.getElementById(id);
const URL_SF='https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
const URL_NEW='https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-asm.js';
let version='';
let names=['Белые','Чёрные'];
const CAT=[['!!','Блестящий','#1baca6'],['!','Замечательный','#5c8bb0'],['!?','Сложно','#7b68ee'],['📖','Теоретический','#d5a47d'],['★','Лучший','#81b64c'],['👍','Отличный','#81b64c'],['✓','Неплохой','#95b776'],['?!','Неточность','#f0c15c'],['?','Ошибка','#e6912c'],['✕','Упущенный шанс','#ee6b55'],['??','Зевок','#ca3431']];
const BOOK=['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3','e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5','e4 e5 Nf3 Nc6 d4 exd4 Nxd4','e4 e5 Nf3 Nf6 Nxe5 d6','e4 e5 Nf3 d6 d4','e4 e5 Nc3 Nf6','e4 e5 f4 exf4','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6','e4 c5 Nf3 Nc6 d4 cxd4 Nxd4','e4 c5 Nf3 e6 d4 cxd4 Nxd4','e4 c5 Nc3 Nc6','e4 c5 c3','e4 e6 d4 d5 Nc3 Nf6','e4 e6 d4 d5 e5 c5','e4 c6 d4 d5 Nc3 dxe4 Nxe4','e4 c6 d4 d5 e5 Bf5','e4 d5 exd5 Qxd5 Nc3 Qa5','e4 d6 d4 Nf6 Nc3 g6','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7','d4 d5 c4 c6 Nf3 Nf6 Nc3','d4 d5 c4 dxc4','d4 d5 Bf4 Nf6 e3','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6','d4 Nf6 c4 e6 Nc3 Bb4','d4 Nf6 c4 e6 Nf3 b6','c4 e5 Nc3 Nf6','Nf3 d5 g3 Nf6'].map(x=>x+' ');
const badge=k=>`<i style="background:${CAT[k][2]}">${CAT[k][0]}</i>`;
const piece=p=>`<svg viewBox="0 0 40 40"><use href="#pc-${p.color}${p.type}"/></svg>`;
let fens=[new Chess().fen()],moves=[],res=[],cur=0,flip=false,engine=null,run=0;

function makeWorker(url,wait){
  return new Promise((ok,no)=>{
    const w=new Worker(URL.createObjectURL(new Blob(["importScripts('"+url+"')"],{type:'text/javascript'})));
    const t=setTimeout(()=>{w.terminate();no()},wait);
    w.onerror=()=>{clearTimeout(t);w.terminate();no()};
    w.onmessage=e=>{if(e.data==='uciok'){clearTimeout(t);ok(w)}};
    w.postMessage('uci');
  });
}
function inPage(){
  return new Promise((ok,no)=>{
    const s=document.createElement('script');s.src=URL_SF;
    s.onload=()=>{try{
      const e=STOCKFISH();
      const t=setTimeout(no,15000);
      e.onmessage=m=>{if((m.data||m)==='uciok'){clearTimeout(t);ok(e)}};
      e.postMessage('uci');
    }catch(x){no(x)}};
    s.onerror=no;document.head.appendChild(s);
  });
}
function evaluate(fen,depth){
  const g=new Chess(fen);
  if(g.in_checkmate())return Promise.resolve({cp:-10000,best:null});
  if(g.game_over())return Promise.resolve({cp:0,best:null});
  return new Promise(ok=>{
    let cp=0;
    engine.onmessage=e=>{
      const l=String(e.data!==undefined?e.data:e);
      const m=l.match(/score (cp|mate) (-?\d+)/);
      if(m)cp=m[1]==='cp'?+m[2]:(+m[2]>0?10000:-10000);
      if(l.startsWith('bestmove'))ok({cp,best:l.split(' ')[1]});
    };
    engine.postMessage('position fen '+fen);
    engine.postMessage('go depth '+depth+' movetime '+({10:500,13:1200,16:3000}[depth]||300));
  });
}
const win=cp=>100/(1+Math.exp(-0.00368208*cp));
const white=i=>res[i].cp*(fens[i].split(' ')[1]==='w'?1:-1);
function san(fen,uci){
  if(!uci)return'';
  const m=new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
  return m?m.san:uci;
}
function judge(i){
  const m=moves[i];
  if(!res[i+1])return null;
  const loss=Math.max(0,win(res[i].cp)-(100-win(res[i+1].cp)));
  const best=m.from+m.to+(m.promotion||'')===res[i].best;
  const prev=i&&res[i-1]?Math.max(0,win(res[i-1].cp)-(100-win(res[i].cp))):0;
  let k=best?4:loss>=10&&prev>=10?9:loss>=20?10:loss>=10?8:loss>=5?7:loss>=2?6:5;
  if(best&&res[i].quick!==res[i].best&&!m.captured)k=2;
  if(best&&prev>=10)k=1;
  const line=moves.slice(0,i+1).map(x=>x.san.replace(/[+#]/g,'')).join(' ')+' ';
  const book=fens[0]===new Chess().fen()&&loss<10&&BOOK.some(x=>x.startsWith(line));
  if(book)k=3;
  const V={p:1,n:3,b:3,r:5,q:9,k:99};
  if((best||loss<2)&&!'pk'.includes(m.piece)&&100-win(res[i+1].cp)>=50){
    const g=new Chess(fens[i+1]),takes=g.moves({verbose:true}).filter(x=>x.to===m.to);
    const got=m.captured?V[m.captured]:0;
    if(takes.some(x=>{if(V[m.piece]-got<2)return false;const h=new Chess(fens[i+1]);h.move(x);return V[x.piece]<V[m.piece]||!h.moves({verbose:true}).some(y=>y.to===m.to)}))k=0;
  }
  return{loss:best||book?0:loss,k,name:CAT[k][1].toLowerCase()};
}
function draw(){
  const g=new Chess(fens[cur]),b=g.board(),last=moves[cur-1];
  let h='';
  for(let n=0;n<64;n++){
    const k=flip?63-n:n,r=k>>3,f=k%8,p=b[r][f],sq='abcdefgh'[f]+(8-r);
    const bg=last&&(last.from===sq||last.to===sq)?'var(--hi)':(r+f)%2?'var(--d)':'var(--l)';
    const t=last&&last.to===sq&&judge(cur-1);
    h+=`<div style="background:${bg}">${p?piece(p):''}${t?badge(t.k):''}</div>`;
  }
  $('board').innerHTML=h;
  let info=cur?'':'Начальная позиция.';
  const j=cur&&judge(cur-1);
  if(cur){
    info=moves[cur-1].san+(j?': '+j.name:'');
    if(j&&j.k>4)info+='. Лучше было '+san(fens[cur-1],res[cur-1].best);
  }
  if(res[cur]){
    const e=white(cur);$('fill').style.width=win(e)+'%';
    info+=' Оценка: '+(Math.abs(e)>=10000?(e>0?'мат, перевес белых':'мат, перевес чёрных'):(e>0?'+':'')+(e/100).toFixed(1));
  }
  $('info').textContent=info;
  graph();
  [...$('moves').children].forEach((x,i)=>x.classList.toggle('cur',i===cur-1));
}
function list(){
  $('moves').innerHTML='';
  moves.forEach((m,i)=>{
    const x=document.createElement('button'),j=judge(i);
    x.innerHTML=(i%2?'':(i/2+1)+'. ')+m.san+(j?badge(j.k):'');
    x.onclick=()=>{cur=i+1;draw()};
    $('moves').appendChild(x);
  });
}
function summary(){
  const first=fens[0].split(' ')[1]==='w'?0:1;
  const s=[0,1].map(c=>moves.map((m,i)=>(i+first)%2===c?judge(i):null).filter(Boolean));
  const acc=a=>a.length?(a.reduce((t,j)=>t+Math.min(100,103.1668*Math.exp(-0.04354*j.loss)-3.1669),0)/a.length).toFixed(1):'–';
  const n=names.map(x=>String(x).replace(/[<>&]/g,''));
  const q=(c,k)=>s[c].filter(j=>j.k===k).length;
  const rate=a=>a.length?Math.max(100,Math.min(2800,Math.round((1200+(acc(a)-76)*44)/50)*50)):'–';
  const ava=x=>`<span class="ava">${[...x][0]||'?'}</span>`;
  $('sum').innerHTML=`<table><tr><td></td><th>${n[0]}</th><td></td><th>${n[1]}</th></tr><tr><td>Шахматисты</td><td>${ava(n[0])}</td><td></td><td>${ava(n[1])}</td></tr><tr class="sep"><td>Точность</td><td><span class="acc">${acc(s[0])}</span></td><td></td><td><span class="acc">${acc(s[1])}</span></td></tr>`+CAT.map((c,k)=>`<tr${k?'':' class="sep"'}><td>${c[1]}</td><td style="color:${c[2]}">${q(0,k)}</td><td>${badge(k)}</td><td style="color:${c[2]}">${q(1,k)}</td></tr>`).join('')+`<tr class="sep"><td>Рейтинг ≈</td><td><span class="acc">${rate(s[0])}</span></td><td></td><td><span class="acc">${rate(s[1])}</span></td></tr></table>`;
}
function graph(){
  const step=100/Math.max(1,fens.length-1);
  let d='M0 100';
  res.forEach((r,i)=>d+=`L${i*step} ${100-win(white(i))}`);
  $('graph').innerHTML=res.length?`<path d="${d}L${(res.length-1)*step} 100Z" fill="#fff"/><path d="M0 50H100M${cur*step} 0V100" stroke="#81b64c" stroke-width=".6"/>`+moves.map((m,i)=>{const j=judge(i);return j&&[0,1,2,8,9,10].includes(j.k)?`<ellipse cx="${(i+1)*step}" cy="${100-win(white(i+1))}" rx="1.2" ry="4" fill="${CAT[j.k][2]}"/>`:''}).join(''):'';
}
$('graph').onclick=e=>{const b=$('graph').getBoundingClientRect();cur=Math.round((e.clientX-b.left)/b.width*moves.length);draw()};
$('go').onclick=async()=>{
  const g=new Chess();
  if(!g.load_pgn($('pgn').value.trim(),{sloppy:true})||!g.history().length){$('status').textContent='Не получилось прочитать PGN. Скопируйте его целиком, вместе со списком ходов.';return}
  const my=++run;
  moves=g.history({verbose:true});
  const hd=g.header();names=[hd.White||'Белые',hd.Black||'Чёрные'];
  const start=hd.FEN;
  const r=start?new Chess(start):new Chess();
  fens=[r.fen()];moves.forEach(m=>{r.move(m.san);fens.push(r.fen())});
  res=[];cur=0;list();summary();draw();
  $('go').disabled=true;
  try{
    if(!engine){$('status').textContent='Загружаю движок…';engine=await makeWorker(URL_NEW,60000).then(w=>{version='Stockfish 19';return w}).catch(()=>{version='Stockfish 10 (новый не загрузился)';return makeWorker(URL_SF,15000).catch(inPage)})}
    for(let i=0;i<fens.length&&my===run;i++){
      $('status').textContent=`${version}: анализирую позицию ${i+1} из ${fens.length}…`;
      const quick=(await evaluate(fens[i],5)).best;
      res[i]={...await evaluate(fens[i],$('depth').value),quick};
      list();summary();draw();
    }
    $('status').textContent='';
  }catch(e){$('status').textContent='Движок не загрузился. Обновите страницу или попробуйте другой браузер.'}
  $('go').disabled=false;
};
$('file').onchange=async e=>{if(e.target.files[0])$('pgn').value=await e.target.files[0].text()};
const step=d=>{cur=Math.max(0,Math.min(moves.length,cur+d));draw()};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
let timer=0;
const icon=on=>$('play').innerHTML=`<svg viewBox="0 0 24 24"><path d="${on?'M8 5V19M16 5V19':'M8 5L19 12L8 19Z'}"/></svg>`;
const stop=()=>{clearInterval(timer);timer=0;icon(false)};
$('play').onclick=()=>{if(timer)return stop();if(cur>=moves.length)cur=0;draw();icon(true);timer=setInterval(()=>{step(1);if(cur>=moves.length)stop()},900)};
$('first').onclick=()=>{stop();step(-cur)};$('last').onclick=()=>{stop();step(moves.length)};
icon(false);
$('flip').onclick=()=>{flip=!flip;draw()};
document.onkeydown=e=>{if(e.target.tagName==='TEXTAREA')return;if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)};
draw();
