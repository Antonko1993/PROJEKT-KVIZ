"use strict";
(() => {
const CATS = window.KVIZONA_CATS, SCHOOL = window.KVIZONA_SCHOOL;
const MIX_SIZE = 10, ROUND_MAX = 10;
const TIMES = {abc:15, upis:25, istina:12, uljez:20, tragovi:40};
const CLUE_EVERY = 8;                 // sekundi do sljedećeg traga
const SLOW_CATS = {s12:30, s34:30};   // mlađi razredi imaju više vremena
const $ = id => document.getElementById(id);
const POOL = {};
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
function valid(q){
  if(!q || !isStr(q.question) || !(CATS[q.category] || SCHOOL[q.category])) return false;
  switch(q.type){
    case "upis":    return strs(q.answers,1,10);
    case "istina":  return typeof q.correct==="boolean";
    case "uljez":   return strs(q.answers,4,4) && Number.isInteger(q.correct) && q.correct>=0 && q.correct<=3;
    case "tragovi": return strs(q.clues,3,6) && strs(q.answers,1,10);
    case undefined: return strs(q.answers,3,3) && Number.isInteger(q.correct) && q.correct>=0 && q.correct<=2;
    default: return false;
  }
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

async function load(){
  try{
    const res = await fetch("pitanja.json",{cache:"no-cache"});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const rows = await res.json();
    rows.filter(valid).forEach(q=>(POOL[q.category] ||= []).push(q));
    buildMenu(); drawDaily(); drawStreak();
    $("loading").classList.add("hidden"); $("menu").classList.remove("hidden");
  }catch(e){
    console.error(e);
    $("loading").classList.add("hidden"); $("loadErr").classList.remove("hidden");
  }
}
function el(tag, cls, text){ const e = document.createElement(tag); if(cls) e.className = cls; if(text!=null) e.textContent = text; return e; }
function tile(box,key,c){
  const n = (POOL[key]||[]).length; if(!n) return;
  const b = el("button","cat"); b.type = "button";
  b.append(el("i",null,c.i), el("b",null,c.n), el("span",null,n + " pitanja"));
  b.addEventListener("click",()=>start(key)); box.appendChild(b);
}
function buildMenu(){
  Object.keys(CATS).forEach(k=>tile($("cats"),k,CATS[k]));
  Object.keys(SCHOOL).forEach(k=>tile($("school"),k,SCHOOL[k]));
}
function show(id){clearInterval(timer);["home","game","end"].forEach(s=>$(s).classList.toggle("hidden",s!==id));window.scrollTo(0,0);}

// Pamti odigrana pitanja u ovom pregledniku.
const SEEN_KEY = "kvizona_seen2";
function loadSeen(){ try{ return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); }catch{ return new Set(); } }
function saveSeen(seen){ try{ localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-5000))); }catch{} }
const qkey = q => q.question + "|" + (q.clues || q.answers || []).join("|");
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
  const base = {type:q.type||"abc", cat:q.category, q:q.question, e:q.explanation||"", label:q.label||""};
  switch(base.type){
    case "upis":    return Object.assign(base,{accept:q.answers});
    case "istina":  return Object.assign(base,{truth:q.correct});
    case "uljez":   return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})), rnd)});
    case "tragovi": return Object.assign(base,{clues:q.clues, accept:q.answers, shown:1});
    default:        return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})), rnd)});
  }
}
let isDaily = false;
function startDaily(){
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
  isDaily = false;
  let set, size;
  if(key==="mix"){set = Object.keys(CATS).flatMap(k=>POOL[k]||[]); size = MIX_SIZE; curName = "🎲 Miks";}
  else {const c = CATS[key] || SCHOOL[key]; set = POOL[key]||[]; size = ROUND_MAX; curName = c.i + " " + c.n;}
  if(!set.length) return;
  lastKey = key;
  run = pick(set,size).map(q=>prep(q));
  idx = 0; score = 0; show("game"); render();
}

const HINTS = {
  upis:"✍️ Upiši odgovor",
  istina:"⚖️ Istina ili mit?",
  uljez:"🔍 Uljez: koji pojam ne pripada ostalima?",
  tragovi:"🧩 Pet tragova: što prije pogodiš, više bodova"
};
function render(){
  const cur = run[idx]; locked = false;
  $("count").textContent = curName + " · " + (idx+1) + "/" + run.length;
  $("score").textContent = "Bodovi: " + score;
  $("prog").style.width = (idx/run.length*100) + "%";
  const hint = cur.label || HINTS[cur.type] || "";
  $("qhint").textContent = hint; $("qhint").classList.toggle("hidden", !hint);
  $("question").textContent = cur.q;
  $("expl").classList.add("hidden"); $("next").classList.add("hidden");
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
  } else if(cur.type==="istina"){
    box.className = "tf";
    [["Istina",true],["Mit",false]].forEach(([t,v]) => {
      const b = el("button","opt tfbtn",t); b.type = "button";
      b.addEventListener("click", () => choose(v===cur.truth, b, bb => bb.textContent===(cur.truth?"Istina":"Mit"), t));
      box.append(b);
    });
  } else {
    if(cur.type==="uljez") box.className = "grid4";
    const letters = cur.type==="uljez" ? "ABCD" : "ABC";
    cur.opts.forEach((o,i)=>{
      const b = el("button","opt",letters[i] + ")  " + o.t); b.type = "button";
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
function finish(note, cur){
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
  if(cur.opts) return cur.opts.find(o=>o.ok).t;
  return cur.accept[0];
}
function choose(ok, btn, isRight, your){
  if(locked) return; locked = true; clearInterval(timer);
  run[idx].res = {ok, pts: ok ? 10 : 0, your};
  lockButtons(isRight);
  if(ok) score += 10; else btn.classList.add("bad");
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
  const gained = ok ? (cur.type==="tragovi" ? cluePoints(cur) : 10) : 0;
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
  if(locked) return; locked = true; clearInterval(timer);
  cur.res = {ok:false, pts:0, your:"—"};
  if(cur.type==="istina") lockButtons(bb => bb.textContent===(cur.truth?"Istina":"Mit"));
  else lockButtons((bb,k)=>cur.opts[k].ok);
  finish("Vrijeme je isteklo. ", cur);
}
function next(){
  idx++;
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
    $("again").textContent = isDaily ? "🎲 Igraj miks" : "Igraj ponovno";
    drawReview(); $("shareMsg").classList.add("hidden");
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
$("homeBtn").addEventListener("click",()=>{ drawDaily(); drawStreak(); show("home"); });
$("backBtn").addEventListener("click",()=>show("home"));
// Instalacija kao aplikacija (PWA)
if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; $("installBtn").classList.remove("hidden"); });
$("installBtn").addEventListener("click", async () => { if(!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(()=>{}); installEvt = null; $("installBtn").classList.add("hidden"); });
load();
})();
