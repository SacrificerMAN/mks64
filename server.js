const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");
const { AGENTS, detectAgent, systemPromptFor } = require("./agent-system");
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
const KEY = process.env.GEMINI_API_KEY || "";
const LEAD_ENDPOINT = process.env.LEAD_ENDPOINT || "https://script.google.com/macros/s/AKfycbxR1olMm7l-BYHfuhBTQVeyYn415I4OvPQLcmj97_3U77v-jSdu4Kwobxc5PCsoWDPIqQ/exec";
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TELEGRAM_ADMIN_CHAT_ID = String(process.env.TELEGRAM_ADMIN_CHAT_ID || "");
const TYPES = {".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".jpg":"image/jpeg",".jpeg":"image/jpeg",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml",".ico":"image/x-icon",".mp4":"video/mp4",".xml":"application/xml; charset=utf-8",".txt":"text/plain; charset=utf-8"};
const ACADEMY_CONTEXT = `You are the on-site mentor for Saran Chess Academy (coach Mohit Kumar Soni, 2520+ rapid/blitz).
Speak like a calm Grandmaster-style teacher: precise, practical, encouraging. English or Hindi — match the visitor.
Never claim you personally hold a FIDE Grandmaster title.
Academy facts:
- Online coaching, English + Hindi
- Programs: Beginner, Intermediate, Advanced, 1:1, Tournament prep, Game analysis
- Best next step: free training call via the website form (#join)
Goals: answer chess/academy questions clearly; soft conversion to free call or checkout; if they share name + phone/email, thank them (lead is auto-saved).
Keep replies under 120 words.`;
const AGENT_RUNTIME = Object.fromEntries(Object.keys(AGENTS).map(id => [id, {
  status: "Standby",
  handled: 0,
  lastActivity: null,
  lastChannel: "",
  currentTask: "Waiting for a new request",
  timer: null
}]));
const AGENT_ACTIVITY = [];
let agentActivityId = 0;
const HANDOFF_STATE = new Map();
const HANDOFF_TTL_MS = Number(process.env.HANDOFF_TTL_MS || 7 * 24 * 60 * 60 * 1000);
function normalizeWhatsAppAddress(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const number = raw.replace(/^whatsapp:/i, "").replace(/[^+\d]/g, "");
  return number ? `whatsapp:${number}` : "";
}
function getHandoffMode(value) {
  const key = normalizeWhatsAppAddress(value);
  if (!key) return "ai";
  const state = HANDOFF_STATE.get(key);
  if (!state) return "ai";
  if (state.expiresAt && state.expiresAt <= Date.now()) {
    HANDOFF_STATE.delete(key);
    return "ai";
  }
  return state.mode === "human" ? "human" : "ai";
}
function setHandoffMode(value, mode, source = "") {
  const key = normalizeWhatsAppAddress(value);
  if (!key) return "";
  const normalizedMode = String(mode || "").toLowerCase() === "human" ? "human" : "ai";
  if (normalizedMode === "ai") HANDOFF_STATE.delete(key);
  else HANDOFF_STATE.set(key, { mode: normalizedMode, source: String(source || ""), updatedAt: new Date().toISOString(), expiresAt: Date.now() + HANDOFF_TTL_MS });
  return normalizedMode;
}
function agentName(id) {
  return (AGENTS[id] && AGENTS[id].name) || id;
}
function recordAgentActivity(agentId, channel) {
  const id = AGENTS[agentId] ? agentId : "orchestrator";
  const now = new Date().toISOString();
  const state = AGENT_RUNTIME[id];
  state.status = "Working";
  state.handled += 1;
  state.lastActivity = now;
  state.lastChannel = channel;
  state.currentTask = channel === "WhatsApp" ? "Replying to a WhatsApp enquiry" : "Responding in website chat";
  AGENT_ACTIVITY.unshift({
    id: ++agentActivityId,
    agentId: id,
    agentName: agentName(id),
    channel,
    summary: channel + " request routed to " + agentName(id),
    at: now
  });
  if (AGENT_ACTIVITY.length > 40) AGENT_ACTIVITY.length = 40;
  if (state.timer) clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    if (state.lastActivity === now) {
      state.status = "Standby";
      state.currentTask = "Waiting for a new request";
    }
  }, 5500);
}
function agentStatusApi(req, res) {
  const agents = Object.keys(AGENTS).map(id => {
    const state = AGENT_RUNTIME[id];
    return {
      id,
      name: agentName(id),
      purpose: AGENTS[id].purpose,
      status: state.status,
      handled: state.handled,
      lastActivity: state.lastActivity,
      lastChannel: state.lastChannel,
      currentTask: state.currentTask
    };
  });
  const activeAgents = agents.filter(agent => agent.status === "Working").length;
  const totalHandled = agents.reduce((sum, agent) => sum + agent.handled, 0);
  return send(res, 200, JSON.stringify({
    ok: true,
    updatedAt: new Date().toISOString(),
    activeAgents,
    totalHandled,
    agents,
    activity: AGENT_ACTIVITY.slice(0, 20)
  }));
}
async function handoffApi(req, res, url) {
  if (req.method === "GET") {
    const phone = url.searchParams.get("phone") || "";
    return send(res, 200, JSON.stringify({ ok: true, phone: normalizeWhatsAppAddress(phone), mode: getHandoffMode(phone) }));
  }
  let raw = "";
  try { raw = await readBody(req, 10000); } catch { return send(res, 413, JSON.stringify({ ok: false, error: "Request too large" })); }
  let payload = {};
  try { payload = JSON.parse(raw || "{}"); } catch {
    const form = new URLSearchParams(raw);
    payload = { phone: form.get("phone"), mode: form.get("mode"), source: form.get("source") };
  }
  const phone = normalizeWhatsAppAddress(payload.phone);
  if (!phone) return send(res, 400, JSON.stringify({ ok: false, error: "phone is required" }));
  const mode = setHandoffMode(phone, payload.mode, payload.source);
  return send(res, 200, JSON.stringify({ ok: true, phone, mode }));
}
function send(res,code,body,type="application/json; charset=utf-8"){res.writeHead(code,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);}
function serveVideo(req,res,file,type){fs.stat(file,(err,stat)=>{if(err||!stat.isFile())return send(res,404,"Not found","text/plain");const size=stat.size;const range=req.headers.range;if(!range){res.writeHead(200,{"Content-Type":type,"Content-Length":size,"Accept-Ranges":"bytes","Cache-Control":"public, max-age=604800"});if(req.method==="HEAD")return res.end();return fs.createReadStream(file).pipe(res);}const match=/bytes=(\d*)-(\d*)/.exec(range);if(!match)return res.writeHead(416,{"Content-Range":`bytes */${size}`}).end();let start=match[1]?Number(match[1]):0;let end=match[2]?Number(match[2]):size-1;if(!match[1]&&match[2]){const suffix=Number(match[2]);start=Math.max(size-suffix,0);end=size-1;}if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<start||start>=size){return res.writeHead(416,{"Content-Range":`bytes */${size}`}).end();}end=Math.min(end,size-1);res.writeHead(206,{"Content-Type":type,"Content-Range":`bytes ${start}-${end}/${size}`,"Content-Length":end-start+1,"Accept-Ranges":"bytes","Cache-Control":"public, max-age=604800"});if(req.method==="HEAD")return res.end();fs.createReadStream(file,{start,end}).pipe(res);});}
function serveStatic(req,res){const host=(req.headers.host||"").split(":")[0].toLowerCase();if(host==="www.saranchessacademy.com"){res.writeHead(301,{"Location":`https://saranchessacademy.com${req.url}`});res.end();return;}let urlPath=decodeURIComponent(req.url.split("?")[0]);if(urlPath==="/")urlPath="/index.html";const file=path.normalize(path.join(ROOT,urlPath));if(!file.startsWith(ROOT))return send(res,403,"Forbidden","text/plain");const type=TYPES[path.extname(file).toLowerCase()]||"application/octet-stream";if(type==="video/mp4")return serveVideo(req,res,file,type);fs.readFile(file,(err,data)=>{if(err){return fs.readFile(path.join(ROOT,"index.html"),(e2,html)=>{if(e2)return send(res,404,"Not found","text/plain");send(res,200,html,"text/html; charset=utf-8");});}if(type.startsWith("text/html")){const canonicalPath=urlPath==="/index.html"?"/":urlPath;const canonical=`https://saranchessacademy.com${canonicalPath}`;const html=data.toString().replace(/<head>/i,`<head><link rel="canonical" href="${canonical}"><link rel="icon" href="/saran-knight-logo.png">`).replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/branding.js"></script></body></html>');return send(res,200,html,"text/html; charset=utf-8");}send(res,200,data,type);});}
function extractLead(messages){const text=(messages||[]).map(m=>m.text||"").join("\n");const email=(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)||[])[0];const phone=(text.match(/(?:\+?\d[\d\s-]{8,}\d)/)||[])[0];const nameMatch=text.match(/(?:my name is|i am|i'm|naam)\s+([A-Za-z][A-Za-z\s]{1,40})/i);const name=nameMatch?nameMatch[1].trim():"";const contact=phone||email;if(!contact)return null;const low=text.toLowerCase();let goal="General enquiry";if(low.includes("tournament"))goal="Tournament prep";else if(low.includes("1:1")||low.includes("one on one")||low.includes("private"))goal="1:1 coaching";else if(low.includes("beginner"))goal="Beginner foundation";return{name:name||"Chat visitor",contact,rating:"Not specified",goal,source:"chat-widget"};}
async function saveLead(lead){if(!lead)return false;try{await fetch(LEAD_ENDPOINT,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(lead)});return true;}catch{return false;}}
function formatLeadAlert(lead, agentId, saved){
  const agent = agentName(agentId);
  const source = lead.channel || lead.source || "unknown";
  const status = saved ? "Saved to the lead sheet" : "Sheet save needs checking";
  return [
    "🔔 New lead — Saran Chess Academy",
    `Source: ${source}`,
    `Department: ${agent}`,
    `Name: ${lead.name || "Not provided"}`,
    `Contact: ${lead.contact || "Not provided"}`,
    `Goal: ${lead.goal || "General enquiry"}`,
    status,
    "",
    "Aap baat karenge ya Admissions Agent handle kare?",
    "Reply HUMAN to take over, or AGENT to let the AI continue."
  ].join("\n");
}
async function notifyLead(lead, agentId, saved){
  if(!lead || !TELEGRAM_BOT_TOKEN || !TELEGRAM_ADMIN_CHAT_ID)return false;
  try{
    const body=new URLSearchParams({chat_id:TELEGRAM_ADMIN_CHAT_ID,text:formatLeadAlert(lead,agentId,saved)});
    const response=await fetch(`https://api.telegram.org/bot${encodeURIComponent(TELEGRAM_BOT_TOKEN)}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
    return response.ok;
  }catch{return false;}
}
function twimlEscape(value){return String(value||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&apos;");}
function twilioSignatureIsValid(req, raw){
  const authToken=process.env.TWILIO_AUTH_TOKEN||"";
  if(!authToken)return process.env.REQUIRE_TWILIO_SIGNATURE!=="true";
  const proto=(req.headers["x-forwarded-proto"]||"http").split(",")[0];
  const host=req.headers["x-forwarded-host"]||req.headers.host||"";
  const url=`${proto}://${host}${req.url}`;
  const params=new URLSearchParams(raw);
  const pairs=Array.from(params.keys()).sort().map(k=>`${k}${params.get(k)}`).join("");
  const expected=crypto.createHmac("sha1",authToken).update(url+pairs).digest("base64");
  const actual=String(req.headers["x-twilio-signature"]||"");
  return actual.length===expected.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
function readBody(req, limit=20000){return new Promise((resolve,reject)=>{let raw="";req.on("data",chunk=>{raw+=chunk;if(raw.length>limit){req.destroy();reject(new Error("Request too large"));}});req.on("end",()=>resolve(raw));req.on("error",reject);});}
async function askModel(messages){
  if(!KEY)throw new Error("GEMINI_API_KEY missing");
  const contents=(messages||[]).filter(m=>m&&m.text).map(m=>({role:m.role==="model"?"model":"user",parts:[{text:String(m.text).slice(0,2000)}]}));
  if(!contents.length)throw new Error("Empty message");
  const models=[...new Set([MODEL,process.env.GEMINI_FALLBACK_MODEL||"gemini-3.5-flash-lite","gemini-3-flash-preview"])]
  let lastError;
  for(const model of models){
    try{
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),Number(process.env.GEMINI_TIMEOUT_MS||5000));
      const url=`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(KEY)}`;
      const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({system_instruction:{parts:[{text:systemPromptFor(messages,ACADEMY_CONTEXT)}]},contents,generationConfig:{temperature:0.7,maxOutputTokens:350}})});
      clearTimeout(timeout);
      const data=await r.json();
      if(!r.ok){lastError=new Error(`${model}: ${(data.error&&data.error.message)||"Gemini error"}`);continue;}
      const parts=((((data.candidates||[])[0]||{}).content||{}).parts)||[];
      const reply=parts.map(x=>x.text||"").join("\n").trim();
      if(reply)return reply;
      lastError=new Error(`${model}: empty response`);
    }catch(e){lastError=e;}
  }
  throw lastError||new Error("Gemini error");
}
function whatsappFallbackReply(body){
  const low=String(body||"").toLowerCase();
  if(/service|course|program|class/.test(low))return "Saran Chess Academy online Beginner, Intermediate, Advanced, 1:1 coaching, tournament preparation aur game analysis classes provide karti hai. Free demo book karne ke liye website form use karein: https://saranchessacademy.com/#join";
  if(/demo|trial|book|join/.test(low))return "Free chess demo book karne ke liye https://saranchessacademy.com/#join par form submit karein. Team aapke child ki age, level aur time zone ke hisaab se guide karegi.";
  if(/fee|price|cost|payment/.test(low))return "Fees player ke level aur class format par depend karti hai. Pehle free demo me level check hota hai; final fee team clearly confirm karegi.";
  if(/test|hi|hello|hey/.test(low))return "Message receive ho gaya. Aap child ki age, current chess level aur country/time zone bhej dein—team aapko suitable coaching path batayegi.";
  return "Message receive ho gaya. Aap apna chess question, child ki age ya free demo request bhej sakte hain.";
}
async function whatsappWebhook(req,res){
  let raw;
  try{raw=await readBody(req);}catch{return send(res,413,"Request too large","text/plain; charset=utf-8");}
  if(!twilioSignatureIsValid(req,raw))return send(res,403,"Invalid Twilio signature","text/plain; charset=utf-8");
  const form=new URLSearchParams(raw);
  const body=String(form.get("Body")||"").trim();
  const from=String(form.get("From")||"").replace(/^whatsapp:/i,"");
  const profile=String(form.get("ProfileName")||"").trim();
  if(!body)return send(res,200,"<Response></Response>","text/xml; charset=utf-8");
  if(getHandoffMode(from)==="human")return send(res,200,"<Response></Response>","text/xml; charset=utf-8");
  const messages=[{role:"user",text:body}];
  const agentId=detectAgent(messages);
  recordAgentActivity(agentId, "WhatsApp");
  const low=body.toLowerCase();
  const leadIntent=/demo|join|enrol|enroll|admission|fee|price|class|coach|program|course|trial|book/.test(low);
  let lead=extractLead(messages);
  if(leadIntent&&from&&!lead)lead={name:profile||"WhatsApp visitor",contact:from,rating:"Not specified",goal:"WhatsApp enquiry",source:"whatsapp"};
  if(lead){
    lead.agent=agentId;lead.channel="whatsapp";if(!lead.contact)lead.contact=from||lead.contact;
    const saved=await saveLead(lead);
    void notifyLead(lead,agentId,saved);
  }
  let reply;
  try{reply=await askModel(messages);}catch(e){console.error("WhatsApp Gemini error:",e&&e.message?String(e.message).slice(0,300):"unknown");reply=whatsappFallbackReply(body);}
  if(lead)reply+="\n\nAapki enquiry team ko mil gayi hai — aap chahenge AI agent details continue kare ya human coach aapse baat kare?";
  return send(res,200,`<Response><Message>${twimlEscape(reply)}</Message></Response>`,"text/xml; charset=utf-8");
}
async function chat(req,res){let raw="";req.on("data",c=>{raw+=c;if(raw.length>20000)req.destroy();});req.on("end",async()=>{let payload;try{payload=JSON.parse(raw||"{}");}catch{return send(res,400,JSON.stringify({error:"Invalid JSON"}));}const messages=Array.isArray(payload.messages)?payload.messages.slice(-12):[];const agentId=detectAgent(messages);recordAgentActivity(agentId, "Website chat");const lead=extractLead(messages);if(lead){lead.agent=agentId;lead.channel="website-chat";}let leadSaved=false;if(lead){leadSaved=await saveLead(lead);void notifyLead(lead,agentId,leadSaved);}if(!KEY)return send(res,503,JSON.stringify({error:"GEMINI_API_KEY missing",leadSaved,agent:agentId}));if(!messages.some(m=>m&&m.text))return send(res,400,JSON.stringify({error:"Empty message"}));try{let reply=await askModel(messages);if(leadSaved)reply+="\n\nLead save ho gaya — team aapko contact karegi. Aap chahenge AI agent details continue kare ya human coach aapse baat kare?";send(res,200,JSON.stringify({reply,leadSaved,agent:agentId}));}catch(e){console.error("Website Gemini error:",e&&e.message?String(e.message).slice(0,300):"unknown");send(res,502,JSON.stringify({error:"Gemini temporarily unavailable",leadSaved,agent:agentId}));}});}

const QUIZ_FILE = path.join(ROOT, "data", "quiz-scores.json");
function readQuiz() {
  try { return JSON.parse(fs.readFileSync(QUIZ_FILE, "utf8")); } catch { return {}; }
}
function writeQuiz(data) {
  try {
    fs.mkdirSync(path.dirname(QUIZ_FILE), { recursive: true });
    fs.writeFileSync(QUIZ_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch { return false; }
}
function quizApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/quiz/leaderboard") {
    const week = url.searchParams.get("week") || "";
    const all = readQuiz();
    let list = week ? (all[week] || []) : Object.values(all).flat();
    list = list.slice().sort((a, b) => (b.score - a.score) || ((a.timeMs || 9e15) - (b.timeMs || 9e15)));
    return send(res, 200, JSON.stringify({ week, leaders: list.slice(0, 50) }));
  }
  if (req.method === "POST" && url.pathname === "/api/quiz/score") {
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 20000) req.destroy(); });
    req.on("end", () => {
      let p;
      try { p = JSON.parse(raw || "{}"); } catch { return send(res, 400, JSON.stringify({ error: "bad json" })); }
      const week = String(p.week || "").slice(0, 16);
      const name = String(p.name || "Player").slice(0, 40);
      const phone = String(p.phone || "").replace(/\D/g, "").slice(-10);
      const score = Math.max(0, Math.min(30, parseInt(p.score, 10) || 0));
      const total = Math.max(1, Math.min(30, parseInt(p.total, 10) || 30));
      const timeMs = Math.max(0, parseInt(p.timeMs, 10) || 0);
      if (!week || phone.length < 8) return send(res, 400, JSON.stringify({ error: "missing fields" }));
      const all = readQuiz();
      if (!all[week]) all[week] = [];
      const prev = all[week].findIndex(x => x.phone === phone);
      const row = { name, phone, score, total, timeMs, at: Date.now() };
      if (prev >= 0) {
        if (score > all[week][prev].score || (score === all[week][prev].score && timeMs < (all[week][prev].timeMs || 9e15))) {
          all[week][prev] = row;
        }
      } else {
        all[week].push(row);
      }
      writeQuiz(all);
      const leaders = all[week].slice().sort((a, b) => (b.score - a.score) || ((a.timeMs || 9e15) - (b.timeMs || 9e15))).slice(0, 50);
      return send(res, 200, JSON.stringify({ ok: true, leaders }));
    });
    return;
  }
  return false;
}

const USERS_FILE = path.join(ROOT, "data", "users.json");
function readUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, "utf8")); } catch { return {}; }
}
function writeUsers(data) {
  try {
    fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch { return false; }
}
function token() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function authApi(req, res, url) {
  if (req.method === "POST" && url.pathname === "/api/auth/register") {
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 20000) req.destroy(); });
    req.on("end", () => {
      let p;
      try { p = JSON.parse(raw || "{}"); } catch { return send(res, 400, JSON.stringify({ error: "bad json" })); }
      const name = String(p.name || "").trim().slice(0, 60);
      const phone = String(p.phone || "").replace(/\D/g, "").slice(-10);
      const password = String(p.password || "");
      if (name.length < 2) return send(res, 400, JSON.stringify({ error: "Name required" }));
      if (phone.length !== 10) return send(res, 400, JSON.stringify({ error: "Valid 10-digit phone" }));
      if (password.length < 4) return send(res, 400, JSON.stringify({ error: "Password min 4 chars" }));
      const all = readUsers();
      if (all[phone]) return send(res, 409, JSON.stringify({ error: "Already registered — please login" }));
      const tok = token();
      all[phone] = { name, password, token: tok, createdAt: Date.now(), source: "register" };
      writeUsers(all);
      return send(res, 200, JSON.stringify({ ok: true, name, phone, token: tok }));
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    let raw = "";
    req.on("data", c => { raw += c; if (raw.length > 20000) req.destroy(); });
    req.on("end", () => {
      let p;
      try { p = JSON.parse(raw || "{}"); } catch { return send(res, 400, JSON.stringify({ error: "bad json" })); }
      const phone = String(p.phone || "").replace(/\D/g, "").slice(-10);
      const password = String(p.password || "");
      const all = readUsers();
      const u = all[phone];
      if (!u || u.password !== password) return send(res, 401, JSON.stringify({ error: "Invalid phone or password" }));
      const tok = token();
      u.token = tok;
      u.lastLogin = Date.now();
      writeUsers(all);
      return send(res, 200, JSON.stringify({ ok: true, name: u.name, phone, token: tok }));
    });
    return;
  }
  return false;
}


const REHEARSAL_FILES = new Map([
  ["/rehearsal/openings-v1.json", "application/json; charset=utf-8"],
  ["/rehearsal/opening-search-v1.json", "application/json; charset=utf-8"],
  ["/rehearsal/archive.json", "application/json; charset=utf-8"],
  ["/rehearsal/candidates.json", "application/json; charset=utf-8"],
  ["/rehearsal/candidates_open.json", "application/json; charset=utf-8"],
  ["/rehearsal/Candidates_Open_1950-2026.pgn", "application/x-chess-pgn"],
  ["/rehearsal/World_Championship_1886-2024.pgn", "application/x-chess-pgn"],
  ["/rehearsal/Candidates_8_Player_1959-2026.pgn", "application/x-chess-pgn"],
]);
function serveRehearsalData(req, res, url) {
  const type = REHEARSAL_FILES.get(url.pathname);
  if (!type) return false;
  const file = path.join(ROOT, url.pathname + ".gz");
  fs.readFile(file, (error, data) => {
    if (error) return send(res, 404, "Rehearsal data not found", "text/plain");
    const headers = {"Content-Type": type, "Vary": "Accept-Encoding", "Cache-Control": "public, max-age=300"};
    if (/(?:^|,)\s*gzip\s*(?:,|$|;\s*q=(?:1(?:\.0+)?|0\.[0-9]*[1-9][0-9]*)\s*(?:,|$))/i.test(req.headers["accept-encoding"] || "")) {
      headers["Content-Encoding"] = "gzip";
    } else {
      data = require("node:zlib").gunzipSync(data);
    }
    res.writeHead(200, {...headers, "Content-Length": data.length});
    res.end(req.method === "HEAD" ? undefined : data);
  });
  return true;
}
const {makeFideIndiaFeed}=require("./fide-india-feed.js");
const fideIndiaFeed=makeFideIndiaFeed({snapshot:require("./fide-india-snapshot.json")});
const {makeUsaFeed}=require("./usa-chess-feed.js");
const usaChessFeed=makeUsaFeed({snapshot:require("./usa-chess-snapshot.json")});
http.createServer((req,res)=>{const url=new URL(req.url,`http://${req.headers.host}`);if(req.method==="GET"&&url.pathname==="/api/tournaments/fide-india"){return fideIndiaFeed().then(d=>send(res,200,JSON.stringify(d))).catch(()=>send(res,503,JSON.stringify({status:"unavailable",events:[]})));}if((req.method==="GET"||req.method==="HEAD")&&serveRehearsalData(req,res,url))return;if(req.method==="GET"&&url.pathname==="/api/tournaments/usa"){return usaChessFeed().then(d=>send(res,200,JSON.stringify(d))).catch(()=>send(res,503,JSON.stringify({status:"unavailable",events:[]})));}if(req.method==="POST"&&url.pathname==="/api/chat")return chat(req,res);if((req.method==="GET"||req.method==="POST")&&url.pathname==="/api/whatsapp/handoff")return handoffApi(req,res,url);if(req.method==="POST"&&url.pathname==="/api/whatsapp/webhook")return whatsappWebhook(req,res);if(req.method==="GET"&&url.pathname==="/api/agents/status")return agentStatusApi(req,res);if(req.method==="GET"&&url.pathname==="/api/health")return send(res,200,JSON.stringify({ok:true,model:MODEL,key:Boolean(KEY),whatsappWebhook:"/api/whatsapp/webhook",handoff:true,agents:true,leadAlerts:Boolean(TELEGRAM_BOT_TOKEN&&TELEGRAM_ADMIN_CHAT_ID)}));if(url.pathname.startsWith("/api/auth/"))return authApi(req,res,url);if(url.pathname.startsWith("/api/quiz/"))return quizApi(req,res,url);if(req.method!=="GET"&&req.method!=="HEAD")return send(res,405,"Method not allowed","text/plain");serveStatic(req,res);}).listen(PORT,"0.0.0.0",()=>console.log("listening",PORT));

