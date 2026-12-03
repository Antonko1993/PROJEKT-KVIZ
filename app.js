"use strict";
(() => {
const CATS = window.KVIZONA_CATS, SCHOOL = window.KVIZONA_SCHOOL;
const TIME = 15, TIME_UPIS = 25, MIX_SIZE = 10, ROUND_MAX = 10;
const $ = id => document.getElementById(id);
const POOL = {};   // kategorija -> [pitanja]
let run, idx, score, locked, curName, lastKey = "mix", timer, left, limit;

function shuffle(arr){
  const a = arr.slice(), r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for(let i=a.length-1;i>0;i--){const j=r[i]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function isStr(a){ return typeof a==="string" && a.trim().length>0; }
function valid(q){
  if(!q || typeof q.question!=="string" || !(CATS[q.category] || SCHOOL[q.category]) || !Array.isArray(q.answers)) return false;
  if(q.type==="upis") return q.answers.length>=1 && q.answers.length<=10 && q.answers.every(isStr);
  return q.answers.length===3 && q.answers.every(isStr) && Number.isInteger(q.correct) && q.correct>=0 && q.correct<=2;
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
function tile(box,key,c){
  const n = (POOL[key]||[]).length; if(!n) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "cat";
  const i = document.createElement("i"); i.textContent = c.i;
  const t = document.createElement("b"); t.textContent = c.n;
  const s = document.createElement("span"); s.textContent = n + " pitanja";
  b.append(i,t,s); b.addEventListener("click",()=>start(key)); box.appendChild(b);
}
function buildMenu(){
  Object.keys(CATS).forEach(k=>tile($("cats"),k,CATS[k]));
  Object.keys(SCHOOL).forEach(k=>tile($("school"),k,SCHOOL[k]));
}
function show(id){clearInterval(timer);["home","game","end"].forEach(s=>$(s).classList.toggle("hidden",s!==id));window.scrollTo(0,0);}

// Pamti odigrana pitanja u ovom pregledniku: ista se ponavljaju tek kad se odigraju sva iz skupine.
const SEEN_KEY = "kvizona_seen";
function loadSeen(){ try{ return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); }catch{ return new Set(); } }
function saveSeen(seen){ try{ localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-3000))); }catch{} }
function pick(set,size){
  const seen = loadSeen();
  const fresh = shuffle(set.filter(q=>!seen.has(q.question)));
  const old = shuffle(set.filter(q=>seen.has(q.question)));
  const chosen = fresh.concat(old).slice(0,size);
  if(fresh.length < size){ set.forEach(q=>seen.delete(q.question)); chosen.slice(fresh.length).forEach(q=>seen.add(q.question)); }
  chosen.slice(0,fresh.length).forEach(q=>seen.add(q.question));
  saveSeen(seen);
  return chosen;
}
function start(key){
  let set, size;
  if(key==="mix"){set = Object.keys(CATS).flatMap(k=>POOL[k]||[]); size = MIX_SIZE; curName = "🎲 Miks";}
  else {const c = CATS[key] || SCHOOL[key]; set = POOL[key]||[]; size = ROUND_MAX; curName = c.i + " " + c.n;}
  if(!set.length) return;
  lastKey = key;
  run = pick(set,size).map(q => q.type==="upis"
    ? {upis:true, q:q.question, e:q.explanation||"", accept:q.answers}
    : {q:q.question, e:q.explanation||"", opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})))});
  idx = 0; score = 0; show("game"); render();
}
function render(){
  const cur = run[idx]; locked = false;
  $("count").textContent = curName + " · " + (idx+1) + "/" + run.length;
  $("score").textContent = "Bodovi: " + score;
  $("prog").style.width = (idx/run.length*100) + "%";
  $("question").textContent = cur.q;
  $("expl").classList.add("hidden"); $("next").classList.add("hidden");
  const box = $("options"); box.replaceChildren();
  if(cur.upis){
    const form = document.createElement("form"); form.className = "upis"; form.autocomplete = "off";
    const inp = document.createElement("input"); inp.id = "upisInput"; inp.type = "text"; inp.maxLength = 80;
    inp.placeholder = "Upiši odgovor…"; inp.setAttribute("autocapitalize","off"); inp.spellcheck = false;
    inp.setAttribute("aria-label","Tvoj odgovor");
    const btn = document.createElement("button"); btn.type = "submit"; btn.textContent = "Potvrdi";
    form.append(inp, btn);
    form.addEventListener("submit", e => { e.preventDefault(); if(inp.value.trim()) answerUpis(inp.value); });
    const hint = document.createElement("p"); hint.className = "hint"; hint.textContent = "Pitanje s upisivanjem · 25 sekundi";
    box.append(hint, form);
    setTimeout(()=>inp.focus(), 50);
  } else {
    cur.opts.forEach((o,i)=>{
      const b = document.createElement("button");
      b.type = "button"; b.className = "opt"; b.textContent = "ABC"[i] + ")  " + o.t;
      b.addEventListener("click",()=>answer(i,b));
      box.appendChild(b);
    });
  }
  limit = cur.upis ? TIME_UPIS : TIME;
  left = limit; tick(); clearInterval(timer);
  timer = setInterval(()=>{left = Math.max(0,left-0.1); tick(); if(left<=0) (cur.upis ? answerUpis(null) : answer(-1));},100);
}
function tick(){
  $("tbar").firstElementChild.style.width = (left/limit*100) + "%";
  $("tbar").classList.toggle("low", left<=5);
}
function finishAnswer(note, cur){
  $("score").textContent = "Bodovi: " + score;
  const text = (note + cur.e).trim();
  $("expl").textContent = text; $("expl").classList.toggle("hidden", !text);
  $("next").textContent = idx === run.length-1 ? "Prikaži rezultat" : "Dalje";
  $("next").classList.remove("hidden"); $("next").focus();
}
function answer(i,btn){
  if(locked) return; locked = true; clearInterval(timer);
  const cur = run[idx];
  [...$("options").children].forEach((b,k)=>{b.disabled = true; if(cur.opts[k].ok) b.classList.add("ok");});
  let note = "";
  if(i===-1) note = "Vrijeme je isteklo. ";
  else if(cur.opts[i].ok) score += 10; else btn.classList.add("bad");
  finishAnswer(note, cur);
}
function answerUpis(value){
  if(locked) return; locked = true; clearInterval(timer);
  const cur = run[idx], inp = $("upisInput"), ok = value!==null && matches(value, cur.accept);
  inp.disabled = true; inp.parentElement.querySelector("button").disabled = true;
  inp.classList.add(ok ? "ok" : "bad");
  if(ok) score += 10;
  const note = (value===null ? "Vrijeme je isteklo. " : ok ? "Točno! " : "Netočno. ") + (ok ? "" : "Točan odgovor: " + cur.accept[0] + ". ");
  finishAnswer(note, cur);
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
