"use strict";
(() => {
const ALL = Object.assign({}, window.KVIZONA_CATS, window.KVIZONA_SCHOOL);
const $ = id => document.getElementById(id);
function msg(el, text, ok){ el.textContent = text; el.className = ok ? "okmsg" : "err"; }

Object.keys(ALL).forEach(k => { const o = document.createElement("option"); o.value = k; o.textContent = ALL[k].i + " " + ALL[k].n; $("fCat").append(o); });

function check(q){
  if(!q || typeof q !== "object" || Array.isArray(q)) return "nije pitanje u vitičastim zagradama { }";
  if(!ALL[q.category]) return "nepoznata kategorija „" + q.category + "“";
  if(typeof q.question!=="string" || q.question.trim().length < 3 || q.question.length > 400) return "pitanje mora imati 3–400 znakova";
  if(q.explanation!=null && typeof q.explanation!=="string") return "objašnjenje mora biti tekst";
  if(q.label!=null && typeof q.label!=="string") return "oznaka mora biti tekst";
  const strs = (a,min,max) => Array.isArray(a) && a.length>=min && a.length<=max && a.every(x => typeof x==="string" && x.trim() && x.length<=200);
  switch(q.type){
    case "upis":
      return strs(q.answers,1,10) ? null : "pitanje s upisivanjem treba 1–10 prihvatljivih odgovora";
    case "istina":
      return typeof q.correct==="boolean" ? null : "kod „istina ili mit“ correct mora biti true ili false";
    case "uljez":
      if(!strs(q.answers,4,4)) return "uljez treba točno 4 pojma";
      if(new Set(q.answers.map(a=>a.trim().toLowerCase())).size!==4) return "pojmovi se ponavljaju";
      return Number.isInteger(q.correct) && q.correct>=0 && q.correct<=3 ? null : "kod uljeza correct mora biti 0–3";
    case "tragovi":
      if(!strs(q.clues,3,6)) return "pet tragova treba 3–6 tragova";
      return strs(q.answers,1,10) ? null : "pet tragova treba 1–10 prihvatljivih odgovora";
    case undefined:
      if(!strs(q.answers,3,3)) return "trebaju točno 3 neprazna odgovora";
      if(new Set(q.answers.map(a=>a.trim().toLowerCase())).size!==3) return "odgovori se ponavljaju";
      return Number.isInteger(q.correct) && q.correct>=0 && q.correct<=2 ? null : "„correct“ mora biti 0 (A), 1 (B) ili 2 (C)";
    default:
      return "nepoznata vrsta pitanja „" + q.type + "“";
  }
}

function setType(){
  const upis = $("fT").value === "upis";
  $("abcBox").classList.toggle("hidden", upis); $("upisBox").classList.toggle("hidden", !upis);
  ["fA0","fA1","fA2"].forEach(id => $(id).required = !upis); $("fU").required = upis;
}
$("fT").addEventListener("change", setType); setType();

$("qForm").addEventListener("submit", e => {
  e.preventDefault();
  const upis = $("fT").value === "upis";
  const q = upis
    ? {category:$("fCat").value, type:"upis", question:$("fQ").value.trim(),
       answers:[...new Set($("fU").value.split(",").map(a=>a.trim()).filter(Boolean))], explanation:$("fE").value.trim()}
    : {category:$("fCat").value, question:$("fQ").value.trim(),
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
    else { const key = (q.question + "|" + (q.clues || q.answers || []).join("|")).trim().toLowerCase(); if(seen.has(key)) dup.push("#" + (i+1)); seen.add(key); }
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
