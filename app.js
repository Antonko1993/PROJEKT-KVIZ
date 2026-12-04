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

function shuffle(arr){
  const a = arr.slice(), r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for(let i=a.length-1;i>0;i--){const j=r[i]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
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
    buildMenu();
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
function prep(q){
  const base = {type:q.type||"abc", cat:q.category, q:q.question, e:q.explanation||"", label:q.label||""};
  switch(base.type){
    case "upis":    return Object.assign(base,{accept:q.answers});
    case "istina":  return Object.assign(base,{truth:q.correct});
    case "uljez":   return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})))});
    case "tragovi": return Object.assign(base,{clues:q.clues, accept:q.answers, shown:1});
    default:        return Object.assign(base,{opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})))});
  }
}
function start(key){
  let set, size;
  if(key==="mix"){set = Object.keys(CATS).flatMap(k=>POOL[k]||[]); size = MIX_SIZE; curName = "🎲 Miks";}
  else {const c = CATS[key] || SCHOOL[key]; set = POOL[key]||[]; size = ROUND_MAX; curName = c.i + " " + c.n;}
  if(!set.length) return;
  lastKey = key;
  run = pick(set,size).map(prep);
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
      b.addEventListener("click", () => choose(v===cur.truth, b, bb => bb.textContent===(cur.truth?"Istina":"Mit")));
      box.append(b);
    });
  } else {
    if(cur.type==="uljez") box.className = "grid4";
    const letters = cur.type==="uljez" ? "ABCD" : "ABC";
    cur.opts.forEach((o,i)=>{
      const b = el("button","opt",letters[i] + ")  " + o.t); b.type = "button";
      b.addEventListener("click",()=>choose(o.ok, b, (bb,k)=>cur.opts[k].ok));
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
function choose(ok, btn, isRight){
  if(locked) return; locked = true; clearInterval(timer);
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
    show("end");
  } else render();
}
$("mixBtn").addEventListener("click",()=>start("mix"));
$("next").addEventListener("click",next);
$("again").addEventListener("click",()=>start(lastKey));
$("homeBtn").addEventListener("click",()=>show("home"));
$("backBtn").addEventListener("click",()=>show("home"));
load();
})();
