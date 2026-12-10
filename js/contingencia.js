// contingencia.js – "caixa de saída" das gravações (mesmo arquivo nos 5 apps; no Mococa LMB em js/).
// Os apps importam o Firestore DAQUI (e não direto do gstatic): tudo é reexportado igual, mas as gravações
// (setDoc, updateDoc, deleteDoc, addDoc, writeBatch) passam por uma fila no próprio aparelho (IndexedDB):
//  - gravação normal: entra na fila como "enviando" e sai quando o Firebase confirma;
//  - Firebase recusou por limite/falha (resource-exhausted, unavailable...): fica "retido" no aparelho, o app segue
//    como se tivesse gravado (as telas mostram o dado pela fila) e tenta de novo sozinho, em ordem;
//  - recusa de permissão/dado inválido: devolve o erro ao app, como sempre ("erro" só para reenvios que falharam).
// Enquanto houver itens retidos, toda gravação nova vai para a fila (mantém a ordem). Mídias (vídeos/fotos da aba
// Mídias) e o contador da live ficam fora da fila.
import * as F from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
export * from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const APP = (location.pathname.split("/").filter(Boolean)[0] || "local").replace(/\.html$/, "");
const SESS = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const RETENTA = ["resource-exhausted", "unavailable", "deadline-exceeded", "internal", "aborted", "unknown", "cancelled"];
const FORA = p => /^midias_|^patrocinio_exib\//.test(p) || /^ao_vivo\/uso_/.test(p);
let DB = null, iniciado = false, itens = [], enviandoFila = false, ui = null, falhas = 0, timer = null;
const ouvintes = new Set(), avisos = new Set();
const TAG = new WeakMap(), META = new WeakMap(), WH = new WeakMap();

/* ---------------- banco local (IndexedDB) ---------------- */
let idbP = null;
function idb() {
  if (!idbP) idbP = new Promise((ok, erro) => {
    try { const r = indexedDB.open("contingencia-" + APP, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("fila", { keyPath: "seq", autoIncrement: true });
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
    } catch (e) { erro(e); }
  });
  return idbP;
}
async function tx(modo, fn) {
  const d = await idb();
  return new Promise((ok, erro) => { const t = d.transaction("fila", modo), s = t.objectStore("fila"); let r; const q = fn(s);
    if (q) q.onsuccess = () => { r = q.result; }; t.oncomplete = () => ok(r); t.onerror = () => erro(t.error); t.onabort = () => erro(t.error); });
}
const idbPut = it => tx("readwrite", s => s.put(it));
const idbDel = seq => tx("readwrite", s => s.delete(seq));
const idbAll = () => tx("readonly", s => s.getAll());

/* ---------------- codificação (valores do Firestore ↔ dados guardáveis) ---------------- */
const plano = v => v && typeof v === "object" && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
function cod(v) {
  if (v === undefined) return { __un: 1 };
  if (v === null || typeof v !== "object") return v;
  if (TAG.has(v)) { const t = TAG.get(v); return { __fv: { k: t.k, n: t.n, els: t.els ? t.els.map(cod) : undefined } }; }
  if (F.Timestamp && v instanceof F.Timestamp) return { __ts: [v.seconds, v.nanoseconds] };
  if (v instanceof Date) return { __dt: v.getTime() };
  if (Array.isArray(v)) return v.map(cod);
  if (v._methodName) return { __fv: { k: { serverTimestamp: "ts", deleteField: "del" }[v._methodName] || "ts" } };
  if (!plano(v) && typeof v.toMillis === "function") return { __dt: v.toMillis() };
  const o = {}; for (const k in v) o[k] = cod(v[k]); return o;
}
function decReal(v) { // para reenviar ao Firebase
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(decReal);
  if (v.__un) return undefined;
  if (v.__fv) { const f = v.__fv; return f.k === "ts" ? F.serverTimestamp() : f.k === "del" ? F.deleteField() : f.k === "inc" ? F.increment(f.n)
    : f.k === "uni" ? F.arrayUnion(...f.els.map(decReal)) : F.arrayRemove(...f.els.map(decReal)); }
  if (v.__ts) return mkTs(v.__ts[0], v.__ts[1]);
  if (v.__dt != null) return new Date(v.__dt);
  const o = {}; for (const k in v) o[k] = decReal(v[k]); return o;
}
function mkTs(s, ns) { try { return new F.Timestamp(s, ns || 0); } catch (e) { return F.Timestamp && F.Timestamp.fromMillis ? F.Timestamp.fromMillis(s * 1000) : s * 1000; } }
const agoraTs = () => { try { return F.Timestamp.now(); } catch (e) { return Date.now(); } };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function decLocal(v, velho) { // para mostrar na tela enquanto está retido
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(x => decLocal(x));
  if (v.__fv) { const f = v.__fv, arr = Array.isArray(velho) ? velho : [];
    if (f.k === "ts") return agoraTs(); if (f.k === "del") return DEL; if (f.k === "inc") return (typeof velho === "number" ? velho : 0) + f.n;
    const els = f.els.map(x => decLocal(x));
    return f.k === "uni" ? arr.concat(els.filter(e => !arr.some(a => igual(a, e)))) : arr.filter(a => !els.some(e => igual(a, e))); }
  if (v.__ts) return mkTs(v.__ts[0], v.__ts[1]);
  if (v.__dt != null) return new Date(v.__dt);
  if (v.__un) return DEL;
  const o = {}; for (const k in v) { const x = decLocal(v[k], velho && typeof velho === "object" ? velho[k] : undefined); if (x !== DEL) o[k] = x; } return o;
}
const DEL = Symbol("del");
function clonar(v) { if (Array.isArray(v)) return v.map(clonar); if (plano(v)) { const o = {}; for (const k in v) o[k] = clonar(v[k]); return o; } return v; }

/* ---------------- FieldValues marcados (para poder guardar) ---------------- */
const marca = (fv, t) => { try { if (fv && typeof fv === "object") TAG.set(fv, t); } catch (e) {} return fv; };
export const serverTimestamp = () => marca(F.serverTimestamp(), { k: "ts" });
export const deleteField = () => marca(F.deleteField(), { k: "del" });
export const increment = n => marca(F.increment(n), { k: "inc", n });
export const arrayUnion = (...els) => marca(F.arrayUnion(...els), { k: "uni", els });
export const arrayRemove = (...els) => marca(F.arrayRemove(...els), { k: "rem", els });

/* ---------------- referências e consultas ---------------- */
export function initializeFirestore(app, o) { const d = F.initializeFirestore(app, o); DB = d; iniciar(); return d; }
export function getFirestore(...a) { const d = F.getFirestore(...a); if (!DB) { DB = d; iniciar(); } return d; }
export function collectionGroup(db, nome) { const q = F.collectionGroup(db, nome); try { META.set(q, { grupo: nome, ws: [] }); } catch (e) {} return q; }
export function where(f, op, v) { const w = F.where(f, op, v); try { WH.set(w, { f: String(f), op, v }); } catch (e) {} return w; }
export function query(base, ...cs) { const q = F.query(base, ...cs); const b = info(base); try { META.set(q, { ...b, ws: [...(b.ws || []), ...cs.map(c => WH.get(c)).filter(Boolean)] }); } catch (e) {} return q; }
function info(r) { if (META.has(r)) return META.get(r); if (r.type === "document" || (!r.type && !r.col && !r.grupo)) return { doc: r.path }; return { col: r.path, ws: [] }; }
const pai = p => p.split("/").slice(0, -1).join("/");
const refDe = p => F.doc(DB, ...p.split("/"));

/* ---------------- gravações ---------------- */
function op(t, ref, d, m) { return { t, p: ref.path, d: d === undefined ? undefined : cod(d), m: !!m }; }
export function setDoc(ref, d, o) { return gravar([op("set", ref, d, o && (o.merge || o.mergeFields))], () => F.setDoc(ref, d, o)); }
export function updateDoc(ref, d, ...mais) {
  if (typeof d === "string" || (d && d.constructor && d.constructor.name === "FieldPath")) { const o = {}; const a = [d, ...mais]; for (let i = 0; i < a.length; i += 2) o[String(a[i])] = a[i + 1]; d = o; }
  return gravar([op("update", ref, d)], () => F.updateDoc(ref, d));
}
export function deleteDoc(ref) { return gravar([op("delete", ref)], () => F.deleteDoc(ref)); }
export async function addDoc(col, d) { const r = F.doc(col); await setDoc(r, d); return r; }
export function writeBatch(db) {
  const ops = [], reais = [];
  const b = {
    set(r, d, o) { ops.push(op("set", r, d, o && o.merge)); reais.push(x => x.set(r, d, o)); return b; },
    update(r, d) { ops.push(op("update", r, d)); reais.push(x => x.update(r, d)); return b; },
    delete(r) { ops.push(op("delete", r)); reais.push(x => x.delete(r)); return b; },
    commit() { return gravar(ops, () => { const x = F.writeBatch(db || DB); reais.forEach(f => f(x)); return x.commit(); }); }
  };
  return b;
}
const simulado = () => { try { return localStorage.getItem("ct-simular") === "1"; } catch (e) { return false; } };
const retentavel = e => RETENTA.includes(String(e && e.code || "").replace(/^firestore\//, ""));
const retidos = () => itens.filter(i => i.estado === "retido");

async function gravar(ops, real) {
  contar(ops.length);
  if (!ops.length || ops.every(o => FORA(o.p))) return real();
  if (!iniciado) iniciar();
  const it = { em: Date.now(), sess: SESS, estado: "enviando", ops };
  if (retidos().length) { // modo contingência: mantém a ordem
    it.estado = "retido"; await guardar(it); mudou(); agendar(1500); return;
  }
  const pGuardar = guardar(it);
  try {
    if (simulado()) throw Object.assign(new Error("Simulação de limite estourado"), { code: "resource-exhausted" });
    const r = await real();
    pGuardar.then(() => remover(it)).catch(() => {});
    return r;
  } catch (e) {
    if (!retentavel(e)) { pGuardar.then(() => remover(it)).catch(() => {}); throw e; }
    await pGuardar.catch(() => {});
    it.estado = "retido"; it.erro = String(e.code || e.message); marcarCota(e);
    await atualizarItem(it); mudou(); agendar(5000);
  }
}
async function guardar(it) {
  itens.push(it); try { it.seq = await idbPut(it); } catch (e) { console.warn("contingência: sem IndexedDB", e); } return it;
}
async function remover(it) { itens = itens.filter(x => x !== it); if (it.seq != null) await idbDel(it.seq).catch(() => {}); mudouLeve(); }
async function atualizarItem(it) { if (it.seq != null) await idbPut(it).catch(() => {}); }
function marcarCota(e) { try { localStorage.setItem("ct-cota:" + APP, JSON.stringify({ em: Date.now(), code: e.code })); } catch (x) {} }

/* ---------------- reenvio ---------------- */
function agendar(ms) { clearTimeout(timer); timer = setTimeout(enviarAgora, ms); }
async function executar(ops) {
  if (simulado()) throw Object.assign(new Error("Simulação"), { code: "resource-exhausted" });
  const real = o => { const r = refDe(o.p), d = decReal(o.d); return o.t === "set" ? F.setDoc(r, d, o.m ? { merge: true } : undefined) : o.t === "update" ? F.updateDoc(r, d) : F.deleteDoc(r); };
  if (ops.length === 1) return comTempo(real(ops[0]));
  for (let i = 0; i < ops.length; i += 450) { const b = F.writeBatch(DB);
    ops.slice(i, i + 450).forEach(o => { const r = refDe(o.p), d = decReal(o.d); o.t === "set" ? b.set(r, d, o.m ? { merge: true } : {}) : o.t === "update" ? b.update(r, d) : b.delete(r); });
    await comTempo(b.commit()); }
}
// sem internet o Firebase não recusa: a gravação fica na fila dele. Esperamos até 25 s; depois deixamos com ele.
function comTempo(p) { return Promise.race([p, new Promise((_, er) => setTimeout(() => er(Object.assign(new Error("sem resposta"), { code: "sem-resposta", p })), 25000))]); }
export async function enviarAgora() {
  if (enviandoFila || !DB) return; enviandoFila = true; clearTimeout(timer); let parou = false;
  try {
    for (const it of retidos().sort((a, b) => (a.seq || 0) - (b.seq || 0))) {
      try { await executar(it.ops); await remover(it); falhas = 0; }
      catch (e) {
        if (e.code === "sem-resposta") { it.estado = "enviando"; await atualizarItem(it); e.p.then(() => remover(it), er => { it.estado = retentavel(er) ? "retido" : "erro"; it.erro = String(er.code || er.message); atualizarItem(it); mudou(); }); parou = true; break; }
        if (retentavel(e)) { it.tentativas = (it.tentativas || 0) + 1; it.erro = String(e.code); marcarCota(e); await atualizarItem(it); falhas++; parou = true; break; }
        it.estado = "erro"; it.erro = String(e.code || e.message); await atualizarItem(it);
      }
    }
  } finally { enviandoFila = false; mudou(); }
  if (parou && retidos().length) agendar(Math.min(300000, 30000 * Math.max(1, falhas)));
}

/* ---------------- leitura: a tela vê o que está retido ---------------- */
function caminhosDe(sn, cp) { return sn.docs.map(d => [(d.ref && d.ref.path) || (cp + "/" + d.id), d]); }
function aplicar(estado, o) {
  if (o.t === "delete") return null;
  if (o.t === "set" && !o.m) return decLocal(o.d);
  const base = clonar(estado || {});
  if (o.t === "set") return mesclar(base, o.d);
  for (const k in o.d) { const ps = k.split("."); let alvo = base; for (const p of ps.slice(0, -1)) { if (!plano(alvo[p])) alvo[p] = {}; alvo = alvo[p]; }
    const ult = ps[ps.length - 1], v = decLocal(o.d[k], alvo[ult]); if (v === DEL) delete alvo[ult]; else alvo[ult] = v; }
  return base;
}
function mesclar(base, enc) { for (const k in enc) { const e = enc[k];
  if (plano(e) && !e.__fv && !e.__ts && e.__dt == null && !e.__un) { if (!plano(base[k])) base[k] = {}; mesclar(base[k], e); }
  else { const v = decLocal(e, base[k]); if (v === DEL) delete base[k]; else base[k] = v; } } return base; }
function opsRetidas() { const r = []; retidos().sort((a, b) => (a.seq || 0) - (b.seq || 0)).forEach(it => it.ops.forEach(o => r.push(o))); return r; }
function snapDoc(path, data, orig) {
  const id = path.split("/").pop();
  return { id, ref: orig && orig.ref ? orig.ref : refDe(path), exists: () => data != null, data: () => data == null ? undefined : clonar(data),
    get: f => { let v = data; for (const p of String(f).split(".")) v = v == null ? undefined : v[p]; return v; }, metadata: { hasPendingWrites: true, fromCache: true } };
}
function passa(d, ws) { return (ws || []).every(w => { const v = String(w.f).split(".").reduce((a, p) => a == null ? a : a[p], d), x = w.v;
  const n = y => y && typeof y.toMillis === "function" ? y.toMillis() : y;
  switch (w.op) { case "==": return igual(v, x); case "!=": return !igual(v, x); case ">": return n(v) > n(x); case ">=": return n(v) >= n(x); case "<": return n(v) < n(x); case "<=": return n(v) <= n(x);
    case "in": return (x || []).some(y => igual(y, v)); case "not-in": return !(x || []).some(y => igual(y, v)); case "array-contains": return Array.isArray(v) && v.some(y => igual(y, x));
    case "array-contains-any": return Array.isArray(v) && v.some(y => (x || []).some(z => igual(y, z))); default: return true; } }); }
function transformar(ref, sn) {
  const ops = opsRetidas(); if (!ops.length || !sn) return sn;
  const inf = info(ref);
  if (inf.doc) { const meus = ops.filter(o => o.p === inf.doc); if (!meus.length) return sn;
    let d = sn.exists() ? sn.data() : null; meus.forEach(o => { d = aplicar(d, o); }); return snapDoc(inf.doc, d, sn); }
  const casa = p => inf.grupo ? pai(p).split("/").pop() === inf.grupo : pai(p) === inf.col;
  const meus = ops.filter(o => casa(o.p)); if (!meus.length) return sn;
  const mapa = new Map(caminhosDe(sn, inf.col).map(([p, d]) => [p, { orig: d, data: d.data() }]));
  const mexidos = new Set();
  meus.forEach(o => { const at = mapa.get(o.p); const nd = aplicar(at ? at.data : null, o); mapa.set(o.p, { orig: at && at.orig, data: nd }); mexidos.add(o.p); });
  const docs = [];
  mapa.forEach((v, p) => { if (!mexidos.has(p)) { docs.push(v.orig); return; } if (v.data != null && passa(v.data, inf.ws)) docs.push(snapDoc(p, v.data, v.orig)); });
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), docChanges: () => [], metadata: { hasPendingWrites: true, fromCache: true }, query: sn.query };
}
export function onSnapshot(ref, ...a) {
  let opts = null, next, err;
  if (a[0] && typeof a[0] === "object" && typeof a[0].next !== "function" && typeof a[1] === "function") opts = a.shift();
  if (a[0] && typeof a[0] === "object" && typeof a[0].next === "function") { next = a[0].next.bind(a[0]); err = a[0].error && a[0].error.bind(a[0]); }
  else { next = a[0]; err = a[1]; }
  const L = { ref, next, ultimo: null };
  const cb = sn => { L.ultimo = sn; try { next(transformar(ref, sn)); } catch (e) { console.error(e); } };
  const un = opts ? F.onSnapshot(ref, opts, cb, err) : F.onSnapshot(ref, cb, err);
  ouvintes.add(L);
  return () => { ouvintes.delete(L); un(); };
}
export async function getDoc(ref) { return transformar(ref, await F.getDoc(ref)); }
export async function getDocs(ref) { return transformar(ref, await F.getDocs(ref)); }
function reemitir() { ouvintes.forEach(L => { if (L.ultimo) try { L.next(transformar(L.ref, L.ultimo)); } catch (e) { console.error(e); } }); }

/* ---------------- início, estado e avisos ---------------- */
async function iniciar() {
  if (iniciado) return; iniciado = true;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
  let salvos = [];
  try { salvos = await idbAll(); } catch (e) { console.warn("contingência: IndexedDB indisponível", e); }
  const cota = cotaRecente();
  const antigos = salvos.filter(i => i.sess !== SESS);
  itens = itens.concat(antigos);
  const enviandoAnt = antigos.filter(i => i.estado === "enviando");
  if (enviandoAnt.length) {
    if (cota || antigos.some(i => i.estado === "retido")) { for (const i of enviandoAnt) { i.estado = "retido"; await atualizarItem(i); } }
    else if (F.waitForPendingWrites && DB) F.waitForPendingWrites(DB).then(() => enviandoAnt.forEach(i => remover(i))).catch(() => {});
  }
  window.addEventListener("online", () => { if (retidos().length) agendar(2000); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && retidos().length) agendar(1500); });
  setInterval(() => mudouLeve(), 10000);
  mudou();
  if (retidos().length) agendar(4000);
}
function cotaRecente() { try { const c = JSON.parse(localStorage.getItem("ct-cota:" + APP) || "null"); return c && Date.now() - c.em < 864e5 ? c : null; } catch (e) { return null; } }
function resumoInterno() {
  const agora = Date.now(), r = retidos().length, er = itens.filter(i => i.estado === "erro").length;
  const esp = itens.filter(i => i.estado === "enviando" && (i.sess !== SESS || agora - i.em > 15000)).length;
  return { app: APP, retidos: r, erros: er, esperando: esp, total: itens.length, online: navigator.onLine !== false, cota: cotaRecente(), enviando: enviandoFila };
}
export function resumo() { return resumoInterno(); }
export function lista() { return itens.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(i => ({ seq: i.seq, em: i.em, estado: i.estado, erro: i.erro, tentativas: i.tentativas || 0, ops: i.ops.map(o => ({ t: o.t, p: o.p })) })); }
export async function descartar(seq) { const it = itens.find(i => i.seq === seq); if (it) { await remover(it); mudou(); } }
export function aoMudar(fn) { avisos.add(fn); fn(resumoInterno()); return () => avisos.delete(fn); }
function mudou() { reemitir(); mudouLeve(); }
function mudouLeve() { const r = resumoInterno(); avisos.forEach(f => { try { f(r); } catch (e) {} }); if (ui) ui(r); }
// cópia da fila em arquivo (para levar a outro aparelho ou guardar)
export function exportarFila() { return { formato: "fila-contingencia", versao: 1, app: APP, criado: new Date().toISOString(), itens: itens.filter(i => i.estado !== "enviando" || i.sess !== SESS).map(i => ({ em: i.em, estado: i.estado, erro: i.erro || null, ops: i.ops })) }; }
export async function importarFila(arq) {
  if (!arq || arq.formato !== "fila-contingencia" || !Array.isArray(arq.itens)) throw new Error("Arquivo não é uma fila de contingência.");
  let n = 0; for (const x of arq.itens) { await guardar({ em: x.em || Date.now(), sess: "import", estado: "retido", ops: x.ops }); n++; }
  mudou(); agendar(1000); return n;
}
export const codificar = cod, decodificar = decReal;

/* gravações do dia (estimativa por aparelho; o limite grátis do Firebase é de 20 mil por dia, zerando à meia-noite do Pacífico) */
export const diaPacifico = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(t);
function contar(n) { try { const k = "ct-uso:" + APP + ":" + diaPacifico(); localStorage.setItem(k, String((+localStorage.getItem(k) || 0) + n)); } catch (e) {} }
export function gravacoesHoje() { try { return +localStorage.getItem("ct-uso:" + APP + ":" + diaPacifico()) || 0; } catch (e) { return 0; } }

/* ---------------- faixa de aviso (só nas telas do app: index.html chama mostrarAvisos) ---------------- */
export function mostrarAvisos(o = {}) {
  if (ui) return;
  const css = document.createElement("style");
  css.textContent = `.ct-faixa{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:9998;max-width:min(640px,calc(100vw - 20px));display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:9px 12px;border-radius:12px;font:600 13px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);color:#1d1400;background:#ffcf4a}
.ct-faixa.ct-off{background:#d9dde3;color:#1b2330}.ct-faixa.ct-err{background:#ff8a80;color:#2a0000}.ct-faixa span{flex:1 1 220px}
.ct-faixa button{font:700 12px system-ui,sans-serif;border:0;border-radius:8px;padding:6px 10px;background:rgba(0,0,0,.82);color:#fff;cursor:pointer}
.ct-modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;padding:10px}
.ct-caixa{background:#fff;color:#111;border-radius:14px;max-width:640px;width:100%;max-height:85vh;overflow:auto;padding:16px;font:14px/1.45 system-ui,sans-serif}
.ct-caixa h3{margin:0 0 6px}.ct-caixa table{width:100%;border-collapse:collapse;font-size:12px}.ct-caixa td,.ct-caixa th{border-bottom:1px solid #ddd;padding:5px 4px;text-align:left;vertical-align:top}
.ct-caixa .ct-bts{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.ct-caixa button{font:600 13px system-ui;border:1px solid #bbb;border-radius:8px;padding:7px 10px;background:#f3f3f3;cursor:pointer}
.ct-caixa button.ct-pri{background:#111;color:#fff;border-color:#111}.ct-caixa .ct-p{color:#555;font-size:12.5px;margin:4px 0 8px}`;
  document.head.append(css);
  const f = document.createElement("div"); f.className = "ct-faixa"; f.hidden = true; f.setAttribute("role", "status");
  const txt = document.createElement("span"), bEnv = document.createElement("button"), bVer = document.createElement("button");
  bEnv.textContent = "Enviar agora"; bVer.textContent = "Detalhes"; f.append(txt, bEnv, bVer);
  bEnv.onclick = () => { bEnv.textContent = "Enviando…"; enviarAgora().finally(() => { bEnv.textContent = "Enviar agora"; }); };
  bVer.onclick = () => detalhes(o);
  (document.body ? Promise.resolve() : new Promise(r => addEventListener("DOMContentLoaded", r))).then(() => document.body.append(f));
  ui = r => {
    let t = "", cls = "";
    if (r.retidos) t = `⚠️ O Firebase não aceitou gravar agora${r.cota && r.cota.code === "resource-exhausted" ? " (limite do dia)" : ""}. ${r.retidos} registro${r.retidos > 1 ? "s" : ""} guardado${r.retidos > 1 ? "s" : ""} neste aparelho, esperando para subir. Não limpe os dados do navegador.`;
    else if (r.esperando) { t = `📴 Sem conexão: ${r.esperando} registro${r.esperando > 1 ? "s" : ""} guardado${r.esperando > 1 ? "s" : ""} neste aparelho. Sobe sozinho quando a internet voltar.`; cls = "ct-off"; }
    else if (r.erros) { t = `❗ ${r.erros} registro${r.erros > 1 ? "s" : ""} não pôde ser enviado (veja o motivo).`; cls = "ct-err"; }
    f.hidden = !t; f.className = "ct-faixa " + cls; txt.textContent = t; bEnv.hidden = !r.retidos;
  };
  mudouLeve();
}
const descr = p => { const s = p.split("/"); const nomes = { treinos: "Lista do treino", presencas: "presença", jogos: "jogo", ao_vivo: "Ao vivo", config: "Configuração", editores: "Editores" };
  return s.map((x, i) => i % 2 === 0 ? (nomes[x] || x.replace(/_/g, " ")) : x).join(" › "); };
export function abrirDetalhes(o = {}) { detalhes(o); }
function detalhes(o) {
  const m = document.createElement("div"); m.className = "ct-modal"; const c = document.createElement("div"); c.className = "ct-caixa"; m.append(c);
  m.onclick = e => { if (e.target === m) m.remove(); };
  const desenhar = () => {
    const r = resumoInterno(), ls = lista(); c.textContent = "";
    const h = (t, p = {}, ...f) => { const e = document.createElement(t); Object.assign(e, p); e.append(...f); return e; };
    c.append(h("h3", { textContent: "Registros guardados neste aparelho" }),
      h("p", { className: "ct-p", textContent: "Plano de contenção: quando o Firebase não aceita uma gravação (limite do dia, falha ou falta de espaço), ela fica guardada aqui e sobe sozinha, na ordem, assim que der. Enquanto isso, só este aparelho vê esses registros." }));
    const bts = h("div", { className: "ct-bts" });
    const bE = h("button", { className: "ct-pri", textContent: "Enviar agora", onclick: async () => { bE.textContent = "Enviando…"; await enviarAgora(); desenhar(); } });
    const bB = h("button", { textContent: "💾 Baixar cópia destes registros", onclick: () => baixar(exportarFila(), `registros-guardados-${APP}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`) });
    const bF = h("button", { textContent: "Fechar", onclick: () => m.remove() });
    bts.append(bE, bB, bF); c.append(bts);
    if (!ls.length) { c.append(h("p", { textContent: "Nada pendente. Tudo já está no Firebase. ✅" })); return; }
    const tb = h("table"); tb.append(h("tr", {}, h("th", { textContent: "Quando" }), h("th", { textContent: "O quê" }), h("th", { textContent: "Situação" }), h("th")));
    ls.forEach(i => { const st = { enviando: "enviando", retido: "guardado, vai subir", erro: "não aceito: " + (i.erro || "") }[i.estado];
      const bd = i.estado === "erro" ? h("button", { textContent: "Descartar", onclick: async () => { if (bd.dataset.ok) { await descartar(i.seq); desenhar(); } else { bd.dataset.ok = 1; bd.textContent = "Confirmar descarte"; } } }) : "";
      tb.append(h("tr", {}, h("td", { textContent: new Date(i.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }),
        h("td", { textContent: i.ops.slice(0, 3).map(x => (x.t === "delete" ? "apagar " : "") + descr(x.p)).join("; ") + (i.ops.length > 3 ? ` (+${i.ops.length - 3})` : "") }),
        h("td", { textContent: st + (i.tentativas ? ` · ${i.tentativas} tentativa${i.tentativas > 1 ? "s" : ""}` : "") }), h("td", {}, bd))); });
    c.append(tb, h("p", { className: "ct-p", textContent: `Situação: ${r.online ? "com internet" : "sem internet"}${r.cota ? " · o Firebase recusou por " + (r.cota.code === "resource-exhausted" ? "limite/cota" : r.cota.code) + " às " + new Date(r.cota.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}.` }));
  };
  desenhar(); document.body.append(m);
}
export function baixar(obj, nome) {
  const b = obj instanceof Blob ? obj : new Blob([typeof obj === "string" ? obj : JSON.stringify(obj)], { type: "application/json" });
  const f = new File([b], nome, { type: b.type || "application/octet-stream" });
  if (navigator.canShare && navigator.canShare({ files: [f] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) return navigator.share({ files: [f], title: nome }).catch(() => baixarLink(b, nome));
  baixarLink(b, nome);
}
function baixarLink(b, nome) { const u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
try { window.__contingencia = { lista, resumo, enviarAgora }; } catch (e) {}
