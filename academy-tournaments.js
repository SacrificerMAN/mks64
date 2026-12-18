'use strict';
const eventArea=document.querySelector('#tour-events');
const statusLine=document.querySelector('#feed-status');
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
