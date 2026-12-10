// Patrocínio: patrocinadores da liga/app nos espaços da transmissão (placar, tarja dos cards, "oferecido por",
// abertura/fim de jogo), na faixa do app, nos PDFs e nas artes para as redes; cadastro e relatório de exibições.
// Mesmo arquivo nos apps (Basquete, Basquete AEM, Biribol, LMB e Mococa LMB em js/).
// Firestore:
//   ao_vivo/pat_{base} = { lista: [{ id, nome, logo (data URL WebP), site, texto, slots: {placar, tarja, oferecido, abertura, app, pdf, artes},
//                          peso (1 normal, 2 destaque, 3 master), ini, fim ("AAAA-MM-DD", opcionais), ativo }], rot (s por patrocinador no placar),
//                          yt: { key } (opcional: chave da YouTube Data API para contar espectadores), vistos: { [tr]: { pico, views } } (à mão) }
//     (cabe na regra de ao_vivo: lê todo mundo, grava organizador/editores)
//   patrocinio_exib/{doc} = contagem de cada overlay (placar.html) por transmissão: { base, app, uid, tr, titulo, nomeTx, ini, ult,
//                          cont: { [patId]: { [espaço]: { n, s, imp } } }, yt: { vid, pico, views, inicioVideo } }  (regra própria no firestore.rules)
// base = app sem "-treino"/"-txN" (basquete-treino → basquete): o treino e o torneio do mesmo app usam os mesmos patrocinadores.
import { getApps, getApp, initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, onSnapshot, setDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const SLOTS = [
  ["placar", "Placar da live", "logo girando embaixo do placar e na faixa da transmissão"],
  ["tarja", "Tarja dos cards", "na tarja de cada ponto/cesta do atleta"],
  ["oferecido", "“Oferecido por”", "no card do melhor do jogo e dos maiores pontuadores"],
  ["abertura", "Abertura e fim de jogo", "card “Oferecimento” na abertura e no fim, e no VS/placar final"],
  ["app", "Faixa no app", "faixa de patrocinadores no torneio e no Ao vivo"],
  ["pdf", "PDFs", "no cabeçalho das súmulas, tabelas e relatórios"],
  ["artes", "Artes para as redes", "nas artes de resultado, craque, classificação e chave"]
];
export const PESOS = [[1, "Normal"], [2, "Destaque (2x)"], [3, "Master (3x)"]];
const ROT_PADRAO = 10;

let db = null, BASE = null, D = { lista: [], rot: ROT_PADRAO }, unsub = null, carregou = false;
const ouvintes = new Set();
export const baseDe = app => String(app || "").replace(/-tx\d+$/, "").replace(/-treino$/, "");
async function banco() {
  if (db) return db;
  let cfg = null; try { cfg = (await import("./config.js")).firebaseConfig; } catch (e) { cfg = (await import("../config.js")).firebaseConfig; }
  db = getFirestore(getApps().length ? getApp() : initializeApp(cfg));
  return db;
}
// começa a ouvir os patrocinadores do app (pode chamar várias vezes: só a primeira vale)
export async function iniciar(app, dbExt) {
  const b = baseDe(app); if (!b || b === BASE) return; BASE = b;
  if (dbExt) db = dbExt; await banco();
  if (unsub) unsub();
  unsub = onSnapshot(doc(db, "ao_vivo", "pat_" + b), s => {
    D = { lista: [], rot: ROT_PADRAO, ...(s.exists() ? s.data() : {}) }; carregou = true;
    ouvintes.forEach(f => { try { f(D); } catch (e) { console.error(e); } });
  }, e => { console.error(e); carregou = true; });
}
export const base = () => BASE;
export const dados = () => D;
export const pronto = () => carregou;
export function aoMudar(fn) { ouvintes.add(fn); if (carregou) setTimeout(() => fn(D), 0); return () => ouvintes.delete(fn); }

const hojeStr = (ms = Date.now()) => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); };
export function ativos(slot, agora = Date.now()) {
  const h = hojeStr(agora);
  return (D.lista || []).filter(p => p && p.logo && p.ativo !== false && (!slot || (p.slots && p.slots[slot])) && (!p.ini || h >= p.ini) && (!p.fim || h <= p.fim));
}
// fila com o peso (2x/3x aparece mais), alternando para não repetir o mesmo em seguida
function fila(slot, agora) {
  const l = ativos(slot, agora), f = [], max = Math.max(1, ...l.map(p => +p.peso || 1));
  for (let r = 0; r < max; r++) l.forEach(p => { if ((+p.peso || 1) > r) f.push(p); });
  return f;
}
// patrocinador da vez no espaço (todas as telas mostram o mesmo no mesmo segundo: é pelo relógio)
export function daVez(slot, agora = Date.now(), seg) {
  const f = fila(slot, agora); if (!f.length) return null;
  const s = Math.max(4, +seg || +D.rot || ROT_PADRAO), k = Math.floor(agora / 1000 / s);
  return { p: f[k % f.length], k, s };
}
export const resumo = p => p ? { id: p.id, nome: p.nome || "", logo: p.logo, texto: p.texto || "", site: p.site || "" } : null;

/* ---------- logo: reduz para no máximo 480 px, WebP com transparência ---------- */
export async function reduzirLogo(file, max = 480) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    let d = c.toDataURL("image/webp", 0.9); if (!d.startsWith("data:image/webp")) d = c.toDataURL("image/png");
    return d;
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- espaços no app ---------- */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "style") e.style.cssText = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  kids.flat(9).forEach(c => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
}
export function instalarEstilo() {
  if (document.getElementById("pat-css")) return;
  const s = document.createElement("style"); s.id = "pat-css"; s.textContent = CSS; document.head.append(s);
}
const faixas = {};
// faixa "Patrocínio" no app (fica atualizada sozinha); some quando não há patrocinador para o espaço "app"
export function faixaApp(chave = "app") {
  instalarEstilo();
  if (faixas[chave]) return faixas[chave];
  const el = h("div", { class: "pat-faixa", hidden: true });
  const pintar = () => {
    const l = ativos("app"); el.textContent = ""; el.hidden = !l.length; if (!l.length) return;
    const f = fila("app");
    el.append(h("span", { class: "pat-rot", text: l.length > 1 ? "Patrocinadores" : "Patrocínio" }),
      h("div", { class: "pat-logos" }, l.sort((a, b) => (+b.peso || 1) - (+a.peso || 1)).map(p => {
        const img = h("img", { src: p.logo, alt: p.nome || "Patrocinador", title: p.nome || "", loading: "lazy" });
        const it = p.site ? h("a", { href: /^https?:/i.test(p.site) ? p.site : "https://" + p.site, target: "_blank", rel: "noopener", class: "pat-it" + ((+p.peso || 1) > 1 ? " pat-maior" : "") }, img)
          : h("span", { class: "pat-it" + ((+p.peso || 1) > 1 ? " pat-maior" : "") }, img);
        return it;
      })));
  };
  aoMudar(pintar); pintar();
  return (faixas[chave] = el);
}

/* ---------- PDFs: logos do espaço "pdf" (exportar.js converte para PNG) ---------- */
export function paraPDF() { return ativos("pdf").sort((a, b) => (+b.peso || 1) - (+a.peso || 1)).map(p => ({ nome: p.nome || "", logo: p.logo })); }
export function paraArtes() { return ativos("artes").sort((a, b) => (+b.peso || 1) - (+a.peso || 1)).map(p => ({ nome: p.nome || "", logo: p.logo })); }

/* ---------- overlay (placar.html): contagem de exibições e espectadores ---------- */
// itens visíveis a cada segundo: [{ slot, id, k }] (k = ocorrência: muda quando o logo entra de novo)
export function criarContador({ db: dbo, uid, app, base: b }) {
  const sess = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let tr = null, cont = {}, vistos = new Set(), titulo = "", nomeTx = "", ini = 0, yt = null, sujo = false, ultTick = 0;
  const id = () => (app + "_" + tr + "_" + sess).replace(/[^\w-]/g, "_");
  async function gravar() {
    if (!tr || !sujo || !uid()) return; sujo = false;
    try { await setDoc(doc(dbo, "patrocinio_exib", id()), { base: b, app, uid: uid(), tr, titulo, nomeTx, ini, ult: Date.now(), cont, yt: yt || null }); }
    catch (e) { console.error(e); sujo = true; }
  }
  setInterval(gravar, 30000);
  addEventListener("pagehide", gravar); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") gravar(); });
  return {
    // E = estado da transmissão (ao_vivo/{app}); itens = o que está na tela agora
    tick(E, itens) {
      const agora = Date.now(); if (agora - ultTick < 900) return; ultTick = agora;
      if (!E || !E.aoVivo || !E.inicio) { if (tr) { gravar(); tr = null; } return; }
      if (E.inicio !== tr) { if (tr) gravar(); tr = E.inicio; cont = {}; vistos = new Set(); ini = agora; yt = null; }
      titulo = E.titulo || ""; nomeTx = E.nomeTx || "";
      const vivo = yt && yt.vivo != null ? yt.vivo : 0;
      itens.forEach(x => {
        if (!x || !x.id) return;
        const c = cont[x.id] || (cont[x.id] = {}), s = c[x.slot] || (c[x.slot] = { n: 0, s: 0, imp: 0 });
        s.s++; const k = x.slot + ":" + x.id + ":" + x.k;
        if (!vistos.has(k)) { vistos.add(k); s.n++; s.imp += vivo; }
        sujo = true;
      });
    },
    espectadores(info) { if (!tr) return; yt = { ...(yt || {}), ...info, pico: Math.max((yt && yt.pico) || 0, info.vivo || 0) }; sujo = true; },
    gravar
  };
}
// YouTube Data API (chave opcional cadastrada no painel): espectadores simultâneos e visualizações da live
export async function lerYouTube(key, vid, canal) {
  if (!key) return null;
  const api = "https://www.googleapis.com/youtube/v3/";
  try {
    if (!vid && canal) {
      const r = await fetch(api + "search?part=id&type=video&eventType=live&channelId=" + encodeURIComponent(canal) + "&key=" + encodeURIComponent(key)).then(x => x.json());
      vid = r && r.items && r.items[0] && r.items[0].id && r.items[0].id.videoId || null;
    }
    if (!vid) return null;
    const r = await fetch(api + "videos?part=liveStreamingDetails,statistics&id=" + encodeURIComponent(vid) + "&key=" + encodeURIComponent(key)).then(x => x.json());
    const it = r && r.items && r.items[0]; if (!it) return { vid };
    const ld = it.liveStreamingDetails || {}, st = it.statistics || {};
    return { vid, vivo: ld.concurrentViewers != null ? +ld.concurrentViewers : null, views: st.viewCount != null ? +st.viewCount : null,
      inicioVideo: ld.actualStartTime ? Date.parse(ld.actualStartTime) : null };
  } catch (e) { console.error(e); return null; }
}
// início real do vídeo no YouTube (para os cortes dos melhores momentos), se algum overlay leu pela API
export async function inicioVideo(app, tr) {
  try { await banco(); const qs = await getDocs(query(collection(db, "patrocinio_exib"), where("tr", "==", tr)));
    const v = qs.docs.map(d => d.data()).filter(x => x.app === app && x.yt && x.yt.inicioVideo).map(x => x.yt.inicioVideo); return v.length ? Math.min(...v) : null; }
  catch (e) { return null; }
}

/* ---------- painel: cadastro dos patrocinadores + relatório de exibições ---------- */
const NOME_SLOT = Object.fromEntries(SLOTS.map(([k, n]) => [k, n]));
const fmtTempo = s => { s = Math.round(s || 0); if (s < 60) return s + " s"; const m = Math.floor(s / 60); if (m < 60) return m + " min " + String(s % 60).padStart(2, "0") + " s"; return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min"; };
const fmtN = n => Math.round(n || 0).toLocaleString("pt-BR");
const dataHora = ms => { if (!ms) return ""; const d = new Date(ms), p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };
const novoId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// ctx = { app, toast, podeEditar(), marca, abrirX: () => import("./exportar.js"), rerender? }
export function painel(ctx) {
  instalarEstilo(); iniciar(ctx.app, ctx.db);
  const toast = ctx.toast || (t => alert(t));
  const raiz = h("details", { class: "t-card pat-painel" });
  let edit = null, rel = null, carregando = false, periodo = "tudo", sel = "";
  raiz.addEventListener("toggle", () => { if (raiz.open && !rel && !carregando) carregarRel(); });
  async function salvar(novo, msg) {
    try { await banco(); await setDoc(doc(db, "ao_vivo", "pat_" + BASE), { ...novo, atualizado: Date.now() }); toast(msg || "Salvo."); }
    catch (e) { console.error(e); toast("Não deu para salvar. Entre como organizador ou editor."); }
  }
  const salvarLista = (lista, msg) => salvar({ ...D, lista }, msg);
  async function carregarRel() {
    carregando = true; pintar();
    try { await banco(); const qs = await getDocs(query(collection(db, "patrocinio_exib"), where("base", "==", BASE))); rel = qs.docs.map(d => ({ _id: d.id, ...d.data() })); }
    catch (e) { console.error(e); rel = []; toast("Não deu para ler o relatório (só organizador/editores)."); }
    carregando = false; pintar();
  }
  // soma por transmissão (tr = início) e por patrocinador
  function agregar() {
    const desde = periodo === "tudo" ? 0 : Date.now() - (+periodo) * 86400000;
    const regs = (rel || []).filter(x => (x.tr || 0) >= desde);
    const tx = {}, por = {};
    regs.forEach(x => {
      const t = tx[x.tr] || (tx[x.tr] = { tr: x.tr, titulo: x.titulo || "Transmissão", nomeTx: x.nomeTx || "", app: x.app, fim: 0, pico: 0, views: 0, n: 0, s: 0, imp: 0, pats: new Set() });
      t.fim = Math.max(t.fim, x.ult || 0); if (x.titulo) t.titulo = x.titulo;
      if (x.yt) { t.pico = Math.max(t.pico, x.yt.pico || 0); t.views = Math.max(t.views, x.yt.views || 0); }
      Object.entries(x.cont || {}).forEach(([pid, sl]) => {
        const P = por[pid] || (por[pid] = { pid, n: 0, s: 0, imp: 0, slots: {}, lives: new Set() });
        Object.entries(sl || {}).forEach(([k, v]) => { const S = P.slots[k] || (P.slots[k] = { n: 0, s: 0 }); S.n += v.n || 0; S.s += v.s || 0; P.n += v.n || 0; P.s += v.s || 0; P.imp += v.imp || 0; t.n += v.n || 0; t.s += v.s || 0; t.imp += v.imp || 0; });
        P.lives.add(x.tr); t.pats.add(pid);
      });
    });
    const man = D.vistos || {};
    Object.values(tx).forEach(t => { const m = man[t.tr]; if (m) { if (m.pico != null && m.pico !== "") t.pico = +m.pico; if (m.views != null && m.views !== "") t.views = +m.views; } });
    // pessoas que viram: visualizações das lives em que o patrocinador apareceu
    Object.values(por).forEach(P => { P.views = [...P.lives].reduce((s, k) => s + ((tx[k] && tx[k].views) || 0), 0); P.pico = Math.max(0, ...[...P.lives].map(k => (tx[k] && tx[k].pico) || 0)); });
    return { tx: Object.values(tx).sort((a, b) => b.tr - a.tr), por };
  }
  const nomeP = pid => { const p = (D.lista || []).find(x => x.id === pid); return p ? p.nome : "(patrocinador apagado)"; };

  function formPat(p) {
    const novo = !p.id, x = { slots: Object.fromEntries(SLOTS.map(([k]) => [k, true])), peso: 1, ativo: true, ...p };
    const f = h("form", { class: "t-form pat-form" });
    const prev = h("div", { class: "pat-prev" }, x.logo ? h("img", { src: x.logo, alt: "" }) : h("span", { class: "cap", text: "Sem logo" }));
    const arq = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async e => { const fl = e.target.files[0]; if (!fl) return; try { x.logo = await reduzirLogo(fl); prev.textContent = ""; prev.append(h("img", { src: x.logo, alt: "" })); } catch (er) { toast("Não deu para ler a imagem."); } } });
    f.append(h("h3", { text: novo ? "Novo patrocinador" : "Editar patrocinador" }),
      h("div", { class: "pat-logo-ed" }, prev, h("div", null, h("button", { type: "button", class: "ghost t-mini", onclick: () => arq.click() }, x.logo ? "Trocar logo" : "+ Logo"), arq,
        h("p", { class: "cap", text: "PNG com fundo transparente fica melhor (o app reduz para 480 px)." }))),
      h("label", { class: "t-lbl" }, "Nome", h("input", { name: "nome", required: true, maxlength: 60, value: x.nome || "", placeholder: "Ex.: Supermercado Mococa" })),
      h("label", { class: "t-lbl" }, "Frase (opcional)", h("input", { name: "texto", maxlength: 70, value: x.texto || "", placeholder: "Ex.: O melhor preço da cidade" })),
      h("label", { class: "t-lbl" }, "Site ou Instagram (opcional)", h("input", { name: "site", maxlength: 120, value: x.site || "", placeholder: "Ex.: instagram.com/loja" })),
      h("div", { class: "t-lbl" }, "Onde aparece", h("div", { class: "pat-slots" }, SLOTS.map(([k, n, d]) => h("label", { class: "pat-ck", title: d },
        h("input", { type: "checkbox", name: "s_" + k, checked: !!(x.slots && x.slots[k]) }), h("span", null, h("b", { text: n }), h("small", { text: d })))))),
      h("div", { class: "t-linha pat-linha" },
        h("label", { class: "t-lbl" }, "Cota", h("select", { name: "peso" }, PESOS.map(([v, n]) => h("option", { value: v, selected: +x.peso === v }, n)))),
        h("label", { class: "t-lbl" }, "De (opcional)", h("input", { type: "date", name: "ini", value: x.ini || "" })),
        h("label", { class: "t-lbl" }, "Até (opcional)", h("input", { type: "date", name: "fim", value: x.fim || "" }))),
      h("label", { class: "pat-ck" }, h("input", { type: "checkbox", name: "ativo", checked: x.ativo !== false }), h("span", null, h("b", { text: "Ativo" }), h("small", { text: "desmarque para pausar sem apagar" }))),
      h("div", { class: "t-linha" },
        h("button", { type: "submit" }, "Salvar"),
        h("button", { type: "button", class: "ghost", onclick: () => { edit = null; pintar(); } }, "Cancelar"),
        !novo && h("button", { type: "button", class: "ghost t-perigo", onclick: () => { if (!pending(p.id)) return; salvarLista((D.lista || []).filter(y => y.id !== p.id), "Patrocinador apagado."); edit = null; pintar(); } }, "Apagar")));
    const confirmados = new Set();
    function pending(id) { if (confirmados.has(id)) return true; confirmados.add(id); toast("Toque em Apagar de novo para confirmar (o relatório antigo continua)."); return false; }
    f.addEventListener("submit", e => {
      e.preventDefault(); const fd = new FormData(f);
      if (!x.logo) { toast("Escolha o logo do patrocinador."); return; }
      const item = { id: x.id || novoId(), nome: String(fd.get("nome") || "").trim(), texto: String(fd.get("texto") || "").trim(), site: String(fd.get("site") || "").trim(), logo: x.logo,
        slots: Object.fromEntries(SLOTS.map(([k]) => [k, !!fd.get("s_" + k)])), peso: +fd.get("peso") || 1, ini: fd.get("ini") || "", fim: fd.get("fim") || "", ativo: !!fd.get("ativo"), criado: x.criado || Date.now() };
      const lista = [...(D.lista || [])], i = lista.findIndex(y => y.id === item.id); if (i >= 0) lista[i] = item; else lista.push(item);
      const tam = JSON.stringify({ ...D, lista }).length; if (tam > 900000) { toast("Logos grandes demais para guardar todos. Use imagens menores."); return; }
      salvarLista(lista, novo ? "Patrocinador cadastrado." : "Patrocinador salvo."); edit = null; pintar();
    });
    return f;
  }

  function telaRelatorio() {
    const box = h("div", { class: "pat-rel" });
    box.append(h("div", { class: "t-linha pat-relcab" }, h("h4", { text: "Relatório de exibições" }),
      h("div", { class: "chips" }, [["tudo", "Tudo"], ["30", "30 dias"], ["7", "7 dias"], ["1", "Hoje"]].map(([v, n]) => h("button", { type: "button", "aria-pressed": String(periodo === v), onclick: () => { periodo = v; pintar(); } }, n))),
      h("button", { type: "button", class: "ghost t-mini", onclick: carregarRel }, carregando ? "Lendo…" : "↻ Atualizar")));
    if (!rel) { box.append(h("p", { class: "cap", text: carregando ? "Lendo as exibições…" : "Toque em Atualizar." })); return box; }
    const { tx, por } = agregar(), pats = Object.values(por).sort((a, b) => b.n - a.n);
    if (!tx.length) { box.append(h("p", { class: "cap", text: "Ainda não há exibições registradas no período. Elas são contadas pelo placar da live (placar.html) aberto no PRISM/OBS durante a transmissão." })); return box; }
    const tot = { lives: tx.length, n: pats.reduce((s, p) => s + p.n, 0), s: pats.reduce((s, p) => s + p.s, 0), views: tx.reduce((s, t) => s + (t.views || 0), 0), pico: Math.max(0, ...tx.map(t => t.pico || 0)) };
    box.append(h("div", { class: "pat-quadros" }, [["Lives", fmtN(tot.lives)], ["Exibições", fmtN(tot.n)], ["Tempo na tela", fmtTempo(tot.s)], ["Visualizações das lives", tot.views ? fmtN(tot.views) : "–"], ["Pico de espectadores", tot.pico ? fmtN(tot.pico) : "–"]]
      .map(([r, v]) => h("div", null, h("b", { text: v }), h("small", { text: r })))));
    // por patrocinador
    const tb = h("table", { class: "pat-tab" }, h("thead", null, h("tr", null, ["Patrocinador", "Exibições", "Tempo", ...SLOTS.slice(0, 4).map(s => s[1]), "Lives", "Visualizações*", "Impressões**"].map(t => h("th", { text: t })))),
      h("tbody", null, pats.map(P => h("tr", { class: sel === P.pid ? "pat-sel" : null, onclick: () => { sel = sel === P.pid ? "" : P.pid; pintar(); } },
        h("td", null, nomeP(P.pid)), h("td", { text: fmtN(P.n) }), h("td", { text: fmtTempo(P.s) }),
        SLOTS.slice(0, 4).map(([k]) => h("td", { text: P.slots[k] ? fmtN(P.slots[k].n) : "–" })),
        h("td", { text: fmtN(P.lives.size) }), h("td", { text: P.views ? fmtN(P.views) : "–" }), h("td", { text: P.imp ? fmtN(P.imp) : "–" })))));
    box.append(h("div", { class: "pat-tabbox" }, tb),
      h("p", { class: "cap", text: "* Visualizações do YouTube das lives em que o logo apareceu. ** Soma dos espectadores ao vivo no momento de cada exibição (precisa da chave do YouTube ou do número à mão). Toque num patrocinador para ver as lives dele." }));
    // por live (com campo para pôr os números à mão, tirados do YouTube Studio)
    const ed = ctx.podeEditar();
    box.append(h("h4", { text: sel ? "Lives com " + nomeP(sel) : "Lives" }));
    const lista = h("div", { class: "pat-lives" });
    tx.filter(t => !sel || t.pats.has(sel)).forEach(t => {
      const P = sel ? por[sel] : null, minhas = sel ? (rel || []).filter(x => x.tr === t.tr).reduce((s, x) => { Object.values((x.cont || {})[sel] || {}).forEach(v => { s.n += v.n || 0; s.s += v.s || 0; }); return s; }, { n: 0, s: 0 }) : null;
      const linha = h("div", { class: "pat-live" },
        h("div", null, h("b", { text: t.titulo + (t.nomeTx ? " · " + t.nomeTx : "") }), h("small", { text: dataHora(t.tr) + (t.fim ? " – " + dataHora(t.fim).slice(-5) : "") })),
        h("div", { class: "pat-live-n" }, minhas ? fmtN(minhas.n) + " exibições · " + fmtTempo(minhas.s) : fmtN(t.n) + " exibições · " + t.pats.size + " patrocinador(es)"),
        ed ? h("div", { class: "pat-live-v" },
          h("label", null, "Visualizações", h("input", { type: "number", min: 0, value: t.views || "", onchange: e => salvar({ ...D, vistos: { ...(D.vistos || {}), [t.tr]: { ...((D.vistos || {})[t.tr] || {}), views: e.target.value === "" ? null : +e.target.value } } }, "Visualizações salvas.") })),
          h("label", null, "Pico ao vivo", h("input", { type: "number", min: 0, value: t.pico || "", onchange: e => salvar({ ...D, vistos: { ...(D.vistos || {}), [t.tr]: { ...((D.vistos || {})[t.tr] || {}), pico: e.target.value === "" ? null : +e.target.value } } }, "Pico salvo.") })))
          : h("div", { class: "pat-live-n" }, (t.views ? fmtN(t.views) + " visualizações" : "") + (t.pico ? " · pico " + fmtN(t.pico) : "")));
      lista.append(linha);
      void P;
    });
    box.append(lista);
    box.append(h("div", { class: "t-linha" },
      h("button", { type: "button", class: "ghost t-mini", onclick: () => exportar("pdf") }, "📄 PDF"),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => exportar("xlsx") }, "📊 Excel")));
    return box;
  }
  async function exportar(tipo) {
    const { tx, por } = agregar(), pats = Object.values(por).sort((a, b) => b.n - a.n), alvo = sel ? pats.filter(p => p.pid === sel) : pats;
    const marca = ctx.marca || { titulo: "Patrocínio", logo: "logo.png", escura: "#1f1f23", cor: "#555", destaque: "#999" };
    const per = { tudo: "todo o período", 30: "últimos 30 dias", 7: "últimos 7 dias", 1: "hoje" }[periodo];
    const spec = { titulo: sel ? "Relatório do patrocinador: " + nomeP(sel) : "Relatório de patrocínio", sub: (marca.titulo || "") + " · " + per,
      arquivo: "relatorio-patrocinio" + (sel ? "-" + nomeP(sel) : ""), blocos: [
        { t: "quadros", titulo: "Resumo", itens: [["Exibições", fmtN(alvo.reduce((s, p) => s + p.n, 0))], ["Tempo na tela", fmtTempo(alvo.reduce((s, p) => s + p.s, 0))],
          ["Lives", fmtN(sel ? (por[sel] ? por[sel].lives.size : 0) : tx.length)], ["Visualizações das lives", fmtN(alvo.reduce((s, p) => Math.max(s, p.views || 0), 0))], ["Impressões estimadas", fmtN(alvo.reduce((s, p) => s + p.imp, 0))]] },
        { t: "tabela", titulo: "Exibições por patrocinador", cab: ["Patrocinador", "Exibições", "Tempo na tela", ...SLOTS.slice(0, 4).map(s => s[1]), "Lives", "Visualizações", "Impressões"],
          linhas: alvo.map(P => [nomeP(P.pid), P.n, fmtTempo(P.s), ...SLOTS.slice(0, 4).map(([k]) => P.slots[k] ? P.slots[k].n : 0), P.lives.size, P.views || 0, Math.round(P.imp || 0)]) },
        { t: "tabela", titulo: "Lives", cab: ["Data", "Live", "Exibições", "Tempo", "Visualizações", "Pico ao vivo"],
          linhas: tx.filter(t => !sel || t.pats.has(sel)).map(t => [dataHora(t.tr), t.titulo + (t.nomeTx ? " · " + t.nomeTx : ""), t.n, fmtTempo(t.s), t.views || "–", t.pico || "–"]), esq: [0, 1] },
        { t: "lista", titulo: "Como os números são contados", itens: [
          "Exibição = cada vez que o logo entra na tela da live (placar, tarja do card, “oferecido por”, abertura/fim).",
          "Tempo na tela = segundos em que o logo ficou visível no overlay da transmissão.",
          "Visualizações = visualizações do vídeo da live no YouTube (lidas pela API do YouTube ou digitadas a partir do YouTube Studio).",
          "Impressões estimadas = soma dos espectadores ao vivo no momento de cada exibição."] }] };
    try { const X = await (ctx.abrirX ? ctx.abrirX() : import("./exportar.js")); await (tipo === "pdf" ? X.estatPDF : X.estatXLSX)(spec, marca); toast("Relatório pronto."); }
    catch (e) { console.error(e); toast("Não deu para gerar o relatório."); }
  }

  function pintar() {
    const aberto = raiz.open; raiz.textContent = ""; raiz.open = aberto;
    const l = D.lista || [], at = ativos(null);
    raiz.append(h("summary", null, "💰 Patrocinadores na live e no app" + (l.length ? " · " + at.length + " ativo" + (at.length === 1 ? "" : "s") : "")));
    const ed = ctx.podeEditar();
    raiz.append(h("p", { class: "cap", text: "Os logos aparecem sozinhos no placar da live, na tarja dos cards, em “oferecido por” no card do melhor do jogo, na abertura e no fim de jogo, na faixa do app, nos PDFs e nas artes para as redes. Cada patrocinador escolhe onde aparece." }));
    if (edit) { raiz.append(formPat(edit)); return; }
    const grade = h("div", { class: "pat-grade" }, l.map(p => {
      const vivo = at.includes(p);
      return h("div", { class: "pat-card" + (vivo ? "" : " pat-off") },
        h("div", { class: "pat-logo" }, p.logo ? h("img", { src: p.logo, alt: "" }) : null),
        h("b", { text: p.nome || "—" }),
        h("small", { text: [(PESOS.find(x => x[0] === (+p.peso || 1)) || [])[1], vivo ? "no ar" : p.ativo === false ? "pausado" : "fora do período"].filter(Boolean).join(" · ") }),
        h("small", { class: "pat-onde", text: SLOTS.filter(([k]) => p.slots && p.slots[k]).map(s => s[1]).join(" · ") || "em nenhum espaço" }),
        ed && h("button", { type: "button", class: "ghost t-mini", onclick: () => { edit = p; pintar(); } }, "Editar"));
    }));
    if (l.length) raiz.append(grade); else raiz.append(h("p", { class: "cap", text: "Nenhum patrocinador cadastrado." }));
    if (ed) {
      raiz.append(h("div", { class: "t-linha" }, h("button", { type: "button", onclick: () => { edit = {}; pintar(); } }, "+ Patrocinador")));
      const cfg = h("details", { class: "pat-cfg" }, h("summary", null, "Ajustes (tempo no placar e espectadores do YouTube)"),
        h("label", { class: "t-lbl" }, "Tempo de cada logo no placar (segundos)", h("input", { type: "number", min: 4, max: 120, value: D.rot || ROT_PADRAO, onchange: e => salvar({ ...D, rot: Math.max(4, Math.min(120, +e.target.value || ROT_PADRAO)) }, "Tempo salvo.") })),
        h("label", { class: "t-lbl" }, "Chave da API do YouTube (opcional)", h("input", { value: (D.yt && D.yt.key) || "", placeholder: "AIza…", autocomplete: "off", onchange: e => salvar({ ...D, yt: { ...(D.yt || {}), key: e.target.value.trim() } }, "Chave salva.") })),
        h("p", { class: "cap", text: "Com a chave, o placar da live lê a cada 2 minutos quantas pessoas estão assistindo e as visualizações do vídeo, e o relatório mostra quantas pessoas viram cada patrocinador. Crie a chave no Google Cloud (YouTube Data API v3) e restrinja ao site do app. Sem a chave, digite os números do YouTube Studio no relatório, em cada live." }));
      raiz.append(cfg);
      raiz.append(telaRelatorio());
    }
  }
  aoMudar(() => { if (!edit) pintar(); });
  pintar();
  return raiz;
}

const CSS = `
.pat-faixa{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:12px;background:var(--card,rgba(127,127,127,.08));border:1px solid rgba(127,127,127,.18)}
.pat-faixa[hidden]{display:none}
.pat-rot{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;opacity:.65}
.pat-logos{display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1}
.pat-it{display:flex;align-items:center;justify-content:center;height:40px;min-width:60px;padding:4px 10px;border-radius:8px;background:#fff;box-sizing:border-box}
.pat-it img{max-height:32px;max-width:120px;object-fit:contain;display:block}
.pat-it.pat-maior{height:48px}.pat-it.pat-maior img{max-height:40px;max-width:150px}
.pat-painel .pat-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:10px 0}
.pat-card{display:flex;flex-direction:column;gap:4px;padding:10px;border-radius:12px;border:1px solid rgba(127,127,127,.25);min-width:0}
.pat-card.pat-off{opacity:.55}
.pat-card small{opacity:.75;font-size:12px}.pat-card .pat-onde{font-size:11px;opacity:.6}
.pat-logo{height:64px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:8px;padding:6px}
.pat-logo img{max-height:52px;max-width:100%;object-fit:contain}
.pat-form .pat-logo-ed{display:flex;gap:12px;align-items:center}
.pat-prev{width:120px;height:80px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:10px;border:1px dashed rgba(127,127,127,.4);flex:none}
.pat-prev img{max-width:108px;max-height:68px;object-fit:contain}
.pat-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;margin-top:6px}
.pat-ck{display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border-radius:8px;border:1px solid rgba(127,127,127,.2);font-weight:400}
.pat-ck input{margin-top:3px;width:auto}.pat-ck span{display:flex;flex-direction:column;gap:1px}.pat-ck small{font-size:11px;opacity:.7}
.pat-linha{flex-wrap:wrap}.pat-linha .t-lbl{flex:1;min-width:120px}
.pat-cfg{margin:10px 0;padding:8px 10px;border-radius:10px;border:1px solid rgba(127,127,127,.2)}
.pat-cfg summary{cursor:pointer;font-weight:700}
.pat-rel{margin-top:14px;display:flex;flex-direction:column;gap:10px}
.pat-relcab{flex-wrap:wrap;align-items:center}.pat-relcab h4{margin:0;flex:1}
.pat-quadros{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.pat-quadros div{padding:10px;border-radius:10px;background:rgba(127,127,127,.1);display:flex;flex-direction:column}
.pat-quadros b{font-size:20px}.pat-quadros small{font-size:11px;opacity:.7}
.pat-tabbox{overflow-x:auto}
.pat-tab{width:100%;border-collapse:collapse;font-size:13px}
.pat-tab th,.pat-tab td{padding:6px 8px;border-bottom:1px solid rgba(127,127,127,.2);text-align:center;white-space:nowrap}
.pat-tab th:first-child,.pat-tab td:first-child{text-align:left}
.pat-tab tbody tr{cursor:pointer}.pat-tab tr.pat-sel{background:rgba(127,127,127,.15)}
.pat-lives{display:flex;flex-direction:column;gap:6px}
.pat-live{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 10px;border-radius:10px;border:1px solid rgba(127,127,127,.2)}
.pat-live>div:first-child{display:flex;flex-direction:column;flex:1;min-width:160px}.pat-live small{opacity:.7;font-size:12px}
.pat-live-n{font-size:13px;opacity:.85}
.pat-live-v{display:flex;gap:8px}.pat-live-v label{display:flex;flex-direction:column;font-size:11px;gap:2px}.pat-live-v input{width:110px}
`;
