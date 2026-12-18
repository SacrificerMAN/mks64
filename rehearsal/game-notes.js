import {Chess} from './chess.js';
export const positionKey=fen=>fen.split(' ').slice(0,4).join(' ');
const files='abcdefgh';
const initial=positionKey(new Chess().fen());
export function openingIndex(rows){
 const index=new Map();
 for(const [position,eco,name,line] of rows){
  if(!index.has(position)) index.set(position,[]);
  index.get(position).push({eco,name,line});
 }
 return index;
}
export function pawnStructure(board){
 const w=[],b=[];
 for(const f of files)for(let r=1;r<=8;r++){
  const p=board.get(f+r);
  if(p?.type==='p') (p.color==='w'?w:b).push(f+r);
 }
 const W=s=>w.includes(s), B=s=>b.includes(s);
 const has=(p,f)=>p.some(s=>s[0]===f);
 const byFile=(p,f)=>p.filter(s=>s[0]===f);
 const pairs=[];
 for(const f of 'de') for(let r=3;r<7;r++) if(W(f+r)&&B(f+(r+1)))pairs.push(f+r+'–'+f+(r+1));
 let label;
 if(W('d4')&&W('e5')&&B('d5')&&B('e6')) label='French-style pawn chain';
 else if(W('d5')&&W('e4')&&B('d6')&&B('e5')) label='Locked King’s Indian-style center';
 else if(w.length===b.length&&w.every(s=>B(s[0]+(9-Number(s[1]))))) label='Symmetrical pawn structure';
 else if(pairs.length) label='Central pawn lock on '+pairs.map(p=>p[0]).join(' and ')+'-file'+(pairs.length>1?'s':'');
 else if(['d','e'].every(f=>!has(w,f)&&!has(b,f)))label='Open center';
 else if(['d','e'].some(f=>!has(w,f)&&!has(b,f)))label='Center with an open file';
 else label='Asymmetrical pawn structure';
 const traits=[];
 if(pairs.length)traits.push('Blocked pawns: '+pairs.join(', '));
 for(const [name,p,opp,dir] of [['White',w,b,1],['Black',b,w,-1]]){
  const doubled=[...files].filter(f=>byFile(p,f).length>1);
  const iso=p.filter(s=>{const f=files.indexOf(s[0]);return !has(p,files[f-1])&&!has(p,files[f+1]);});
  const passed=p.filter(s=>{
   const f=files.indexOf(s[0]),r=Number(s[1]);
   return !opp.some(o=>Math.abs(files.indexOf(o[0])-f)<=1&&dir*(Number(o[1])-r)>0);
  });
  if(iso.length)traits.push(name+' isolated: '+iso.join(', '));
  if(doubled.length)traits.push(name+' doubled: '+doubled.map(f=>byFile(p,f).join('/')).join(', '));
  if(passed.length)traits.push(name+' passed: '+passed.join(', '));
 }
 const central=[...files].filter(f=>'cdef'.includes(f)&&!has(w,f)&&!has(b,f));
 if(central.length)traits.push('Open central files: '+central.join(', '));
 return {label,traits,w,b};
}
export function annotate(game,index){
 const board=new Chess(game.fen);
 const standard=positionKey(board.fen())===initial;
 const line=[];
 const snapshotPly=Math.min(24,game.moves.length);
 let opening=null;
 const maxPly=Math.min(48,game.moves.length);
 let structure=pawnStructure(board);
 for(let i=0;i<maxPly;i++){
  const u=game.moves[i]; const moved=board.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});
  line.push(moved.lan);
  if(i+1===snapshotPly) structure=pawnStructure(board);
  if(standard){
   const choices=index.get(positionKey(board.fen()))??[];
   if(choices.length){
    const sequence=line.join(' ');
    const exact=choices.find(x=>x.line===sequence);
    const transposed=choices.filter(x=>x.line.split(' ').length<=line.length).sort((a,b)=>b.line.length-a.line.length)[0];
    const match=exact??transposed;
    if(match)opening={eco:match.eco,name:match.name,transposed:!exact};
   }
  }
 }
 const start=Number(game.fen?.split(' ')[5]||1);
 const firstBlack=game.fen?.split(' ')[1]==='b'?1:0;
 const last=snapshotPly-1+firstBlack;
 const at=snapshotPly ? (start+Math.floor(last/2))+(last%2?'…':'.')+game.san[snapshotPly-1] : 'starting position';
 return {opening,standard,structure,at,snapshotPly};
}
