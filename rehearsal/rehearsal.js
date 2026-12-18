import {pieces} from './pieces.js';
import {Chess} from './chess.js';
import {annotate, openingIndex} from './game-notes.js';
import {bindOpeningSearch} from './opening-search.js';
const $=id=>document.getElementById(id), board=$('board');
let archive=[],collections={},custom={world:[],candidates:[]},activeCollection="world",game,chess=new Chess(),side='w',mode='replay',ply=0,pick='',mark=[],misses=new Set(),running=false,clockOn=false,stamp=0,times={w:180000,b:180000},token=0,progress={};
try{progress=JSON.parse(localStorage.getItem('wcc-rehearsal-v1')||'{}')}catch{}
const other=c=>c==='w'?'b':'w',name=c=>c==='w'?'White':'Black';
const output=(message)=>{$('feedback').textContent=message};
function clock(){
 const at=performance.now();
 if(running&&mode==='timed'&&clockOn){const turn=chess.turn();times[turn]=Math.max(0,times[turn]-(at-stamp));if(!times[turn])finish(name(turn)+' ran out of time.');}
 stamp=at;showTime();
}
function showTime(){
 for(const [pos,c] of [['top',other(side)],['bottom',side]]){
  const s=Math.ceil(times[c]/1000),o=$(pos+'Clock');
  o.textContent=mode==='timed'?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'—';
  o.classList.toggle('active',running&&chess.turn()===c);
  $(pos+'Label').textContent=name(c)+(mode==='replay'?'':c===side?' · You':' · Recorded moves');
 }
}
function render(){
 const files=(side==='w'?'abcdefgh':'hgfedcba').split(''),ranks=(side==='w'?'87654321':'12345678').split('');
 board.replaceChildren();
 for(const [row,r] of ranks.entries())for(const [col,f] of files.entries()){
  const sq=f+r,p=chess.get(sq),b=document.createElement('button');
  b.className='sq '+((row+col)%2?'dark':'light')+(p?.color==='w'?' white':'')+(sq===pick?' selected':'')+(mark.includes(sq)?' mark':'');
  b.setAttribute('aria-label',sq+(p?' '+name(p.color)+' '+({p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'}[p.type]):' empty'));
  if(p){const img=document.createElement('img');img.className='piece';img.src=pieces[p.color+p.type];img.alt='';img.draggable=false;b.append(img);}
  if(col===0){const a=document.createElement('small');a.className='coord rank';a.textContent=r;b.append(a);} if(row===7){const a=document.createElement('small');a.className='coord file';a.textContent=f;b.append(a);}
  b.addEventListener('click',()=>tap(sq));board.append(b);
 }
 $('played').textContent=(game?.san||[]).slice(0,ply).map((m,i)=>i%2?m:(i/2+1)+'.'+m).join(' ');
 if(mode==='replay'){for(const [i,button] of Array.from($('study-moves').children).entries())button.setAttribute('aria-current',i===ply-1?'step':'false');$('prev').disabled=ply===0;$('next').disabled=!game||ply===game.moves.length;}
 showTime();
}
function apply(move){chess.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});mark=[move.slice(0,2),move.slice(2,4)];ply++;}
function loop(){
 if(ply===game.moves.length){finish('Reached the last recorded move. Result: '+game.result+'.');return;}
 if(chess.turn()===side){output('Your move as '+name(side)+'.');return;}
 output('Playing '+name(other(side))+'’s recorded move…');
 const current=token;
 setTimeout(()=>{if(current!==token||!running)return;clock();if(!running)return;const c=chess.turn();apply(game.moves[ply]);if(mode==='timed')times[c]+=2000;render();loop();},320);
}
function tap(sq){
 if(!running||mode==='replay'||chess.turn()!==side)return;
 clock();if(!running)return;
 if(chess.get(sq)?.color===side){pick=pick===sq?'':sq;render();return;}
 if(!pick)return;
 const legal=chess.moves({square:pick,verbose:true}).filter(m=>m.to===sq);
 if(!legal.length){output('That move isn’t legal from this position.');return;}
 let candidate=legal[0];
 if(legal.length>1){const promotion=prompt('Promote to q, r, b or n:','q')?.toLowerCase();candidate=legal.find(m=>m.promotion===promotion);clock();if(!candidate||!running)return;}
 if(game.moves[ply]!==candidate.lan){misses.add(ply);mark=[];pick='';render();output('Legal move, but not the move played in this game. Try again.');return;}
 if(mode==='timed')times[side]+=2000;
 apply(candidate.lan);pick='';render();loop();
}
function finish(message){
 if(!running)return;running=false;token++;output(message+(misses.size?' '+misses.size+' position'+(misses.size===1?'':'s')+' to revisit.':''));
 $('hint').hidden=true;
 const id=archive[$('event').value]?.id+'|'+$('game').value+'|'+side;
 progress[id]={date:new Date().toISOString(),misses:[...misses],completed:ply===game.moves.length};
 try{localStorage.setItem('wcc-rehearsal-v1',JSON.stringify(progress));}catch{}
 $('review').hidden=!misses.size;
 $('misses').replaceChildren(...[...misses].map(i=>{const b=document.createElement('button');b.textContent=(Math.floor(i/2)+1)+(i%2?'…':'.')+' '+game.san[i];b.onclick=()=>{ $('mode').value='practice';start(i) };return b;}));
 showTime();
}
const noteCache=new WeakMap();
let book=new Map();
function showNotes(g){
 const card=$('game-notes');
 card.hidden=!g||mode!=='replay';
 if(card.hidden)return;
 if(!noteCache.has(g))noteCache.set(g,annotate(g,book));
 const n=noteCache.get(g), p=n.structure;
 $('opening-name').textContent=n.opening?(n.opening.eco+' · '+n.opening.name+(n.opening.transposed?' (via transposition)':'')):
   n.standard?'Opening not in reference book':'Opening not classified · custom starting position';
 $('structure-name').textContent=p.label+' · after '+n.at;
 $('structure-features').textContent=p.traits.join(' · ');
 $('structure-features').hidden=!p.traits.length;
 $('structure-pawns').textContent='White: '+(p.w.join(' ')||'—')+' | Black: '+(p.b.join(' ')||'—');
 $('jump-structure').disabled=!n.snapshotPly;
 $('jump-structure').onclick=()=>{
  if(mode!=='replay'||game!==g)return;
  chess=new Chess(g.fen);ply=0;mark=[];
  while(ply<n.snapshotPly)apply(g.moves[ply]);
  render();
 };
}
function start(from=0){
 game=archive[$('event').value]?.games[$('game').value];if(!game)return;
 token++;side=$('color').value;mode=$('mode').value;ply=0;pick='';mark=[];misses=new Set();
 chess=new Chess(game.fen);times={w:180000,b:180000};stamp=performance.now();clockOn=true;running=mode!=='replay';
 while(ply<from)apply(game.moves[ply]);
 $('hint').hidden=mode!=='practice';$('prev').disabled=$('next').disabled=mode!=='replay';$('review').hidden=true;
 $('study-moves').hidden=mode!=='replay';
 $('study-moves').replaceChildren(...(mode==='replay'?game.san.map((m,i)=>{const b=document.createElement('button'); b.textContent=(Math.floor(i/2)+1)+(i%2?'…':'.')+m;b.onclick=()=>{chess=new Chess(game.fen);ply=0;mark=[];while(ply<=i)apply(game.moves[ply]);render();};return b;}):[]));
 showNotes(game);render();if(running)loop();else output(game.white+' vs '+game.black+'. Tap any move to jump to it.');
}
function preview(){

 token++;running=false;mode=$('mode').value;side=$('color').value;ply=0;pick='';mark=[];times={w:180000,b:180000};chess=new Chess();game=null;
 $('hint').hidden=$('review').hidden=true;$('prev').disabled=$('next').disabled=true;render();
 const g=archive[$('event').value]?.games[$('game').value];
 if(g&&mode==='replay'){start();return;}
 showNotes(null);
 $('study-moves').hidden=true;
 if(g)output('Selected: '+g.white+' vs '+g.black+'.');
}
function games(){
 const e=archive[$('event').value];$('game').replaceChildren(...(e?.games||[]).map((g,i)=>new Option(g.round+' · '+g.white+' / '+g.black,i)));
 preview();
}
function events(index){
 $('event').replaceChildren(...archive.map((e,i)=>new Option(e.year+' · '+e.name+' ('+e.games.length+')',i)));
 $('event').value=index;$('start').disabled=$('study').disabled=$('study-to-test').disabled=!archive.length;games();
}
function showCollection(which){
 if(!collections[which])return;
 activeCollection=which;archive=[...collections[which],...custom[which]];
 const candidates=which==='candidates',year=candidates?2026:2024,id=candidates?'Candidates2026':'WorldChamp2024';
 $('editionLabel').textContent=candidates?'Candidates edition':'Championship match';
 $('download').href=candidates?'./Candidates_Open_1950-2026.pgn':'./World_Championship_1886-2024.pgn';
 $('download').textContent=candidates?'Download Candidates PGN':'Download Championship PGN';
 const selected=archive.findIndex(e=>e.id===id);
 events(selected<0?0:selected);
 const core=collections[which];
 $('library').textContent=core.reduce((n,e)=>n+e.games.length,0).toLocaleString()+' playable games · '+core.length+(candidates?' events · 1950–':' matches · 1886–')+year;
}
$('collection').onchange=()=>showCollection($('collection').value);
$('start').onclick=()=>start();$('study').onclick=()=>{ $('mode').value='replay';start(); };$('study-to-test').onclick=()=>{ $('mode').value='timed';start(); };$('event').onchange=games;for(const id of ['game','color','mode'])$(id).onchange=preview;
$('hint').onclick=()=>{if(running&&mode==='practice'&&chess.turn()===side){misses.add(ply);mark=[game.moves[ply].slice(0,2)];render();output('Hint: move the piece on '+mark[0]+'.');}};
$('next').onclick=()=>{if(mode==='replay'&&game&&ply<game.moves.length){apply(game.moves[ply]);render();}};
$('prev').onclick=()=>{if(mode==='replay'&&ply){chess.undo();ply--;mark=[];render();}};
$('upload').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 const result=[];let errors=0;
 const chunks=(await f.text()).replace(/\r/g,'').trim().split(/\n\s*\n(?=\[Event\s+")/m);
 for(const pgn of chunks){try{const c=new Chess();c.loadPgn(pgn);const h=c.getHeaders(),m=c.history({verbose:true});if(!m.length){errors++;continue;}result.push({round:h.Round||String(result.length+1),white:h.White||'White',black:h.Black||'Black',result:h.Result||'*',fen:m[0].before,moves:m.map(m=>m.lan),san:m.map(m=>m.san)});}catch{errors++;}}
 if(!result.length){output('No playable PGN games found in this file.');return;}
 const local={id:'local:'+f.name,year:'Your PGN',name:f.name,games:result};custom[activeCollection].push(local);archive.push(local);events(archive.length-1);$('opening-search').dispatchEvent(new Event('input'));output(result.length+' game(s) imported.'+(errors?' '+errors+' unreadable or empty game(s) skipped.':''));
};
setInterval(clock,120);render();
const searchData=fetch('./opening-search-v1.json').then(r=>r.ok?r.json():null).catch(()=>null);
bindOpeningSearch({collections,custom,searchData,getOpening:g=>{
 if(!noteCache.has(g))noteCache.set(g,annotate(g,book));
 const n=noteCache.get(g).opening;
 return n?n.eco+' · '+n.name:null;
},openGame:(collection,edition,number)=>{
 $('collection').value=collection;
 showCollection(collection);
 const i=archive.indexOf(edition);
 if(i<0)return;
 $('event').value=String(i);games();
 $('game').value=String(number);preview();
 $('game').focus();
}});
try{
 const [response, ref]=await Promise.all([fetch('./archive.json'),fetch('./openings-v1.json').catch(()=>null)]);
 if(ref?.ok){try{book=openingIndex(await ref.json());}catch{}}
if(!response.ok)throw Error('Could not load data');
 collections.world=await response.json();if(!collections.world.length)throw Error('Empty archive');
 showCollection('world');
 try{const response=await fetch('./candidates_open.json');if(response.ok){collections.candidates=await response.json();if(collections.candidates.length)$('collection').disabled=false;}}catch{}
 $('opening-search').dispatchEvent(new Event('input'));
}catch{output('Archive could not load. You can still upload your own PGN.');}
