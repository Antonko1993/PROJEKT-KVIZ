"use strict";
(() => {
const ALL = Object.assign({}, window.KVIZONA_CATS, window.KVIZONA_SCHOOL);
const $ = id => document.getElementById(id);
function msg(el, text, ok){ el.textContent = text; el.className = ok ? "okmsg" : "err"; }

Object.keys(ALL).forEach(k => { const o = document.createElement("option"); o.value = k; o.textContent = ALL[k].i + " " + ALL[k].n; $("fCat").append(o); });

function check(q){
  if(!q || typeof q !== "object" || Array.isArray(q)) return "nije pitanje u vitičastim zagradama { }";
  if(!ALL[q.category]) return "nepoznata kategorija „" + q.category + "“";
  if(typeof q.question!=="string" || q.question.trim().length < 5 || q.question.length > 300) return "pitanje mora imati 5–300 znakova";
  if(!Array.isArray(q.answers) || q.answers.length!==3 || !q.answers.every(a => typeof a==="string" && a.trim() && a.length<=150)) return "trebaju točno 3 neprazna odgovora";
  if(new Set(q.answers.map(a=>a.trim().toLowerCase())).size!==3) return "odgovori se ponavljaju";
  if(!Number.isInteger(q.correct) || q.correct<0 || q.correct>2) return "„correct“ mora biti 0 (A), 1 (B) ili 2 (C)";
  if(q.explanation!=null && typeof q.explanation!=="string") return "objašnjenje mora biti tekst";
  return null;
}

$("qForm").addEventListener("submit", e => {
  e.preventDefault();
  const q = {category:$("fCat").value, question:$("fQ").value.trim(),
             answers:[$("fA0").value,$("fA1").value,$("fA2").value].map(a=>a.trim()),
             correct:Number($("fC").value), explanation:$("fE").value.trim()};
  const bad = check(q);
  if(bad){ $("outBox").classList.add("hidden"); return msg($("formMsg"), "Greška: " + bad + "."); }
  $("formMsg").className = "hidden";
  $("out").value = "  " + JSON.stringify(q);
  $("outBox").classList.remove("hidden");
});
$("copyBtn").addEventListener("click", async () => {
  try{ await navigator.clipboard.writeText($("out").value); $("copyBtn").textContent = "Kopirano ✓"; }
  catch{ $("out").select(); $("copyBtn").textContent = "Označeno, pritisni Ctrl+C"; }
  setTimeout(() => $("copyBtn").textContent = "Kopiraj", 2500);
});

function validate(text){
  let data;
  try{ data = JSON.parse(text); }
  catch(ex){
    const pos = /position (\d+)/.exec(ex.message);
    let where = "";
    if(pos){ const p = Number(pos[1]); where = " (oko " + (text.slice(0,p).split("\n").length) + ". retka)"; }
    return {ok:false, text:"Datoteka nije ispravna" + where + ". Najčešće je problem zarez: svako pitanje osim zadnjeg mora završavati zarezom."};
  }
  if(!Array.isArray(data)) return {ok:false, text:"Datoteka mora počinjati s [ i završavati s ]."};
  const errs = [], seen = new Set(), dup = [];
  data.forEach((q,i) => {
    const b = check(q); if(b) errs.push("#" + (i+1) + ": " + b);
    else { const key = q.question.trim().toLowerCase(); if(seen.has(key)) dup.push("#" + (i+1)); seen.add(key); }
  });
  if(errs.length) return {ok:false, text:"Pronađene greške – " + errs.slice(0,6).join("; ") + (errs.length>6 ? " …" : "")};
  const counts = {}; data.forEach(q => counts[q.category] = (counts[q.category]||0) + 1);
  const summary = Object.keys(ALL).filter(k=>counts[k]).map(k => ALL[k].n + ": " + counts[k]).join(", ");
  return {ok:true, text:"Sve je ispravno: " + data.length + " pitanja. " + summary + "." + (dup.length ? " Upozorenje: ponovljena pitanja " + dup.join(", ") + "." : "")};
}
$("checkBtn").addEventListener("click", () => { const r = validate($("whole").value); msg($("checkMsg"), r.text, r.ok); });
$("liveBtn").addEventListener("click", async () => {
  try{
    const res = await fetch("pitanja.json", {cache:"no-cache"});
    if(!res.ok) throw new Error("HTTP " + res.status);
    const r = validate(await res.text()); msg($("checkMsg"), r.text, r.ok);
  }catch(ex){ msg($("checkMsg"), "Datoteka pitanja.json nije pronađena na stranici (" + ex.message + ")."); }
});
})();
