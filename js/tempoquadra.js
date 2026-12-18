// ⏱ Tempo de quadra (só basquete): médias, comparações e rankings levando em conta os minutos de cada atleta em quadra.
// Exemplo: A fez 10 pontos em 30 min (3,3 por 10 min); B fez 7 em 18 min (3,9 por 10 min): B precisa de menos tempo para pontuar.
// Minutos = mesa da súmula (quinteto inicial + substituições com o relógio, basquete.js tempoDeQuadra) ou j.minq (corrigido à mão).
// Só contam os jogos encerrados com tempo registrado; as taxas usam só os números desses jogos.
// ctx = { db, fs: { collection, onSnapshot }, fontes: [[col, rótulo]], marca, toast, render, X, torneioAtual?: () => id, preferir?: /regex/ }
import * as C from "./torneio-core.js";
import { tempoDeQuadra, fmtMin, resumo as resumoMesa } from "./basquete.js";
import { chaveNome, botoesRelatorio } from "./estatequipe.js";
import { criarPeriodo, tsDeIso } from "./periodos.js";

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
const f1 = v => v == null || !isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
const f2 = v => v == null || !isFinite(v) ? "–" : (Math.round(v * 100) / 100).toFixed(2).replace(".", ",");
const pct = v => v == null || !isFinite(v) ? "–" : Math.round(v * 100) + "%";
const sn = v => v == null ? "–" : (v > 0 ? "+" : "") + (Number.isInteger(v) ? v : f1(v));
const minTxt = s => fmtMin(s);
const minR = s => { const m = (s || 0) / 60; return (m >= 10 ? Math.round(m) : f1(m)) + " min"; }; // em frases: "18 min", "7,5 min"
const ORD_Q = ["1Q", "2Q", "3Q", "4Q"];
const nomeQ = q => /^P\d+$/.test(q) ? "Prorrogação " + q.slice(1) : q.replace("Q", "º quarto");

// ---------- cálculo (puro) ----------
// dados = [{ T, jogos }]; op = { dentro(j, et), eqK } → { atl: {k: agregado}, jogosT, jogosSem, aprox }
export function calcularTempo(dados, op = {}) {
  const atl = {}; let jogosT = 0, jogosSem = 0, aprox = 0;
  const ordemT = [...dados].sort((a, b) => (a.T.criado || 0) - (b.T.criado || 0) || String(a.T.nome).localeCompare(String(b.T.nome)));
  ordemT.forEach(({ T, jogos }) => {
    const dur = { q: Math.round((Number(T.minQuarto) > 0 ? Number(T.minQuarto) : 10) * 60), p: Math.round((Number(T.minProrrog) > 0 ? Number(T.minProrrog) : 5) * 60) };
    const eqDe = id => (T.equipes || []).find(e => e.id === id);
    const ord = [...jogos].sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")) || (a.etapa || 0) - (b.etapa || 0) || (a.ordem || 0) - (b.ordem || 0));
    ord.forEach(j => {
      const et = (T.etapas || [])[j.etapa] || {};
      if (j.status !== "encerrado" || !j.a || !j.b || j.wo || (op.dentro && !op.dentro(j, et))) return;
      const ea = eqDe(j.a), eb = eqDe(j.b); if (!ea || !eb) return;
      if (op.eqK && chaveNome(ea.nome) !== op.eqK && chaveNome(eb.nome) !== op.eqK) return;
      const TQ = tempoDeQuadra(j, dur);
      if (!TQ || !Object.values(TQ.seg).some(v => v > 0)) { jogosSem++; return; }
      jogosT++; if (TQ.aprox) aprox++;
      const r = C.resultado("basquete", j), MS = j.mesa ? resumoMesa(j) : null;
      [["a", ea, eb], ["b", eb, ea]].forEach(([l, eq, adv]) => {
        if (op.eqK && chaveNome(eq.nome) !== op.eqK) return;
        const venceu = r.venc === eq.id, mp = l === "a" ? r.pa : r.pb, opp = l === "a" ? r.pb : r.pa;
        (eq.atletas || []).forEach(a => {
          const sg = TQ.seg[a.id] || 0; if (sg <= 0) return;
          const k = chaveNome(a.nome); if (!k) return;
          const st = (j.stats || {})[a.id] || {}, mx = MS ? MS.atl[a.id] || null : null, pm = TQ.pm ? TQ.pm[a.id] : null;
          const x = atl[k] || (atl[k] = { k, nome: a.nome, eqs: new Set(), nums: new Set(), jt: 0, seg: 0, segEq: 0, p: 0, b: 0, as: 0, c3: 0, c2: 0, c1: 0, ro: 0, rd: 0, rb: 0, f: 0, segF: 0, llc: 0, llt: 0, pm: 0, segPm: 0, jpm: 0, v: 0, porQ: {}, jogos: [], aprox: 0, manual: 0 });
          x.eqs.add(eq.nome); if (a.num != null && a.num !== "") x.nums.add(a.num);
          x.jt++; x.seg += sg; x.segEq += TQ.durTotal || 0; if (venceu) x.v++;
          x.p += st.p || 0; x.b += st.b || 0; x.as += st.as || 0; x.c3 += st.c3 || 0; x.c2 += st.c2 || 0; x.c1 += st.c1 || 0; x.ro += st.ro || 0; x.rd += st.rd || 0; x.rb += st.rb || 0;
          if (mx) { x.f += mx.f || 0; x.segF += sg; x.llc += mx.llc || 0; x.llt += mx.llt || 0; }
          if (pm != null) { x.pm += pm; x.segPm += sg; x.jpm++; }
          if (TQ.aprox && !TQ.manual[a.id]) x.aprox++; if (TQ.manual[a.id]) x.manual++;
          Object.entries(TQ.porQ[a.id] || {}).forEach(([q, v]) => { const kk = /^P\d/.test(q) ? "Prorrogação" : q; x.porQ[kk] = (x.porQ[kk] || 0) + v; });
          x.jogos.push({ tnome: T.nome, eq: eq.nome, adv: adv.nome, data: j.data || et.data || "", fase: C.faseEstat(j) || "—", venceu, emp: !!r.empate, placar: mp + " x " + opp,
            seg: sg, dur: TQ.durTotal || 0, p: st.p || 0, b: st.b || 0, as: st.as || 0, f: mx ? mx.f || 0 : null, pm, aprox: TQ.aprox && !TQ.manual[a.id], manual: !!TQ.manual[a.id] });
        });
      });
    });
  });
  Object.values(atl).forEach(x => { x.eqs = [...x.eqs]; x.nums = [...x.nums]; Object.assign(x, taxas(x)); });
  return { atl, jogosT, jogosSem, aprox };
}
// taxas por tempo (10 min = um quarto padrão)
export function taxas(x) {
  const m10 = x.seg / 600, mF = x.segF / 600, mPm = x.segPm / 600;
  return { min: x.seg / 60, mj: x.jt ? x.seg / 60 / x.jt : null, pctT: x.segEq ? x.seg / x.segEq : null,
    p10: m10 ? x.p / m10 : null, minPt: x.p ? x.seg / 60 / x.p : null, b10: m10 ? x.b / m10 : null, as10: m10 ? x.as / m10 : null,
    prod10: m10 ? (x.p + x.b + x.as) / m10 : null, c310: m10 ? x.c3 / m10 : null, f10: mF ? x.f / mF : null, pm10: mPm && x.jpm ? x.pm / mPm : null,
    reb10: m10 && (x.ro || 0) + (x.rd || 0) ? ((x.ro || 0) + (x.rd || 0)) / m10 : null, rb10: m10 && x.rb ? x.rb / m10 : null,
    pj: x.jt ? x.p / x.jt : null };
}
// média de um grupo de atletas (soma dos números / soma dos minutos)
export function mediaGrupo(lista) {
  const s = { seg: 0, segEq: 0, segF: 0, segPm: 0, jt: 0, p: 0, b: 0, as: 0, c3: 0, ro: 0, rd: 0, rb: 0, f: 0, pm: 0, jpm: 0 };
  lista.forEach(x => Object.keys(s).forEach(k => s[k] += x[k] || 0));
  return { ...s, ...taxas(s) };
}

// métricas mostradas (r = maior é melhor? / f = formato)
export const METRICAS = [
  { k: "p10", rot: "Pontos por 10 min", f: f1, alto: true, expl: "pontos ÷ minutos × 10" },
  { k: "minPt", rot: "Minutos por ponto", f: f1, alto: false, expl: "quanto tempo em quadra para cada ponto (menos = melhor)" },
  { k: "pm10", rot: "Saldo em quadra por 10 min (+/-)", f: v => sn(v == null ? null : Math.round(v * 10) / 10), alto: true, expl: "pontos da equipe menos os do adversário com o atleta em quadra" },
  { k: "prod10", rot: "Produção por 10 min (pts + tocos + ast.)", f: f1, alto: true, expl: "pontos + tocos + assistências por 10 min" },
  { k: "as10", rot: "Assistências por 10 min", f: f1, alto: true },
  { k: "b10", rot: "Tocos por 10 min", f: f1, alto: true },
  { k: "reb10", rot: "Rebotes por 10 min", f: f1, alto: true, expl: "ofensivos + defensivos" },
  { k: "rb10", rot: "Roubadas de bola por 10 min", f: f1, alto: true },
  { k: "c310", rot: "Cestas de 3 por 10 min", f: f2, alto: true },
  { k: "f10", rot: "Faltas por 10 min", f: f1, alto: false, expl: "menos = melhor" },
  { k: "min", rot: "Minutos em quadra (total)", f: v => minTxt(v * 60), alto: true },
  { k: "mj", rot: "Minutos por jogo", f: v => minTxt(v * 60), alto: true }
];
const MET = Object.fromEntries(METRICAS.map(m => [m.k, m]));
function ranking(lista, k, minSeg, n = 10) {
  const m = MET[k];
  return lista.filter(x => x[k] != null && isFinite(x[k]) && (k === "min" || k === "mj" || x.seg >= minSeg) && (k !== "minPt" || x.p > 0) && (k !== "pm10" || x.jpm > 0))
    .sort((a, b) => (m.alto ? b[k] - a[k] : a[k] - b[k]) || b.seg - a.seg).slice(0, n);
}
// mínimo automático: 20% dos minutos de quem mais jogou (pelo menos 5 min)
export const minAuto = lista => Math.max(300, Math.round(Math.max(0, ...lista.map(x => x.seg)) * 0.2 / 60) * 60);

// ---------- relatórios (mesmos números da tela) ----------
const linhaTab = x => [x.nome, x.eqs.join(", "), x.jt, minTxt(x.seg), minTxt((x.mj || 0) * 60), pct(x.pctT), x.p, f1(x.p10), f1(x.minPt), f1(x.as10), f1(x.b10), f1(x.f10), x.jpm ? sn(x.pm) : "–", f1(x.pm10)];
const CAB_TAB = ["Atleta", "Equipe", "Jogos", "Min", "Min/jogo", "% do tempo", "Pts", "Pts/10 min", "Min/ponto", "Ast/10", "Tocos/10", "Faltas/10", "+/-", "+/- por 10"];
export function specRanking(R, lista, minSeg, tit, sub) {
  const ok = lista.filter(x => x.seg >= minSeg);
  const bl = [{ t: "lista", titulo: "Como ler", itens: [
    "Os números são divididos pelo tempo em quadra: quem faz mais em menos tempo aparece na frente.",
    "Pontos por 10 min = pontos ÷ minutos em quadra × 10 (10 min = um quarto padrão). Minutos por ponto = tempo em quadra para cada ponto (menos é melhor).",
    "+/- = saldo de pontos da equipe com o atleta em quadra. Rankings por taxa só com quem jogou pelo menos " + minTxt(minSeg) + " min.",
    "Jogos com tempo: " + R.jogosT + (R.jogosSem ? " · sem tempo registrado (ficaram de fora): " + R.jogosSem : "") + (R.aprox ? " · com substituições sem relógio (tempo aproximado): " + R.aprox : "")] }];
  ["p10", "minPt", "pm10", "prod10", "as10", "b10", "reb10", "rb10", "f10", "min"].forEach(k => {
    const r = ranking(lista, k, minSeg); if (!r.length) return; const m = MET[k];
    bl.push({ t: "barras", titulo: m.rot + (m.alto ? "" : " (menos é melhor)"), itens: r.map((x, i) => ({ nome: x.nome, sub: x.eqs.join(", "), v: k === "minPt" || k === "f10" ? 1 / Math.max(0.01, x[k]) : Math.max(0, x[k]), txt: m.f(x[k]), extra: minR(x.seg) + " · " + x.p + " pts", hi: i === 0 })) });
  });
  bl.push({ t: "tabela", titulo: "Todos os atletas (ordem: pontos por 10 min)", cab: CAB_TAB, esq: [0, 1], linhas: [...ok.sort((a, b) => (b.p10 || 0) - (a.p10 || 0)), ...lista.filter(x => x.seg < minSeg).sort((a, b) => b.seg - a.seg)].map(linhaTab) });
  return { titulo: tit || "Tempo de quadra", sub, blocos: bl };
}
export function specJogador(x, eqM, geralM, tit, sub) {
  const quad = [["Jogos com tempo", x.jt, x.eqs.join(", ")], ["Minutos em quadra", minTxt(x.seg), minTxt((x.mj || 0) * 60) + " por jogo"], ["% do tempo de jogo", pct(x.pctT), "dos jogos em que entrou"],
    ["Pontos", x.p, f1(x.p10) + " por 10 min"], ["Minutos por ponto", f1(x.minPt), "tempo em quadra para cada ponto"], ["Saldo em quadra (+/-)", x.jpm ? sn(x.pm) : "–", x.jpm ? f1(x.pm10) + " por 10 min" : "sem dados"],
    ["Produção por 10 min", f1(x.prod10), "pontos + tocos + assistências"], ["Assistências", x.as, f1(x.as10) + " por 10 min"], ["Tocos", x.b, f1(x.b10) + " por 10 min"], ...((x.ro || 0) + (x.rd || 0) + (x.rb || 0) ? [["Rebotes", (x.ro || 0) + (x.rd || 0), (x.ro || 0) + " of. · " + (x.rd || 0) + " def. · " + f1(x.reb10) + " por 10 min"], ["Roubadas de bola", x.rb || 0, f1(x.rb10) + " por 10 min"]] : []), ["Faltas", x.f, x.segF ? f1(x.f10) + " por 10 min" : ""]];
  const cmp = ["p10", "minPt", "pm10", "prod10", "as10", "b10", "f10", "mj"].map(k => { const m = MET[k], v = x[k], e = eqM ? eqM[k] : null, g = geralM ? geralM[k] : null;
    const melhor = v == null || g == null ? "" : (m.alto ? v > g : v < g) ? "acima da média" : (m.alto ? v < g : v > g) ? "abaixo da média" : "na média";
    return [m.rot, m.f(v), e == null ? "–" : m.f(e), g == null ? "–" : m.f(g), melhor]; });
  const pq = Object.entries(x.porQ).sort((a, b) => (ORD_Q.indexOf(a[0]) + 1 || 9) - (ORD_Q.indexOf(b[0]) + 1 || 9));
  const bl = [{ t: "quadros", titulo: "Tempo de quadra", itens: quad },
    { t: "tabela", titulo: "Comparado com a média (por tempo em quadra)", cab: ["Indicador", "Atleta", "Média da equipe", "Média geral", ""], esq: [0, 4], linhas: cmp }];
  if (x.jogos.length >= 2) bl.push({ t: "barras", titulo: "Minutos em quadra por jogo (do mais antigo ao mais recente)", itens: x.jogos.slice(-20).map(g => ({ nome: g.adv, sub: g.fase, v: g.seg, txt: minTxt(g.seg), extra: g.p + " pts" + (g.pm != null ? " · " + sn(g.pm) : "") })) });
  if (pq.length) bl.push({ t: "tabela", titulo: "Minutos por quarto", cab: ["Quarto", "Minutos", "Média por jogo"], linhas: pq.map(([q, v]) => [q === "Prorrogação" ? q : nomeQ(q), minTxt(v), minTxt(v / x.jt)]) });
  bl.push({ t: "tabela", titulo: "Jogo a jogo", cab: ["Torneio", "Fase", "Adversário", "Resultado", "Placar", "Min", "% do jogo", "Pts", "Pts/10 min", "Ast", "Tocos", "Faltas", "+/-"], esq: [0, 2],
    linhas: x.jogos.map(g => [g.tnome, g.fase, g.adv, g.emp ? "Empate" : g.venceu ? "Vitória" : "Derrota", g.placar, minTxt(g.seg) + (g.manual ? " ✎" : g.aprox ? " ~" : ""), pct(g.dur ? g.seg / g.dur : null), g.p, f1(g.seg ? g.p / (g.seg / 600) : null), g.as, g.b, g.f == null ? "–" : g.f, sn(g.pm)]) });
  return { titulo: tit || "Tempo de quadra do atleta", sub, blocos: bl };
}
export function linhasComparar(A, B) {
  return ["p10", "minPt", "pm10", "prod10", "as10", "b10", "c310", "f10", "min", "mj"].map(k => { const m = MET[k], a = A[k], b = B[k];
    const fa = m.f(a), fb = m.f(b), w = a == null || b == null || fa === fb ? "" : (m.alto ? a > b : a < b) ? "a" : "b"; return { k, rot: m.rot, a: fa, b: fb, w }; });
}
export function fraseComparar(A, B) {
  const t = x => x.nome + " fez " + x.p + " ponto" + (x.p === 1 ? "" : "s") + " em " + minR(x.seg) + " de quadra (" + f1(x.p10) + " por 10 min" + (x.p ? ", " + f1(x.minPt) + " min por ponto" : "") + ")";
  if (A.p10 == null || B.p10 == null) return t(A) + ". " + t(B) + ".";
  const [m, o] = A.p10 >= B.p10 ? [A, B] : [B, A];
  const dif = o.p10 ? Math.round((m.p10 / o.p10 - 1) * 100) : null;
  return t(A) + ". " + t(B) + ". " + (m.p10 === o.p10 ? "Os dois pontuam no mesmo ritmo." : m.nome + " precisa de menos tempo para pontuar" + (dif != null && isFinite(dif) ? ": " + dif + "% a mais de pontos por minuto em quadra" : "") + (m.p < o.p ? ", mesmo com menos pontos no total." : "."));
}
export function specComparar(A, B, tit, sub) {
  const L = linhasComparar(A, B);
  return { titulo: tit || "Comparar jogadores pelo tempo de quadra", sub, blocos: [
    { t: "lista", titulo: "Resumo", itens: [fraseComparar(A, B)] },
    { t: "tabela", titulo: A.nome + " x " + B.nome, cab: ["Indicador", A.nome, B.nome, "Melhor"], esq: [0], linhas: L.map(r => [r.rot, r.a, r.b, r.w === "a" ? A.nome : r.w === "b" ? B.nome : "–"]) },
    { t: "tabela", titulo: "Números brutos", cab: ["", A.nome, B.nome], esq: [0], linhas: [["Jogos com tempo", A.jt, B.jt], ["Minutos", minTxt(A.seg), minTxt(B.seg)], ["Pontos", A.p, B.p], ["Assistências", A.as, B.as], ["Tocos", A.b, B.b], ["Faltas", A.f, B.f], ["Saldo em quadra (+/-)", A.jpm ? sn(A.pm) : "–", B.jpm ? sn(B.pm) : "–"]] }] };
}

// ---------- tela ----------
export function montarTempoQuadra(ctx) {
  const { db } = ctx, { collection, onSnapshot } = ctx.fs;
  const st = { col: ctx.fontes[0][0], torneios: null, erro: false, selT: null, eqK: "", selJogo: "", vis: "rank", minSel: "auto", selAtl: null, cmpA: null, cmpB: null, jogos: {}, subs: {}, unsubT: null, gerando: false };
  const render = () => ctx.render();
  const PER = criarPeriodo({ chave: "tq-basquete", aoMudar: () => render() });
  const dentroDe = f => (j, et) => { const t = tsDeIso(j.data || et.data || ""); return f.ini === -Infinity && f.fim === Infinity ? true : t > 0 && t >= f.ini && t <= f.fim; };
  function trocarFonte(col) {
    if (st.unsubT) st.unsubT(); Object.values(st.subs).forEach(u => u()); Object.assign(st, { col, torneios: null, erro: false, selT: null, jogos: {}, subs: {} });
    st.unsubT = onSnapshot(collection(db, col), s => { st.torneios = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.criado || 0) - (a.criado || 0)); render(); },
      e => { console.error(e); st.torneios = []; st.erro = true; render(); });
  }
  function seguir(tid) {
    if (st.subs[tid]) return;
    st.subs[tid] = onSnapshot(collection(db, st.col, tid, "jogos"), s => { st.jogos[tid] = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => { console.error(e); st.jogos[tid] = []; render(); });
  }
  const msg = (w, t) => { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: t }))); return w; };
  const tabela = b => h("div", { class: "t-card" }, h("h3", { text: b.titulo }), b.cap && h("p", { class: "cap", text: b.cap }),
    b.linhas.length ? h("div", { class: "eqx-tab" }, h("table", { class: "t-tab t-tab-lg" },
      h("thead", null, h("tr", null, b.cab.map((c, i) => h("th", { class: (b.esq || [0]).includes(i) ? "l" : null, text: c })))),
      h("tbody", null, b.linhas.map((l, li) => h("tr", { class: b.fracas && b.fracas(li) ? "tq-fraco" : null }, l.map((v, i) => h("td", { class: ((b.esq || [0]).includes(i) ? "l" : "") + (String(v) === "Vitória" || v === "acima da média" ? " v" : String(v) === "Derrota" || v === "abaixo da média" ? " d" : "") || null, text: v == null || v === "" ? "–" : v }))))))) : h("p", { class: "cap", text: "Nada neste filtro." }));
  const barras = b => { const mx = Math.max(1e-9, ...b.itens.map(i => i.v));
    return h("div", { class: "t-card" }, h("h3", { text: b.titulo }), b.cap && h("p", { class: "cap", text: b.cap }), h("div", { class: "eqx-barras" }, b.itens.map((i, n) => h("div", { class: "eqx-bar tq-bar", title: (i.sub ? i.sub + " · " : "") + (i.extra || "") },
      h("span", { class: "eqx-bar-n" }, (b.num ? (n + 1) + ". " : "") + i.nome, i.extra && h("small", { class: "tq-ex", text: (i.sub && b.num ? i.sub + " · " : "") + i.extra })), h("span", { class: "eqx-bar-t" }, h("i", { style: "width:" + Math.max(2, i.v / mx * 100) + "%" })), h("b", { text: i.txt }))))); };
  const tiles = itens => h("div", { class: "eqx-tiles" }, itens.map(([a, b, c]) => h("div", { class: "eqx-tile" }, h("span", { text: a }), h("b", { text: b }), c && h("small", { text: c }))));
  function partidas(dados) {
    const out = [];
    dados.forEach(({ T, jogos }) => { const nm = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "?";
      jogos.forEach(j => { if (j.status !== "encerrado" || !j.a || !j.b || j.wo) return;
        if (st.eqK && ![j.a, j.b].some(id => chaveNome(nm(id)) === st.eqK)) return;
        const r = C.resultado("basquete", j), dt = j.data || ((T.etapas || [])[j.etapa] || {}).data || "";
        out.push({ k: j._tid + ":" + j.id, dt, txt: (dt ? dt.slice(8, 10) + "/" + dt.slice(5, 7) + " · " : "") + (C.faseEstat(j) || "") + " · " + nm(j.a) + " " + r.pa + " x " + r.pb + " " + nm(j.b) }); }); });
    return out.sort((a, b) => String(a.dt).localeCompare(String(b.dt)));
  }
  let iniciado = false;
  function tela() {
    if (!iniciado) { iniciado = true; trocarFonte(st.col); }
    const w = h("section", { class: "t-col eqx tq" });
    w.append(h("div", { class: "t-card" }, h("h3", { text: "⏱ Tempo de quadra" }),
      h("p", { class: "cap", text: "Médias, comparações e rankings pelo tempo que cada atleta ficou em quadra. Ex.: A fez 10 pontos em 30 min (3,3 por 10 min) e B fez 7 em 18 min (3,9 por 10 min): B precisa de menos tempo para pontuar. Os minutos vêm da Mesa da súmula (titulares e substituições com o relógio) ou da correção à mão no cartão ⏱ da súmula." })));
    if (ctx.fontes.length > 1) w.append(h("div", { class: "eqx-fontes" }, ctx.fontes.map(([c, t]) => h("button", { type: "button", "aria-pressed": String(st.col === c), onclick: () => { trocarFonte(c); render(); } }, t))));
    if (!st.torneios) return msg(w, "Lendo os torneios…");
    if (!st.torneios.length) return msg(w, st.erro ? "Não deu para ler os torneios agora." : "Ainda não há torneios aqui.");
    const reais = st.torneios.filter(t => !t.demo), base = reais.length ? reais : st.torneios;
    if (!st.selT) { const at = ctx.torneioAtual && ctx.torneioAtual(); st.selT = at && st.torneios.some(t => t.id === at) ? at : "todos"; }
    const lista = st.selT === "todos" ? base : st.torneios.filter(t => t.id === st.selT);
    lista.forEach(t => seguir(t.id));
    const dados = lista.filter(t => st.jogos[t.id]).map(t => ({ T: { ...t, equipes: t.equipes || [], etapas: t.etapas || [] }, jogos: st.jogos[t.id].map(j => ({ ...j, _tid: t.id })) }));
    const eqsM = new Map(); lista.forEach(t => (t.equipes || []).forEach(e => { const k = chaveNome(e.nome); if (k && !eqsM.has(k)) eqsM.set(k, e.nome); }));
    const eqs = [...eqsM.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
    if (st.eqK && !eqsM.has(st.eqK)) st.eqK = "";
    const parts = partidas(dados); if (st.selJogo && !parts.some(p => p.k === st.selJogo)) st.selJogo = "";
    w.append(h("div", { class: "chips eqx-modo", role: "group", "aria-label": "Ver" },
      [["rank", "🏆 Rankings"], ["atl", "👤 Um jogador"], ["cmp", "⚖ Comparar dois"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(st.vis === v), onclick: () => { st.vis = v; render(); } }, t))));
    w.append(h("div", { class: "t-card eqx-filtros" },
      h("label", { class: "t-lbl" }, "Torneio", h("select", { onchange: e => { st.selT = e.target.value; st.selJogo = ""; render(); } },
        h("option", { value: "todos", selected: st.selT === "todos" }, "Todos os torneios" + (reais.length && reais.length < st.torneios.length ? " (sem demonstração)" : "") + " · " + base.length),
        st.torneios.map(t => h("option", { value: t.id, selected: st.selT === t.id }, t.nome || "Torneio")))),
      h("label", { class: "t-lbl" }, "Equipe", h("select", { onchange: e => { st.eqK = e.target.value; st.selJogo = ""; render(); } },
        h("option", { value: "", selected: !st.eqK }, "Todas as equipes"), eqs.map(([k, n]) => h("option", { value: k, selected: st.eqK === k }, n)))),
      h("label", { class: "t-lbl" }, "Partida", h("select", { onchange: e => { st.selJogo = e.target.value; render(); } },
        h("option", { value: "", selected: !st.selJogo }, "Geral (todas as partidas · " + parts.length + ")"), parts.map(p => h("option", { value: p.k, selected: st.selJogo === p.k }, p.txt)))),
      st.vis === "rank" ? h("label", { class: "t-lbl" }, "Mínimo de minutos para entrar nos rankings", h("select", { onchange: e => { st.minSel = e.target.value; render(); } },
        [["auto", "Automático (20% de quem mais jogou)"], ["0", "Sem mínimo"], ["300", "5 min"], ["600", "10 min"], ["1200", "20 min"], ["1800", "30 min"], ["3600", "60 min"]].map(([v, t]) => h("option", { value: v, selected: st.minSel === v }, t)))) : h("span"),
      st.selJogo ? null : h("div", { class: "eqx-per" }, PER.el())));
    if (dados.length < lista.length) return msg(w, "Lendo os jogos… (" + dados.length + " de " + lista.length + " torneios)");
    const fA = PER.A(), d = dentroDe(fA);
    const R = calcularTempo(dados, { eqK: st.eqK || null, dentro: (j, et) => st.selJogo ? (j._tid + ":" + j.id) === st.selJogo : d(j, et) });
    const todos = Object.values(R.atl).sort((a, b) => b.seg - a.seg);
    const tNome = (st.selT === "todos" ? "Todos os torneios" : (st.torneios.find(t => t.id === st.selT) || {}).nome) + (st.eqK ? " · " + eqsM.get(st.eqK) : "") + (st.selJogo ? " · " + ((parts.find(p => p.k === st.selJogo) || {}).txt || "") : isFinite(fA.ini) || isFinite(fA.fim) ? " · " + fA.rot : "");
    if (!todos.length) return msg(w, R.jogosSem ? "Os " + R.jogosSem + " jogos encerrados deste filtro não têm tempo de quadra registrado. Para registrar: na súmula, confirme os titulares na Mesa e marque as substituições com o relógio rodando (ou corrija os minutos à mão no cartão ⏱ Tempo de quadra da súmula)." : "Ainda não há jogos encerrados neste filtro.");
    const aviso = "Jogos com tempo: " + R.jogosT + (R.jogosSem ? " · sem tempo (fora da conta): " + R.jogosSem : "") + (R.aprox ? " · " + R.aprox + " com substituições sem o relógio (tempo aproximado, ~)" : "");
    if (st.vis === "rank") return telaRank(w, R, todos, tNome, aviso);
    if (st.vis === "atl") return telaAtl(w, R, todos, tNome, aviso);
    return telaCmp(w, todos, tNome, aviso);
  }
  function telaRank(w, R, todos, tNome, aviso) {
    const minSeg = st.minSel === "auto" ? minAuto(todos) : Number(st.minSel) || 0;
    const S = specRanking(R, todos, minSeg, "Tempo de quadra · rankings", tNome);
    w.append(botoesRelatorio(S, ctx, st));
    const ok = todos.filter(x => x.seg >= minSeg), top = k => ranking(todos, k, minSeg, 1)[0];
    const dest = [["p10", "Mais pontos por minuto"], ["minPt", "Menos minutos por ponto"], ["pm10", "Melhor saldo em quadra"], ["prod10", "Mais produtivo"], ["min", "Mais tempo em quadra"]]
      .map(([k, t]) => { const x = top(k); return x ? [t, x.nome, MET[k].f(x[k]) + " · " + MET[k].rot.toLowerCase().replace(/ \(.*\)$/, "") + " · " + minR(x.seg) + " em quadra"] : null; }).filter(Boolean);
    w.append(h("div", { class: "t-card" }, h("h3", { text: "🏆 Destaques por tempo de quadra" }), h("p", { class: "cap", text: tNome + " · " + aviso + " · mínimo para as taxas: " + minTxt(minSeg) + " min (" + ok.length + " de " + todos.length + " atletas)" }), tiles(dest)));
    S.blocos.slice(1).forEach(b => { if (b.t === "barras") w.append(barras({ ...b, num: true })); else if (b.t === "tabela") w.append(tabela({ ...b, cap: "Em cinza: abaixo do mínimo de minutos (taxas pouco confiáveis).", fracas: i => i >= ok.length })); });
    return w;
  }
  function telaAtl(w, R, todos, tNome, aviso) {
    if (!st.selAtl || !R.atl[st.selAtl]) { const p = ctx.preferir && todos.find(x => x.eqs.some(n => ctx.preferir.test(n))); st.selAtl = (p || todos[0]).k; }
    const x = R.atl[st.selAtl];
    w.append(h("div", { class: "t-card" }, h("label", { class: "t-lbl" }, "Jogador", h("select", { onchange: e => { st.selAtl = e.target.value; render(); } },
      [...todos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map(a => h("option", { value: a.k, selected: a.k === st.selAtl }, a.nome + " · " + a.eqs.join(", ") + " · " + minTxt(a.seg) + " min"))))));
    const daEq = todos.filter(a => a.eqs.some(n => x.eqs.includes(n))), eqM = daEq.length > 1 ? mediaGrupo(daEq) : null, gM = mediaGrupo(todos);
    const S = specJogador(x, eqM, gM, "Tempo de quadra do atleta", x.nome + " · " + tNome);
    w.append(botoesRelatorio(S, ctx, st));
    w.append(h("div", { class: "t-card" }, h("h3", { text: "👤 " + x.nome }), h("p", { class: "cap", text: tNome + " · " + aviso }), tiles(S.blocos[0].itens)));
    // posição nos rankings (entre quem tem o mínimo automático)
    const mn = minAuto(todos), pos = k => { const r = ranking(todos, k, mn, 999); const i = r.findIndex(a => a.k === x.k); return i < 0 ? null : [i + 1, r.length]; };
    const pp = ["p10", "minPt", "pm10", "prod10", "as10", "b10", "f10"].map(k => { const p = pos(k); return p ? MET[k].rot + ": " + p[0] + "º de " + p[1] : null; }).filter(Boolean);
    if (pp.length) w.append(h("div", { class: "t-card" }, h("h3", { text: "Posição nos rankings" }), h("p", { class: "cap", text: "Entre os atletas com pelo menos " + minTxt(mn) + " min neste filtro." }), h("ul", { class: "tq-pos" }, pp.map(t => h("li", { text: t })))));
    else w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: x.nome + " jogou menos de " + minTxt(mn) + " min neste filtro: fica fora dos rankings por taxa (pouco tempo para comparar)." })));
    S.blocos.slice(1).forEach(b => w.append(b.t === "barras" ? barras(b) : tabela(b)));
    return w;
  }
  function telaCmp(w, todos, tNome, aviso) {
    const ks = todos.map(x => x.k);
    if (!st.cmpA || !ks.includes(st.cmpA)) st.cmpA = todos[0].k;
    if (!st.cmpB || !ks.includes(st.cmpB) || st.cmpB === st.cmpA) { const r = ranking(todos, "p10", minAuto(todos), 99).find(x => x.k !== st.cmpA) || todos.find(x => x.k !== st.cmpA); st.cmpB = r ? r.k : null; }
    const opts = sel => [...todos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map(a => h("option", { value: a.k, selected: a.k === sel }, a.nome + " · " + a.eqs.join(", ") + " · " + minTxt(a.seg) + " min"));
    w.append(h("div", { class: "t-card eqx-filtros" },
      h("label", { class: "t-lbl" }, "Jogador A", h("select", { onchange: e => { st.cmpA = e.target.value; render(); } }, opts(st.cmpA))),
      h("label", { class: "t-lbl" }, "Jogador B", h("select", { onchange: e => { st.cmpB = e.target.value; render(); } }, opts(st.cmpB)))));
    if (!st.cmpB) return msg(w, "Precisa de pelo menos dois atletas com tempo de quadra neste filtro.");
    const A = todos.find(x => x.k === st.cmpA), B = todos.find(x => x.k === st.cmpB);
    const S = specComparar(A, B, "Comparar jogadores pelo tempo de quadra", A.nome + " x " + B.nome + " · " + tNome);
    w.append(botoesRelatorio(S, ctx, st));
    const L = linhasComparar(A, B), va = L.filter(r => r.w === "a").length, vb = L.filter(r => r.w === "b").length;
    w.append(h("div", { class: "t-card" }, h("h3", { text: "⚖ " + A.nome + " x " + B.nome }), h("p", { class: "cap", text: tNome + " · " + aviso }),
      h("p", { class: "tq-frase", text: fraseComparar(A, B) }),
      h("div", { class: "tq-vs" }, h("b", { class: "a", text: A.nome }), h("span", { class: "r", text: va + " x " + vb }), h("b", { text: B.nome }),
        L.map(r => [h("span", { class: "a" + (r.w === "a" ? " w" : ""), text: r.a }), h("span", { class: "r", text: r.rot }), h("span", { class: r.w === "b" ? "w" : null, text: r.b })]))));
    w.append(tabela(S.blocos[2]));
    return w;
  }
  function abrir(o = {}) { if (o.torneio) st.selT = o.torneio; if (o.vis) st.vis = o.vis; if (o.atl) { st.selAtl = chaveNome(o.atl); st.vis = "atl"; } }
  return { tela, abrir };
}
