// periodos.js – escolha de período (atalhos ou datas livres) e comparação entre dois períodos.
// Mesmo arquivo nos apps (no Mococa LMB em js/). Usado pelo Desempenho e pelas Estatísticas por Equipe.
// const P = criarPeriodo({ aoMudar, padrao: "tudo", chave: "dz" });  P.el() → controles;  P.A() / P.B() → {ini, fim, rot} | null
const DIA = 864e5;
const pad = n => String(n).padStart(2, "0");
export const isoDe = t => { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const msDe = (iso, fim) => { if (!iso) return null; const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, fim ? 23 : 0, fim ? 59 : 0, fim ? 59 : 0).getTime(); };
export const brDe = iso => iso ? iso.split("-").reverse().join("/") : "";
const ATALHOS = [["tudo", "Tudo"], ["365", "12 meses"], ["90", "90 dias"], ["30", "30 dias"], ["datas", "📅 Datas"]];

function h(t, p, ...k) { const e = document.createElement(t); if (p) for (const [a, v] of Object.entries(p)) { if (v == null || v === false) continue; if (a === "class") e.className = v; else if (a === "text") e.textContent = v; else if (a.startsWith("on")) e.addEventListener(a.slice(2), v); else if (a === "style") e.style.cssText = v; else e.setAttribute(a, v === true ? "" : v); } k.flat(9).forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); }); return e; }
const CSS = `.per{display:flex;flex-direction:column;gap:6px}.per-l{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.per-l button{padding:6px 10px;font-size:.85em}.per-l button[aria-pressed=true]{background:var(--accent);color:var(--accent-fg,#fff);border-color:var(--accent)}
.per-l input[type=date]{width:auto;min-width:0;padding:5px 8px;font-size:.9em}.per-l .per-t{font-size:.8em;opacity:.75;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.per-cmp{border-left:3px solid var(--accent);padding-left:8px}.per-dica{font-size:.8em;opacity:.75}`;

export function criarPeriodo(o = {}) {
  if (!document.getElementById("per-css")) document.head.append(h("style", { id: "per-css", text: CSS }));
  const st = { a: o.padrao || "tudo", deA: "", ateA: "", cmp: false, b: "anterior", deB: "", ateB: "" };
  try { Object.assign(st, JSON.parse(localStorage.getItem("per:" + (o.chave || "x")) || "{}")); } catch (e) {}
  const salvar = () => { try { localStorage.setItem("per:" + (o.chave || "x"), JSON.stringify(st)); } catch (e) {} };
  const mudou = () => { salvar(); o.aoMudar && o.aoMudar(); };
  function faixa(tipo, de, ate) {
    const agora = Date.now();
    if (tipo === "tudo") return { ini: -Infinity, fim: Infinity, rot: "todo o período" };
    if (tipo === "datas") { const i = msDe(de), f = msDe(ate, true); if (i == null && f == null) return { ini: -Infinity, fim: Infinity, rot: "todo o período" };
      return { ini: i ?? -Infinity, fim: f ?? Infinity, rot: (de ? brDe(de) : "início") + " a " + (ate ? brDe(ate) : "hoje") }; }
    const n = Number(tipo); return { ini: agora - n * DIA, fim: agora, rot: { 365: "últimos 12 meses", 90: "últimos 90 dias", 30: "últimos 30 dias" }[n] || "últimos " + n + " dias" };
  }
  const A = () => faixa(st.a, st.deA, st.ateA);
  function B() {
    if (!st.cmp) return null;
    if (st.b === "datas") { const f = faixa("datas", st.deB, st.ateB); return f.ini === -Infinity && f.fim === Infinity ? null : f; }
    const a = A(); if (!isFinite(a.ini)) return null;
    const fimA = isFinite(a.fim) ? a.fim : Date.now();
    if (st.b === "ano") return { ini: a.ini - 365 * DIA, fim: fimA - 365 * DIA, rot: brDe(isoDe(a.ini - 365 * DIA)) + " a " + brDe(isoDe(fimA - 365 * DIA)) };
    const len = fimA - a.ini; return { ini: a.ini - len, fim: a.ini - 1, rot: brDe(isoDe(a.ini - len)) + " a " + brDe(isoDe(a.ini - 1)) };
  }
  function el() {
    const btn = (v, t, atual, fn) => h("button", { type: "button", class: "ghost", "aria-pressed": String(atual === v), onclick: () => fn(v) }, t);
    const data = (v, fn, rot) => h("input", { type: "date", value: v, "aria-label": rot, onchange: e => fn(e.target.value) });
    const linA = h("div", { class: "per-l", role: "group", "aria-label": "Período" }, h("span", { class: "per-t", text: st.cmp ? "Período" : "" }),
      ATALHOS.map(([v, t]) => btn(v, t, st.a, x => { st.a = x; if (x === "datas" && !st.deA) { st.deA = isoDe(Date.now() - 30 * DIA); st.ateA = isoDe(Date.now()); } mudou(); })),
      st.a === "datas" ? [data(st.deA, x => { st.deA = x; mudou(); }, "De"), h("span", { text: "até" }), data(st.ateA, x => { st.ateA = x; mudou(); }, "Até")] : null,
      h("button", { type: "button", class: "ghost", "aria-pressed": String(st.cmp), onclick: () => { st.cmp = !st.cmp; mudou(); } }, (st.cmp ? "✓ " : "") + "⇄ Comparar com outro período"));
    const box = h("div", { class: "per" }, linA);
    if (st.cmp) {
      const b = B();
      box.append(h("div", { class: "per-l per-cmp", role: "group", "aria-label": "Comparar com" }, h("span", { class: "per-t", text: "Comparar com" }),
        [["anterior", "Período anterior"], ["ano", "Mesmo período do ano passado"], ["datas", "📅 Datas"]].map(([v, t]) => btn(v, t, st.b, x => { st.b = x; if (x === "datas" && !st.deB) { const a = A(); const fimA = isFinite(a.fim) ? a.fim : Date.now(), ini = isFinite(a.ini) ? a.ini : fimA - 30 * DIA; st.deB = isoDe(ini - (fimA - ini)); st.ateB = isoDe(ini - DIA); } mudou(); })),
        st.b === "datas" ? [data(st.deB, x => { st.deB = x; mudou(); }, "De"), h("span", { text: "até" }), data(st.ateB, x => { st.ateB = x; mudou(); }, "Até")] : null,
        h("span", { class: "per-dica", text: b ? "(" + b.rot + ")" : st.a === "tudo" ? "Escolha um período com datas ou atalho (ex.: 90 dias) para comparar." : "Escolha as datas." })));
    }
    return box;
  }
  return { el, A, B, dentro: (ts, f) => f && ts >= f.ini && ts <= f.fim, comparando: () => !!B(), estado: () => ({ ...st }) };
}
// Δ entre dois valores (B = antes, A = agora). inv: menor é melhor.
export function variacao(antes, agora, inv) {
  if (antes == null || agora == null || !isFinite(antes) || !isFinite(agora)) return null;
  const d = (agora - antes) / Math.max(Math.abs(antes), 0.25);
  return { d, cls: Math.abs(d) < 0.05 ? "eq" : (d > 0) !== !!inv ? "up" : "dn", txt: (d > 0 ? "+" : "") + Math.round(d * 100) + "%" };
}
export const tsDeIso = iso => msDe(iso) ?? 0;
