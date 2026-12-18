// Estatísticas por Equipe: escolhe torneio (ou todos) e uma equipe e mostra campanha, jogos, confrontos,
// desempenho por fase e por etapa, colocações/medalhas e atletas. Relatório em PDF ou Excel.
// A Liga cria um torneio por etapa: em "Todos os torneios" a equipe é reconhecida pelo nome (sem acento/maiúsculas).
// ctx = { db, fs: { collection, onSnapshot }, esporte, fontes: [[col, rótulo]], marca, toast, render, preferir?: /regex/, torneioAtual?: () => id, X (exportar.js) }
import * as C from "./torneio-core.js";
import { resumo as resumoMesa } from "./basquete.js";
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
export const chaveNome = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
const pct = v => Math.round(v * 100) + "%";
const sinal = v => (v > 0 ? "+" : "") + v;
const MED = ["🥇", "🥈", "🥉"];

// ---------- cálculo (puro) ----------
// dados = [{ T, jogos }]; chave = nome normalizado da equipe
export function calcular(esporte, dados, chave, op = {}) {
  const BIR = esporte === "biribol";
  const S = { nome: "", torneios: 0, j: 0, v: 0, d: 0, e: 0, wo: 0, pts: 0, sv: 0, sp: 0, pf: 0, pc: 0, jp: 0, tb: 0, tbV: 0, v20: 0, d02: 0,
    maiorV: null, piorD: null, jogos: [], fases: {}, adv: {}, etapas: [], atl: {}, medalhas: [0, 0, 0], tecnico: "", capitao: "", cart: { adv: 0, amarelo: 0, vermelho: 0, demora: 0, tec: 0 },
    mesa: { jogos: 0, f: 0, T: 0, U: 0, D: 0, llc: 0, llt: 0, tempos: 0, tec: 0, exc: 0 } };
  const ordemT = [...dados].sort((a, b) => (a.T.criado || 0) - (b.T.criado || 0) || String(a.T.nome).localeCompare(String(b.T.nome)));
  ordemT.forEach(({ T, jogos }) => {
    const eq = (T.equipes || []).find(e => chaveNome(e.nome) === chave); if (!eq) return;
    S.torneios++; S.nome = eq.nome; if (eq.tecnico) S.tecnico = eq.tecnico;
    const cpA = (eq.atletas || []).find(a => a.id === eq.capitao); if (cpA) S.capitao = cpA.nome;
    const nome = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "?";
    const meus = new Set((eq.atletas || []).map(a => a.id));
    (eq.atletas || []).forEach(a => { const k = chaveNome(a.nome); const x = S.atl[k] || (S.atl[k] = { nome: a.nome, num: a.num, j: 0, p: 0, b: 0, as: 0, jEq: 0, am: 0, vm: 0, cap: false, f: 0, llc: 0, llt: 0 }); x.num = a.num ?? x.num; if (eq.capitao === a.id) x.cap = true; });
    const contaEq = new Set();
    (T.etapas || []).forEach((et, ei) => {
      const js = jogos.filter(j => j.etapa === ei);
      const meusJ = js.filter(j => (j.a === eq.id || j.b === eq.id) && j.status === "encerrado" && j.a && j.b && (!op.dentro || op.dentro(j, et)));
      // colocação na etapa (pela própria classificação do torneio)
      let col = null;
      try { const c = C.colocacaoEtapa(esporte, et, js.filter(j => !(j.wo && !j.b)), (T.equipes || []).map(e => e.id), nome); col = c.ordem.find(r => r.eid === eq.id) || null; if (col) col = { ...col, completa: c.completa }; } catch (e) { col = null; }
      const lin = { tnome: T.nome, enome: et.nome || "Etapa " + (ei + 1), data: et.data || (meusJ[0] && meusJ[0].data) || "", j: 0, v: 0, d: 0, pf: 0, pc: 0, pts: 0, col, cri: T.criado || 0, ei };
      meusJ.forEach(j => {
        const r = C.resultado(esporte, j), lado = j.a === eq.id ? "a" : "b", adv = lado === "a" ? j.b : j.a;
        const mp = lado === "a" ? r.pa : r.pb, op = lado === "a" ? r.pb : r.pa, ms = lado === "a" ? r.sa : r.sb, os = lado === "a" ? r.sb : r.sa;
        const venceu = r.venc === eq.id, emp = !!r.empate, wo = !!j.wo;
        const pp = C.pontosDaPartida(esporte, j); const ptsJ = pp ? pp[eq.id] || 0 : 0;
        S.j++; lin.j++; if (wo) S.wo++;
        if (emp) S.e++; else if (venceu) { S.v++; lin.v++; } else { S.d++; lin.d++; }
        S.pts += ptsJ; lin.pts += ptsJ;
        const fase = C.faseEstat(j) || "—";
        const F = S.fases[fase] || (S.fases[fase] = { j: 0, v: 0, d: 0, pf: 0, pc: 0 }); F.j++; if (venceu) F.v++; else if (!emp) F.d++;
        const an = nome(adv), ak = chaveNome(an), A = S.adv[ak] || (S.adv[ak] = { nome: an, j: 0, v: 0, d: 0, sv: 0, sp: 0, pf: 0, pc: 0 }); A.j++; if (venceu) A.v++; else if (!emp) A.d++;
        if (!wo) {
          S.jp++; S.pf += mp; S.pc += op; lin.pf += mp; lin.pc += op; F.pf += mp; F.pc += op; A.pf += mp; A.pc += op;
          if (BIR) { S.sv += ms; S.sp += os; A.sv += ms; A.sp += os; if ((j.sets || []).filter(s => (s.a || 0) + (s.b || 0) > 0).length >= 3) { S.tb++; if (venceu) S.tbV++; } if (venceu && os === 0) S.v20++; if (!venceu && !emp && ms === 0) S.d02++; }
          const dif = mp - op;
          if (venceu && (!S.maiorV || dif > S.maiorV.dif)) S.maiorV = { dif, adv: an, placar: mp + " x " + op, onde: T.nome };
          if (!venceu && !emp && (!S.piorD || -dif > S.piorD.dif)) S.piorD = { dif: -dif, adv: an, placar: mp + " x " + op, onde: T.nome };
        }
        Object.entries(j.stats || {}).forEach(([aid, st]) => {
          if (!meus.has(aid)) return;
          const a = (eq.atletas || []).find(x => x.id === aid); const x = S.atl[chaveNome(a.nome)];
          x.p += st.p || 0; x.b += st.b || 0; x.as += st.as || 0; x.c3 = (x.c3 || 0) + (st.c3 || 0); x.c2 = (x.c2 || 0) + (st.c2 || 0); x.c1 = (x.c1 || 0) + (st.c1 || 0);
          x.ro = (x.ro || 0) + (st.ro || 0); x.rd = (x.rd || 0) + (st.rd || 0); x.rb = (x.rb || 0) + (st.rb || 0);
          if ((st.p || 0) + (st.b || 0) + (st.as || 0) + (st.ro || 0) + (st.rd || 0) + (st.rb || 0) > 0) x.j++;
        });
        // basquete: mesa (faltas, lances livres, tempos)
        const MS = !BIR && j.mesa ? resumoMesa(j) : null;
        if (MS) { const e = MS.eq[lado], M = S.mesa; M.jogos++; M.f += e.f; M.T += e.T; M.U += e.U; M.D += e.D; M.llc += e.llc; M.llt += e.llt; M.tempos += e.tempos; M.tec += e.tecC + e.tecB + e.tecD;
          Object.entries(MS.atl).forEach(([aid, x]) => { if (!meus.has(aid)) return; const a = (eq.atletas || []).find(y => y.id === aid); const A3 = S.atl[chaveNome(a.nome)];
            A3.f += x.f || 0; A3.llc += x.llc || 0; A3.llt += x.llt || 0; if (x.fora) M.exc++; }); }
        (j.sancoes || []).forEach(x => { if (x.l !== lado) return;
          if (x.tipo === "advDemora" || x.tipo === "penDemora") S.cart.demora++; else S.cart[x.tipo] = (S.cart[x.tipo] || 0) + 1;
          if (x.quem === "tec" || x.quem === "com") { if (x.tipo === "amarelo" || x.tipo === "vermelho" || x.tipo === "desq") S.cart.tec++; return; }
          const a = (eq.atletas || []).find(y => y.id === x.quem); if (!a) return; const A2 = S.atl[chaveNome(a.nome)]; if (x.tipo === "amarelo" || x.tipo === "desq") A2.am++; if (x.tipo === "vermelho" || x.tipo === "desq") A2.vm++; });
        contaEq.add(j.id);
        const parciais = BIR ? (j.sets || []).filter(s => (s.a || 0) + (s.b || 0) > 0).map(s => lado === "a" ? s.a + "-" + s.b : s.b + "-" + s.a).join(" ") : "";
        S.jogos.push({ ordem: S.jogos.length, tnome: T.nome, enome: lin.enome, data: et.data || "", fase, adv: an, venceu, emp, wo,
          placar: wo ? "W.O." : BIR ? ms + " x " + os : mp + " x " + op, parciais, pts: ptsJ });
      });
      if (lin.j) { S.etapas.push(lin); if (col && col.medalha && col.completa) S.medalhas[col.medalha - 1]++; }
    });
    (eq.atletas || []).forEach(a => { S.atl[chaveNome(a.nome)].jEq += contaEq.size; });
  });
  // sequências
  let seq = null, mV = 0, mD = 0, cV = 0, cD = 0;
  S.jogos.forEach(g => { if (g.emp) { cV = cD = 0; return; } if (g.venceu) { cV++; cD = 0; mV = Math.max(mV, cV); } else { cD++; cV = 0; mD = Math.max(mD, cD); } });
  const ult = [...S.jogos].reverse().filter(g => !g.emp); if (ult.length) { let n = 0; for (const g of ult) { if (g.venceu === ult[0].venceu) n++; else break; } seq = { v: ult[0].venceu, n }; }
  Object.assign(S, { maiorSeqV: mV, maiorSeqD: mD, seq, aprov: S.j ? S.v / S.j : 0 });
  return S;
}

// lista de equipes (nome) presentes nos dados
export function equipesDe(dados) {
  const m = new Map(); dados.forEach(({ T }) => (T.equipes || []).forEach(e => { const k = chaveNome(e.nome); if (k && !m.has(k)) m.set(k, e.nome); }));
  return [...m.entries()].map(([k, nome]) => ({ k, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// ---------- relatório (mesmos números da tela) ----------
export function spec(esporte, S, titulo) {
  const BIR = esporte === "biribol", ok = S.j > 0;
  const quad = [...(S.tecnico ? [["Técnico", S.tecnico, ""]] : []), ...(S.capitao ? [["Capitão", S.capitao, ""]] : []), ["Jogos", S.j, S.torneios + (S.torneios === 1 ? " torneio" : " torneios")], ["Vitórias", S.v, ok ? pct(S.aprov) + " de aproveitamento" : ""], ["Derrotas", S.d, S.e ? S.e + " empates" : ""]];
  if (BIR && S.pts) quad.push(["Pontos (regra da Liga)", S.pts, ok ? f1(S.pts / S.j) + " por jogo" : ""]);
  if (BIR) quad.push(["Sets", S.sv + "–" + S.sp, S.sv + S.sp ? pct(S.sv / (S.sv + S.sp)) + " vencidos" : ""]);
  quad.push(["Pontos feitos", S.pf, S.jp ? f1(S.pf / S.jp) + " por jogo" : ""], ["Pontos sofridos", S.pc, S.jp ? f1(S.pc / S.jp) + " por jogo" : ""], ["Saldo de pontos", sinal(S.pf - S.pc), ""]);
  if (BIR) quad.push(["Tiebreaks", S.tb, S.tb ? S.tbV + " vencidos" : ""], ["Vitórias por 2x0", S.v20, ""], ["Derrotas por 0x2", S.d02, ""]);
  if (BIR) { const dq = S.cart.desq || 0; quad.push(["Cartões", S.cart.amarelo + S.cart.vermelho + dq, S.cart.amarelo + " amarelo(s) · " + S.cart.vermelho + " vermelho(s) · " + (dq ? dq + " amarelo + vermelho · " : "") + S.cart.adv + " advertência(s)"]); }
  const M = S.mesa, MM = !BIR && M.jogos > 0;
  const tc = k => Object.values(S.atl).reduce((t, a) => t + (a[k] || 0), 0), C3 = tc("c3"), C2 = tc("c2"), C1 = tc("c1");
  if (!BIR && C3 + C2 + C1) quad.push(["Cestas de 3", C3, C3 * 3 + " pontos" + (S.j ? " · " + f1(C3 / S.j) + " por jogo" : "")], ["Cestas de 2", C2, C2 * 2 + " pontos"], ["Lances livres convertidos", C1, C1 + " pontos"]);
  if (MM) quad.push(["Faltas", M.f, f1(M.f / M.jogos) + " por jogo" + (M.T + M.U + M.D ? " · " + [M.T && M.T + " técnica(s)", M.U && M.U + " antidesportiva(s)", M.D && M.D + " desqualificante(s)"].filter(Boolean).join(" · ") : "")],
    ["Lances livres", M.llc + "/" + M.llt, M.llt ? pct(M.llc / M.llt) + " de aproveitamento" : ""], ["Tempos pedidos", M.tempos, f1(M.tempos / M.jogos) + " por jogo"],
    ["Técnico/banco", M.tec, "faltas técnicas" + (M.exc ? " · " + M.exc + " atleta(s) fora por 5 faltas/desq." : "")]);
  quad.push(["Medalhas", S.medalhas.reduce((a, b) => a + b, 0), S.medalhas.map((x, k) => x + " " + ["ouro", "prata", "bronze"][k]).join(" · ")],
    ["Maior vitória", S.maiorV ? "+" + S.maiorV.dif : "–", S.maiorV ? S.maiorV.placar + " x " + S.maiorV.adv : ""], ["Pior derrota", S.piorD ? "−" + S.piorD.dif : "–", S.piorD ? S.piorD.placar + " x " + S.piorD.adv : ""],
    ["Maior sequência de vitórias", S.maiorSeqV, ""], ["Sequência atual", S.seq ? S.seq.n + (S.seq.v ? " V" : " D") : "–", ""]);
  const colTxt = c => !c ? "–" : (c.medalha && c.completa ? MED[c.medalha - 1] + " " : "") + (c.serie != null ? C.SERIES[c.serie] + " · " + (c.rot || "") : (c.rot && c.rot !== "Fase de grupos" ? c.rot : c.pos + "º lugar")) + (c.completa ? "" : " (em andamento)");
  const fases = Object.entries(S.fases).sort((a, b) => C.ORDEM_FASES.indexOf(a[0]) - C.ORDEM_FASES.indexOf(b[0]));
  const advs = Object.values(S.adv).sort((a, b) => b.j - a.j || b.v - a.v || a.nome.localeCompare(b.nome, "pt-BR"));
  const atl = Object.values(S.atl).sort((a, b) => b.p - a.p || a.nome.localeCompare(b.nome, "pt-BR"));
  const RB = !BIR && atl.some(a => (a.ro || 0) + (a.rd || 0) + (a.rb || 0) > 0);
  return { titulo: titulo || "Estatísticas por equipe", sub: S.nome, blocos: [
    { t: "quadros", titulo: "Campanha", itens: quad },
    { t: "tabela", titulo: "Etapas e colocações", cab: ["Torneio · etapa", "Data", "J", "V", "D", ...(BIR && S.pts ? ["Pts"] : []), "PF", "PT", "Saldo", "Colocação"], esq: [0, BIR && S.pts ? 9 : 8],
      linhas: S.etapas.map(l => [l.tnome + " · " + l.enome, l.data ? l.data.split("-").reverse().join("/") : "", l.j, l.v, l.d, ...(BIR && S.pts ? [l.pts] : []), l.pf, l.pc, sinal(l.pf - l.pc), colTxt(l.col)]) },
    { t: "tabela", titulo: "Desempenho por fase", cab: ["Fase", "J", "V", "D", "%", "PF", "PT", "Saldo"], linhas: fases.map(([f, x]) => [f, x.j, x.v, x.d, pct(x.j ? x.v / x.j : 0), x.pf, x.pc, sinal(x.pf - x.pc)]) },
    { t: "tabela", titulo: "Confrontos", cab: ["Adversário", "J", "V", "D", ...(BIR ? ["Sets"] : []), "PF", "PT", "Saldo"], linhas: advs.map(a => [a.nome, a.j, a.v, a.d, ...(BIR ? [a.sv + "–" + a.sp] : []), a.pf, a.pc, sinal(a.pf - a.pc)]) },
    { t: "tabela", titulo: "Atletas", cab: ["Atleta", "Nº", "Jogos c/ estat.", "Pontos", BIR ? "Bloqueios" : "Tocos", "Assist.", "Média (pts/jogo da equipe)", ...(BIR ? [] : ["De 3", "De 2", "LL"]), ...(BIR ? ["Amarelos", "Vermelhos"] : []), ...(RB ? ["Reb. of.", "Reb. def.", "Roubos"] : []), ...(MM ? ["Faltas", "Lances livres"] : [])],
      linhas: atl.map(a => [a.nome + (a.cap ? " (C)" : ""), a.num ?? "", a.j, a.p, a.b, a.as, a.jEq ? f1(a.p / a.jEq) : "–", ...(BIR ? [] : [a.c3 || 0, a.c2 || 0, a.c1 || 0]), ...(BIR ? [a.am, a.vm] : []), ...(RB ? [a.ro || 0, a.rd || 0, a.rb || 0] : []), ...(MM ? [a.f, a.llt ? a.llc + "/" + a.llt + " (" + pct(a.llc / a.llt) + ")" : "–"] : [])]) },
    { t: "tabela", titulo: "Jogos", cab: ["Torneio · etapa", "Fase", "Adversário", "Resultado", "Placar", ...(BIR ? ["Sets"] : [])], esq: [0, 2],
      linhas: S.jogos.map(g => [g.tnome + " · " + g.enome, g.fase, g.adv, g.emp ? "Empate" : g.venceu ? "Vitória" : "Derrota", g.placar, ...(BIR ? [g.parciais] : [])]) }
  ] };
}


// ---------- atleta (puro) ----------
// atletas presentes nos dados (por nome normalizado), com as equipes em que aparece
export function atletasDe(dados, eqK) {
  const m = new Map();
  dados.forEach(({ T }) => (T.equipes || []).forEach(e => { if (eqK && chaveNome(e.nome) !== eqK) return;
    (e.atletas || []).forEach(a => { const k = chaveNome(a.nome); if (!k) return; const x = m.get(k) || { k, nome: a.nome, eqs: new Set() }; x.eqs.add(e.nome); m.set(k, x); }); }));
  return [...m.values()].map(x => ({ k: x.k, nome: x.nome, eqs: [...x.eqs] })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
const ORD_P = ["1Q", "2Q", "3Q", "4Q", "S1", "S2", "S3"];
export function calcularAtleta(esporte, dados, atlK, op = {}) {
  const BIR = esporte === "biribol";
  const A = { nome: "", nums: new Set(), eqs: new Set(), torneios: 0, jEq: 0, j: 0, v: 0, d: 0, e: 0, p: 0, b: 0, as: 0, c3: 0, c2: 0, c1: 0, ro: 0, rd: 0, rb: 0, f: 0, llc: 0, llt: 0, fora: 0, am: 0, vm: 0, adv: 0, cap: 0,
    melhor: null, jogos: [], advs: {}, etapas: [], per: {} };
  const ordemT = [...dados].sort((a, b) => (a.T.criado || 0) - (b.T.criado || 0) || String(a.T.nome).localeCompare(String(b.T.nome)));
  ordemT.forEach(({ T, jogos }) => {
    let contou = false;
    (T.equipes || []).forEach(eq => {
      const at = (eq.atletas || []).find(a => chaveNome(a.nome) === atlK); if (!at) return;
      if (!contou) { A.torneios++; contou = true; }
      A.nome = A.nome || at.nome; if (at.num != null && at.num !== "") A.nums.add(at.num); A.eqs.add(eq.nome);
      const nome = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "?";
      (T.etapas || []).forEach((et, ei) => {
        const meus = jogos.filter(j => j.etapa === ei && (j.a === eq.id || j.b === eq.id) && j.status === "encerrado" && j.a && j.b && !j.wo && (!op.dentro || op.dentro(j, et)));
        const lin = { tnome: T.nome, enome: et.nome || "Etapa " + (ei + 1), eq: eq.nome, j: 0, jEq: 0, p: 0, b: 0, as: 0 };
        meus.forEach(j => {
          const lado = j.a === eq.id ? "a" : "b", r = C.resultado(esporte, j), venceu = r.venc === eq.id, emp = !!r.empate;
          const st = (j.stats || {})[at.id] || {}, MS = !BIR && j.mesa ? resumoMesa(j) : null, mx = MS ? MS.atl[at.id] || null : null;
          const sanc = (j.sancoes || []).filter(x => x.l === lado && x.quem === at.id);
          const naMesa = !!(j.mesa && j.mesa.ini && (j.mesa.ini[lado] || []).includes(at.id)) || !!(j.mesa && (j.mesa.ev || []).some(e => e && e.t === "s" && e.entra === at.id));
          const jogou = (st.p || 0) + (st.b || 0) + (st.as || 0) + (st.ro || 0) + (st.rd || 0) + (st.rb || 0) > 0 || !!(mx && (mx.f || mx.llt)) || naMesa || sanc.length > 0;
          A.jEq++; lin.jEq++;
          if (!jogou) return;
          A.j++; lin.j++; if (emp) A.e++; else if (venceu) A.v++; else A.d++;
          if (eq.capitao === at.id) A.cap++;
          A.p += st.p || 0; A.b += st.b || 0; A.as += st.as || 0; A.c3 += st.c3 || 0; A.c2 += st.c2 || 0; A.c1 += st.c1 || 0; A.ro += st.ro || 0; A.rd += st.rd || 0; A.rb += st.rb || 0;
          lin.p += st.p || 0; lin.b += st.b || 0; lin.as += st.as || 0;
          Object.entries(st.pq || {}).forEach(([k, v]) => { const kk = /^P\d/.test(k) || k === "BO" ? "Prorrogação" : k; A.per[kk] = (A.per[kk] || 0) + (v || 0); });
          if (mx) { A.f += mx.f || 0; A.llc += mx.llc || 0; A.llt += mx.llt || 0; if (mx.fora) A.fora++; }
          sanc.forEach(x => { if (x.tipo === "amarelo" || x.tipo === "desq") A.am++; if (x.tipo === "vermelho" || x.tipo === "desq") A.vm++; if (x.tipo === "adv") A.adv++; });
          const advN = nome(lado === "a" ? j.b : j.a), ak = chaveNome(advN), D = A.advs[ak] || (A.advs[ak] = { nome: advN, j: 0, v: 0, p: 0, b: 0, as: 0 });
          D.j++; if (venceu) D.v++; D.p += st.p || 0; D.b += st.b || 0; D.as += st.as || 0;
          const mp = lado === "a" ? r.pa : r.pb, opp = lado === "a" ? r.pb : r.pa, ms = lado === "a" ? r.sa : r.sb, os = lado === "a" ? r.sb : r.sa;
          const g = { tnome: T.nome, enome: lin.enome, eq: eq.nome, data: j.data || et.data || "", fase: C.faseEstat(j) || "—", adv: advN, venceu, emp,
            placar: BIR ? ms + " x " + os : mp + " x " + opp, p: st.p || 0, b: st.b || 0, as: st.as || 0, c3: st.c3 || 0, c2: st.c2 || 0, c1: st.c1 || 0, ro: st.ro || 0, rd: st.rd || 0, rb: st.rb || 0,
            f: mx ? mx.f || 0 : null, ll: mx && mx.llt ? mx.llc + "/" + mx.llt : "", cart: sanc.filter(x => x.tipo !== "adv").map(x => ({ amarelo: "A", vermelho: "V", desq: "A+V", advDemora: "D", penDemora: "D" }[x.tipo] || "")).filter(Boolean).join(" ") };
          A.jogos.push(g);
          if (!A.melhor || g.p > A.melhor.p) A.melhor = g;
        });
        if (lin.jEq) A.etapas.push(lin);
      });
    });
  });
  A.nums = [...A.nums]; A.eqs = [...A.eqs]; A.aprov = A.j ? A.v / A.j : 0;
  return A;
}
export function specAtleta(esporte, A, titulo) {
  const BIR = esporte === "biribol", pj = v => A.j ? f1(v / A.j) + " por jogo" : "";
  const quad = [["Equipe" + (A.eqs.length > 1 ? "s" : ""), A.eqs.join(", ") || "–", A.nums.length ? "nº " + A.nums.join(", ") : ""],
    ["Jogos", A.j, A.jEq !== A.j ? "de " + A.jEq + " da equipe" : A.torneios + (A.torneios === 1 ? " torneio" : " torneios")],
    ["Vitórias", A.v, A.j ? pct(A.aprov) + " dos jogos em que jogou" : ""],
    ["Pontos", A.p, pj(A.p)], [BIR ? "Bloqueios" : "Tocos", A.b, pj(A.b)], ["Assistências", A.as, pj(A.as)]];
  if (!BIR && A.c3 + A.c2 + A.c1) quad.push(["Cestas de 3", A.c3, A.c3 * 3 + " pontos"], ["Cestas de 2", A.c2, A.c2 * 2 + " pontos"], ["Lances livres convertidos", A.c1, A.c1 + " pontos"]);
  if (!BIR && A.ro + A.rd + A.rb) quad.push(["Rebotes", A.ro + A.rd, A.ro + " ofensivos · " + A.rd + " defensivos · " + pj(A.ro + A.rd)], ["Roubadas de bola", A.rb, pj(A.rb)]);
  if (!BIR && A.llt) quad.push(["Lances livres (mesa)", A.llc + "/" + A.llt, pct(A.llc / A.llt) + " de aproveitamento"]);
  if (!BIR && A.jogos.some(g => g.f != null)) quad.push(["Faltas", A.f, pj(A.f) + (A.fora ? " · " + A.fora + " vez(es) fora por 5 faltas/desq." : "")]);
  if (BIR) quad.push(["Cartões", A.am + A.vm, A.am + " amarelo(s) · " + A.vm + " vermelho(s)" + (A.adv ? " · " + A.adv + " advertência(s)" : "")]);
  if (A.cap) quad.push(["Capitão", A.cap, A.cap === 1 ? "jogo" : "jogos"]);
  quad.push(["Melhor jogo", A.melhor ? A.melhor.p + " pts" : "–", A.melhor ? "x " + A.melhor.adv + " (" + A.melhor.placar + ")" : ""]);
  const per = Object.entries(A.per).sort((a, b) => (ORD_P.indexOf(a[0]) + 1 || 99) - (ORD_P.indexOf(b[0]) + 1 || 99));
  const advs = Object.values(A.advs).sort((a, b) => b.j - a.j || b.p - a.p);
  const bl = [{ t: "quadros", titulo: "Números do atleta", itens: quad }];
  if (A.jogos.length >= 2) bl.push({ t: "barras", titulo: "Pontos por jogo (do mais antigo ao mais recente)", itens: A.jogos.slice(-20).map(g => ({ nome: g.adv, sub: g.fase, v: g.p, txt: String(g.p), extra: g.emp ? "E" : g.venceu ? "V" : "D" })) });
  if (per.length) bl.push({ t: "tabela", titulo: BIR ? "Pontos por set" : "Pontos por quarto", cab: [BIR ? "Set" : "Quarto", "Pontos", "Média"], linhas: per.map(([k, v]) => [k.replace(/^S(\d)$/, "$1º set").replace(/^(\d)Q$/, "$1º quarto"), v, A.j ? f1(v / A.j) : "–"]) });
  bl.push({ t: "tabela", titulo: "Por torneio · etapa", cab: ["Torneio · etapa", "Equipe", "Jogos", "Pontos", BIR ? "Bloq." : "Tocos", "Assist.", "Média"], esq: [0, 1],
    linhas: A.etapas.map(l => [l.tnome + " · " + l.enome, l.eq, l.j + (l.j !== l.jEq ? "/" + l.jEq : ""), l.p, l.b, l.as, l.j ? f1(l.p / l.j) : "–"]) });
  bl.push({ t: "tabela", titulo: "Contra cada adversário", cab: ["Adversário", "Jogos", "V", "Pontos", BIR ? "Bloq." : "Tocos", "Assist.", "Média"], linhas: advs.map(a => [a.nome, a.j, a.v, a.p, a.b, a.as, f1(a.p / a.j)]) });
  bl.push({ t: "tabela", titulo: "Jogo a jogo", cab: ["Torneio · etapa", "Fase", "Adversário", "Resultado", "Placar", "Pts", BIR ? "Bloq." : "Toco", "Ast", ...(BIR ? ["Cartões"] : ["De 3", "De 2", "LL", "Faltas", ...(A.ro + A.rd + A.rb ? ["Reb. of.", "Reb. def.", "Roubos"] : [])])], esq: [0, 2],
    linhas: A.jogos.map(g => [g.tnome + " · " + g.enome, g.fase, g.adv, g.emp ? "Empate" : g.venceu ? "Vitória" : "Derrota", g.placar, g.p, g.b, g.as, ...(BIR ? [g.cart] : [g.c3, g.c2, g.ll || g.c1, g.f == null ? "" : g.f, ...(A.ro + A.rd + A.rb ? [g.ro, g.rd, g.rb] : [])])]) });
  return { titulo: titulo || "Estatísticas do atleta", sub: A.nome, blocos: bl };
}

// ---------- tendência e comparação ----------
const CSS2 = `.eqx-per{grid-column:1/-1;margin-top:4px}.eqx-up{color:var(--ok,#2a9d55);font-weight:700}.eqx-dn{color:var(--danger,#d64545);font-weight:700}
.eqx-svg{width:100%;height:auto;display:block}.eqx-svg text{font:600 11px system-ui,sans-serif;fill:currentColor}.eqx-svg .gr{stroke:currentColor;opacity:.15}`;
export function tendenciaEtapas(S) {
  const ts = e => tsDeIso(e.data || "") || 0;
  return [...S.etapas].sort((a, b) => (ts(a) || a.cri) - (ts(b) || b.cri) || a.ei - b.ei).map(e => ({ rot: (e.data ? e.data.slice(8, 10) + "/" + e.data.slice(5, 7) + " " : "") + (/^etapa (única|unica|\d+)$/i.test(e.enome) ? e.tnome : e.enome), tnome: e.tnome,
    ap: e.j ? e.v / e.j : 0, pos: e.col && e.col.pos ? e.col.pos : null, colTxt: e.col ? (e.col.rot && e.col.rot !== "Fase de grupos" ? e.col.rot : e.col.pos ? e.col.pos + "º" : "") : "" }));
}
function graficoTend(t) {
  const NS = "http://www.w3.org/2000/svg", S2 = (tag, a, ...k) => { const e = document.createElementNS(NS, tag); for (const [x, v] of Object.entries(a || {})) e.setAttribute(x, v); k.forEach(c => e.append(c)); return e; };
  const W = Math.max(320, Math.min(900, 70 * t.length + 60)), H = 270, L = 40, R = 14, T = 16, B = 88, cw = (W - L - R) / t.length;
  const maxPos = Math.max(4, ...t.map(e => e.pos || 0));
  const svg = S2("svg", { class: "eqx-svg", viewBox: `0 0 ${W} ${H}`, style: "max-width:" + W + "px", role: "img", "aria-label": "Aproveitamento e colocação por etapa" });
  [0, .5, 1].forEach(v => { const y = T + (H - T - B) * (1 - v); svg.append(S2("line", { x1: L, x2: W - R, y1: y, y2: y, class: "gr" }), S2("text", { x: L - 6, y: y + 4, "text-anchor": "end" }, Math.round(v * 100) + "%")); });
  const pts = [];
  t.forEach((e, i) => { const x = L + cw * i + cw / 2, hgt = (H - T - B) * e.ap, y = H - B - hgt;
    svg.append(S2("rect", { x: x - cw * 0.28, y, width: cw * 0.56, height: Math.max(1, hgt), rx: 4, fill: "var(--accent)", opacity: ".75" }, S2("title", {}, e.rot + ": " + Math.round(e.ap * 100) + "% · " + (e.colTxt || "-"))));
    const lb = S2("text", { x, y: H - B + 14, "text-anchor": "end", transform: `rotate(-35 ${x} ${H - B + 14})` }, e.rot.length > 22 ? e.rot.slice(0, 21) + "…" : e.rot); svg.append(lb);
    if (e.pos) pts.push([x, T + 6 + (H - T - B - 12) * ((e.pos - 1) / Math.max(1, maxPos - 1 || 1)), e.pos]); });
  if (pts.length) { svg.append(S2("polyline", { points: pts.map(p => p[0] + "," + p[1]).join(" "), fill: "none", stroke: "currentColor", "stroke-width": 2, opacity: ".8" }));
    pts.forEach(p => svg.append(S2("circle", { cx: p[0], cy: p[1], r: 5, fill: "var(--hi,#f6d20b)", stroke: "currentColor", "stroke-width": 1.5 }), S2("text", { x: p[0], y: p[1] - 9, "text-anchor": "middle" }, p[2] + "º"))); }
  return h("div", { style: "overflow-x:auto" }, svg);
}
export function blocoCmp(esporte, SB, SA, fB, fA) {
  const BIR = esporte === "biribol", pj = (S, k) => S.j ? S[k] / S.j : null, pjp = (S, k) => S.jp ? S[k] / S.jp : null;
  const lin = [["Jogos", SB.j, SA.j, null], ["Aproveitamento (vitórias)", SB.j ? SB.v / SB.j : null, SA.j ? SA.v / SA.j : null, "%"]];
  if (BIR && (SA.pts || SB.pts)) lin.push(["Pontos da Liga por jogo", pj(SB, "pts"), pj(SA, "pts"), "n"]);
  if (BIR) lin.push(["Sets vencidos", SB.sv + SB.sp ? SB.sv / (SB.sv + SB.sp) : null, SA.sv + SA.sp ? SA.sv / (SA.sv + SA.sp) : null, "%"]);
  lin.push(["Pontos feitos por jogo", pjp(SB, "pf"), pjp(SA, "pf"), "n"], ["Pontos sofridos por jogo", pjp(SB, "pc"), pjp(SA, "pc"), "n-"], ["Saldo por jogo", SB.jp ? (SB.pf - SB.pc) / SB.jp : null, SA.jp ? (SA.pf - SA.pc) / SA.jp : null, "s"],
    ["Medalhas", SB.medalhas.reduce((a, b) => a + b, 0), SA.medalhas.reduce((a, b) => a + b, 0), null]);
  const fmt = (v, t) => v == null ? "–" : t === "%" ? pct(v) : t === "n" || t === "n-" || t === "s" ? f1(v) : String(v);
  const dif = (b, a, t) => { if (a == null || b == null || !SA.j || !SB.j) return "–"; if (t === "%") { const p = Math.round((a - b) * 100); return (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(p) + " p.p."; }
    const d = a - b; return t ? (d > 0 ? "+" : d < 0 ? "−" : "") + f1(Math.abs(d)) : (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d); };
  const inv = new Set(["Pontos sofridos por jogo"]);
  return { t: "tabela", titulo: "Comparação de períodos: antes = " + fB.rot + " · agora = " + fA.rot, cab: ["Indicador", "Antes", "Agora", "Diferença"], esq: [0],
    linhas: lin.map(([r, b, a, t]) => [r, fmt(b, t), fmt(a, t), dif(b, a, t)]), bom: (r, v) => (String(v).startsWith("+")) !== inv.has(r) };
}

// ---------- tela ----------
export function montarEstatEquipe(ctx) {
  const { db, esporte } = ctx, { collection, onSnapshot } = ctx.fs, BIR = esporte === "biribol";
  const st = { col: ctx.fontes[0][0], torneios: null, erro: false, selT: null, selEq: null, modo: "equipe", selAtl: null, selJogo: "", eqAtl: "", jogos: {}, subs: {}, unsubT: null, gerando: false };
  const render = () => ctx.render();
  const PER = criarPeriodo({ chave: "eqx-" + esporte, aoMudar: () => render() });
  const dentroDe = f => (j, et) => { const t = tsDeIso(j.data || et.data || ""); return f.ini === -Infinity && f.fim === Infinity ? true : t > 0 && t >= f.ini && t <= f.fim; };
  if (!document.getElementById("eqx2-css")) document.head.append(h("style", { id: "eqx2-css", text: CSS2 }));
  function trocarFonte(col) {
    if (st.unsubT) st.unsubT(); Object.values(st.subs).forEach(u => u()); Object.assign(st, { col, torneios: null, erro: false, selT: null, jogos: {}, subs: {} });
    st.unsubT = onSnapshot(collection(db, col), s => { st.torneios = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.criado || 0) - (a.criado || 0)); render(); },
      e => { console.error(e); st.torneios = []; st.erro = true; render(); });
  }
  function seguir(tid) {
    if (st.subs[tid]) return;
    st.subs[tid] = onSnapshot(collection(db, st.col, tid, "jogos"), s => { st.jogos[tid] = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => { console.error(e); st.jogos[tid] = []; render(); });
  }

  // partidas encerradas de uma equipe (eqK) ou de um jogador (atlK) nos dados
  function partidasDe(dados, ok) {
    const out = [];
    dados.forEach(({ T, jogos }) => { const nm = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "?";
      jogos.forEach(j => { if (j.status !== "encerrado" || !j.a || !j.b || j.wo) return;
        const ea = (T.equipes || []).find(e => e.id === j.a), eb = (T.equipes || []).find(e => e.id === j.b); if (!ok(ea, eb)) return;
        const r = C.resultado(esporte, j), pl = BIR ? r.sa + " x " + r.sb : r.pa + " x " + r.pb, dt = j.data || ((T.etapas || [])[j.etapa] || {}).data || "";
        out.push({ k: j._tid + ":" + j.id, dt, txt: (dt ? dt.slice(8, 10) + "/" + dt.slice(5, 7) + " · " : "") + (C.faseEstat(j) || "") + " · " + nm(j.a) + " " + pl + " " + nm(j.b) + (st.selT === "todos" ? " (" + (T.nome || "") + ")" : "") }); }); });
    return out.sort((a, b) => String(a.dt).localeCompare(String(b.dt)));
  }
  function seletorPartida(parts) {
    if (st.selJogo && !parts.some(x => x.k === st.selJogo)) st.selJogo = "";
    return h("label", { class: "t-lbl eqx-per" }, "Partida", h("select", { onchange: e => { st.selJogo = e.target.value; render(); } },
      h("option", { value: "", selected: !st.selJogo }, "Geral (todas as partidas · " + parts.length + ")"),
      parts.map(x => h("option", { value: x.k, selected: st.selJogo === x.k }, x.txt))));
  }
  const filtro = f => { const d = dentroDe(f); return (j, et) => (!st.selJogo || (j._tid + ":" + j.id) === st.selJogo) && (st.selJogo ? true : d(j, et)); };
  const rotPartida = parts => { const x = parts.find(p => p.k === st.selJogo); return x ? " · Partida: " + x.txt : ""; };
  let iniciado = false;
  function tela() {
    if (!iniciado) { iniciado = true; trocarFonte(st.col); }
    const w = h("section", { class: "t-col eqx" });
    if (ctx.fontes.length > 1) w.append(h("div", { class: "eqx-fontes" }, ctx.fontes.map(([c, t]) => h("button", { type: "button", "aria-pressed": String(st.col === c), onclick: () => { trocarFonte(c); render(); } }, t))));
    if (!st.torneios) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Lendo os torneios…" }))); return w; }
    if (!st.torneios.length) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: st.erro ? "Não deu para ler os torneios desta fonte agora." : "Ainda não há torneios aqui." }))); return w; }
    const reais = st.torneios.filter(t => !t.demo), base = reais.length ? reais : st.torneios;
    if (!st.selT) { const at = ctx.torneioAtual && ctx.torneioAtual(); st.selT = at && st.torneios.some(t => t.id === at) ? at : "todos"; }
    const lista = st.selT === "todos" ? base : st.torneios.filter(t => t.id === st.selT);
    lista.forEach(t => seguir(t.id));
    const dados = lista.filter(t => st.jogos[t.id]).map(t => ({ T: { ...t, equipes: t.equipes || [], etapas: t.etapas || [] }, jogos: st.jogos[t.id].map(j => ({ ...j, _tid: t.id })) }));
    const eqs = equipesDe(lista.map(t => ({ T: { equipes: t.equipes || [] } })));
    if (!st.selEq || !eqs.some(e => e.k === st.selEq)) st.selEq = ((ctx.preferir && eqs.find(e => ctx.preferir.test(e.nome))) || eqs[0] || {}).k || null;
    w.append(h("div", { class: "chips eqx-modo", role: "group", "aria-label": "Ver estatísticas de" },
      [["equipe", "🛡 Uma equipe"], ["atleta", "👤 Um jogador"]].map(([m, t]) => h("button", { type: "button", "aria-pressed": String(st.modo === m), onclick: () => { st.modo = m; render(); } }, t))));
    if (st.modo === "atleta") return telaAtleta(w, lista, dados, reais, base, eqs);
    let partsEq = [];
    w.append(h("div", { class: "t-card eqx-filtros" },
      h("label", { class: "t-lbl" }, "Torneio", h("select", { onchange: e => { st.selT = e.target.value; render(); } },
        h("option", { value: "todos", selected: st.selT === "todos" }, "Todos os torneios" + (reais.length && reais.length < st.torneios.length ? " (sem demonstração)" : "") + " · " + base.length),
        st.torneios.map(t => h("option", { value: t.id, selected: st.selT === t.id }, t.nome || "Torneio")))),
      h("label", { class: "t-lbl" }, "Equipe", h("select", { onchange: e => { st.selEq = e.target.value; st.selJogo = ""; render(); } }, eqs.map(e => h("option", { value: e.k, selected: st.selEq === e.k }, e.nome)))),
      seletorPartida(partsEq = partidasDe(dados, (a, b) => [a, b].some(e => e && chaveNome(e.nome) === st.selEq))),
      st.selJogo ? null : h("div", { class: "eqx-per" }, PER.el())));
    if (dados.length < lista.length) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Lendo os jogos… (" + dados.length + " de " + lista.length + " torneios)" }))); return w; }
    if (!st.selEq) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Nenhuma equipe cadastrada." }))); return w; }
    const fA = PER.A(), fB = PER.B();
    const S = calcular(esporte, dados, st.selEq, { dentro: filtro(fA) }), R = spec(esporte, S, ctx.titulo);
    const SB = fB && !st.selJogo ? calcular(esporte, dados, st.selEq, { dentro: dentroDe(fB) }) : null;
    const tNome = (st.selT === "todos" ? "Todos os torneios" : (st.torneios.find(t => t.id === st.selT) || {}).nome) + (st.selJogo ? rotPartida(partsEq) : isFinite(fA.ini) || isFinite(fA.fim) ? " · " + fA.rot : "");
    R.sub = S.nome + " · " + tNome;
    const tend = tendenciaEtapas(S), Rrel = { ...R, blocos: [...R.blocos] };
    if (tend.length >= 2) Rrel.blocos.splice(1, 0, { t: "barras", titulo: "Tendência: aproveitamento por etapa (do mais antigo ao mais recente)", itens: tend.map(e => ({ nome: e.rot, v: Math.round(e.ap * 100), txt: pct(e.ap), extra: e.colTxt })) });
    if (SB) Rrel.blocos.splice(1, 0, blocoCmp(esporte, SB, S, fB, fA));
    w.append(botoesRelatorio(Rrel, ctx, st));
    if (!S.j) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: S.nome + " ainda não tem jogos encerrados neste filtro." }))); return w; }
    // campanha
    w.append(h("div", { class: "t-card" }, h("h3", { text: S.nome }), h("p", { class: "cap", text: tNome }),
      h("div", { class: "eqx-tiles" }, R.blocos[0].itens.map(([a, b, c]) => h("div", { class: "eqx-tile" }, h("span", { text: a }), h("b", { text: b }), c && h("small", { text: c }))))));
    // comparação entre períodos
    if (SB) { const B = blocoCmp(esporte, SB, S, fB, fA);
      w.append(h("div", { class: "t-card" }, h("h3", { text: "⇄ Comparação de períodos" }), h("p", { class: "cap", text: "Antes = " + fB.rot + " · Agora = " + fA.rot }),
        h("div", { class: "eqx-tab" }, h("table", { class: "t-tab t-tab-lg" }, h("thead", null, h("tr", null, B.cab.map((c, i) => h("th", { class: i ? null : "l", text: c })))),
          h("tbody", null, B.linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: i === 0 ? "l" : i === 3 && /^[+−-]/.test(String(v)) ? (B.bom(l[0], v) ? "eqx-up" : "eqx-dn") : null, text: v }))))))))); }
    // tendência por etapa
    if (tend.length >= 2) w.append(h("div", { class: "t-card" }, h("h3", { text: "📈 Tendência por etapa" }), h("p", { class: "cap", text: "Do mais antigo ao mais recente. Barras = aproveitamento (vitórias / jogos); linha = colocação (1º no alto)." }), graficoTend(tend)));
    // forma
    w.append(h("div", { class: "t-card" }, h("h3", { text: "Últimos jogos" }), h("p", { class: "cap", text: "Do mais antigo ao mais recente · maior sequência: " + S.maiorSeqV + " vitórias e " + S.maiorSeqD + " derrotas" }),
      h("div", { class: "eqx-forma" }, S.jogos.slice(-15).map(g => h("span", { class: g.emp ? "e" : g.venceu ? "v" : "d", title: (g.venceu ? "Vitória " : g.emp ? "Empate " : "Derrota ") + g.placar + " x " + g.adv, text: g.emp ? "E" : g.venceu ? "V" : "D" })))));
    // tabelas
    R.blocos.slice(1).forEach(b => w.append(h("div", { class: "t-card" }, h("h3", { text: b.titulo }),
      b.linhas.length ? h("div", { class: "eqx-tab" }, h("table", { class: "t-tab t-tab-lg" },
        h("thead", null, h("tr", null, b.cab.map((c, i) => h("th", { class: (b.esq || [0]).includes(i) ? "l" : null, text: c })))),
        h("tbody", null, b.linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: ((b.esq || [0]).includes(i) ? "l" : "") + (String(v) === "Vitória" ? " v" : String(v) === "Derrota" ? " d" : "") || null, text: v == null ? "–" : v }))))))) : h("p", { class: "cap", text: "Sem dados." }))));
    return w;
  }
  function telaAtleta(w, lista, dados, reais, base, eqs) {
    const atls = atletasDe(lista.map(t => ({ T: { equipes: t.equipes || [] } })), st.eqAtl || null);
    if (st.selAtl && !atls.some(a => a.k === st.selAtl)) st.selAtl = null;
    if (!st.selAtl && atls.length) { const pref = ctx.preferir && atls.find(a => a.eqs.some(n => ctx.preferir.test(n))); st.selAtl = (pref || atls[0]).k; }
    const temAtl = e => !!(e && (e.atletas || []).some(a => chaveNome(a.nome) === st.selAtl));
    const parts = st.selAtl ? partidasDe(dados, (a, b) => temAtl(a) || temAtl(b)) : [];
    w.append(h("div", { class: "t-card eqx-filtros" },
      h("label", { class: "t-lbl" }, "Torneio", h("select", { onchange: e => { st.selT = e.target.value; render(); } },
        h("option", { value: "todos", selected: st.selT === "todos" }, "Todos os torneios" + (reais.length && reais.length < st.torneios.length ? " (sem demonstração)" : "") + " · " + base.length),
        st.torneios.map(t => h("option", { value: t.id, selected: st.selT === t.id }, t.nome || "Torneio")))),
      h("label", { class: "t-lbl" }, "Equipe (para achar o jogador)", h("select", { onchange: e => { st.eqAtl = e.target.value; st.selAtl = null; render(); } },
        h("option", { value: "", selected: !st.eqAtl }, "Todas as equipes"), eqs.map(e => h("option", { value: e.k, selected: st.eqAtl === e.k }, e.nome)))),
      h("label", { class: "t-lbl eqx-per" }, "Jogador", h("select", { onchange: e => { st.selAtl = e.target.value; st.selJogo = ""; render(); } },
        atls.map(a => h("option", { value: a.k, selected: st.selAtl === a.k }, a.nome + (st.eqAtl ? "" : " · " + a.eqs.join(", ")))))),
      seletorPartida(parts),
      st.selJogo ? null : h("div", { class: "eqx-per" }, PER.el())));
    if (dados.length < lista.length) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Lendo os jogos… (" + dados.length + " de " + lista.length + " torneios)" }))); return w; }
    if (!st.selAtl) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Nenhum atleta cadastrado." }))); return w; }
    const fA = PER.A(), A = calcularAtleta(esporte, dados, st.selAtl, { dentro: filtro(fA) }), R = specAtleta(esporte, A, ctx.tituloAtleta);
    const tNome = (st.selT === "todos" ? "Todos os torneios" : (st.torneios.find(t => t.id === st.selT) || {}).nome) + (st.selJogo ? rotPartida(parts) : isFinite(fA.ini) || isFinite(fA.fim) ? " · " + fA.rot : "");
    R.sub = A.nome + " · " + tNome;
    w.append(botoesRelatorio(R, ctx, st));
    if (!A.j) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: A.nome + " ainda não tem jogos encerrados com participação neste filtro." }))); return w; }
    w.append(h("div", { class: "t-card" }, h("h3", { text: "👤 " + A.nome }), h("p", { class: "cap", text: tNome }),
      h("div", { class: "eqx-tiles" }, R.blocos[0].itens.map(([a, b, c]) => h("div", { class: "eqx-tile" }, h("span", { text: a }), h("b", { text: b }), c && h("small", { text: c }))))));
    R.blocos.slice(1).forEach(b => {
      if (b.t === "barras") { const mx = Math.max(1, ...b.itens.map(i => i.v));
        w.append(h("div", { class: "t-card" }, h("h3", { text: b.titulo }), h("div", { class: "eqx-barras" }, b.itens.map(i => h("div", { class: "eqx-bar" },
          h("span", { class: "eqx-bar-n", text: i.nome }), h("span", { class: "eqx-bar-t" }, h("i", { class: i.extra === "V" ? "v" : i.extra === "D" ? "d" : "e", style: "width:" + Math.max(2, i.v / mx * 100) + "%" })), h("b", { text: i.txt })))))); return; }
      w.append(h("div", { class: "t-card" }, h("h3", { text: b.titulo }),
        b.linhas.length ? h("div", { class: "eqx-tab" }, h("table", { class: "t-tab t-tab-lg" },
          h("thead", null, h("tr", null, b.cab.map((c, i) => h("th", { class: (b.esq || [0]).includes(i) ? "l" : null, text: c })))),
          h("tbody", null, b.linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: ((b.esq || [0]).includes(i) ? "l" : "") + (String(v) === "Vitória" ? " v" : String(v) === "Derrota" ? " d" : "") || null, text: v == null || v === "" ? "–" : v }))))))) : h("p", { class: "cap", text: "Nada neste filtro." }))); });
    return w;
  }
  // abrir já numa equipe ou num jogador (atalho da aba Estatísticas)
  function abrir(o = {}) { st.selJogo = o.jogo || ""; if (o.modo) st.modo = o.modo; if (o.torneio) st.selT = o.torneio; if (o.eq) { st.selEq = chaveNome(o.eq); st.eqAtl = chaveNome(o.eq); } if (o.atl) st.selAtl = chaveNome(o.atl); }
  return { tela, abrir };
}

// botões de relatório (também usados pelas outras abas de estatísticas)
export function botoesRelatorio(R, ctx, st = {}) {
  const gerar = async (fn, tipo) => {
    if (st.gerando) return; st.gerando = true;
    try { ctx.toast("Gerando " + tipo + "…"); await fn(R, ctx.marca); }
    catch (e) { console.error(e); ctx.toast("Não deu para gerar o " + tipo + ". Confira a internet."); }
    finally { st.gerando = false; }
  };
  return h("div", { class: "eqx-rel" }, h("span", { class: "cap", text: "Relatório desta aba:" }),
    h("button", { type: "button", class: "ghost t-mini", onclick: () => gerar(ctx.X.estatPDF, "PDF") }, "📄 PDF"),
    h("button", { type: "button", class: "ghost t-mini", onclick: () => gerar(ctx.X.estatXLSX, "Excel") }, "📊 Excel"));
}
