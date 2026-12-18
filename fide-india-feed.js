'use strict';

const AICF_URL = 'https://aicf.in/all-events/';
const FRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 15 * 60 * 1000;
const STALE_MAX_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 1024 * 1024;
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const NAMED = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',bull:'•'};
function readable(cell) {
  return cell.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (code[0] !== '#') return NAMED[code.toLowerCase()] || entity;
      const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
    }).replace(/\s+/g, ' ').trim();
}
function parseDate(date) {
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})$/.exec(date);
  if (!m) return null;
  const [,day,month,year] = m;
  const iso = year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
  const timestamp = Date.parse(iso+'T00:00:00Z');
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10) === iso ? iso : null;
}
function parseAicfCalendar(html) {
  const tables = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) || [];
  const table = tables.find(t => /Name of Tournament\s*<\/th>/i.test(t) && /Event Code\s*<\/th>/i.test(t)
    && /Start Date\s*<\/th>/i.test(t) && /End Date\s*<\/th>/i.test(t));
  if (!table) throw Error('AICF schedule table not found');
  const result = new Map();
  for (const row of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => readable(m[1]));
    if (cells.length < 5 || !cells[0]) continue;
    const start = parseDate(cells[2]);
    const end = parseDate(cells[3]);
    const ids = [...new Set(cells[1].match(/\b\d{5,9}(?!\d)/g) || [])];
    if (!start || !end || end < start || !ids.length) continue;
    const [id] = ids;
    result.set(id,{id,title:cells[0].slice(0,350),place:cells[4].slice(0,130),start,end,
      url:'https://ratings.fide.com/tournament_information.phtml?event='+id});
  }
  if (result.size < 20) throw Error('AICF schedule incomplete or unrecognized');
  return [...result.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title));
}
function upcoming(data, now) {
  const today = new Date(now+IST_OFFSET_MS).toISOString().slice(0,10);
  return data.filter(event => event.start >= today);
}
async function download(fetcher) {
  const response = await fetcher(AICF_URL,{signal:AbortSignal.timeout(8000),redirect:'error',headers:{Accept:'text/html','User-Agent':'SaranChessAcademyCalendar/1.0'}});
  if (!response.ok || !/text\/html/i.test(response.headers.get('content-type') || '') || !response.body) throw Error('AICF schedule unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '', bytes = 0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) { await reader.cancel(); throw Error('AICF schedule too large'); }
      html += decoder.decode(value,{stream:true});
    }
    return parseAicfCalendar(html+decoder.decode());
  } finally { reader.releaseLock(); }
}
function makeFideIndiaFeed({snapshot,fetcher=global.fetch,now=Date.now}={}) {
  let cache=snapshot && Number.isFinite(Date.parse(snapshot.checkedAt)) && Array.isArray(snapshot.events) ? snapshot : null;
  let expires=0, retryAt=0, pending=null;
  return async () => {
    const current=now();
    if (current >= expires && current >= retryAt) {
      if (!pending) pending=download(fetcher).then(events=>{
        const checked=now();
        cache={checkedAt:new Date(checked).toISOString(),events};
        expires=checked+FRESH_MS;
      }).catch(()=>{ retryAt=now()+RETRY_MS; }).finally(()=>{pending=null;});
      // Refresh asynchronously when a recently verified dataset can already answer this request.
      if (!cache || current-Date.parse(cache.checkedAt)>STALE_MAX_MS) await pending;
    }
    const available=cache && now()-Date.parse(cache.checkedAt)<=STALE_MAX_MS;
    if (!available) return {source:AICF_URL,status:'unavailable',checkedAt:null,events:[]};
    return {source:AICF_URL,status:now()<expires?'live':'cached',checkedAt:cache.checkedAt,events:upcoming(cache.events,now())};
  };
}
module.exports={AICF_URL,parseDate,parseAicfCalendar,upcoming,makeFideIndiaFeed};
