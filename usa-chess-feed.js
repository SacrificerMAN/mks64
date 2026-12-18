'use strict';
const SOURCE='https://new.uschess.org/plan-ahead-calendar';
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH=MONTHS.join('|');
const DATE=new RegExp('^('+MONTH+')\\s+(\\d{1,2})(?:\\s*[-–—]\\s*(?:('+MONTH+')\\s+)?(\\d{1,2}))?(\\s*\\([^)]*\\))?$', 'i');
const FRESH=6*60*60*1000, RETRY=15*60*1000, MAX_STALE=14*24*60*60*1000, MAX_BYTES=1024*1024;
const STATES={
 'America/New_York':'CT DE DC FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV',
 'America/Chicago':'AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI',
 'America/Denver':'CO ID MT NM UT WY',
 'America/Phoenix':'AZ',
 'America/Los_Angeles':'CA NV OR WA',
 'America/Anchorage':'AK',
 'Pacific/Honolulu':'HI',
};
const ZONES=new Map();for(const [zone,states] of Object.entries(STATES)) for(const state of states.split(' ')) ZONES.set(state,zone);
const FORMATS=new Map();
function today(now,zone) {
 if(!FORMATS.has(zone)) FORMATS.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
 const parts=Object.fromEntries(FORMATS.get(zone).formatToParts(now).map(p=>[p.type,p.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
const ENT={amp:'&',nbsp:' ',quot:'"',apos:"'",ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…'};
function plain(h) {
 return h.replace(/<br\s*\/?>/gi,' ').replace(/<[^>]*>/g,'').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(v,k)=>{
  if(!k.startsWith('#'))return ENT[k]||v;
  const n=/^#x/i.test(k)?parseInt(k.slice(2),16):Number(k.slice(1));
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
 }).replace(/\s+/g,' ').trim();
}
function iso(year,month,day){
 const y=String(year), m=String(month).padStart(2,'0'), d=String(day).padStart(2,'0');
 const value=y+'-'+m+'-'+d;
 const parsed=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===value?value:null;
}
function calendarEntry(line,year){
 const colon=line.indexOf(':');if(colon<0)return null;
 const dateLabel=line.slice(0,colon).trim(),rest=line.slice(colon+1).trim();
 const dates=DATE.exec(dateLabel);
 const loc=/,\s*([^,]+),\s*([A-Z]{2})(\s*\(N\))?\s*$/.exec(rest);
 if(!dates||!loc||!ZONES.has(loc[2]))return null;
 const mi=x=>MONTHS.findIndex(m=>m.toLowerCase()===String(x).toLowerCase())+1;
 const [,m,d,lastMonth,lastDay,note]=dates;
 const mon=mi(m),next=lastMonth?mi(lastMonth):mon;
 const start=iso(year,mon,d),end=iso(Number(year)+(next<mon?1:0),next,lastDay||d);
 const title=rest.slice(0,loc.index).trim();
 if(!start||!end||end<start||!title)return null;
 const place=loc[1].trim()+', '+loc[2];
 return {title:title.slice(0,280),place,start,end,dateLabel,zone:ZONES.get(loc[2]),national:!!loc[3],provisional:!!note};
}
function parsePlanAhead(html){
 const body=/<main\b[^>]*>([\s\S]+?)<\/main>/i.exec(html)?.[1]||html;
 let year=null;
 const all=new Map();
 for(const block of body.matchAll(/<(h[2-5]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
  const label=plain(block[2]), y=/^20\d\d$/.exec(label);
  if(y){year=Number(y[0]);continue;}
  if(!year)continue;
  const event=calendarEntry(label,year);
  if(event)all.set(event.start+'|'+event.title+'|'+event.place,event);
 }
 if(all.size<5)throw Error('US Chess calendar not recognized');
 return [...all.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title));
}
function future(events,now){
 return events.filter(e=>e.end>=today(now,e.zone)).map(e=>({...e,inProgress:e.start<today(now,e.zone)}));
}
async function download(fetcher,now){
 const r=await fetcher(SOURCE,{signal:AbortSignal.timeout(8500),redirect:'error',headers:{Accept:'text/html'}});
 if([401,403,429].includes(r.status)){
  const raw=r.headers.get('retry-after')||'';
  const suggested=/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-now();
  const error=Error('US Chess access or rate limit');
  error.retryMs=Math.max(24*60*60*1000,Number.isFinite(suggested)?suggested:0);
  throw error;
 }
 if(!r.ok||!/text\/html/i.test(r.headers.get('content-type')||'')||!r.body)throw Error('US Chess calendar unavailable');
 const reader=r.body.getReader(), decoder=new TextDecoder();
 let html='', size=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>MAX_BYTES){await reader.cancel();throw Error('US Chess calendar too large');}
   html+=decoder.decode(value,{stream:true});}
  return parsePlanAhead(html+decoder.decode());
 }finally{reader.releaseLock();}
}
function makeUsaFeed({snapshot,fetcher=global.fetch,now=Date.now}={}){
 let cache=snapshot||null,expires=0,retry=0,pending=null;
 return async()=>{
  const ts=now();
  if(ts>=expires&&ts>=retry){
   if(!pending)pending=download(fetcher,now).then(events=>{const at=now();cache={checkedAt:new Date(at).toISOString(),events};expires=at+FRESH;})
    .catch(error=>{retry=now()+(error.retryMs||RETRY);}).finally(()=>{pending=null;});
   if(!cache||ts-Date.parse(cache.checkedAt)>MAX_STALE)await pending;
  }
  if(!cache||now()-Date.parse(cache.checkedAt)>MAX_STALE)return {source:SOURCE,status:'unavailable',checkedAt:null,events:[]};
  return {source:SOURCE,status:now()<expires?'live':'cached',checkedAt:cache.checkedAt,events:future(cache.events,now())};
 };
}
module.exports={SOURCE,calendarEntry,parsePlanAhead,future,makeUsaFeed};
