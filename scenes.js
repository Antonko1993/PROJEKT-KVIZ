"use strict";
// Pozadinske ilustracije s hrvatskim motivima. Izmjenjuju se svakih 20 sekundi.
(() => {
  const SCENES = [
    ["vodotoranj.svg", "Vukovarski vodotoranj"],
    ["velebit.svg", "Velebit nad Jadranom"],
    ["dvorac.svg", "Dvorac Pejačević, Virovitica"],
    ["bascanska.svg", "Baščanska ploča, oko 1100."],
    ["srebrni.svg", "Srebrni, Svjetsko prvenstvo 2018."],
    ["arena.svg", "Arena, Pula"],
    ["plitvice.svg", "Plitvička jezera"],
    ["dubrovnik.svg", "Dubrovačke zidine"]
  ];
  const A = document.getElementById("bgA"), B = document.getElementById("bgB"), cap = document.getElementById("sceneCap");
  if(!A || !B) return;
  const r = new Uint32Array(1); crypto.getRandomValues(r);
  let i = r[0] % SCENES.length, front = A, back = B;
  function set(layer, k){ layer.style.backgroundImage = 'url("bg/' + SCENES[k][0] + '")'; }
  set(front, i); front.classList.add("on"); if(cap) cap.textContent = "📍 " + SCENES[i][1];
  const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(still) return;
  setInterval(() => {
    if(document.hidden) return;
    i = (i + 1) % SCENES.length;
    set(back, i);
    const img = new Image(); img.src = "bg/" + SCENES[i][0];
    const swap = () => { back.classList.add("on"); front.classList.remove("on"); [front, back] = [back, front]; if(cap) cap.textContent = "📍 " + SCENES[i][1]; };
    if(img.complete) swap(); else img.onload = swap;
  }, 20000);
})();
