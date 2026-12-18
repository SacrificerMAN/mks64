import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {openingIndex,annotate} from './game-notes.js';
const read=name=>JSON.parse(gunzipSync(readFileSync(new URL(name+'.json.gz',import.meta.url))));
const book=openingIndex(read('openings-v1'));
const names=[], ids=new Map(), editions={};
let count=0,missing=0;
for(const [collection,file] of [['world','archive'],['candidates','candidates_open']]){
 const byId=editions[collection]=Object.create(null);
 for(const event of read(file)){
  if(Object.hasOwn(byId,event.id))throw Error('Duplicate edition '+event.id);
  byId[event.id]=event.games.map(game=>{
   ++count;
   const opening=annotate(game,book).opening;
   if(!opening){++missing;return -1;}
   const name=opening.eco+' · '+opening.name;
   if(!ids.has(name)){ids.set(name,names.length);names.push(name);}
   return ids.get(name);
  });
 }
}
writeFileSync(new URL('opening-search-v1.json.gz',import.meta.url),gzipSync(JSON.stringify({names,editions})));
console.log({count,missing,variations:names.length});
