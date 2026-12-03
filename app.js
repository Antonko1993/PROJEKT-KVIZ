"use strict";
(() => {
const CATS = window.KVIZONA_CATS, SCHOOL = window.KVIZONA_SCHOOL;
const TIME = 15, MIX_SIZE = 10, ROUND_MAX = 10;
const $ = id => document.getElementById(id);
const POOL = {};   // kategorija -> [pitanja]
let run, idx, score, locked, curName, lastKey = "mix", timer, left;

function shuffle(arr){
  const a = arr.slice(), r = new Uint32Array(a.length);
  crypto.getRandomValues(r);
  for(let i=a.length-1;i>0;i--){const j=r[i]%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function valid(q){
  return q && typeof q.question==="string" && Array.isArray(q.answers) && q.answers.length===3 &&
    q.answers.every(a=>typeof a==="string") && Number.isInteger(q.correct) && q.correct>=0 && q.correct<=2 &&
    (CATS[q.category] || SCHOOL[q.category]);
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
  run = pick(set,size).map(q=>({q:q.question,e:q.explanation||"",opts:shuffle(q.answers.map((t,i)=>({t,ok:i===q.correct})))}));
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
  cur.opts.forEach((o,i)=>{
    const b = document.createElement("button");
    b.type = "button"; b.className = "opt"; b.textContent = "ABC"[i] + ")  " + o.t;
    b.addEventListener("click",()=>answer(i,b));
    box.appendChild(b);
  });
  left = TIME; tick(); clearInterval(timer);
  timer = setInterval(()=>{left = Math.max(0,left-0.1); tick(); if(left<=0) answer(-1);},100);
}
function tick(){
  $("tbar").firstElementChild.style.width = (left/TIME*100) + "%";
  $("tbar").classList.toggle("low", left<=5);
}
function answer(i,btn){
  if(locked) return; locked = true; clearInterval(timer);
  const cur = run[idx];
  [...$("options").children].forEach((b,k)=>{b.disabled = true; if(cur.opts[k].ok) b.classList.add("ok");});
  let note = "";
  if(i===-1) note = "Vrijeme je isteklo. ";
  else if(cur.opts[i].ok) score += 10; else btn.classList.add("bad");
  $("score").textContent = "Bodovi: " + score;
  const text = (note + cur.e).trim();
  $("expl").textContent = text; $("expl").classList.toggle("hidden", !text);
  $("next").textContent = idx === run.length-1 ? "Prikaži rezultat" : "Dalje";
  $("next").classList.remove("hidden");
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
