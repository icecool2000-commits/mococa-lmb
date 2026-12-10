// seguranca.js – backup, restauração e monitor de espaço/limites (mesmo arquivo nos 5 apps; no Mococa LMB em js/).
// Uso no index.html:  montarSeguranca({ db, app, nome, cor, papel: () => "org"|"gestor"|"editor"|null, autor: () => email,
//   botaoEm: <footer>, colecoes: [{ col, rotulo, sub:[...], grupo, restaura: "org"|"editor" }], aoVivo: ["biribol"], toast })
// Formato do arquivo (o mesmo do robô diário do GitHub): { formato:"backup-apps-mococa", versao:1, app, criado, origem, docs:{ caminho: dados codificados } }
import * as CT from "./contingencia.js";
const { collection, collectionGroup, doc, getDocs, getDoc, setDoc, deleteDoc, writeBatch, query, where } = CT;

const GIB = 1073741824, LIMITE_GRAV = 20000;
const APPS = ["biribol", "basquete", "aem", "lmb", "mococa"];
const fmtMB = b => b >= 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
const fmtData = t => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dias = t => Math.floor((Date.now() - t) / 864e5);
const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function h(t, p, ...f) { const e = document.createElement(t); if (p) for (const k in p) { const v = p[k]; if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on")) e[k] = v; else if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v; else e.setAttribute(k, v === true ? "" : v); } f.flat().forEach(x => { if (x != null && x !== false) e.append(x); }); return e; }
const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === "object" ? Object.keys(v).sort().reduce((o, k) => (o[k] = ordenar(v[k]), o), {}) : v;
const assin = v => JSON.stringify(ordenar(v));
function disp() { try { let d = localStorage.getItem("ct-disp"); if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem("ct-disp", d); } return d; } catch (e) { return "x"; } }

/* --------------- leitura de tudo o que é do app --------------- */
export async function lerTudo(ctx, prog = () => {}, op = {}) {
  const { db } = ctx, docs = {}, grupos = {};
  const add = sn => sn.docs.forEach(d => { docs[(d.ref && d.ref.path) || ""] = d.data(); });
  for (const c of ctx.colecoes) {
    prog("Lendo " + c.rotulo + "…");
    if (c.so && !c.so.includes(ctx.papel())) continue;
    let sn; try { sn = await getDocs(collection(db, c.col)); } catch (e) { console.warn(c.col, e); continue; }
    add(sn);
    for (const s of c.sub || []) for (const d of sn.docs) { try { add(await getDocs(collection(db, c.col, d.id, s))); } catch (e) { console.warn(c.col, s, e); } }
    if (c.grupo) { try { if (!grupos[c.grupo]) grupos[c.grupo] = await getDocs(collectionGroup(db, c.grupo));
      grupos[c.grupo].docs.forEach(d => { const p = d.ref.path; if (p.startsWith(c.col + "/")) docs[p] = d.data(); }); } catch (e) { console.warn(c.grupo, e); } }
  }
  prog("Lendo Ao vivo, patrocínio e fotos…");
  const pre = ctx.aoVivo || [ctx.app], meu = id => pre.some(a => id === a || id.startsWith(a + "-") || id === "pat_" + a || id.startsWith("tj_" + a + "-") || id.startsWith("tj_" + a + "_"));
  let av = { docs: [] }; try { av = await getDocs(collection(db, "ao_vivo")); } catch (e) {}
  const fotos = [];
  for (const d of av.docs) {
    if (d.id.startsWith("foto_")) { fotos.push(d); continue; }
    if (!meu(d.id)) continue;
    docs["ao_vivo/" + d.id] = d.data();
    if (!d.id.startsWith("pat_") && !d.id.startsWith("tj_")) { try { add(await getDocs(collection(db, "ao_vivo", d.id, "historico"))); } catch (e) {} }
  }
  try { const m = await getDoc(doc(db, "midia_config", ctx.midiaApp || ctx.app)); if (m.exists()) docs["midia_config/" + (ctx.midiaApp || ctx.app)] = m.data(); } catch (e) {}
  // fotos dos atletas: só as de quem aparece nos dados deste app (ids e chaves do elenco "n-…")
  const marcas = new Set(); const varrer = v => { if (typeof v === "string") { if (v.length < 80) marcas.add(v); } else if (Array.isArray(v)) v.forEach(varrer); else if (v && typeof v === "object") for (const k in v) { if (k.length < 80) { marcas.add(k); marcas.add("n-" + k); } varrer(v[k]); } };
  Object.values(docs).forEach(varrer);
  fotos.forEach(d => { const aid = d.id.slice(5); if (op.todasFotos || marcas.has(aid)) docs["ao_vivo/" + d.id] = d.data(); });
  if (ctx.papel() === "org" || ctx.papel() === "gestor") { try { add(await getDocs(collection(db, "editores"))); } catch (e) {} }
  delete docs[""];
  const out = {}; for (const p of Object.keys(docs).sort()) out[p] = CT.codificar(docs[p]);
  return out;
}
export function rotuloDe(ctx, p) {
  const s = p.split("/");
  if (s[0] === "ao_vivo") return s[1].startsWith("foto_") ? "Fotos dos atletas" : s[1].startsWith("tj_") ? "Jogos do treino (Desempenho)" : s[1].startsWith("pat_") ? "Patrocinadores" : s.length > 2 ? "Ao vivo – histórico" : "Ao vivo";
  if (s[0] === "editores") return "Editores (acessos)";
  if (s[0] === "midia_config") return "Configuração das mídias";
  const c = ctx.colecoes.find(x => x.col === s[0]);
  return (c ? c.rotulo : s[0]) + (s.length > 2 ? " › " + (s[2] === "jogos" ? "jogos" : /presencas/.test(s[2]) ? "presenças" : s[2] === "confirmacoes" ? "confirmações" : s[2]) : "");
}
function nivelRestaura(ctx, p) {
  const s = p.split("/");
  if (s[0] === "editores") return "nunca";
  if (s[0] === "ao_vivo" || s[0] === "midia_config") return "editor";
  const c = ctx.colecoes.find(x => x.col === s[0]); return c && c.restaura || "org";
}
const pode = (ctx, p) => { const n = nivelRestaura(ctx, p), pp = ctx.papel(); return n === "nunca" ? false : n === "editor" ? pp === "org" || pp === "gestor" : pp === "org"; };
function resumoDocs(ctx, docs) { const r = {}; let bytes = 0; for (const p in docs) { const rot = rotuloDe(ctx, p), b = JSON.stringify(docs[p]).length; r[rot] = r[rot] || { n: 0, b: 0 }; r[rot].n++; r[rot].b += b; bytes += b; } return { grupos: r, bytes, n: Object.keys(docs).length }; }

export async function gerarBackup(ctx, prog) {
  const docs = await lerTudo(ctx, prog), rs = resumoDocs(ctx, docs);
  const arq = { formato: "backup-apps-mococa", versao: 1, app: ctx.app, nome: ctx.nome, criado: new Date().toISOString(), origem: "app", por: ctx.autor ? ctx.autor() : "", resumo: Object.fromEntries(Object.entries(rs.grupos).map(([k, v]) => [k, v.n])), docs };
  return { arq, rs };
}
async function registrar(ctx, rs, onde) {
  const d = { em: Date.now(), por: ctx.autor ? ctx.autor() : "", docs: rs.n, bytes: rs.bytes, origem: onde };
  try { localStorage.setItem("seg-ult:" + ctx.app, JSON.stringify(d)); } catch (e) {}
  try { await setDoc(doc(ctx.db, "ao_vivo", "backup_" + ctx.app), d); } catch (e) {}
  try { await setDoc(doc(ctx.db, "ao_vivo", "medida_" + ctx.app), { medida: true, app: ctx.app, em: Date.now(), dados: rs.bytes, docs: rs.n, grupos: Object.fromEntries(Object.entries(rs.grupos).map(([k, v]) => [k, v.b])) }); } catch (e) {}
}
const nomeArq = (ctx, ext) => `backup-${ctx.app}-${new Date().toISOString().slice(0, 16).replace("T", "-").replace(":", "h")}.${ext}`;

/* --------------- Excel legível --------------- */
let xlsP = null;
const libXLSX = () => xlsP || (xlsP = new Promise((ok, er) => { if (window.ExcelJS) return ok(window.ExcelJS); const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js"; s.onload = () => ok(window.ExcelJS); s.onerror = er; document.head.append(s); }));
function valorCelula(v) {
  if (v == null) return "";
  if (typeof v !== "object") return typeof v === "string" && v.startsWith("data:image") ? "(imagem)" : v;
  if (v.__ts) return new Date(v.__ts[0] * 1000); if (v.__dt != null) return new Date(v.__dt); if (v.__fv) return "";
  const s = JSON.stringify(v, (k, x) => typeof x === "string" && x.startsWith("data:image") ? "(imagem)" : x); return s.length > 32000 ? s.slice(0, 32000) + "…" : s;
}
export async function gerarExcel(ctx, arq) {
  const ExcelJS = await libXLSX(), wb = new ExcelJS.Workbook(); wb.creator = ctx.nome;
  const grupos = {};
  for (const p in arq.docs) { const r = rotuloDe(ctx, p); (grupos[r] = grupos[r] || []).push(p); }
  const res = wb.addWorksheet("Resumo"); res.columns = [{ header: "Conteúdo", key: "a", width: 40 }, { header: "Registros", key: "b", width: 12 }];
  res.addRow({ a: ctx.nome + " – backup de " + fmtData(Date.parse(arq.criado)) }); res.addRow({});
  const usados = new Set();
  for (const r of Object.keys(grupos).sort()) {
    res.addRow({ a: r, b: grupos[r].length });
    let nome = r.replace(/[\\/?*[\]:]/g, " ").replace(/›/g, "-").slice(0, 31); while (usados.has(nome)) nome = nome.slice(0, 28) + usados.size; usados.add(nome);
    const ws = wb.addWorksheet(nome);
    if (r === "Fotos dos atletas") { ws.columns = [{ header: "Foto (id)", key: "id", width: 40 }, { header: "Nome", key: "n", width: 30 }]; grupos[r].forEach(p => ws.addRow({ id: p.split("/")[1], n: (arq.docs[p] || {}).nome || "" })); continue; }
    const campos = []; grupos[r].forEach(p => Object.keys(arq.docs[p] || {}).forEach(k => { if (!campos.includes(k)) campos.push(k); }));
    ws.columns = [{ header: "Caminho", key: "__p", width: 34 }, ...campos.slice(0, 80).map(k => ({ header: k, key: "c_" + k, width: Math.min(40, Math.max(10, k.length + 2)) }))];
    grupos[r].forEach(p => { const d = arq.docs[p] || {}, row = { __p: p }; campos.slice(0, 80).forEach(k => { row["c_" + k] = valorCelula(d[k]); }); ws.addRow(row); });
    ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  res.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/* --------------- pasta no computador (Chrome/Edge) --------------- */
let kvP = null;
function kv() { return kvP || (kvP = new Promise((ok, er) => { const r = indexedDB.open("seguranca", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => er(r.error); })); }
async function kvGet(k) { const d = await kv(); return new Promise(ok => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); }
async function kvSet(k, v) { const d = await kv(); return new Promise(ok => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = ok; }); }
const temPasta = () => typeof window.showDirectoryPicker === "function";
async function salvarNaPasta(ctx, arq, perguntar) {
  const hd = await kvGet("pasta:" + ctx.app); if (!hd) return "sem-pasta";
  let st = await hd.queryPermission({ mode: "readwrite" });
  if (st !== "granted" && perguntar) st = await hd.requestPermission({ mode: "readwrite" });
  if (st !== "granted") return "sem-permissao";
  const fh = await hd.getFileHandle(nomeArq(ctx, "json"), { create: true }), w = await fh.createWritable();
  await w.write(JSON.stringify(arq)); await w.close();
  try { localStorage.setItem("seg-pasta-ult:" + ctx.app, String(Date.now())); } catch (e) {}
  return "ok";
}

/* --------------- restauração --------------- */
export async function prepararRestauracao(ctx, arq, prog) {
  if (!arq || arq.formato !== "backup-apps-mococa" || !arq.docs) throw new Error("Este arquivo não é um backup dos apps.");
  const atual = await lerTudo(ctx, prog, { todasFotos: true });
  const linhas = {}, falta = [], difere = [], igual = [], semPermissao = [];
  for (const p in arq.docs) {
    const rot = rotuloDe(ctx, p); linhas[rot] = linhas[rot] || { rot, backup: 0, falta: 0, difere: 0, igual: 0 }; linhas[rot].backup++;
    if (!pode(ctx, p)) { semPermissao.push(p); continue; }
    if (!(p in atual)) { falta.push(p); linhas[rot].falta++; } else if (assin(atual[p]) !== assin(arq.docs[p])) { difere.push(p); linhas[rot].difere++; } else { igual.push(p); linhas[rot].igual++; }
  }
  const torneios = Object.keys(arq.docs).filter(p => /^[a-z]+_(torneios|etapas)\/[^/]+$/.test(p) && pode(ctx, p)).map(p => ({ p, nome: (CT.decodificar(arq.docs[p]) || {}).nome || p.split("/")[1], jogos: Object.keys(arq.docs).filter(x => x.startsWith(p + "/")).length }));
  return { arq, atual, linhas: Object.values(linhas), falta, difere, igual, semPermissao, torneios };
}
export async function aplicarRestauracao(ctx, prep, modo, alvo, prog = () => {}) {
  let gravar = [], apagar = [];
  if (modo === "falta") gravar = prep.falta;
  else if (modo === "tudo") gravar = prep.falta.concat(prep.difere);
  else if (modo === "torneio") { gravar = Object.keys(prep.arq.docs).filter(p => (p === alvo || p.startsWith(alvo + "/")) && pode(ctx, p)); apagar = Object.keys(prep.atual).filter(p => p.startsWith(alvo + "/") && !(p in prep.arq.docs)); }
  let ok = 0, erro = 0;
  const lotes = []; const ops = gravar.map(p => ({ t: "set", p })).concat(apagar.map(p => ({ t: "del", p })));
  for (let i = 0; i < ops.length; i += 400) lotes.push(ops.slice(i, i + 400));
  for (const l of lotes) {
    prog(`Gravando ${ok + erro + l.length} de ${ops.length}…`);
    const b = writeBatch(ctx.db);
    l.forEach(o => { const r = doc(ctx.db, ...o.p.split("/")); if (o.t === "set") b.set(r, CT.decodificar(prep.arq.docs[o.p])); else b.delete(r); });
    try { await b.commit(); ok += l.length; } catch (e) {
      console.warn("lote recusado, tentando um a um", e);
      for (const o of l) { const r = doc(ctx.db, ...o.p.split("/")); try { o.t === "set" ? await setDoc(r, CT.decodificar(prep.arq.docs[o.p])) : await deleteDoc(r); ok++; } catch (er) { erro++; console.warn(o.p, er); } }
    }
  }
  return { ok, erro, total: ops.length };
}

/* --------------- monitor --------------- */
async function lerMonitor(ctx) {
  const db = ctx.db, r = { medidas: [], uso: 0, usoDisp: 0, backups: {}, robo: null };
  try { (await getDocs(query(collection(db, "ao_vivo"), where("medida", "==", true)))).docs.forEach(d => r.medidas.push(d.data())); } catch (e) {}
  try { (await getDocs(query(collection(db, "ao_vivo"), where("uso", "==", CT.diaPacifico())))).docs.forEach(d => { const x = d.data(); for (const k in x.d || {}) r.uso += x.d[k] || 0; }); } catch (e) {}
  try { const b = await getDoc(doc(db, "ao_vivo", "backup_" + ctx.app)); if (b.exists()) r.backups.app = b.data(); } catch (e) {}
  try { const b = await getDoc(doc(db, "ao_vivo", "backup_robo")); if (b.exists()) r.robo = b.data(); } catch (e) {}
  r.usoDisp = CT.gravacoesHoje();
  return r;
}
async function medirMidias(ctx) {
  const out = {};
  for (const a of APPS) { let b = 0, n = 0, v = 0; try { (await getDocs(collection(ctx.db, "midias_" + a))).docs.forEach(d => { const x = d.data(); b += (x.tamanho || 0) * 1.37 + JSON.stringify(x).length; n++; if (x.tipo === "video") v += (x.tamanho || 0) * 1.37; }); } catch (e) {} out[a] = { bytes: b, n, videos: v }; }
  return out;
}

/* --------------- painel --------------- */
export function montarSeguranca(ctx) {
  const st = { aba: "backup", ocupado: "", prep: null, monitor: null, midias: null, ultimoAviso: 0 };
  const css = h("style", { text: `.sg-modal{position:fixed;inset:0;z-index:9990;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:max(12px,env(safe-area-inset-top)) 10px 24px}
.sg-cx *{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:normal;text-transform:none}.sg-cx{background:#fff;color:#16181d;border-radius:16px;width:min(760px,100%);padding:16px 16px 20px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.sg-top{display:flex;align-items:center;gap:10px}.sg-top h2{margin:0;font-size:18px;flex:1}.sg-x{border:0;background:#eee;border-radius:50%;width:34px;height:34px;font-size:20px;line-height:34px;padding:0;color:#222;cursor:pointer;flex:none}.sg-top h2{color:#16181d;font-weight:800}
.sg-abas{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.sg-abas button{border:1px solid #ccd;border-radius:999px;padding:6px 12px;background:#f5f6f8;font:600 13px system-ui;cursor:pointer;color:#222}.sg-abas button[aria-pressed=true]{background:var(--sg,#123);color:#fff;border-color:var(--sg,#123)}
.sg-card{border:1px solid #e1e4ea;border-radius:12px;padding:12px;margin:10px 0;background:#fafbfc}.sg-card h3{margin:0 0 4px;font-size:15px}.sg-p{color:#4b5260;font-size:13px;margin:4px 0}
.sg-bts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.sg-bts button,.sg-bt{border:1px solid #c9ced8;border-radius:9px;padding:8px 12px;background:#fff;font:600 13px system-ui;cursor:pointer;color:#16181d}.sg-bts button.sg-pri{background:var(--sg,#123);color:#fff;border-color:var(--sg,#123)}
.sg-bts button:disabled{opacity:.5;cursor:default}.sg-tab{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px}.sg-tab th,.sg-tab td{border-bottom:1px solid #e4e6eb;padding:5px 4px;text-align:left;font-size:12.5px;line-height:1.35;color:#16181d;background:none}.sg-tab th{font-weight:700;color:#555}.sg-tab td.n,.sg-tab th.n{text-align:right}
.sg-barra{height:12px;border-radius:6px;background:#e7e9ee;overflow:hidden;margin:6px 0 2px}.sg-barra i{display:block;height:100%;background:#2e8b57}.sg-barra i.am{background:#e0a400}.sg-barra i.vm{background:#d64545}
.sg-ok{color:#1d7a45;font-weight:700}.sg-at{color:#a86b00;font-weight:700}.sg-mau{color:#c23b3b;font-weight:700}.sg-st{font-size:13px;margin-top:8px;color:#333;min-height:1em}.sg-r label{display:flex!important;gap:8px;align-items:flex-start;justify-content:flex-start;text-align:left;margin:8px 0;cursor:pointer;color:#16181d;font-size:14px}.sg-r input{width:auto!important;flex:none;margin:4px 0 0}.sg-r select{max-width:100%}
.sg-aviso{position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top,0px));z-index:9989;background:#fff3cd;color:#3d2c00;border:1px solid #e9c46a;border-radius:12px;padding:9px 12px;font:600 13px system-ui;display:flex;gap:8px;align-items:center;max-width:min(620px,calc(100vw - 20px));box-shadow:0 6px 20px rgba(0,0,0,.25)}
.sg-aviso button{border:0;border-radius:8px;padding:6px 10px;background:#222;color:#fff;font:700 12px system-ui;cursor:pointer}` });
  document.head.append(css);
  const bt = h("button", { type: "button", class: "linkish", id: "btn-seguranca", hidden: true, text: "🛡️ Backup e segurança", onclick: () => abrir() });
  if (ctx.botaoEm) { const ref = ctx.botaoEm.querySelector("#btn-editores"); ref ? ref.after(bt) : ctx.botaoEm.append(bt); }
  let modal = null;
  const papel = () => ctx.papel();
  const gestorOuOrg = () => papel() === "org" || papel() === "gestor";

  function abrir(aba) { if (aba) st.aba = aba; if (!modal) { modal = h("div", { class: "sg-modal", onclick: e => { if (e.target === modal) fechar(); } }); modal.style.setProperty("--sg", ctx.cor || "#123"); document.body.append(modal); } desenhar(); if (st.aba === "monitor" && !st.monitor) carregarMonitor(); }
  function fechar() { if (modal) modal.remove(); modal = null; }
  const status = t => { st.ocupado = t; const e = modal && modal.querySelector(".sg-st"); if (e) e.textContent = t; };

  function desenhar() {
    if (!modal) return;
    const cx = h("div", { class: "sg-cx" });
    cx.append(h("div", { class: "sg-top" }, h("h2", { text: "🛡️ Backup e segurança – " + ctx.nome }), h("button", { class: "sg-x", "aria-label": "Fechar", onclick: fechar, text: "×" })));
    const abas = [["backup", "💾 Backup"], ["restaurar", "♻️ Restaurar"], ["monitor", "📊 Espaço e limites"], ["pend", "📥 Pendências"]];
    cx.append(h("div", { class: "sg-abas" }, abas.map(([k, t]) => h("button", { "aria-pressed": String(st.aba === k), text: t, onclick: () => { st.aba = k; desenhar(); if (k === "monitor" && !st.monitor) carregarMonitor(); } }))));
    cx.append(({ backup: abaBackup, restaurar: abaRestaurar, monitor: abaMonitor, pend: abaPend })[st.aba]());
    cx.append(h("div", { class: "sg-st", text: st.ocupado }));
    modal.textContent = ""; modal.append(cx);
  }

  function abaBackup() {
    const f = document.createDocumentFragment();
    let ult = null; try { ult = JSON.parse(localStorage.getItem("seg-ult:" + ctx.app) || "null"); } catch (e) {}
    const ultTxt = ult ? `Último backup feito neste aparelho: ${fmtData(ult.em)} (${ult.docs} registros, ${fmtMB(ult.bytes)}).` : "Nenhum backup feito neste aparelho ainda.";
    f.append(h("div", { class: "sg-card" }, h("h3", { text: "Baixar backup" }),
      h("p", { class: "sg-p", text: "Um arquivo com tudo do app: torneios, jogos e súmulas, listas de treino, elenco, jogos do treino, Ao vivo, patrocinadores e as fotos dos atletas (para os cards e listas). Vídeos e fotos da aba Mídias ficam de fora." }),
      h("p", { class: "sg-p", text: ultTxt }),
      h("div", { class: "sg-bts" },
        h("button", { class: "sg-pri", text: "💾 Baixar backup (arquivo para restaurar)", onclick: () => fazer("json") }),
        h("button", { text: "📊 Baixar em Excel (para ler)", onclick: () => fazer("xlsx") })),
      h("p", { class: "sg-p", text: "Guarde o arquivo no Google Drive, no computador ou mande para você mesmo no WhatsApp. É ele que se usa em “Restaurar”." })));
    if (temPasta()) {
      const card = h("div", { class: "sg-card" }, h("h3", { text: "📁 Salvar sozinho numa pasta deste computador" }),
        h("p", { class: "sg-p", text: "Escolha uma pasta uma vez. Todo dia em que o app for aberto aqui (organizador ou gestor), ele grava um backup novo nessa pasta." }));
      const linha = h("p", { class: "sg-p", text: "…" }), bts = h("div", { class: "sg-bts" });
      card.append(linha, bts); f.append(card);
      kvGet("pasta:" + ctx.app).then(async hd => {
        const u = +localStorage.getItem("seg-pasta-ult:" + ctx.app) || 0;
        linha.textContent = hd ? `Pasta: “${hd.name}”. ${u ? "Último backup salvo nela: " + fmtData(u) + "." : "Ainda sem backup nela."}` : "Nenhuma pasta escolhida.";
        bts.append(h("button", { text: hd ? "Trocar pasta" : "Escolher pasta", onclick: async () => { try { const d = await window.showDirectoryPicker({ mode: "readwrite", id: "backup-" + ctx.app }); await kvSet("pasta:" + ctx.app, d); desenhar(); } catch (e) {} } }));
        if (hd) bts.append(h("button", { class: "sg-pri", text: "Salvar backup na pasta agora", onclick: () => fazer("pasta") }));
      });
    }
    f.append(h("div", { class: "sg-card" }, h("h3", { text: "🤖 Backup automático diário (GitHub)" }), h("p", { class: "sg-p", id: "sg-robo", text: "Verificando…" })));
    lerRobo();
    return f;
  }
  async function lerRobo() {
    let r = null; try { const b = await getDoc(doc(ctx.db, "ao_vivo", "backup_robo")); if (b.exists()) r = b.data(); } catch (e) {}
    const e = modal && modal.querySelector("#sg-robo"); if (!e) return;
    e.textContent = r ? `Última cópia automática: ${fmtData(r.em)} (${r.docs || "?"} registros de todos os apps). ${dias(r.em) > 2 ? "⚠️ Faz mais de 2 dias: confira o robô no GitHub." : "Funcionando ✅"}` : "Ainda não configurado: o robô copia todo o Firebase uma vez por dia para um repositório privado no GitHub.";
  }
  async function fazer(tipo) {
    if (st.trab) return; st.trab = true;
    try {
      status("Lendo os dados…");
      const { arq, rs } = await gerarBackup(ctx, status);
      if (tipo === "json") { CT.baixar(arq, nomeArq(ctx, "json")); await registrar(ctx, rs, "arquivo"); status(`✅ Backup pronto: ${rs.n} registros, ${fmtMB(rs.bytes)}.`); }
      else if (tipo === "xlsx") { status("Montando o Excel…"); CT.baixar(await gerarExcel(ctx, arq), nomeArq(ctx, "xlsx")); status(`✅ Excel pronto (${rs.n} registros).`); }
      else { const r = await salvarNaPasta(ctx, arq, true); if (r === "ok") { await registrar(ctx, rs, "pasta"); status("✅ Backup salvo na pasta."); } else status("Não deu para gravar na pasta (permissão negada)."); }
    } catch (e) { console.error(e); status("Não deu para fazer o backup: " + (e.message || e)); }
    finally { st.trab = false; if (tipo !== "xlsx") setTimeout(() => { if (modal && st.aba === "backup") { const s = st.ocupado; desenhar(); status(s); } }, 50); }
  }

  function abaRestaurar() {
    const f = document.createDocumentFragment();
    if (!gestorOuOrg()) { f.append(h("p", { text: "Só o organizador e os gestores restauram backups." })); return f; }
    const inp = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: () => { if (inp.files[0]) lerArquivo(inp.files[0]); } });
    f.append(h("div", { class: "sg-card" }, h("h3", { text: "Restaurar a partir de um arquivo" }),
      h("p", { class: "sg-p", text: "Escolha um backup (deste app ou do robô do GitHub). Antes de gravar, o app mostra o que falta, o que mudou e o que vai voltar. Nada é apagado sem você escolher." }),
      papel() === "gestor" ? h("p", { class: "sg-p", text: "Como gestor, você restaura torneios, Ao vivo, patrocinadores e fotos. Listas de treino e configurações só o organizador." }) : null,
      h("p", { class: "sg-p", text: "Também serve para subir os “registros guardados” baixados de outro aparelho (arquivo registros-guardados-….json)." }),
      h("div", { class: "sg-bts" }, h("button", { class: "sg-pri", text: "📂 Escolher arquivo", onclick: () => inp.click() }), inp)));
    const p = st.prep; if (!p) return f;
    const cr = Date.parse(p.arq.criado);
    const tb = h("table", { class: "sg-tab" }, h("tr", {}, h("th", { text: "Conteúdo" }), h("th", { class: "n", text: "No backup" }), h("th", { class: "n", text: "Faltam hoje" }), h("th", { class: "n", text: "Diferentes" }), h("th", { class: "n", text: "Iguais" })));
    p.linhas.sort((a, b) => a.rot.localeCompare(b.rot)).forEach(l => tb.append(h("tr", {}, h("td", { text: l.rot }), h("td", { class: "n", text: l.backup }), h("td", { class: "n", text: l.falta || "–" }), h("td", { class: "n", text: l.difere || "–" }), h("td", { class: "n", text: l.igual || "–" }))));
    const card = h("div", { class: "sg-card" }, h("h3", { text: `Backup de ${fmtData(cr)} (${dias(cr) ? dias(cr) + " dia" + (dias(cr) === 1 ? "" : "s") + " atrás" : "hoje"})${p.arq.origem === "robo" ? " · robô do GitHub" : ""}` }),
      p.arq.app !== ctx.app ? h("p", { class: "sg-mau", text: `Atenção: este backup é do app “${p.arq.nome || p.arq.app}”, não deste.` }) : null, tb,
      p.semPermissao.length ? h("p", { class: "sg-p", text: `${p.semPermissao.length} registro${p.semPermissao.length > 1 ? "s" : ""} não pode${p.semPermissao.length > 1 ? "m" : ""} ser restaurado${p.semPermissao.length > 1 ? "s" : ""} por você (ex.: editores, ou partes só do organizador).` }) : null);
    const r = h("div", { class: "sg-r" });
    const radio = (v, t, sub) => h("label", {}, h("input", { type: "radio", name: "sg-modo", value: v, checked: (st.modo || "falta") === v, onchange: () => { st.modo = v; desenhar(); } }), h("span", {}, h("b", { text: t }), h("br"), h("span", { class: "sg-p", text: sub })));
    r.append(radio("falta", `Devolver só o que falta (${p.falta.length})`, "Cria de volta o que sumiu. Não mexe em nada que existe hoje. É o mais seguro."));
    if (p.torneios.length) {
      r.append(radio("torneio", "Devolver um torneio/etapa inteiro", "Volta exatamente como estava no backup: o torneio e todos os jogos dele (jogos criados depois são apagados)."));
      if (st.modo === "torneio") r.append(h("select", { class: "sg-bt", onchange: e => { st.alvo = e.target.value; } }, h("option", { value: "", text: "Escolha…" }), p.torneios.map(t => h("option", { value: t.p, selected: st.alvo === t.p, text: `${t.nome} (${t.jogos} jogos/registros)` }))));
    }
    if (papel() === "org") r.append(radio("tudo", `Devolver tudo como estava no backup (${p.falta.length + p.difere.length})`, "Também volta o que foi alterado depois do backup (perde as mudanças feitas depois). Use só em emergência."));
    card.append(r);
    const modo = st.modo || "falta";
    const n = modo === "falta" ? p.falta.length : modo === "tudo" ? p.falta.length + p.difere.length : st.alvo ? Object.keys(p.arq.docs).filter(x => x === st.alvo || x.startsWith(st.alvo + "/")).length : 0;
    const go = h("button", { class: "sg-pri", disabled: !n, text: `Restaurar ${n} registro${n === 1 ? "" : "s"}`, onclick: async () => {
      if (!go.dataset.ok) { go.dataset.ok = 1; go.textContent = `Confirmar: gravar ${n} no Firebase`; return; }
      go.disabled = true; try { const res = await aplicarRestauracao(ctx, p, modo, st.alvo, status); st.prep = null; st.modo = null; desenhar(); status(`✅ Restaurado: ${res.ok} de ${res.total}${res.erro ? ` · ${res.erro} recusados (permissão)` : ""}.`); ctx.toast && ctx.toast("Backup restaurado."); }
      catch (e) { console.error(e); status("Erro ao restaurar: " + (e.message || e)); go.disabled = false; } } });
    card.append(h("p", { class: "sg-p", text: n > 3000 ? `⚠️ São ${n} gravações: o limite grátis do Firebase é de 20 mil por dia.` : "" }), h("div", { class: "sg-bts" }, go, h("button", { text: "Cancelar", onclick: () => { st.prep = null; desenhar(); } })));
    f.append(card); return f;
  }
  async function lerArquivo(file) {
    try {
      status("Abrindo o arquivo…"); const arq = JSON.parse(await file.text());
      if (arq.formato === "fila-contingencia") { const n = await CT.importarFila(arq); status(`✅ ${n} registros guardados entraram na fila deste aparelho e vão subir para o Firebase.`); return; }
      status("Comparando com o que está no Firebase agora…");
      st.prep = await prepararRestauracao(ctx, arq, status); st.modo = "falta"; st.alvo = ""; desenhar(); status("");
    } catch (e) { console.error(e); status("Não deu para ler: " + (e.message || e)); }
  }

  async function carregarMonitor(medir) {
    status(medir ? "Medindo (lê os dados deste app e as mídias de todos)…" : "Carregando…");
    try {
      if (medir) { const docs = await lerTudo(ctx, status); await registrar(ctx, resumoDocs(ctx, docs), "medida"); st.midias = await medirMidias(ctx); }
      st.monitor = await lerMonitor(ctx); status("");
    } catch (e) { console.error(e); status("Não deu para carregar: " + (e.message || e)); }
    if (modal && st.aba === "monitor") desenhar();
  }
  function barra(v, tot) { const p = Math.min(100, Math.round(v / tot * 100)); return h("div", { class: "sg-barra" }, h("i", { class: p >= 90 ? "vm" : p >= 70 ? "am" : "", style: `width:${Math.max(p, 1)}%` })); }
  function abaMonitor() {
    const f = document.createDocumentFragment(), m = st.monitor;
    if (!m) { f.append(h("p", { text: "Carregando…" })); return f; }
    const dados = m.medidas.reduce((a, x) => a + (x.dados || 0), 0), midias = st.midias ? Object.values(st.midias).reduce((a, x) => a + x.bytes, 0) : null;
    const total = (dados * 1.3) + (midias || 0), pc = Math.round(total / GIB * 100);
    const card1 = h("div", { class: "sg-card" }, h("h3", { text: "Espaço no Firebase (1 GB grátis para os 5 apps juntos)" }));
    if (midias == null) card1.append(h("p", { class: "sg-p", text: "Toque em “Medir agora” para somar as mídias (fotos e vídeos) de todos os apps." }));
    else { card1.append(barra(total, GIB), h("p", { class: pc >= 90 ? "sg-mau" : pc >= 70 ? "sg-at" : "sg-ok", text: `≈ ${fmtMB(total)} de 1 GB (${pc}%)` }));
      const tb = h("table", { class: "sg-tab" }, h("tr", {}, h("th", { text: "App" }), h("th", { class: "n", text: "Dados" }), h("th", { class: "n", text: "Mídias" }), h("th", { class: "n", text: "Vídeos" })));
      APPS.forEach(a => { const md = m.medidas.find(x => x.app === a), mi = st.midias[a] || {}; tb.append(h("tr", {}, h("td", { text: { biribol: "Biribol Mococa", basquete: "Basquete Mococa", aem: "Basquete AEM", lmb: "LMB", mococa: "Mococa na Liga" }[a] }), h("td", { class: "n", text: md ? fmtMB(md.dados * 1.3) + (dias(md.em) > 7 ? " *" : "") : "não medido" }), h("td", { class: "n", text: mi.bytes ? fmtMB(mi.bytes) : "–" }), h("td", { class: "n", text: mi.videos ? fmtMB(mi.videos) : "–" }))); });
      card1.append(tb, h("p", { class: "sg-p", text: "Estimativa (o Firebase não informa o número exato ao app). * = medida com mais de 7 dias. Os dados de outro app são medidos quando alguém abre este painel nele." })); }
    card1.append(h("div", { class: "sg-bts" }, h("button", { class: "sg-pri", text: "Medir agora", onclick: () => carregarMonitor(true) })));
    const usoPc = Math.round(m.uso / LIMITE_GRAV * 100);
    const card2 = h("div", { class: "sg-card" }, h("h3", { text: "Gravações hoje (limite grátis: 20 mil por dia, para os 5 apps)" }), barra(m.uso, LIMITE_GRAV),
      h("p", { class: usoPc >= 90 ? "sg-mau" : usoPc >= 70 ? "sg-at" : "sg-ok", text: `≈ ${m.uso.toLocaleString("pt-BR")} gravações registradas hoje (${usoPc}%) · neste aparelho: ${m.usoDisp.toLocaleString("pt-BR")}` }),
      h("p", { class: "sg-p", text: "Conta as gravações de quem está logado (organizador, gestores, editores). O dia do Firebase vira à meia-noite da Califórnia (5h em Brasília). Se o limite estourar, os registros ficam guardados nos aparelhos e sobem sozinhos depois." }));
    const cota = CT.resumo().cota; if (cota) card2.append(h("p", { class: "sg-at", text: `Neste aparelho o Firebase recusou gravações em ${fmtData(cota.em)} (${cota.code}).` }));
    const card3 = h("div", { class: "sg-card" }, h("h3", { text: "Se o espaço ou o limite apertar" }),
      h("p", { class: "sg-p", html: "<b>1. Libere espaço nas Mídias:</b> os vídeos são quase todo o peso. Baixe os antigos (botão Baixar na aba Mídias) e apague do app. Os dados de jogos e treinos ocupam pouquíssimo." }),
      h("p", { class: "sg-p", html: "<b>2. Plano Blaze do Firebase (pago por uso):</b> continua com a mesma faixa grátis e cobra só o que passar dela (1 GB a mais custa centavos de dólar por mês). Dá para pôr um alerta de gasto. Quem contrata é o dono do projeto, no console do Firebase." }),
      h("p", { class: "sg-p", html: "<b>3. Nada se perde no meio-tempo:</b> o que o Firebase recusar fica guardado no aparelho (aba Pendências) e o robô diário mantém a cópia de tudo no GitHub." }),
      h("div", { class: "sg-bts" }, h("a", { class: "sg-bt", href: "https://console.firebase.google.com/project/biribol-mococa/usage", target: "_blank", rel: "noopener", text: "Abrir uso no console do Firebase ↗" })));
    f.append(card1, card2, card3); return f;
  }
  function abaPend() {
    const f = document.createDocumentFragment(), r = CT.resumo();
    f.append(h("div", { class: "sg-card" }, h("h3", { text: "Registros guardados neste aparelho" }),
      h("p", { class: r.retidos || r.erros ? "sg-at" : "sg-ok", text: r.retidos ? `${r.retidos} esperando o Firebase aceitar.` : r.esperando ? `${r.esperando} esperando a internet voltar.` : r.erros ? `${r.erros} não aceitos.` : "Nada pendente. Tudo está no Firebase. ✅" }),
      h("p", { class: "sg-p", text: "Quando o Firebase recusa uma gravação (limite do dia, falta de espaço ou falha), ela fica guardada aqui e sobe sozinha, na ordem. Dá para baixar uma cópia e subir em outro aparelho (aba Restaurar)." }),
      h("div", { class: "sg-bts" }, h("button", { class: "sg-pri", text: "Ver registros / enviar agora", onclick: () => CT.abrirDetalhes() }))));
    return f;
  }

  /* avisos ao abrir o app (organizador/gestor) e relatório de gravações do dia */
  async function verificar() {
    if (!gestorOuOrg() || Date.now() - st.ultimoAviso < 6 * 3600e3) return; st.ultimoAviso = Date.now();
    try {
      const m = await lerMonitor(ctx); st.monitor = m;
      const ultApp = m.backups.app ? m.backups.app.em : 0, ultRobo = m.robo ? m.robo.em : 0;
      let msg = "";
      if (Math.max(ultApp, ultRobo) && dias(Math.max(ultApp, ultRobo)) >= 7) msg = `Faz ${dias(Math.max(ultApp, ultRobo))} dias sem backup de ${ctx.nome}.`;
      else if (!ultApp && !ultRobo) msg = `${ctx.nome} ainda não tem nenhum backup.`;
      else if (ultRobo && dias(ultRobo) > 2 && dias(ultApp || 0) > 2) msg = "O backup automático do GitHub não roda há mais de 2 dias.";
      const usoPc = m.uso / LIMITE_GRAV, dados = m.medidas.reduce((a, x) => a + (x.dados || 0), 0) * 1.3;
      if (usoPc >= 0.7) msg = `Gravações de hoje em ${Math.round(usoPc * 100)}% do limite grátis do Firebase.`;
      if (msg) aviso(msg + " ", "Abrir", () => abrir(msg.includes("Gravações") ? "monitor" : "backup"));
      if (!dados) return;
    } catch (e) { console.warn(e); }
    autoPasta();
  }
  async function autoPasta() {
    if (!temPasta()) return;
    try { const hd = await kvGet("pasta:" + ctx.app); if (!hd) return; const u = +localStorage.getItem("seg-pasta-ult:" + ctx.app) || 0; if (Date.now() - u < 20 * 3600e3) return;
      if ((await hd.queryPermission({ mode: "readwrite" })) !== "granted") { aviso("Backup diário na pasta do computador: falta liberar o acesso.", "Salvar agora", () => { abrir("backup"); fazer("pasta"); }); return; }
      const { arq, rs } = await gerarBackup(ctx, () => {}); if ((await salvarNaPasta(ctx, arq, false)) === "ok") { await registrar(ctx, rs, "pasta"); ctx.toast && ctx.toast("💾 Backup do dia salvo na pasta."); }
    } catch (e) { console.warn("backup na pasta", e); }
  }
  let avisoEl = null;
  function aviso(t, bt, fn) { if (avisoEl) avisoEl.remove(); avisoEl = h("div", { class: "sg-aviso", role: "status" }, h("span", { text: "🛡️ " + t }), h("button", { text: bt, onclick: () => { avisoEl.remove(); avisoEl = null; fn(); } }), h("button", { text: "×", "aria-label": "Fechar", onclick: () => { avisoEl.remove(); avisoEl = null; } })); document.body.append(avisoEl); }
  let ultUso = -1;
  setInterval(reportarUso, 5 * 60e3);
  async function reportarUso() {
    if (!papel()) return; const n = CT.gravacoesHoje(); if (n === ultUso || !n) return; ultUso = n;
    try { await setDoc(doc(ctx.db, "ao_vivo", "uso_" + CT.diaPacifico() + "_" + ctx.app), { uso: CT.diaPacifico(), app: ctx.app, d: { [disp()]: n } }, { merge: true }); } catch (e) {}
  }
  addEventListener("pagehide", () => { reportarUso(); });

  function atualizar() {
    bt.hidden = !gestorOuOrg();
    if (!gestorOuOrg()) fechar(); else setTimeout(verificar, 4000);
    if (papel()) setTimeout(reportarUso, 8000);
  }
  CT.mostrarAvisos();
  return { atualizar, abrir };
}
