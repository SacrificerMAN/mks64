const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\bdefence\b/g,'defense');
export const openingMatches=(name,query)=>{
 const tokens=normalize(query).split(' ').filter(Boolean);
 const haystack=normalize(name);
 return tokens.length>0&&tokens.every(word=>
  /^[a-e]\d{2}$/.test(word)?haystack.startsWith(word+' '):haystack.includes(word));
};

export async function bindOpeningSearch({collections,custom,searchData,getOpening,openGame}){
 const $=id=>document.getElementById(id);
 const input=$('opening-search'),status=$('opening-search-status');
 const results=$('opening-search-results'),more=$('opening-search-more');
 const data=await searchData;
 if(!data?.names||!data?.editions){
  status.textContent='Opening search unavailable. Reload to try again.';
  return;
 }
 let matches=[],shown=0;
 function append(){
  const fragment=document.createDocumentFragment();
  for(const hit of matches.slice(shown,shown+25)){
   const {collection,edition,game,i,name}=hit;
   const item=document.createElement('button');item.type='button';
   item.textContent=game.white+' vs '+game.black;
   const detail=document.createElement('small');
   detail.textContent=name+' | '+edition.year+' · '+edition.name+' · Game '+game.round;
   item.append(detail);
   item.onclick=()=>openGame(collection,edition,i);
   fragment.append(item);
  }
  results.append(fragment);shown=Math.min(matches.length,shown+25);
  more.hidden=shown===matches.length;
 }
 function search(){
  matches=[];shown=0;results.replaceChildren();results.scrollTop=0;more.hidden=true;
  const query=input.value;
  if(!normalize(query)){status.textContent='Search both collections by opening name, variation or ECO code.';return;}
  const matchingCodes=new Set(data.names.map((name,i)=>openingMatches(name,query)?i:-1).filter(i=>i>=0));
  for(const collection of ['world','candidates']){
   for(const edition of [...(collections[collection]||[]),...custom[collection]]){
    const codes=data.editions[collection]?.[edition.id];
    const imported=edition.id.startsWith('local:');
    if(!imported&&codes?.length!==edition.games.length)continue;
    edition.games.forEach((game,i)=>{
     const name=imported?getOpening(game):matchingCodes.has(codes[i])?data.names[codes[i]]:null;
     if(name&&(!imported||openingMatches(name,query)))matches.push({collection,edition,game,i,name});
    });
   }
  }
  status.textContent=matches.length?matches.length.toLocaleString()+' matching '+(matches.length===1?'game':'games')+'.':'No matching games.';
  append();
 }
 input.disabled=false;input.addEventListener('input',search);
 more.onclick=()=>{const previous=shown;append();results.children[previous]?.focus();};
 search();
}
