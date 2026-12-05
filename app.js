"use strict";
(() => {
const CATS = window.KVIZONA_CATS, SCHOOL = window.KVIZONA_SCHOOL, FAN = window.KVIZONA_FAN || {};
const THEME = window.KVIZONA_THEME || {}, LOCAL = window.KVIZONA_LOCAL || {};
const ALLC = Object.assign({}, CATS, SCHOOL, FAN, THEME, LOCAL);
const SECTIONS = [["cats",CATS],["school",SCHOOL],["fan",FAN],["theme",THEME],["local",LOCAL]];
const CFG = window.KVIZONA || {};
const REMOTE = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(String(CFG.url||"").replace(/\/$/,"")) && String(CFG.anonKey||"").length > 20;
const API = REMOTE ? String(CFG.url).replace(/\/$/,"") : "";
const MIX_SIZE = 10, ROUND_MAX = 10;
const TIMES = {abc:15, upis:25, istina:12, uljez:20, tragovi:40, slike:20, prebroji:25, sat:25, redom:30, spoji:40, zastava:15, karta:20};
const CLUE_EVERY = 8;                 // sekundi do sljedećeg traga
const SLOW_CATS = {s12:30, s34:30, hp:22, tolkien:22, nogomet:20, domace:20, marvel:20, starwars:20, pokemon:20, ww2:22};   // mlađi razredi i teška fan pitanja imaju više vremena
const $ = id => document.getElementById(id);
const POOL = {};
// Kviz za događaj: index.html?k=KOD
const EVT = (new URLSearchParams(location.search).get("k") || "").toUpperCase().trim();
const EVT_ON = REMOTE && /^[A-HJ-NP-Z2-9]{6}$/.test(EVT);
let isEvent = false, evtData = null, evtName = "";
let run, idx, score, locked, curName, lastKey = "mix", timer, left, limit;

function shuffle(arr, rnd){
  const a = arr.slice(), r = new Uint32Array(a.length);
  if(!rnd) crypto.getRandomValues(r);
  for(let i=a.length-1;i>0;i--){const j=rnd ? Math.floor(rnd()*(i+1)) : r[i]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
// Ponovljiv slučajni niz iz teksta (isti datum = ista pitanja za sve igrače).
function seeded(str){
  let h = 1779033703 ^ str.length;
  for(let i=0;i<str.length;i++){ h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h<<13 | h>>>19; }
  return () => { h = Math.imul(h ^ h>>>16, 2246822507); h = Math.imul(h ^ h>>>13, 3266489909); h ^= h>>>16; return (h>>>0) / 4294967296; };
}
const ymd = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
const today = () => ymd(new Date());
const yesterday = () => { const d = new Date(); d.setDate(d.getDate()-1); return ymd(d); };
const pretty = s => { const [y,m,d] = s.split("-"); return (+d) + ". " + (+m) + ". " + y + "."; };
function store(k, v){ try{ if(v===undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); }catch{ return null; } }
const isStr = a => typeof a==="string" && a.trim().length>0;
const strs = (a,min,max) => Array.isArray(a) && a.length>=min && a.length<=max && a.every(isStr);
function valid(q, anyCat){
  if(!q || !isStr(q.question) || !(anyCat || ALLC[q.category])) return false;
  switch(q.type){
    case "upis":    return strs(q.answers,1,10);
    case "istina":  return typeof q.correct==="boolean";
    case "uljez":   return strs(q.answers,4,4) && Number.isInteger(q.correct) && q.correct>=0 && q.correct<=3;
    case "tragovi": return strs(q.clues,3,6) && strs(q.answers,1,10);
    case "slike":
    case "sat":
    case "zastava":
    case "karta":
    case "prebroji": {
      if(!strs(q.answers,2,4) || !Number.isInteger(q.correct) || q.correct<0 || q.correct>=q.answers.length) return false;
      if(q.type==="sat") return Number.isInteger(q.h) && q.h>=1 && q.h<=12 && Number.isInteger(q.m) && q.m>=0 && q.m<60;
      if(q.type==="zastava") return q.img ? /^[a-z]{2}$/.test(q.img) : validFlag(q.flag);
      if(q.type==="karta") return Array.isArray(q.mark) && q.mark.length===2 && q.mark.every(Number.isFinite);
      if(q.type==="prebroji") return Array.isArray(q.items) && q.items.length>=1 && q.items.length<=4 &&
        q.items.every(x => Array.isArray(x) && isStr(x[0]) && Number.isInteger(x[1]) && x[1]>=1 && x[1]<=15);
      return q.show===undefined || isStr(q.show);
    }
    case "redom":   return strs(q.items,3,5);
    case "spoji":   return Array.isArray(q.pairs) && q.pairs.length>=2 && q.pairs.length<=4 && q.pairs.every(x => strs(x,2,2));
    case undefined: case "abc": { const n = anyCat ? 2 : 3;
      return strs(q.answers,n,anyCat ? 4 : 3) && Number.isInteger(q.correct) && q.correct>=0 && q.correct<q.answers.length; }
    default: return false;
  }
}

const HEX = /^#[0-9a-f]{3,6}$/i;
function validFlag(f){
  if(!f || !Array.isArray(f.stripes) || f.stripes.length<1 || f.stripes.length>5 || !f.stripes.every(c => HEX.test(c))) return false;
  if(f.dir && f.dir!=="h" && f.dir!=="v") return false;
  if(f.circle && !(HEX.test(f.circle.c) && Number.isFinite(f.circle.r))) return false;
  if(f.cross && !HEX.test(f.cross)) return false;
  if(f.cross2 && !HEX.test(f.cross2)) return false;
  return true;
}
// Usporedba upisanog odgovora: zanemaruje velika/mala slova, kvačice, interpunkciju i jednu tipfelericu.
function norm(s){
  return String(s).toLowerCase().replace(/đ/g,"d").normalize("NFD").replace(/[̀-ͯ]/g,"")
    .replace(/[₀-₉]/g,c=>String(c.charCodeAt(0)-0x2080)).replace(/[^a-z0-9]+/g," ").trim();
}
function dist(a,b){
  if(Math.abs(a.length-b.length)>1) return 2;
  const d = Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i?(j?0:i):j));
  for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++){
    d[i][j] = Math.min(d[i-1][j]+1, d[i][j-1]+1, d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) d[i][j] = Math.min(d[i][j], d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}
function matches(input, accepted){
  const x = norm(input); if(!x) return false;
  return accepted.some(a => { const y = norm(a); return x===y || (y.length>=5 && !/^\d+$/.test(y) && dist(x,y)<=1); });
}

async function loadRemote(){
  const out = [];
  for(let from = 0; from < 50000; from += 1000){
    const res = await fetch(API + "/rest/v1/questions?select=category,data&status=eq.approved&order=id&offset=" + from + "&limit=1000",
      {headers:{apikey: CFG.anonKey}, referrerPolicy:"no-referrer", cache:"no-cache"});
    if(!res.ok) throw new Error("Supabase HTTP " + res.status);
    const page = await res.json();
    page.forEach(r => { if(r && r.data && typeof r.data==="object") out.push(Object.assign({}, r.data, {category: r.category})); });
    if(page.length < 1000) break;
  }
  return out;
}
async function loadLocal(){
  const res = await fetch("pitanja.json",{cache:"no-cache"});
  if(!res.ok) throw new Error("HTTP "+res.status);
  return res.json();
}
async function rpc(name, body){
  const res = await fetch(API + "/rest/v1/rpc/" + name, {method:"POST", referrerPolicy:"no-referrer", cache:"no-store",
    headers:{apikey: CFG.anonKey, "Content-Type":"application/json"}, body: JSON.stringify(body)});
  const text = await res.text(); let data = null; try{ data = text ? JSON.parse(text) : null; }catch{}
  if(!res.ok){ const e = new Error(String(data && data.message || "HTTP " + res.status)); e.status = res.status; throw e; }
  return data;
}
async function load(){
  if(EVT_ON) return loadEvent();
  try{
    let rows = null;
    if(REMOTE){ try{ rows = await loadRemote(); if(!rows.length) rows = null; }catch(e){ console.warn("Baza nedostupna, koristim pitanja.json", e); } }
    if(!rows) rows = await loadLocal();
    rows.filter(valid).forEach(q=>(POOL[q.category] ||= []).push(q));
    buildMenu(); drawDaily(); drawStreak(); drawBadgeBtn();
    $("loading").classList.add("hidden"); $("menu").classList.remove("hidden");
    if(REMOTE) $("weekBtn").classList.remove("hidden");
    if(DUEL) openDuel();
  }catch(e){
    console.error(e);
    $("loading").classList.add("hidden"); $("loadErr").classList.remove("hidden");
  }
}
function el(tag, cls, text){ const e = document.createElement(tag); if(cls) e.className = cls; if(text!=null) e.textContent = text; return e; }
function tile(box,key,c){
  const n = (POOL[key]||[]).length; if(!n) return;
  const b = el("button","cat"); b.type = "button";
  b.append(el("i",null,c.i), el("b",null,c.n));
  b.addEventListener("click",()=>start(key)); box.appendChild(b);
}
function buildMenu(){
  SECTIONS.forEach(([id, set]) => {
    Object.keys(set).forEach(k => tile($(id), k, set[k]));
    if(!$(id).children.length && $(id + "H")) $(id + "H").classList.add("hidden");
  });
}
function show(id){clearInterval(timer);["home","game","end","account","evt","week","badges","duel"].forEach(s=>$(s).classList.toggle("hidden",s!==id));window.scrollTo(0,0);}

// Pamti odigrana pitanja u ovom pregledniku.
const SEEN_KEY = "kvizona_seen2";
function loadSeen(){ try{ return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); }catch{ return new Set(); } }
function saveSeen(seen){ try{ localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-5000))); }catch{} }
const qkey = q => {
  const base = q.question + "|" + (q.clues || q.answers || (q.type==="redom" ? q.items : (q.pairs || []).flat())).join("|");
  const x = q.show || (q.type==="prebroji" ? JSON.stringify(q.items) : q.type==="sat" ? q.h + ":" + q.m : "");
  return x ? base + "|" + x : base;
};
function pick(set,size){
  const seen = loadSeen();
  const fresh = shuffle(set.filter(q=>!seen.has(qkey(q))));
  const old = shuffle(set.filter(q=>seen.has(qkey(q))));
  const chosen = fresh.concat(old).slice(0,size);
  if(fresh.length < size){ set.forEach(q=>seen.delete(qkey(q))); chosen.slice(fresh.length).forEach(q=>seen.add(qkey(q))); }
  chosen.slice(0,fresh.length).forEach(q=>seen.add(qkey(q)));
  saveSeen(seen);
  return chosen;
}
function prep(q, rnd){
  const base = {src:q, type:q.type||"abc", cat:q.category, q:q.question, e:q.explanation||"", label:q.label||""};
  switch(base.type){
    case "upis":    return Object.assign(base,{accept:q.answers});
    case "istina":  return Object.assign(base,{truth:q.correct});
    case "uljez":   return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})), rnd)});
    case "tragovi": return Object.assign(base,{clues:q.clues, accept:q.answers, shown:1});
    case "slike": case "sat": case "prebroji": case "zastava": case "karta":
      return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})), rnd), show:q.show, sjena:!!q.sjena, h:q.h, m:q.m, flag:q.flag, img:q.img, mark:q.mark,
        pics: q.items ? shuffle(q.items.flatMap(([e,n]) => Array(n).fill(e)), rnd) : null});
    case "redom":   return Object.assign(base,{items:q.items, mixed:shuffle(q.items, rnd), pos:0, miss:0});
    case "spoji":   return Object.assign(base,{pairs:q.pairs, left:shuffle(q.pairs.map(p=>p[0]), rnd), right:shuffle(q.pairs.map(p=>p[1]), rnd), done:0, miss:0});
    default:        return Object.assign(base,{type:"abc", opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})), rnd)});
  }
}
let isDaily = false;
function startDaily(){
  duelVs = null;
  const done = store("kvizona_daily");
  if(done && done.date===today()) return share(done.text);
  const set = Object.keys(CATS).flatMap(k=>POOL[k]||[]).slice().sort((a,b)=>qkey(a)<qkey(b)?-1:1);
  if(!set.length) return;
  const rnd = seeded("kvizona|" + today());
  run = shuffle(set, rnd).slice(0, MIX_SIZE).map(q=>prep(q, rnd));
  isDaily = true; curName = "📅 Dnevni izazov"; lastKey = "mix";
  idx = 0; score = 0; show("game"); render();
}
function drawDaily(){
  const done = store("kvizona_daily"), b = $("dailyBtn");
  const played = done && done.date===today();
  b.replaceChildren(el("b",null,"📅 Dnevni izazov · " + pretty(today())),
    el("span",null, played ? "✅ Odigrano: " + done.score + "/100 · dodirni za dijeljenje · novi izazov sutra" : "Istih 10 pitanja za sve igrače danas. Imaš jedan pokušaj!"));
  b.classList.toggle("done", !!played);
}
function drawStreak(){
  const st = store("kvizona_streak"), p = $("streak");
  const n = st && (st.last===today() || st.last===yesterday()) ? st.n : 0;
  p.textContent = "🔥 " + n + (n===1 ? " dan" : " dana") + " zaredom" + (st && st.last===today() ? "" : " · odigraj danas da niz ne pukne");
  p.classList.toggle("hidden", !n);
}
function bumpStreak(){
  const st = store("kvizona_streak") || {last:"", n:0};
  if(st.last===today()) return st.n;
  st.n = st.last===yesterday() ? st.n + 1 : 1; st.last = today();
  store("kvizona_streak", st); return st.n;
}
function start(key){
  isDaily = false; duelVs = null;
  let set, size;
  if(key==="mix"){set = Object.keys(CATS).flatMap(k=>POOL[k]||[]); size = MIX_SIZE; curName = "🎲 Miks";}
  else {const c = ALLC[key]; set = POOL[key]||[]; size = ROUND_MAX; curName = c.i + " " + c.n;}
  if(!set.length) return;
  lastKey = key;
  run = pick(set,size).map(q=>prep(q));
  idx = 0; score = 0; show("game"); render();
}

const HINTS = {
  upis:"✍️ Upiši odgovor",
  istina:"⚖️ Istina ili mit?",
  uljez:"🔍 Uljez: koji pojam ne pripada ostalima?",
  tragovi:"🧩 Pet tragova: što prije pogodiš, više bodova",
  slike:"👀 Pogledaj i odaberi",
  prebroji:"🔢 Prebroji",
  sat:"🕒 Koliko je sati?",
  redom:"👆 Dodiruj redom",
  spoji:"🔗 Spoji parove",
  zastava:"🏳️ Čija je ovo zastava?",
  karta:"📍 Pronađi na karti"
};
const PICTURE = t => !/\p{L}{2,}/u.test(t) && [...t].length <= 6;   // kratko i bez riječi = sličica
function clockSvg(h, m){
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k,v]) => e.setAttribute(k, v)); if(text) e.textContent = text; s.append(e); return e; };
  s.setAttribute("viewBox", "0 0 200 200"); s.setAttribute("class", "clock"); s.setAttribute("role", "img"); s.setAttribute("aria-label", "Sat");
  add("circle", {cx:100, cy:100, r:94, fill:"#fff", stroke:"#1e2a5e", "stroke-width":6});
  for(let i = 0; i < 60; i++){
    const a = i * Math.PI / 30, big = i % 5 === 0, r1 = big ? 78 : 84;
    add("line", {x1:100 + r1*Math.sin(a), y1:100 - r1*Math.cos(a), x2:100 + 89*Math.sin(a), y2:100 - 89*Math.cos(a), stroke:"#1e2a5e", "stroke-width": big ? 3 : 1});
  }
  for(let n = 1; n <= 12; n++){
    const a = n * Math.PI / 6;
    add("text", {x:100 + 64*Math.sin(a), y:100 - 64*Math.cos(a) + 7, "text-anchor":"middle", "font-size":20, "font-weight":700, fill:"#1e2a5e", "font-family":"system-ui,sans-serif"}, String(n));
  }
  const hand = (deg, len, w, col) => { const a = deg * Math.PI / 180; add("line", {x1:100, y1:100, x2:100 + len*Math.sin(a), y2:100 - len*Math.cos(a), stroke:col, "stroke-width":w, "stroke-linecap":"round"}); };
  hand(((h % 12) + m/60) * 30, 42, 8, "#1e2a5e");
  hand(m * 6, 66, 5, "#c8102e");
  add("circle", {cx:100, cy:100, r:6, fill:"#c8102e"});
  return s;
}
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, text){ const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k,v]) => e.setAttribute(k, v)); if(text) e.textContent = text; return e; }
function flagSvg(f){
  const W = 300, H = Math.round(W * (f.ratio || 2/3)), s = svgEl("svg", {viewBox:"0 0 "+W+" "+H, class:"flag", role:"img", "aria-label":"Zastava"});
  const n = f.stripes.length;
  f.stripes.forEach((c, i) => s.append(f.dir === "v"
    ? svgEl("rect", {x: i*W/n, y:0, width: W/n + 0.5, height: H, fill: c})
    : svgEl("rect", {x:0, y: i*H/n, width: W, height: H/n + 0.5, fill: c})));
  if(f.cross){ const cx = W*0.36, t = H*0.2;
    s.append(svgEl("rect", {x: cx - t/2, y:0, width:t, height:H, fill:f.cross}), svgEl("rect", {x:0, y: H/2 - t/2, width:W, height:t, fill:f.cross}));
    if(f.cross2){ const t2 = t*0.5; s.append(svgEl("rect", {x: cx - t2/2, y:0, width:t2, height:H, fill:f.cross2}), svgEl("rect", {x:0, y: H/2 - t2/2, width:W, height:t2, fill:f.cross2})); } }
  if(f.circle) s.append(svgEl("circle", {cx: W*(f.circle.x || 0.5), cy: H/2, r: H*f.circle.r, fill: f.circle.c}));
  s.append(svgEl("rect", {x:0.5, y:0.5, width:W-1, height:H-1, fill:"none", stroke:"#0002"}));
  return s;
}
// Skica Hrvatske: stvarni položaji gradova (geografske koordinate), Zagreb označen kao orijentir.
const MAP_CITIES = [["Zagreb",45.81,15.98],["Split",43.51,16.44],["Rijeka",45.33,14.44],["Osijek",45.55,18.69],["Zadar",44.12,15.23],["Dubrovnik",42.65,18.09],["Pula",44.87,13.85],["Varaždin",46.30,16.34],["Slavonski Brod",45.16,18.02],["Gospić",44.55,15.37],["Šibenik",43.73,15.90],["Karlovac",45.49,15.55],["Vukovar",45.35,19.00],["Čakovec",46.38,16.43],["Sisak",45.47,16.37],["Bjelovar",45.90,16.84],["Koprivnica",46.16,16.83],["Požega",45.34,17.68],["Makarska",43.30,17.02],["Poreč",45.23,13.59],["Knin",44.04,16.20]];
const MAP_LABELS = ["Zagreb","Split","Rijeka","Osijek","Zadar","Dubrovnik","Pula","Varaždin","Vukovar","Gospić"];
function mapSvg(mark, answers){
  const W = 360, H = 300, k = 62, cosl = Math.cos(44.5*Math.PI/180);
  const px = lon => 12 + (lon - 13.5) * k * cosl, py = lat => 16 + (46.5 - lat) * k;
  const hide = new Set(answers || []);
  const s = svgEl("svg", {viewBox:"0 0 "+W+" "+H, class:"map", role:"img", "aria-label":"Karta Hrvatske s označenim mjestom"});
  s.append(svgEl("rect", {x:0, y:0, width:W, height:H, rx:14, fill:"#eef4fa"}));
  s.append(svgEl("text", {x:30, y:H-30, "font-size":13, fill:"#7a96b3", "font-style":"italic", "font-family":"system-ui,sans-serif"}, "Jadransko more"));
  MAP_CITIES.forEach(([n, la, lo]) => {
    const x = px(lo), y = py(la), cap = n === "Zagreb";
    s.append(cap ? svgEl("rect", {x:x-4.5, y:y-4.5, width:9, height:9, fill:"#1e2a5e"}) : svgEl("circle", {cx:x, cy:y, r:3.5, fill:"#8f9bb5"}));
    if(MAP_LABELS.includes(n) && !hide.has(n) && Math.hypot(x - px(mark[1]), y - py(mark[0])) > 6)
      s.append(svgEl("text", {x: x + (lo > 18.3 ? -6 : 6), y: y + 4, "text-anchor": lo > 18.3 ? "end" : "start", "font-size": cap ? 12.5 : 11, "font-weight": cap ? 700 : 500, fill: cap ? "#1e2a5e" : "#5b6078", "font-family":"system-ui,sans-serif"}, n));
  });
  const mx = px(mark[1]), my = py(mark[0]);
  s.append(svgEl("circle", {cx:mx, cy:my, r:14, fill:"#c8102e", opacity:0.18, class:"pulse"}), svgEl("circle", {cx:mx, cy:my, r:7, fill:"#c8102e", stroke:"#fff", "stroke-width":2}));
  s.append(svgEl("text", {x:W-24, y:28, "font-size":13, "font-weight":700, fill:"#1e2a5e", "font-family":"system-ui,sans-serif"}, "S"), svgEl("path", {d:"M"+(W-20)+" 34 l-6 14 h12 z", fill:"#1e2a5e"}));
  return s;
}
// Sve zastave su u jednoj slici (zastave.png), 16 u retku, polje 128×96.
const FLAG_CODES = "ad,ae,af,ag,al,am,ao,ar,at,au,az,ba,bb,bd,be,bf,bg,bh,bi,bj,bn,bo,br,bs,bt,bw,by,bz,ca,cd,cf,cg,ch,ci,cl,cm,cn,co,cr,cu,cv,cy,cz,de,dj,dk,dm,do,dz,ec,ee,eg,er,es,et,fi,fj,fm,fr,ga,gb,gd,ge,gh,gm,gn,gq,gr,gt,gw,gy,hn,hr,ht,hu,id,ie,il,in,iq,ir,is,it,jm,jo,jp,ke,kg,kh,ki,km,kn,kp,kr,kw,kz,la,lb,lc,li,lk,lr,ls,lt,lu,lv,ly,ma,mc,md,me,mg,mh,mk,ml,mm,mn,mr,mt,mu,mv,mw,mx,my,mz,na,ne,ng,ni,nl,no,np,nr,nz,om,pa,pe,pg,ph,pk,pl,ps,pt,pw,py,qa,ro,rs,ru,rw,sa,sb,sc,sd,se,sg,si,sk,sl,sm,sn,so,sr,ss,st,sv,sy,sz,td,tg,th,tj,tl,tm,tn,to,tr,tt,tv,tw,tz,ua,ug,us,uy,uz,va,vc,ve,vn,vu,ws,xk,ye,za,zm,zw".split(",");
function flagSprite(code){
  const i = FLAG_CODES.indexOf(code), d = el("div","flagsprite");
  d.setAttribute("role","img"); d.setAttribute("aria-label","Zastava");
  if(i < 0) return d;
  const k = 1.6;
  d.style.backgroundSize = (16*128*k) + "px auto";
  d.style.backgroundPosition = (-(i%16)*128*k) + "px " + (-Math.floor(i/16)*96*k) + "px";
  return d;
}
function visual(cur){
  if(cur.type==="sat") return clockSvg(cur.h, cur.m);
  if(cur.type==="zastava"){ if(cur.img) return flagSprite(cur.img); return flagSvg(cur.flag); }
  if(cur.type==="karta") return mapSvg(cur.mark, cur.opts.map(o => o.t));
  if(cur.pics){ const g = el("div","pics"); cur.pics.forEach(e => g.append(el("span",null,e))); return g; }
  if(cur.show) return el("div", "show" + (cur.sjena ? " sjena" : ""), cur.show);
  return null;
}
// Završetak za interaktivne zadatke (poredaj, spoji)
function settle(cur, ok, pts, your, note){
  if(locked) return; locked = true; clearInterval(timer);
  if(ok) pts += speedBonus();
  score += pts; cur.res = {ok, pts, your};
  $("options").querySelectorAll("button").forEach(b => b.disabled = true);
  finish(note, cur);
}
function renderRedom(cur, box){
  box.className = "tiles";
  cur.mixed.forEach(t => {
    const b = el("button", "tile" + (PICTURE(t) ? " pic" : ""), t); b.type = "button";
    b.addEventListener("click", () => {
      if(locked || b.classList.contains("ok")) return;
      if(t === cur.items[cur.pos]){
        cur.pos++; b.classList.add("ok"); b.dataset.n = cur.pos; b.disabled = true;
        if(cur.pos === cur.items.length) settle(cur, true, cur.miss ? 5 : 10, cur.items.join(" → "), cur.miss ? "Točno, uz jednu grešku! " : "Bravo, sve redom! ");
      } else {
        cur.miss++; b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake", "bad");
        setTimeout(() => b.classList.remove("bad", "shake"), 500);
        if(cur.miss >= 2){ revealRedom(cur); settle(cur, false, 0, "dvije greške", "Ups, dvije greške. Pravi redoslijed je označen brojevima. "); }
      }
    });
    box.append(b);
  });
}
function revealRedom(cur){
  [...$("options").querySelectorAll(".tile")].forEach(b => { b.dataset.n = cur.items.indexOf(b.textContent) + 1; b.classList.add("ok"); });
}
const PAIR_COLORS = 4;
function renderSpoji(cur, box){
  box.className = "spoji";
  const L = el("div","col"), R = el("div","col");
  let sel = null;
  const mk = (t, side) => { const b = el("button", "tile" + (PICTURE(t) ? " pic" : ""), t); b.type = "button"; b.dataset.side = side; return b; };
  const pairOf = t => cur.pairs.find(p => p[0] === t || p[1] === t);
  const click = b => {
    if(locked || b.classList.contains("ok")) return;
    if(!sel || sel.dataset.side === b.dataset.side){ if(sel) sel.classList.remove("sel"); sel = b; b.classList.add("sel"); return; }
    const a = sel; sel = null; a.classList.remove("sel");
    const p = pairOf(a.textContent);
    if(p && (p[0] === b.textContent || p[1] === b.textContent)){
      const c = "p" + (cur.done % PAIR_COLORS); cur.done++;
      [a, b].forEach(x => { x.classList.add("ok", c); x.disabled = true; });
      if(cur.done === cur.pairs.length) settle(cur, true, [10, 7, 4][cur.miss] || 4, cur.miss ? cur.miss + " greške" : "sve točno",
        cur.miss ? "Spojeno! Broj grešaka: " + cur.miss + ". " : "Bravo, sve je spojeno bez greške! ");
    } else {
      cur.miss++;
      [a, b].forEach(x => { x.classList.remove("shake"); void x.offsetWidth; x.classList.add("shake", "bad"); setTimeout(() => x.classList.remove("bad", "shake"), 500); });
      if(cur.miss >= 3) settle(cur, false, 0, "tri greške", "Tri greške. Točni parovi: " + cur.pairs.map(p => p[0] + " = " + p[1]).join(", ") + ". ");
    }
  };
  cur.left.forEach(t => { const b = mk(t, "L"); b.addEventListener("click", () => click(b)); L.append(b); });
  cur.right.forEach(t => { const b = mk(t, "R"); b.addEventListener("click", () => click(b)); R.append(b); });
  box.append(L, R);
}
function render(){
  const cur = run[idx]; locked = false;
  $("count").textContent = curName + " · " + (idx+1) + "/" + run.length;
  $("score").textContent = "Bodovi: " + score;
  $("prog").style.width = (idx/run.length*100) + "%";
  const hint = cur.label || HINTS[cur.type] || "";
  $("qhint").textContent = hint; $("qhint").classList.toggle("hidden", !hint);
  $("question").textContent = cur.q;
  $("expl").classList.add("hidden"); $("next").classList.add("hidden"); $("reportBox").classList.add("hidden");
  $("visual")?.remove();
  const box = $("options"); box.replaceChildren(); box.className = "";
  limit = Math.max(TIMES[cur.type] || TIMES.abc, SLOW_CATS[cur.cat] || 0);

  if(cur.type==="upis" || cur.type==="tragovi"){
    if(cur.type==="tragovi"){ const ol = el("ol","clues"); ol.id = "clues"; box.append(ol); drawClues(cur); }
    const form = el("form","upis"); form.autocomplete = "off";
    const inp = el("input"); inp.id = "upisInput"; inp.type = "text"; inp.maxLength = 80;
    inp.placeholder = "Upiši odgovor…"; inp.setAttribute("autocapitalize","off"); inp.spellcheck = false;
    inp.setAttribute("aria-label","Tvoj odgovor");
    const btn = el("button",null,"Potvrdi"); btn.type = "submit";
    form.append(inp, btn);
    form.addEventListener("submit", e => { e.preventDefault(); if(inp.value.trim()) typed(inp.value); });
    box.append(form);
    if(cur.type==="tragovi"){
      const more = el("button","ghost small","Još jedan trag"); more.type = "button"; more.id = "moreBtn";
      more.addEventListener("click", () => revealClue(cur)); box.append(more);
    }
    setTimeout(()=>inp.focus(), 50);
  } else if(cur.type==="redom"){
    renderRedom(cur, box);
  } else if(cur.type==="spoji"){
    renderSpoji(cur, box);
  } else if(cur.type==="istina"){
    box.className = "tf";
    [["Istina",true],["Mit",false]].forEach(([t,v]) => {
      const b = el("button","opt tfbtn",t); b.type = "button";
      b.addEventListener("click", () => choose(v===cur.truth, b, bb => bb.textContent===(cur.truth?"Istina":"Mit"), t));
      box.append(b);
    });
  } else {
    if(cur.type==="uljez") box.className = "grid4";
    const letters = "ABCD", pic = ["slike","prebroji","sat","zastava","karta"].includes(cur.type) && cur.opts.every(o => o.t.length <= 14);
    const vis = visual(cur);
    if(pic) box.className = "picopts n" + cur.opts.length;
    if(vis){ const wrap = el("div","visual"); wrap.id = "visual"; wrap.append(vis); box.before(wrap); }
    cur.opts.forEach((o,i)=>{
      const b = el("button", pic ? "opt big" + (PICTURE(o.t) ? " emo" : "") : "opt", pic ? o.t : letters[i] + ")  " + o.t); b.type = "button";
      b.addEventListener("click",()=>choose(o.ok, b, (bb,k)=>cur.opts[k].ok, o.t));
      box.appendChild(b);
    });
  }
  left = limit; tick(); clearInterval(timer);
  timer = setInterval(()=>{
    left = Math.max(0,left-0.1); tick();
    if(cur.type==="tragovi" && cur.shown<cur.clues.length && (limit-left) >= cur.shown*CLUE_EVERY) revealClue(cur);
    if(left<=0) timeUp(cur);
  },100);
}
function drawClues(cur){
  const ol = $("clues"); ol.replaceChildren();
  cur.clues.slice(0,cur.shown).forEach(c => ol.append(el("li",null,c)));
  const pts = el("p","hint", "Trenutačno vrijedi " + cluePoints(cur) + " bodova");
  pts.id = "cluePts";
  const old = $("cluePts"); if(old) old.remove();
  ol.insertAdjacentElement("afterend", pts);
  const more = $("moreBtn"); if(more) more.disabled = cur.shown>=cur.clues.length;
}
const cluePoints = cur => Math.max(2, 10 - 2*(cur.shown-1));
function revealClue(cur){
  if(locked || cur.shown>=cur.clues.length) return;
  cur.shown++; drawClues(cur);
}
function tick(){
  $("tbar").firstElementChild.style.width = (left/limit*100) + "%";
  $("tbar").classList.toggle("low", left<=5);
}
// ----- prijava netočnog pitanja -----
const REASONS = [["netocno","Netočan odgovor"],["nejasno","Nejasno pitanje"],["pravopis","Pravopisna greška"],["drugo","Nešto drugo"]];
const reported = new Set();
function reportsToday(){ const r = store("kvizona_reports"); return r && r.date===today() ? r.n : 0; }
function drawReport(cur){
  const box = $("reportBox"); box.replaceChildren(); box.classList.remove("open");
  if(!REMOTE || isEvent){ box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const key = qkey(cur.src);
  if(reported.has(key)){ box.append(el("p","okmsg","Hvala, prijava za ovo pitanje je poslana.")); return; }
  const open = el("button","linkbtn","⚠️ Prijavi grešku"); open.type = "button";
  box.append(open);
  open.addEventListener("click", () => {
    open.remove(); box.classList.add("open");
    let reason = "";
    const row = el("div","reasons");
    REASONS.forEach(([v,t]) => { const b = el("button","chip",t); b.type = "button";
      b.addEventListener("click", () => { reason = v; [...row.children].forEach(c => c.classList.toggle("on", c===b)); send.disabled = false; });
      row.append(b); });
    const txt = el("textarea"); txt.maxLength = 300; txt.placeholder = "Po želji: što nije u redu? (najviše 300 znakova)"; txt.rows = 2;
    const send = el("button","primary small","Pošalji prijavu"); send.type = "button"; send.disabled = true;
    const msg = el("p","hint","");
    send.addEventListener("click", async () => {
      if(!reason) return;
      if(reportsToday() >= 20){ msg.textContent = "Danas si poslao puno prijava. Hvala! Pokušaj ponovno sutra."; return; }
      send.disabled = true; msg.textContent = "Šaljem…";
      try{
        const res = await fetch(API + "/rest/v1/reports", {method:"POST", referrerPolicy:"no-referrer",
          headers:{apikey: CFG.anonKey, "Content-Type":"application/json", Prefer:"return=minimal"},
          body: JSON.stringify({category: cur.cat, question: String(cur.q + (cur.clues ? " | " + cur.clues[0] : "")).slice(0,500),
                                snapshot: cur.src, reason, comment: txt.value.trim().slice(0,300) || null})});
        if(!res.ok) throw new Error("HTTP " + res.status);
        reported.add(key); store("kvizona_reports", {date: today(), n: reportsToday() + 1});
        box.replaceChildren(el("p","okmsg","Hvala! Prijava je poslana i pregledat ćemo je."));
      }catch(e){ msg.textContent = "Prijava trenutačno nije uspjela. Pokušaj ponovno."; send.disabled = false; }
    });
    box.append(el("p","hint","Što nije u redu s ovim pitanjem?"), row, txt, send, msg);
  });
}
function finish(note, cur){
  drawReport(cur);
  $("score").textContent = "Bodovi: " + score;
  const text = (note + cur.e).trim();
  $("expl").textContent = text; $("expl").classList.toggle("hidden", !text);
  $("next").textContent = idx === run.length-1 ? "Prikaži rezultat" : "Dalje";
  $("next").classList.remove("hidden"); $("next").focus();
}
function lockButtons(isRight){
  [...$("options").querySelectorAll(".opt")].forEach((b,k)=>{ b.disabled = true; if(isRight && isRight(b,k)) b.classList.add("ok"); });
}
function rightText(cur){
  if(cur.type==="istina") return cur.truth ? "Istina" : "Mit";
  if(cur.type==="redom") return cur.items.join(" → ");
  if(cur.type==="spoji") return cur.pairs.map(p => p[0] + " = " + p[1]).join(", ");
  if(cur.opts) return cur.opts.find(o=>o.ok).t;
  return cur.accept[0];
}
function choose(ok, btn, isRight, your){
  if(locked) return; locked = true; clearInterval(timer);
  const pts = ok ? 10 + speedBonus() : 0;
  run[idx].res = {ok, pts, your};
  lockButtons(isRight);
  score += pts; if(!ok) btn.classList.add("bad");
  finish("", run[idx]);
}
function typed(value){
  const cur = run[idx], inp = $("upisInput");
  const ok = matches(value, cur.accept);
  if(cur.type==="tragovi" && !ok && cur.shown<cur.clues.length){
    inp.classList.remove("shake"); void inp.offsetWidth; inp.classList.add("shake");
    inp.value = ""; revealClue(cur); return;     // netočno: otkrij sljedeći trag i pokušaj ponovno
  }
  endTyped(ok, value, cur);
}
function endTyped(ok, value, cur){
  if(locked) return; locked = true; clearInterval(timer);
  const gained = ok ? (cur.type==="tragovi" ? cluePoints(cur) : 10) + speedBonus() : 0;
  score += gained;
  cur.res = {ok, pts: gained, your: value===null ? "—" : value};
  const inp = $("upisInput");
  inp.disabled = true; inp.parentElement.querySelector("button").disabled = true;
  inp.classList.add(ok ? "ok" : "bad");
  if(cur.type==="tragovi"){
    const more = $("moreBtn"); if(more) more.remove();
    cur.shown = cur.clues.length; drawClues(cur); $("cluePts")?.remove();
  }
  const note = (value===null ? "Vrijeme je isteklo. " : ok ? "Točno! " + (cur.type==="tragovi" ? "+" + gained + " bodova. " : "") : "Netočno. ")
             + (ok ? "" : "Točan odgovor: " + cur.accept[0] + ". ");
  finish(note, cur);
}
function timeUp(cur){
  if(cur.type==="upis" || cur.type==="tragovi") return endTyped(false, null, cur);
  if(cur.type==="redom"){ revealRedom(cur); return settle(cur, false, 0, "—", "Vrijeme je isteklo. Pravi redoslijed je označen brojevima. "); }
  if(cur.type==="spoji") return settle(cur, false, 0, "—", "Vrijeme je isteklo. Točni parovi: " + cur.pairs.map(p => p[0] + " = " + p[1]).join(", ") + ". ");
  if(locked) return; locked = true; clearInterval(timer);
  cur.res = {ok:false, pts:0, your:"—"};
  if(cur.type==="istina") lockButtons(bb => bb.textContent===(cur.truth?"Istina":"Mit"));
  else lockButtons((bb,k)=>cur.opts[k].ok);
  finish("Vrijeme je isteklo. ", cur);
}
// U kvizu za događaj brži odgovor donosi do 5 bodova više (za poredak na ljestvici).
const speedBonus = () => isEvent ? Math.round(Math.max(0, left) / limit * 5) : 0;
function next(){
  idx++;
  if(idx >= run.length && isEvent) return endEvent();
  if(idx >= run.length){
    const max = run.length*10, pct = score/max;
    $("endCat").textContent = curName;
    $("final").textContent = score + " / " + max;
    $("msg").textContent = pct>=0.8 ? "Odlično, pravi kvizaš!" : pct>=0.5 ? "Dobro ti ide, uskoro si pri vrhu." : "Dobar početak, probaj ponovno.";
    const streak = bumpStreak();
    const grid = run.map(r => !r.res || !r.res.ok ? "🟥" : r.res.pts<10 ? "🟨" : "🟩").join("");
    const title = isDaily ? "Dnevni izazov " + pretty(today()) : curName.replace(/^\S+\s/,"");
    lastShare = "Kvizona 🇭🇷 · " + title + "\n" + score + "/" + max + (streak>1 ? " · 🔥" + streak : "") + "\n" + grid + "\n" + location.origin + location.pathname.replace(/index\.html$/,"");
    if(isDaily) store("kvizona_daily", {date: today(), score, text: lastShare});
    if(window.KvizonaAccount) window.KvizonaAccount.saveResult({
      day: today(), mode: isDaily ? "dnevni" : lastKey==="mix" ? "miks" : "kategorija",
      category: isDaily || lastKey==="mix" ? "mix" : lastKey, score, max,
      correct: run.filter(r => r.res && r.res.ok).length, total: run.length,
      answers: run.map(r => ({c: r.cat, ok: !!(r.res && r.res.ok)}))
    });
    $("again").textContent = isDaily ? "🎲 Igraj miks" : "Igraj ponovno";
    drawReview(); $("shareMsg").classList.add("hidden");
    endExtras(max);
    drawDaily(); drawStreak();
    show("end");
  } else render();
}
let lastShare = "";
function drawReview(){
  const ol = $("review"); ol.replaceChildren();
  run.forEach(r => {
    const li = el("li", r.res && r.res.ok ? "rv ok" : "rv bad");
    li.append(el("p","rvq", r.q));
    if(r.clues) li.append(el("p","rvsmall", "Tragovi: " + r.clues.join(" · ")));
    const yours = r.res ? r.res.your : "—";
    li.append(el("p","rvsmall", (r.res && r.res.ok ? "✅ " : "❌ ") + "Tvoj odgovor: " + yours + (r.res && r.res.ok ? (r.res.pts<10 ? " (+" + r.res.pts + ")" : "") : " · Točno: " + rightText(r))));
    ol.append(li);
  });
}
async function share(text){
  const msg = $("shareMsg");
  try{
    if(navigator.share){ await navigator.share({text}); return; }
    await navigator.clipboard.writeText(text);
    if(msg){ msg.textContent = "Kopirano! Zalijepi u WhatsApp, Viber ili poruku."; msg.classList.remove("hidden"); }
  }catch(e){
    if(e && e.name==="AbortError") return;
    if(msg){ msg.textContent = text; msg.classList.remove("hidden"); }
  }
}
$("shareBtn").addEventListener("click",()=>share(lastShare));
$("dailyBtn").addEventListener("click",startDaily);
$("mixBtn").addEventListener("click",()=>start("mix"));
$("next").addEventListener("click",next);
$("again").addEventListener("click",()=>start(isDaily ? "mix" : lastKey));
$("homeBtn").addEventListener("click",()=>{ if(isEvent){ location.href = location.pathname; return; } drawDaily(); drawStreak(); show("home"); });
$("backBtn").addEventListener("click",()=>{ if(isEvent){ if(confirmLeave()) show("evt"); return; } show("home"); });

// ---------- kviz za događaj ----------
let leaveAsk = 0;
function confirmLeave(){ if(Date.now() - leaveAsk < 4000) return true; leaveAsk = Date.now(); $("count").textContent = "Klikni Natrag još jednom za izlaz (rezultat se neće spremiti)"; return false; }
const EVT_KEY = "kvizona_evt_" + EVT;
async function loadEvent(){
  try{
    evtData = await rpc("get_event", {c: EVT});
    $("loading").classList.add("hidden");
    if(!evtData || !Array.isArray(evtData.questions)){ $("loadErr").textContent = "Kviz s kodom " + EVT + " ne postoji ili je istekao. Provjeri link kod organizatora."; $("loadErr").classList.remove("hidden"); return; }
    const qs = evtData.questions.filter(q => valid(q, true));
    evtData.list = qs;
    $("evtTitle").textContent = evtData.title;
    $("evtInfo").textContent = qs.length + " pitanja · točan odgovor 10 bodova + do 5 bodova za brzinu";
    document.title = evtData.title + " · Kvizona";
    const played = store(EVT_KEY);
    if(played){
      $("evtForm").classList.add("hidden");
      evtNote("Već si odigrao/la ovaj kviz kao „" + played.name + "“ (" + played.score + " bodova).", true);
      drawBoard($("evtBoard0"), played.name);
    } else if(evtData.full){
      $("evtForm").classList.add("hidden"); evtNote("Kviz je popunjen. Javi se organizatoru.");
      drawBoard($("evtBoard0"), "");
    } else if(!qs.length){ $("evtForm").classList.add("hidden"); evtNote("Ovaj kviz još nema pitanja."); }
    show("evt");
  }catch(e){
    console.error(e); $("loading").classList.add("hidden"); $("loadErr").classList.remove("hidden");
  }
}
function evtNote(text, ok){ const m = $("evtMsg"); m.textContent = text; m.className = ok ? "okmsg" : "err"; }
function nameError(n){
  if(n.length < 2 || n.length > 24) return "Ime mora imati 2 do 24 znaka.";
  if(/[<>]/.test(n)) return "Ime ne smije sadržavati znakove < i >.";
  return null;
}
$("evtForm").addEventListener("submit", e => {
  e.preventDefault();
  const n = $("evtName").value.trim().replace(/\s+/g, " "), bad = nameError(n);
  if(bad) return evtNote(bad);
  evtName = n; isEvent = true; isDaily = false; curName = "🎉 " + evtData.title;
  run = evtData.list.map(q => prep(q));
  idx = 0; score = 0; $("evtMsg").className = "hidden"; show("game"); render();
});
async function endEvent(){
  const max = run.length * 15, correct = run.filter(r => r.res && r.res.ok).length;
  $("endCat").textContent = curName;
  $("final").textContent = score + " / " + max;
  $("msg").textContent = "✅ " + correct + " od " + run.length + " točnih odgovora";
  ["shareBtn","again","saveNote","shareMsg"].forEach(id => $(id).classList.add("hidden"));
  $("homeBtn").textContent = "Kvizona · početna";
  drawReview(); show("end");
  const box = $("evtBoard"); box.classList.remove("hidden"); box.replaceChildren(el("p","sub","Spremam rezultat…"));
  await submitEvent(box, evtName, correct);
}
async function submitEvent(box, name, correct){
  try{
    const rank = await rpc("submit_event_result", {c: EVT, n: name, s: score, ok: correct, t: run.length});
    store(EVT_KEY, {name, score});
    box.replaceChildren(el("p","okmsg","🏆 " + name + ", trenutačno si " + rank + ". na ljestvici!"));
    drawBoard(box, name, true);
  }catch(e){
    const m = String(e.message);
    if(/IME_ZAUZETO/.test(m)){
      box.replaceChildren(el("p","err","Ime „" + name + "“ već je na ljestvici. Upiši drugo ime:"));
      const f = el("form","upis"), inp = el("input"), b = el("button",null,"Spremi");
      inp.maxLength = 24; inp.value = name + " 2"; b.type = "submit"; f.append(inp, b);
      f.addEventListener("submit", ev => { ev.preventDefault(); const n = inp.value.trim().replace(/\s+/g, " "), bad = nameError(n);
        if(bad){ inp.classList.add("bad"); return; } box.replaceChildren(el("p","sub","Spremam…")); submitEvent(box, n, correct); });
      box.append(f);
    } else {
      box.replaceChildren(el("p","err", /POPUNJENO/.test(m) ? "Kviz je u međuvremenu popunjen pa se rezultat nije spremio." :
        /NEMA_KVIZA/.test(m) ? "Kviz je istekao pa se rezultat nije spremio." : "Rezultat se nije spremio. Provjeri internet."));
      if(!/POPUNJENO|NEMA_KVIZA/.test(m)){ const r = el("button","ghost small","Pokušaj ponovno"); r.type = "button";
        r.addEventListener("click", () => { box.replaceChildren(el("p","sub","Spremam…")); submitEvent(box, name, correct); }); box.append(r); }
    }
  }
}
async function drawBoard(box, me, keep){
  const wrap = el("div","board");
  try{
    const rows = await rpc("event_leaderboard", {c: EVT});
    if(!keep) box.replaceChildren();
    wrap.append(el("h2", null, "🏆 Ljestvica"));
    if(!rows || !rows.length){ wrap.append(el("p","sub","Još nitko nije odigrao.")); box.append(wrap); return; }
    const ol = el("ol","lb");
    rows.slice(0, 50).forEach((r, i) => {
      const li = el("li", r.name === me ? "me" : null);
      li.append(el("span","lbr", ["🥇","🥈","🥉"][i] || (i+1) + "."), el("span","lbn", r.name), el("span","lbs", r.score + " b · " + r.correct + "/" + r.total));
      ol.append(li);
    });
    wrap.append(ol);
    const ref = el("button","ghost small","↻ Osvježi ljestvicu"); ref.type = "button";
    ref.addEventListener("click", () => { wrap.remove(); drawBoard(box, me, true); });
    wrap.append(ref); box.append(wrap);
  }catch(e){ box.append(el("p","err","Ljestvica se trenutačno ne može učitati.")); }
}
// ---------- blagdanski izgled (1.–26. prosinca) ----------
(() => {
  const d = new Date();
  if(!(d.getMonth() === 11 && d.getDate() <= 26)) return;
  document.body.classList.add("xmas");
  if(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const snow = el("div","snow"); snow.setAttribute("aria-hidden","true");
  for(let i = 0; i < 22; i++){
    const f = el("span", null, i % 3 ? "•" : "❄");
    f.style.left = (Math.random()*100) + "%";
    f.style.animationDuration = (9 + Math.random()*10) + "s";
    f.style.animationDelay = (-Math.random()*18) + "s";
    f.style.fontSize = (i % 3 ? 6 + Math.random()*6 : 10 + Math.random()*8) + "px";
    f.style.opacity = (0.35 + Math.random()*0.4).toFixed(2);
    snow.append(f);
  }
  document.body.append(snow);
})();

// ---------- značke ----------
const STATS_KEY = "kvizona_stats";
const BADGES = [
  ["prvi","🌱","Prvi korak","Odigraj prvi krug.", s => s.rounds >= 1],
  ["r10","🎯","Zagrijan","Odigraj 10 krugova.", s => s.rounds >= 10],
  ["r50","🏃","Kvizaš","Odigraj 50 krugova.", s => s.rounds >= 50],
  ["r200","🏛️","Živa enciklopedija","Odigraj 200 krugova.", s => s.rounds >= 200],
  ["sav1","💯","Savršenstvo","Odgovori točno na sva pitanja u krugu.", s => s.perfect >= 1],
  ["sav5","👑","Nepogrešivi","Imaj 5 savršenih krugova.", s => s.perfect >= 5],
  ["niz3","🔥","Na plamenu","Igraj 3 dana zaredom.", s => s.streak >= 3],
  ["niz7","☀️","Tjedan bez pauze","Igraj 7 dana zaredom.", s => s.streak >= 7],
  ["niz30","🌙","Mjesec dana","Igraj 30 dana zaredom.", s => s.streak >= 30],
  ["dnevni10","📅","Dnevni ritual","Odigraj 10 dnevnih izazova.", s => s.daily >= 10],
  ["istra","🧭","Istraživač","Odigraj 10 različitih kategorija.", s => Object.keys(s.cats).length >= 10],
  ["skola","🎒","Đak generacije","Odigraj sve školske razrede.", s => Object.keys(SCHOOL).every(k => s.cats[k])],
  ["fan","🔮","Pravi fan","Imaj savršen krug u fan kategoriji.", s => Object.keys(FAN).some(k => s.fanPerfect[k])],
  ["dvoboj","⚔️","Pobjednik dvoboja","Pobijedi prijatelja u dvoboju.", s => s.duelWins >= 1],
  ["blagdan","🎄","Blagdanski duh","Odigraj tematski kviz.", s => Object.keys(THEME).some(k => s.cats[k])],
  ["kraj","🗺️","Lokalpatriot","Odigraj kviz o nekom kraju.", s => Object.keys(LOCAL).some(k => s.cats[k])]
];
function loadStats(){
  const s = store(STATS_KEY) || {};
  return Object.assign({rounds:0, perfect:0, daily:0, duelWins:0, cats:{}, fanPerfect:{}, got:{}}, s);
}
function curStreak(){ const st = store("kvizona_streak"); return st && (st.last===today() || st.last===yesterday()) ? st.n : 0; }
function evalBadges(s){
  s.streak = curStreak();
  const fresh = [];
  BADGES.forEach(b => { if(!s.got[b[0]] && b[4](s)){ s.got[b[0]] = today(); fresh.push(b); } });
  return fresh;
}
function drawBadgeBtn(){
  const s = loadStats(); evalBadges(s); store(STATS_KEY, s);
  $("badgeBtn").textContent = "🏅 Moje značke · " + Object.keys(s.got).length + "/" + BADGES.length;
}
function openBadges(){
  const s = loadStats(); evalBadges(s); store(STATS_KEY, s);
  const n = Object.keys(s.got).length;
  $("badgeInfo").textContent = "Osvojeno " + n + " od " + BADGES.length + ". Odigrano krugova: " + s.rounds + ", savršenih: " + s.perfect + ".";
  const box = $("badgeList"); box.replaceChildren();
  BADGES.forEach(b => {
    const on = !!s.got[b[0]], d = el("div", "badge" + (on ? " on" : ""));
    d.append(el("span","bi", b[1]), el("b", null, b[2]), el("small", null, on ? "Osvojeno " + pretty(s.got[b[0]]) : b[3]));
    box.append(d);
  });
  show("badges");
}
function endExtras(max){
  const s = loadStats(), correct = run.filter(r => r.res && r.res.ok).length;
  s.rounds++;
  if(lastKey !== "mix" && !isDaily) s.cats[lastKey] = true;
  if(isDaily) s.daily++;
  if(correct === run.length){ s.perfect++; if(FAN[lastKey] && !isDaily) s.fanPerfect[lastKey] = true; }
  // dvoboj
  const res = $("duelRes"); res.classList.add("hidden");
  if(duelVs){
    const win = score > duelVs.s, tie = score === duelVs.s;
    if(win) s.duelWins++;
    res.textContent = (win ? "🏆 Pobijedio/la si! " : tie ? "🤝 Neriješeno! " : "😅 Ovaj put bolji je " + duelVs.n + ". ") + "Ti: " + score + " · " + duelVs.n + ": " + duelVs.s;
    res.className = "duelres " + (win ? "win" : tie ? "tie" : "lose");
  }
  const fresh = evalBadges(s); store(STATS_KEY, s); drawBadgeBtn();
  const nb = $("badgeNew"); nb.replaceChildren(); nb.classList.toggle("hidden", !fresh.length);
  fresh.forEach(b => { const d = el("div","badge on pop"); d.append(el("span","bi",b[1]), el("b",null,"Nova značka: " + b[2]), el("small",null,b[3])); nb.append(d); });
  // gumb za dvoboj (ne za dnevni izazov)
  $("duelBtn").classList.toggle("hidden", isDaily);
  $("duelBtn").textContent = duelVs ? "⚔️ Uzvrati izazov " + duelVs.n : "⚔️ Izazovi prijatelja na ista pitanja";
  $("duelMsg").classList.add("hidden");
}

// ---------- dvoboj s prijateljem ----------
let duelVs = null;
const DUEL = (() => { try{ const d = new URLSearchParams(location.search).get("d"); if(!d || d.length > 1500) return null;
  const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(d.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0))));
  if(!j || typeof j.c !== "string" || !Array.isArray(j.q) || j.q.length < 1 || j.q.length > 20) return null;
  return {c: String(j.c).slice(0,20), n: String(j.n || "Prijatelj").slice(0,20).replace(/[<>]/g,""), s: Math.max(0, Math.min(500, j.s|0)), q: j.q.map(String).slice(0,20)};
}catch{ return null; } })();
function hashKey(str){ let h = 0x811c9dc5; for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function duelPool(c){ return c === "mix" ? Object.keys(CATS).flatMap(k => POOL[k] || []) : (POOL[c] || []); }
function catLabel(c){ return c === "mix" ? "🎲 Miks" : ALLC[c] ? ALLC[c].i + " " + ALLC[c].n : c; }
function openDuel(){
  const pool = duelPool(DUEL.c), map = new Map(pool.map(q => [hashKey(qkey(q)), q]));
  const qs = DUEL.q.map(h => map.get(h)).filter(Boolean);
  if(!qs.length){ $("loadErr").textContent = "Pitanja iz ovog dvoboja više ne postoje. Odigraj običan krug!"; $("loadErr").classList.remove("hidden"); return; }
  $("duelTitle").textContent = DUEL.n + " te izaziva!";
  $("duelInfo").textContent = DUEL.n + " je u kategoriji " + catLabel(DUEL.c) + " osvojio/la " + DUEL.s + " bodova na " + qs.length + " pitanja. Igraš ista pitanja. Možeš li bolje?";
  $("duelStart").onclick = () => {
    isDaily = false; lastKey = DUEL.c; duelVs = DUEL; curName = "⚔️ " + catLabel(DUEL.c);
    run = qs.map(q => prep(q)); idx = 0; score = 0; show("game"); render();
  };
  show("duel");
}
$("duelBtn").addEventListener("click", async () => {
  const acc = window.KvizonaAccount && window.KvizonaAccount.nick ? window.KvizonaAccount.nick() : "";
  let name = acc || store("kvizona_ime") || "";
  if(!name){ name = (prompt("Kako da te prijatelj vidi? (ime ili nadimak)") || "").trim().slice(0,20).replace(/[<>]/g,""); if(!name) return; store("kvizona_ime", name); }
  const data = JSON.stringify({c: lastKey, n: name, s: score, q: run.map(r => hashKey(qkey(r.src)))});
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(data))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const link = location.origin + location.pathname.replace(/index\.html$/,"") + "?d=" + b64;
  const text = "⚔️ Izazivam te u Kvizoni! Osvojio/la sam " + score + " bodova u kategoriji " + catLabel(lastKey).replace(/^\S+\s/,"") + ". Možeš li bolje?\n" + link;
  const m = $("duelMsg");
  try{
    if(navigator.share){ await navigator.share({text}); return; }
    await navigator.clipboard.writeText(text); m.textContent = "Link je kopiran! Pošalji ga prijatelju."; m.classList.remove("hidden");
  }catch(e){ if(e && e.name === "AbortError") return; m.textContent = link; m.classList.remove("hidden"); }
});

// ---------- tjedna ljestvica ----------
async function openWeek(){
  show("week");
  const ol = $("weekList"); ol.replaceChildren(el("li","empty","Učitavam…")); $("weekNote").textContent = "";
  try{
    const rows = await rpc("weekly_daily_board", {});
    const me = window.KvizonaAccount && window.KvizonaAccount.nick ? window.KvizonaAccount.nick() : "";
    ol.replaceChildren();
    if(!rows || !rows.length){ ol.append(el("li","empty","Ovaj tjedan još nitko nije odigrao dnevni izazov. Budi prvi!")); }
    else rows.forEach((r, i) => {
      const li = el("li", r.nickname === me ? "me" : null);
      li.append(el("span","lbr", ["🥇","🥈","🥉"][i] || (i+1) + "."), el("span","lbn", r.nickname), el("span","lbs", r.points + " b · " + r.played + "×"));
      ol.append(li);
    });
    $("weekNote").textContent = me ? "Tvoji dnevni izazovi automatski ulaze na ljestvicu." : "Prijavi se (👤 Prijava) da i tvoji dnevni izazovi uđu na ljestvicu.";
  }catch(e){ ol.replaceChildren(el("li","empty","Ljestvica se trenutačno ne može učitati.")); }
}
$("weekBtn").addEventListener("click", openWeek);
$("badgeBtn").addEventListener("click", openBadges);
document.querySelectorAll("[data-home]").forEach(b => b.addEventListener("click", () => { drawDaily(); drawStreak(); show("home"); }));

// Instalacija kao aplikacija (PWA)
if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; $("installBtn").classList.remove("hidden"); });
$("installBtn").addEventListener("click", async () => { if(!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(()=>{}); installEvt = null; $("installBtn").classList.add("hidden"); });
load();
})();
