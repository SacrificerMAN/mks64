'use strict';
const eventArea=document.querySelector('#tour-events');
const statusLine=document.querySelector('#feed-status');
const regional=document.querySelector('#regional-tournaments');
const filters=[...document.querySelectorAll('[data-view]')];
const dateFormat=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
let events=null,view='upcoming',loadError=false;
function addText(parent,tag,text,className){
 const el=document.createElement(tag);
 if(className)el.className=className;
 el.textContent=text;
 parent.append(el);
 return el;
}
function addLink(parent,label,value){
 if(!value||typeof value!=='string')return;
 try{
  const url=new URL(value,location.origin);
  if(url.protocol!=='https:'||url.username||url.password)return;
  const link=addText(parent,'a',label);
  link.href=url.href;
 }catch{}
}
function isPast(event,now){
 if(event.status==='completed'||event.status==='cancelled')return true;
 const end=Date.parse(event.endsAt);
 return Number.isFinite(end)?end<=now:event.starts<now;
}
function render(){
 for(const button of filters)button.setAttribute('aria-pressed',String(button.dataset.view===view));
 eventArea.replaceChildren();
 if(regional)regional.hidden=view==='results';
 if(loadError){statusLine.textContent='Tournament updates could not load. Please refresh to try again.';return;}
 if(!events){statusLine.textContent='Loading academy updates…';return;}
 const now=Date.now(),past=view==='results';
 const visible=events.filter(e=>isPast(e,now)===past).sort((a,b)=>past?b.starts-a.starts:a.starts-b.starts);
 statusLine.textContent=visible.length?(past?'Past events, standings and results.':'Scheduled academy events. Times shown in IST.'):
   (past?'No past events or results have been posted yet.':'No upcoming academy tournaments announced yet. Check back here for the next update.');
 for(const event of visible){
  const card=document.createElement('article');
  card.className='event';
  addText(card,'span',event.status==='cancelled'?'Cancelled':past?'Past event':(event.starts<=now?'In progress':'Upcoming'),'tag');
  addText(card,'h3',event.title);
  const date=addText(card,'time',dateFormat.format(new Date(event.starts))+' IST');
  date.dateTime=event.startsAt;
  for(const field of [event.format,event.timeControl,event.platform,event.venue].filter(x=>typeof x==='string'&&x.trim()))addText(card,'p',field);
  if(typeof event.details==='string'&&event.details.trim())addText(card,'p',event.details);
  if(!past&&event.starts>now)addLink(card,'Register ↗',event.registrationUrl);
  if(!past&&event.starts<=now)addLink(card,'Open event ↗',event.eventUrl);
  if(past&&event.status!=='cancelled')addLink(card,'View results ↗',event.resultsUrl);
  eventArea.append(card);
 }
}
for(const button of filters)button.addEventListener('click',()=>{view=button.dataset.view;render();});
fetch('/academy-tournament-events.json',{cache:'no-store'}).then(response=>{
 if(!response.ok)throw Error('Tournament feed unavailable');
 return response.json();
}).then(data=>{
 if(!Array.isArray(data.events))throw Error('Tournament feed format invalid');
 events=data.events.filter(e=>e&&typeof e.title==='string'&&e.title.trim()&&Number.isFinite(Date.parse(e.startsAt)))
  .map(e=>({...e,starts:Date.parse(e.startsAt)}));
 render();
}).catch(()=>{loadError=true;render();});

const dayLabel = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function listingDate(start,end){
 const first=Date.parse(start),last=Date.parse(end);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(first))return '';
 return Number.isFinite(last)&&last!==first ? dayLabel.formatRange(new Date(first),new Date(last)) : dayLabel.format(new Date(first));
}
async function showNearby(path,areaId){
 const area=document.getElementById(areaId), info=document.getElementById(areaId+'-status');
 if(!area||!info)return;
 try{
  const response=await fetch(path,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Feed not ready');
  const data=await response.json();
  const upcoming=Array.isArray(data.events)?data.events.filter(e=>typeof e?.title==='string'&&typeof e.place==='string'&&listingDate(e.start,e.end)).slice(0,3):[];
  if(!upcoming.length){info.textContent='No events available here right now. See the official calendar below.';return;}
  info.textContent=data.status==='live'?'From the official calendar. Confirm details with the organizer.':'Showing the last verified listings. Confirm details with the organizer.';
  for(const event of upcoming){
   const card=document.createElement('article');card.className='event';
   addText(card,'h4',event.title);
   addText(card,'p',event.place+(listingDate(event.start,event.end)?' · '+listingDate(event.start,event.end):''));
   addLink(card,'Event details ↗',event.url);
   area.append(card);
  }
 }catch{
  info.textContent='Listings are temporarily unavailable. See the official calendar below.';
 }
}
if(regional){
 showNearby('/api/tournaments/fide-india','nearby-india');
 showNearby('/api/tournaments/us-chess','nearby-usa');
}
