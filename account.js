"use strict";
// KVIZONA · prijava igrača, profil i statistika (Supabase Auth + REST)
(() => {
const CFG = window.KVIZONA || {};
const API = String(CFG.url || "").replace(/\/$/, "");
const ON = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(API) && String(CFG.anonKey || "").length > 20;
const ALL = Object.assign({}, window.KVIZONA_CATS, window.KVIZONA_SCHOOL, window.KVIZONA_FAN, window.KVIZONA_THEME, window.KVIZONA_LOCAL);
const KEY = "kvizona_sesija";
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
const msg = (node, text, ok) => { node.textContent = text; node.className = ok ? "okmsg" : "err"; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let S = null, nickname = "";
try{ S = JSON.parse(localStorage.getItem(KEY) || "null"); }catch{ S = null; }
function save(){ try{ S ? localStorage.setItem(KEY, JSON.stringify(S)) : localStorage.removeItem(KEY); }catch{} }
function setSession(r){
  if(!r || !r.access_token || !r.user || !UUID.test(r.user.id)) return false;
  S = {access: r.access_token, refresh: r.refresh_token, exp: r.expires_at || Math.floor(Date.now()/1000) + (r.expires_in || 3600), id: r.user.id, email: r.user.email || ""};
  save(); return true;
}
function clearSession(){ S = null; nickname = ""; save(); drawBtn(); }

async function call(path, opts, auth){
  opts = opts || {};
  const headers = Object.assign({apikey: CFG.anonKey, "Content-Type": "application/json"}, opts.headers || {});
  if(auth){
    if(!S) throw new Error("Nisi prijavljen.");
    if(S.exp - Date.now()/1000 < 60) await refresh();
    headers.Authorization = "Bearer " + S.access;
  }
  const res = await fetch(API + path, Object.assign({}, opts, {headers, referrerPolicy: "no-referrer", cache: "no-store"}));
  const text = await res.text();
  let data = null; try{ data = text ? JSON.parse(text) : null; }catch{ data = text; }
  if(!res.ok){
    if(res.status === 401 && auth){ clearSession(); }
    const m = data && (data.msg || data.message || data.error_description || data.error_code || data.error) || ("HTTP " + res.status);
    const e = new Error(String(m)); e.status = res.status; e.code = data && (data.error_code || data.code); throw e;
  }
  return data;
}
async function refresh(){
  try{
    const r = await call("/auth/v1/token?grant_type=refresh_token", {method: "POST", body: JSON.stringify({refresh_token: S.refresh})});
    if(!setSession(r)) throw new Error("bad");
  }catch(e){ clearSession(); throw new Error("Prijava je istekla. Prijavi se ponovno."); }
}
function human(e){
  const m = String(e && e.message || e);
  if(/invalid login|invalid_credentials/i.test(m)) return "Pogrešan e-mail ili lozinka.";
  if(/already registered|user_already_exists|already been registered/i.test(m)) return "Taj e-mail već ima račun. Prijavi se.";
  if(/password/i.test(m) && /(short|weak|least)/i.test(m)) return "Lozinka je preslaba. Upiši barem 8 znakova.";
  if(/rate limit|too many|over_/i.test(m)) return "Previše pokušaja. Pričekaj malo pa pokušaj ponovno.";
  if(/email.*invalid|invalid.*email|validation/i.test(m)) return "E-mail adresa nije ispravna.";
  if(/signup.*disabled/i.test(m)) return "Registracija je trenutačno isključena.";
  return m;
}

// ---------- ekrani ----------
function showAcc(part){
  ["home","game","end"].forEach(id => $(id).classList.add("hidden"));
  $("account").classList.remove("hidden");
  $("accAuth").classList.toggle("hidden", part !== "auth");
  $("nickF").classList.toggle("hidden", part !== "nick");
  $("accProfile").classList.toggle("hidden", part !== "profile");
  window.scrollTo(0, 0);
}
function back(){ $("account").classList.add("hidden"); $("home").classList.remove("hidden"); drawBtn(); window.scrollTo(0, 0); }
function drawBtn(){
  const b = $("accBtn"); if(!ON){ b.classList.add("hidden"); return; }
  b.classList.remove("hidden");
  b.textContent = S ? "👤 " + (nickname || "Moj profil") + " · statistika" : "👤 Prijava · spremi svoju statistiku";
}
async function open(){
  if(!S) return showAcc("auth");
  try{
    await loadNick();
    if(!nickname) return showAcc("nick");
    showAcc("profile"); drawProfile();
  }catch(e){ if(!S) showAcc("auth"); else { showAcc("profile"); msg($("pMsg"), human(e)); } }
}
async function loadNick(){
  const r = await call("/rest/v1/profiles?select=nickname&user_id=eq." + S.id, {}, true);
  nickname = r && r[0] ? r[0].nickname : ""; drawBtn(); return nickname;
}

// ---------- prijava i registracija ----------
$("accTabs").addEventListener("click", e => {
  const b = e.target.closest("button"); if(!b) return;
  [...$("accTabs").children].forEach(x => x.classList.toggle("on", x === b));
  authPart(b.dataset.a === "reg" ? "regF" : "loginF");
});
$("loginF").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("loginMsg"); msg(m, "Prijavljujem…", true);
  try{
    const r = await call("/auth/v1/token?grant_type=password", {method: "POST", body: JSON.stringify({email: $("lEmail").value.trim(), password: $("lPass").value})});
    if(!setSession(r)) throw new Error("Prijava nije uspjela.");
    $("lPass").value = ""; m.className = "hidden";
    await open();
  }catch(ex){ msg(m, human(ex)); }
});
function nickError(n){
  if(n.length < 3 || n.length > 20) return "Nadimak mora imati 3 do 20 znakova.";
  if(/[<>"'&\\/]/.test(n)) return "Nadimak ne smije sadržavati znakove < > \" ' & \\ /";
  return null;
}
async function nickFree(n){ return await call("/rest/v1/rpc/nickname_free", {method: "POST", body: JSON.stringify({n})}); }
async function createProfile(n){
  try{
    await call("/rest/v1/profiles", {method: "POST", headers: {Prefer: "return=minimal"}, body: JSON.stringify({user_id: S.id, nickname: n, adult: true})}, true);
  }catch(e){ if(e.status === 409 || /duplicate|unique/i.test(e.message)) throw new Error("Taj je nadimak zauzet. Odaberi drugi."); throw e; }
  nickname = n; drawBtn();
}
$("regF").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("regMsg");
  const n = $("rNick").value.trim(), pass = $("rPass").value;
  const bad = nickError(n); if(bad) return msg(m, bad);
  if(pass.length < 8) return msg(m, "Lozinka mora imati najmanje 8 znakova.");
  if(!$("rAge").checked || !$("rPriv").checked) return msg(m, "Potvrdi dob i pravila privatnosti.");
  msg(m, "Izrađujem račun…", true);
  try{
    if(!(await nickFree(n))) return msg(m, "Taj je nadimak zauzet. Odaberi drugi.");
    const r = await call("/auth/v1/signup", {method: "POST", body: JSON.stringify({email: $("rEmail").value.trim(), password: pass, data: {nickname: n}})});
    if(!setSession(r)) return msg(m, "Račun je napravljen, ali treba ga potvrditi preko e-maila. Provjeri poštu, pa se prijavi.", true);
    $("rPass").value = "";
    await createProfile(n);
    m.className = "hidden"; showAcc("profile"); drawProfile();
  }catch(ex){ msg(m, human(ex)); }
});
$("nickF").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("nickMsg"), n = $("nNick").value.trim();
  const bad = nickError(n); if(bad) return msg(m, bad);
  if(!$("nAge").checked) return msg(m, "Potvrdi da imaš 16 ili više godina.");
  try{
    if(!(await nickFree(n))) return msg(m, "Taj je nadimak zauzet. Odaberi drugi.");
    await createProfile(n); m.className = "hidden"; showAcc("profile"); drawProfile();
  }catch(ex){ msg(m, human(ex)); }
});

// ---------- profil i statistika ----------
const name = k => k === "mix" ? "🎲 Miks" : ALL[k] ? ALL[k].i + " " + ALL[k].n : k;
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
function ymd(d){ return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0"); }
function streak(days){
  const set = new Set(days); let n = 0; const d = new Date();
  if(!set.has(ymd(d))) d.setDate(d.getDate() - 1);
  while(set.has(ymd(d))){ n++; d.setDate(d.getDate() - 1); }
  return n;
}
function tile(big, small){ const t = el("div","stat"); t.append(el("b",null,big), el("span",null,small)); return t; }
async function drawProfile(){
  $("pTitle").textContent = "👤 " + nickname; $("pInfo").textContent = S.email; $("pMsg").className = "hidden";
  const box = $("pStats"); box.replaceChildren(el("p","sub","Učitavam statistiku…"));
  try{
    const rows = await call("/rest/v1/results?select=created_at,day,mode,category,score,max,correct,total,answers&order=created_at.desc&limit=3000", {}, true);
    box.replaceChildren();
    if(!rows.length){ box.append(el("p","sub","Još nema odigranih krugova. Odigraj prvi krug i ovdje će se pojaviti tvoja statistika!")); return; }
    const q = rows.reduce((a, r) => a + r.total, 0), ok = rows.reduce((a, r) => a + r.correct, 0);
    const daily = rows.filter(r => r.mode === "dnevni");
    const grid = el("div","stats");
    grid.append(tile(rows.length, "odigranih krugova"), tile(q, "pitanja"), tile(pct(ok, q) + " %", "točnih odgovora"),
      tile("🔥 " + streak(rows.map(r => r.day)), "dana zaredom"),
      tile(daily.length ? Math.max(...daily.map(r => r.score)) : "–", "najbolji dnevni izazov"), tile(daily.length, "dnevnih izazova"));
    box.append(grid);

    const per = {};
    rows.forEach(r => (r.answers || []).forEach(a => { if(!a || !a.c) return; const p = per[a.c] || (per[a.c] = {n:0, ok:0}); p.n++; if(a.ok) p.ok++; }));
    const cats = Object.keys(per).sort((a, b) => per[b].n - per[a].n);
    if(cats.length){
      const rated = cats.filter(k => per[k].n >= 5).sort((a, b) => pct(per[b].ok, per[b].n) - pct(per[a].ok, per[a].n));
      box.append(el("h2", null, "Po kategorijama"));
      if(rated.length >= 2) box.append(el("p","sub","💪 Najjača: " + name(rated[0]) + " · 📚 Za vježbu: " + name(rated[rated.length-1])));
      const list = el("div","bars");
      cats.forEach(k => {
        const p = per[k], v = pct(p.ok, p.n), row = el("div","barrow");
        const bar = el("div","barbg"), fill = el("div","barfill"); fill.style.width = v + "%"; bar.append(fill);
        row.append(el("span","bname", name(k)), bar, el("span","bval", v + " % · " + p.n));
        list.append(row);
      });
      box.append(list);
    }
    box.append(el("h2", null, "Zadnji krugovi"));
    const ol = el("ol","last");
    rows.slice(0, 10).forEach(r => {
      const d = new Date(r.created_at);
      ol.append(el("li", null, d.toLocaleDateString("hr-HR") + " · " + (r.mode === "dnevni" ? "📅 Dnevni izazov" : name(r.category)) + " · " + r.score + "/" + r.max));
    });
    box.append(ol);
  }catch(ex){ box.replaceChildren(el("p","err", human(ex))); if(!S) showAcc("auth"); }
}
$("logoutBtn").addEventListener("click", async () => {
  try{ if(S) await call("/auth/v1/logout", {method: "POST"}, true); }catch{}
  clearSession(); back();
});
$("delBtn").addEventListener("click", async () => {
  const b = $("delBtn");
  if(!b.dataset.sure){ b.dataset.sure = "1"; b.textContent = "Klikni ponovno za trajno brisanje računa"; return; }
  try{
    await call("/rest/v1/rpc/delete_my_account", {method: "POST", body: "{}"}, true);
    clearSession(); b.dataset.sure = ""; b.textContent = "Obriši moj račun i sve podatke";
    back(); alertBox("Tvoj račun i svi podaci su obrisani.");
  }catch(ex){ msg($("pMsg"), "Brisanje nije uspjelo: " + human(ex)); }
});
function alertBox(text){ const p = $("loading"); p.textContent = text; p.classList.remove("hidden"); setTimeout(() => p.classList.add("hidden"), 5000); }

// ---------- spremanje rezultata nakon kruga ----------
async function saveResult(r){
  const note = $("saveNote");
  if(!ON){ note.classList.add("hidden"); return; }
  note.classList.remove("hidden");
  if(!S){ note.replaceChildren(); const b = el("button","linkbtn","👤 Prijavi se da ti se rezultati spremaju u statistiku"); b.type = "button"; b.addEventListener("click", open); note.append(b); return; }
  note.textContent = "Spremam rezultat…";
  try{
    if(!nickname) await loadNick();
    await call("/rest/v1/results", {method: "POST", headers: {Prefer: "return=minimal"}, body: JSON.stringify(r)}, true);
    note.textContent = "✅ Rezultat je spremljen u tvoju statistiku.";
  }catch(ex){
    note.textContent = ex.status === 409 ? "Dnevni izazov već je spremljen za danas." : "Rezultat se nije spremio: " + human(ex);
  }
}

$("accBtn").addEventListener("click", open);
$("accBack").addEventListener("click", back);
// ---------- zaboravljena lozinka ----------
function authPart(id){ ["loginF","regF","forgotF","resetF"].forEach(f => $(f).classList.toggle("hidden", f !== id)); $("accTabs").classList.toggle("hidden", id === "forgotF" || id === "resetF"); }
$("forgotBtn").addEventListener("click", () => { $("fEmail").value = $("lEmail").value; $("forgotMsg").className = "hidden"; authPart("forgotF"); });
$("forgotBack").addEventListener("click", () => authPart("loginF"));
$("forgotF").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("forgotMsg"); msg(m, "Šaljem…", true);
  try{
    const back = location.origin + location.pathname.replace(/index\.html$/, "");
    await call("/auth/v1/recover?redirect_to=" + encodeURIComponent(back), {method: "POST", body: JSON.stringify({email: $("fEmail").value.trim()})});
    msg(m, "Ako taj e-mail ima račun, poslali smo poveznicu. Provjeri poštu (i neželjenu poštu).", true);
  }catch(ex){ msg(m, human(ex)); }
});
// Povratak s poveznice iz e-maila: #access_token=…&type=recovery
(async () => {
  if(!ON || !/type=recovery/.test(location.hash)) return;
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, "", location.pathname + location.search);
  const token = h.get("access_token"); if(!token) return;
  try{
    const user = await fetch(API + "/auth/v1/user", {headers: {apikey: CFG.anonKey, Authorization: "Bearer " + token}, referrerPolicy: "no-referrer"}).then(r => r.ok ? r.json() : null);
    if(!setSession({access_token: token, refresh_token: h.get("refresh_token"), expires_in: +h.get("expires_in") || 3600, user})) return;
    showAcc("auth"); authPart("resetF");
  }catch{}
})();
$("resetF").addEventListener("submit", async e => {
  e.preventDefault(); const m = $("resetMsg"), pass = $("nPass").value;
  if(pass.length < 8) return msg(m, "Lozinka mora imati najmanje 8 znakova.");
  try{
    await call("/auth/v1/user", {method: "PUT", body: JSON.stringify({password: pass})}, true);
    $("nPass").value = ""; authPart("loginF"); await open();
  }catch(ex){ msg(m, human(ex)); }
});

window.KvizonaAccount = {saveResult, nick: () => S ? nickname : ""};
drawBtn();
if(ON && S) loadNick().catch(() => {});
})();
