"use strict";
// Minimalni QR generator (bajtni način, razina ispravke M, verzije 1–4). Vraća matricu 0/1.
window.KvizonaQR = (() => {
const EC = {1:[16,10,1], 2:[28,16,1], 3:[44,26,1], 4:[64,18,2]};
const ALIGN = {1:[], 2:[6,18], 3:[6,22], 4:[6,26]};
const EXP = new Array(512), LOG = new Array(256);
let x = 1;
for(let i = 0; i < 255; i++){ EXP[i] = x; LOG[x] = i; x <<= 1; if(x & 0x100) x ^= 0x11d; }
for(let i = 255; i < 512; i++) EXP[i] = EXP[i-255];
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
function rs(data, n){
  let g = [1];
  for(let i = 0; i < n; i++){
    const a = g.concat([0]), b = [0].concat(g.map(c => mul(c, EXP[i])));
    g = a.map((v, k) => v ^ b[k]);
  }
  let r = new Array(n).fill(0);
  for(const d of data){
    const f = d ^ r[0]; r = r.slice(1).concat([0]);
    for(let i = 0; i < n; i++) r[i] ^= mul(g[i+1], f);
  }
  return r;
}
function make(text){
  const data = Array.from(new TextEncoder().encode(text));
  let v = 1;
  while(v <= 4 && data.length + 2 > EC[v][0]) v++;
  if(v > 4) throw new Error("predugo");
  const [dcw, ecn, nb] = EC[v], size = 17 + 4*v;
  let bits = [0,1,0,0];
  const push = (val, len) => { for(let i = len-1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(data.length, 8); data.forEach(c => push(c, 8));
  const cap = dcw * 8; for(let i = 0; i < Math.min(4, cap - bits.length); i++) bits.push(0);
  while(bits.length % 8) bits.push(0);
  const cw = [];
  for(let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i+8).join(""), 2));
  for(let k = 0; cw.length < dcw; k++) cw.push(k % 2 ? 0x11 : 0xEC);
  const per = dcw / nb, blocks = [];
  for(let i = 0; i < nb; i++) blocks.push(cw.slice(i*per, (i+1)*per));
  const ecb = blocks.map(b => rs(b, ecn)), fin = [];
  for(let i = 0; i < per; i++) blocks.forEach(b => fin.push(b[i]));
  for(let i = 0; i < ecn; i++) ecb.forEach(e => fin.push(e[i]));

  const M = Array.from({length:size}, () => new Array(size).fill(0));
  const F = Array.from({length:size}, () => new Array(size).fill(false));
  const setf = (x, y, val) => { M[y][x] = val ? 1 : 0; F[y][x] = true; };
  for(let i = 0; i < size; i++){ setf(6, i, i%2 === 0); setf(i, 6, i%2 === 0); }
  const finder = (cx, cy) => {
    for(let dy = -4; dy <= 4; dy++) for(let dx = -4; dx <= 4; dx++){
      const x = cx+dx, y = cy+dy;
      if(x >= 0 && x < size && y >= 0 && y < size){ const d = Math.max(Math.abs(dx), Math.abs(dy)); setf(x, y, d !== 2 && d !== 4); }
    }
  };
  finder(3,3); finder(size-4,3); finder(3,size-4);
  const al = ALIGN[v];
  al.forEach((a, i) => al.forEach((b, j) => {
    if((i === 0 && j === 0) || (i === 0 && j === al.length-1) || (i === al.length-1 && j === 0)) return;
    for(let dy = -2; dy <= 2; dy++) for(let dx = -2; dx <= 2; dx++) setf(a+dx, b+dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const drawFormat = mask => {
    const d = mask; let r = d;
    for(let k = 0; k < 10; k++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = i => (b >> i) & 1;
    for(let i = 0; i < 6; i++) setf(8, i, bit(i));
    setf(8,7,bit(6)); setf(8,8,bit(7)); setf(7,8,bit(8));
    for(let i = 9; i < 15; i++) setf(14-i, 8, bit(i));
    for(let i = 0; i < 8; i++) setf(size-1-i, 8, bit(i));
    for(let i = 8; i < 15; i++) setf(8, size-15+i, bit(i));
    setf(8, size-8, 1);
  };
  drawFormat(0);
  const cols = []; for(let r = size-1; r >= 1; r -= 2){ if(r === 6) r = 5; cols.push(r); }
  let i = 0; const total = fin.length * 8;
  for(const right of cols){
    const upward = ((right+1) & 2) === 0;
    for(let vert = 0; vert < size; vert++){
      const y = upward ? size-1-vert : vert;
      for(let j = 0; j < 2; j++){
        const x = right - j;
        if(!F[y][x]){ M[y][x] = i < total ? (fin[i >> 3] >> (7 - (i & 7))) & 1 : 0; i++; }
      }
    }
  }
  const masks = [(x,y)=>(x+y)%2===0, (x,y)=>y%2===0, (x,y)=>x%3===0, (x,y)=>(x+y)%3===0,
    (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0, (x,y)=>x*y%2+x*y%3===0, (x,y)=>(x*y%2+x*y%3)%2===0, (x,y)=>((x+y)%2+x*y%3)%2===0];
  const penalty = G => {
    let p = 0;
    const T = G[0].map((_, c) => G.map(row => row[c]));
    for(const rows of [G, T]) for(const row of rows){
      let run = 1;
      for(let k = 1; k < size; k++){ if(row[k] === row[k-1]) run++; else { if(run >= 5) p += run-2; run = 1; } }
      if(run >= 5) p += run-2;
    }
    for(let y = 0; y < size-1; y++) for(let x = 0; x < size-1; x++)
      if(G[y][x] === G[y][x+1] && G[y][x] === G[y+1][x] && G[y][x] === G[y+1][x+1]) p += 3;
    const dark = G.reduce((a, r) => a + r.reduce((s, c) => s + c, 0), 0);
    p += Math.abs(Math.floor(dark*20/(size*size)) - 10) * 10;
    return p;
  };
  let best = null;
  const base = M.map(r => r.slice());
  for(let m = 0; m < 8; m++){
    for(let y = 0; y < size; y++) for(let x = 0; x < size; x++) M[y][x] = !F[y][x] && masks[m](x,y) ? base[y][x] ^ 1 : base[y][x];
    drawFormat(m);
    const G = M.map(r => r.slice()), sc = penalty(G);
    if(!best || sc < best[0]) best = [sc, G];
  }
  return best[1];
}
// SVG element (bez inline stilova, prolazi CSP).
function svg(text, color){
  const G = make(text), n = G.length, b = 4, NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 " + (n + 2*b) + " " + (n + 2*b)); s.setAttribute("shape-rendering", "crispEdges");
  const bg = document.createElementNS(NS, "rect"); bg.setAttribute("width", n + 2*b); bg.setAttribute("height", n + 2*b); bg.setAttribute("fill", "#fff"); s.append(bg);
  let d = "";
  G.forEach((row, y) => row.forEach((c, x) => { if(c) d += "M" + (x+b) + " " + (y+b) + "h1v1h-1z"; }));
  const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("fill", color || "#1e2a5e"); s.append(p);
  return s;
}
return {make, svg};
})();
