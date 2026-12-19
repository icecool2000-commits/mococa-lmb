// ⭐ Highlights automáticos do torneio: prêmios dos jogadores (MVP, cestinha, recordes, bolas de 3, assistências,
// tocos/bloqueios, rebotes, roubadas, lance livre), seleção do torneio, prêmios e cartão de cada equipe e os momentos
// dos jogos (mais disputado, viradas, prorrogação/tiebreak, maior placar). Tudo calculado das súmulas, sem nada a
// preencher. Mesmo arquivo nos apps (Mococa LMB em js/); as artes para as redes ficam em social.js (gerarHighlights).
import * as C from "./torneio-core.js";
import * as BQ from "./basquete.js";

const fmt1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
const pct = v => Math.round(v * 100) + "%";

// ordem dos jogos no tempo (data, horário, número)
export function chaveTempo(T, j) { const et = (T.etapas || [])[j.etapa] || {}; return [j.data || et.data || "9999-99-99", j.hora || et.hora || "99:99", String(j.etapa || 0).padStart(2, "0"), String(j.num || 0).padStart(4, "0"), j.id].join("|"); }
export const diaDe = (T, j) => j.data || ((T.etapas || [])[j.etapa] || {}).data || "";

// opções do filtro: todo o torneio, último dia de jogos, cada etapa e cada dia
export function filtros(T, jogos) {
  const enc = jogos.filter(j => j.status === "encerrado" && !j.wo && !j.previsto);
  const dias = [...new Set(enc.map(j => diaDe(T, j)).filter(Boolean))].sort();
  const br = s => { const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };
  const out = [{ v: "tudo", t: "Todo o torneio" }];
  if (dias.length > 1) out.push({ v: "ultimo", t: "Último dia de jogos (" + br(dias[dias.length - 1]) + ")" });
  if ((T.etapas || []).length > 1) T.etapas.forEach((et, i) => out.push({ v: "e:" + i, t: et.nome || (i + 1) + "ª etapa" }));
  if (dias.length > 1) dias.slice().reverse().forEach(d => out.push({ v: "d:" + d, t: "Jogos de " + br(d) }));
  return out;
}
export function rotuloFiltro(T, jogos, f) { const o = filtros(T, jogos).find(x => x.v === f); return o ? o.t : "Todo o torneio"; }
function aplicar(T, jogos, f) {
  const enc = jogos.filter(j => j.status === "encerrado" && !j.wo && !j.previsto);
  if (!f || f === "tudo") return enc;
  if (f === "ultimo") { const dias = enc.map(j => diaDe(T, j)).filter(Boolean).sort(); const d = dias[dias.length - 1]; return d ? enc.filter(j => diaDe(T, j) === d) : enc; }
  if (f.startsWith("e:")) return enc.filter(j => (j.etapa || 0) === +f.slice(2));
  if (f.startsWith("d:")) return enc.filter(j => diaDe(T, j) === f.slice(2));
  return enc;
}

// maior desvantagem que o vencedor tirou: basquete pelo placar corrido (j.marc) ou, sem ele, pelo fim de cada período;
// biribol = perdeu o 1º set e virou
function virada(esporte, j, r) {
  if (!r.venc || r.empate) return null;
  const lv = r.venc === j.a ? "a" : "b";
  if (esporte === "biribol") { const s0 = (j.sets || [])[0]; if (!s0) return null; const perdeu1 = lv === "a" ? (s0.a || 0) < (s0.b || 0) : (s0.b || 0) < (s0.a || 0); return perdeu1 ? { tipo: "set", txt: "perdeu o 1º set (" + (lv === "a" ? s0.a + "–" + s0.b : s0.b + "–" + s0.a) + ") e virou" } : null; }
  let pa = 0, pb = 0, pior = 0, quando = "";
  if ((j.marc || []).length) {
    j.marc.forEach(m => { if (m.l === "a") pa += m.v || 0; else pb += m.v || 0; const d = lv === "a" ? pb - pa : pa - pb; if (d > pior) { pior = d; quando = m.q || ""; } });
  } else (j.periodos || []).forEach(p => { if (!p || p.n === "BO") return; pa += p.a || 0; pb += p.b || 0; const d = lv === "a" ? pb - pa : pa - pb; if (d > pior) { pior = d; quando = p.n || ""; } });
  return pior >= 5 ? { tipo: "pts", dif: pior, txt: "chegou a perder por " + pior + (quando ? " (" + quando + ")" : "") + " e virou" } : null;
}

// x = { T, jogos, esporte, filtro }
export function calcular(x) {
  const { T, esporte } = x, BIR = esporte === "biribol", js = aplicar(T, x.jogos || [], x.filtro).sort((a, b) => chaveTempo(T, a) < chaveTempo(T, b) ? -1 : 1);
  const eqDe = id => (T.equipes || []).find(e => e.id === id);
  const atl = {}; // aid → números somados
  const base = (a, e) => ({ id: a.id, nome: a.nome, num: a.num, cap: e.capitao === a.id, e, jogos: 0, v: 0, p: 0, b: 0, as: 0, c1: 0, c2: 0, c3: 0, ro: 0, rd: 0, rb: 0, f: 0, llc: 0, llt: 0, am: 0, vm: 0, maior: 0, maiorJ: null, pq: {} });
  (T.equipes || []).forEach(e => (e.atletas || []).forEach(a => atl[a.id] = base(a, e)));
  const eqs = {}; (T.equipes || []).forEach(e => eqs[e.id] = { e, j: 0, v: 0, d: 0, emp: 0, pf: 0, pc: 0, sets: 0, tb: 0, tbv: 0, c3: 0, b: 0, as: 0, reb: 0, rb: 0, seq: 0, seqMax: 0, maiorVit: null, piorDer: null, hist: [] });
  const momentos = [];
  let maisDisputado = null, maiorPlacar = null, maiorTotal = null, recordeInd = null;
  js.forEach(j => {
    const r = C.resultado(esporte, j), MS = !BIR && j.mesa ? (() => { try { return BQ.resumo(j); } catch (e) { return null; } })() : null;
    [["a", j.a, r.pa, r.pb], ["b", j.b, r.pb, r.pa]].forEach(([l, id, pf, pc]) => {
      const E = eqs[id]; if (!E) return; E.j++; E.pf += pf; E.pc += pc;
      const venc = r.venc === id, emp = r.empate; if (venc) { E.v++; E.seq++; E.seqMax = Math.max(E.seqMax, E.seq); } else { if (emp) E.emp++; else E.d++; E.seq = 0; }
      if (BIR) { E.sets += l === "a" ? r.sa : r.sb; if ((j.sets || []).filter(s => s && (s.a || s.b)).length >= 3) { E.tb++; if (venc) E.tbv++; } }
      const dif = pf - pc; if (venc && (!E.maiorVit || dif > E.maiorVit.dif)) E.maiorVit = { dif, j, pf, pc }; if (!venc && !emp && (!E.piorDer || dif < E.piorDer.dif)) E.piorDer = { dif, j, pf, pc };
      E.hist.push(venc ? "V" : emp ? "E" : "D");
      const ids = new Set((E.e.atletas || []).map(a => a.id));
      Object.entries(j.stats || {}).forEach(([aid, s]) => { if (!ids.has(aid)) return; E.c3 += s.c3 || 0; E.b += s.b || 0; E.as += s.as || 0; E.reb += (s.ro || 0) + (s.rd || 0); E.rb += s.rb || 0; });
      if (!maiorPlacar || pf > maiorPlacar.v) maiorPlacar = { v: pf, id, j, r };
    });
    // atletas do jogo
    const jogou = new Set();
    Object.entries(j.stats || {}).forEach(([aid, s]) => {
      const A = atl[aid]; if (!A || (A.e.id !== j.a && A.e.id !== j.b)) return;
      ["p", "b", "as", "c1", "c2", "c3", "ro", "rd", "rb"].forEach(k => A[k] += s[k] || 0);
      Object.entries(s.pq || {}).forEach(([q, n]) => A.pq[q] = (A.pq[q] || 0) + (n || 0));
      if ((s.p || 0) > A.maior) { A.maior = s.p; A.maiorJ = j; }
      if ((s.p || 0) + (s.b || 0) + (s.as || 0) + (s.ro || 0) + (s.rd || 0) + (s.rb || 0) > 0) jogou.add(aid);
      if ((s.p || 0) > 0 && (!recordeInd || s.p > recordeInd.v)) recordeInd = { v: s.p, aid, j };
    });
    if (MS) Object.entries(MS.atl).forEach(([aid, m]) => { const A = atl[aid]; if (!A) return; A.f += m.f || 0; A.llc += m.llc || 0; A.llt += m.llt || 0; jogou.add(aid); });
    const ini = j.mesa && j.mesa.ini; if (ini) ["a", "b"].forEach(l => (ini[l] || []).forEach(aid => atl[aid] && jogou.add(aid)));
    ((j.fiba && j.fiba.entrou) ? Object.keys(j.fiba.entrou) : []).forEach(aid => atl[aid] && jogou.add(aid));
    (j.sancoes || []).forEach(s => { const A = atl[s.quem]; if (!A) return; if (s.tipo === "amarelo" || s.tipo === "desq") A.am++; if (s.tipo === "vermelho" || s.tipo === "desq") A.vm++; jogou.add(s.quem); });
    jogou.forEach(aid => { const A = atl[aid]; A.jogos++; if (r.venc === A.e.id) A.v++; });
    // momentos
    if (!r.empate && r.venc) {
      const margem = BIR ? Math.abs(r.pa - r.pb) + (r.sa + r.sb >= 3 ? 0 : 100) : Math.abs(r.pa - r.pb);
      if (!maisDisputado || margem < maisDisputado.m) maisDisputado = { m: margem, j, r };
      const vr = virada(esporte, j, r); if (vr) momentos.push({ tipo: "virada", ic: "🔄", titulo: "Virada", j, r, txt: (eqDe(r.venc) || {}).nome + " " + vr.txt, peso: vr.dif || 6 });
    }
    const extra = BIR ? (j.sets || []).filter(s => s && (s.a || s.b)).length >= 3 : (j.periodos || []).some(p => p && /^P|BO/.test(p.n || ""));
    if (extra) momentos.push({ tipo: "extra", ic: BIR ? "⏱" : "⏱", titulo: BIR ? "Decidido no tiebreak" : (j.periodos || []).some(p => p && p.n === "BO") ? "Decidido na bola de ouro" : "Decidido na prorrogação", j, r, txt: "", peso: 4 });
    const tot = r.pa + r.pb; if (!maiorTotal || tot > maiorTotal.v) maiorTotal = { v: tot, j, r };
  });
  // índice de produção (sempre o mesmo para todos): basquete = pontos + rebotes + assistências + roubadas + tocos − faltas;
  // biribol = pontos + bloqueios + assistências − cartões (amarelo 1, vermelho 2)
  const lista = Object.values(atl).filter(A => A.jogos > 0).map(A => {
    const reb = A.ro + A.rd, idx = BIR ? A.p + A.b + A.as - A.am - 2 * A.vm : A.p + reb + A.as + A.rb + A.b - A.f;
    return { ...A, reb, idx, idxpj: idx / A.jogos, ppj: A.p / A.jogos, llp: A.llt ? A.llc / A.llt : null };
  });
  const maxJ = Math.max(0, ...lista.map(a => a.jogos)), minJ = Math.max(1, Math.ceil(maxJ * 0.5));
  const eleg = lista.filter(a => a.jogos >= minJ);
  const top = (arr, k, min = 1) => { const o = arr.filter(a => (typeof k === "function" ? k(a) : a[k]) >= min).sort((a, b) => (typeof k === "function" ? k(b) - k(a) : b[k] - a[k]) || b.idx - a.idx || b.p - a.p); return o; };
  const premios = [];
  const add = (chave, ic, titulo, arr, val, sub, extra) => { const a = arr[0]; if (!a) return; premios.push({ chave, ic, titulo, a, val: val(a), sub: sub(a), seg: arr.slice(1, 3).map(z => ({ a: z, val: val(z) })), ...(extra || {}) }); };
  const mvpL = top(eleg, "idxpj", 0.01);
  add("mvp", "👑", BIR ? "Craque do torneio (MVP)" : "MVP do torneio", mvpL, a => fmt1(a.idxpj), a => "índice por jogo · " + a.p + " pts em " + a.jogos + (a.jogos === 1 ? " jogo" : " jogos"));
  add("cestinha", BIR ? "🎯" : "🏀", BIR ? "Maior pontuador" : "Cestinha", top(lista, "p"), a => a.p, a => "pontos · média " + fmt1(a.ppj));
  const med = top(eleg, "ppj", 0.01); if (med[0] && (!premios.find(p => p.chave === "cestinha") || med[0].id !== premios.find(p => p.chave === "cestinha").a.id)) add("media", "📈", "Melhor média de pontos", med, a => fmt1(a.ppj), a => "pontos por jogo · " + a.jogos + " jogos");
  if (recordeInd) { const A = lista.find(a => a.id === recordeInd.aid); if (A) premios.push({ chave: "recorde", ic: "🔥", titulo: "Recorde num jogo", a: A, val: recordeInd.v, sub: "pontos · " + nomeJogo(T, recordeInd.j), j: recordeInd.j, seg: [] }); }
  if (!BIR) add("c3", "🎯", "Rei das bolas de 3", top(lista, "c3"), a => a.c3, a => "cestas de 3 · " + fmt1(a.c3 / a.jogos) + " por jogo");
  add("as", "🤝", "Garçom (assistências)", top(lista, "as"), a => a.as, a => "assistências · " + fmt1(a.as / a.jogos) + " por jogo");
  add("b", "🧱", BIR ? "Paredão (bloqueios)" : "Paredão (tocos)", top(lista, "b"), a => a.b, a => (BIR ? "bloqueios" : "tocos") + " · " + fmt1(a.b / a.jogos) + " por jogo");
  if (!BIR) add("reb", "💪", "Dono do garrafão (rebotes)", top(lista, "reb"), a => a.reb, a => a.ro + " ofensivos · " + a.rd + " defensivos");
  if (!BIR) add("rb", "🕵️", "Ladrão de bolas (roubadas)", top(lista, "rb"), a => a.rb, a => "roubadas · " + fmt1(a.rb / a.jogos) + " por jogo");
  if (!BIR) add("ll", "🎳", "Mão calibrada (lance livre)", lista.filter(a => a.llt >= 6).sort((a, b) => b.llp - a.llp || b.llc - a.llc), a => pct(a.llp), a => a.llc + " de " + a.llt + " lances livres");
  // seleção do torneio: os melhores índices por jogo (5 no basquete, 4 no biribol), quem jogou pelo menos metade dos jogos
  const selecao = mvpL.slice(0, BIR ? 4 : 5);
  // equipes
  const rows = Object.values(eqs).filter(E => E.j > 0).map(E => ({ ...E, ppj: E.pf / E.j, cpj: E.pc / E.j, aprov: E.v / E.j }));
  const clas = C.classificacao(esporte, rows.map(E => E.e.id), js, id => (eqDe(id) || {}).nome || id);
  const premEq = [];
  const addE = (chave, ic, titulo, arr, val, sub) => { const E = arr[0]; if (!E) return; premEq.push({ chave, ic, titulo, E, val: val(E), sub: sub(E) }); };
  const pos = Object.fromEntries(clas.map((c, i) => [c.eid, i]));
  addE("campanha", "🏆", "Melhor campanha", rows.slice().sort((a, b) => pos[a.e.id] - pos[b.e.id]), E => E.v + "V " + E.d + "D", E => pct(E.aprov) + " de aproveitamento" + (C.REGRA.pontosSets ? " · " + ((clas.find(c => c.eid === E.e.id) || {}).pg || 0) + " pts" : ""));
  addE("ataque", "⚔️", "Melhor ataque", rows.slice().sort((a, b) => b.ppj - a.ppj), E => fmt1(E.ppj), () => "pontos feitos por jogo");
  addE("defesa", "🛡️", "Melhor defesa", rows.slice().sort((a, b) => a.cpj - b.cpj), E => fmt1(E.cpj), () => "pontos sofridos por jogo");
  const mv = rows.filter(E => E.maiorVit).sort((a, b) => b.maiorVit.dif - a.maiorVit.dif);
  addE("goleada", "💥", BIR ? "Maior vitória" : "Maior vitória", mv, E => "+" + E.maiorVit.dif, E => E.maiorVit.pf + " x " + E.maiorVit.pc + " · " + nomeJogo(T, E.maiorVit.j));
  const sq = rows.filter(E => E.seqMax >= 2).sort((a, b) => b.seqMax - a.seqMax); addE("seq", "🔥", "Maior sequência de vitórias", sq, E => E.seqMax, () => "vitórias seguidas");
  if (BIR) addE("tb", "⏱", "Rei do tiebreak", rows.filter(E => E.tbv > 0).sort((a, b) => b.tbv - a.tbv), E => E.tbv, E => "tiebreaks vencidos de " + E.tb);
  else addE("c3e", "🎯", "Mais bolas de 3", rows.filter(E => E.c3 > 0).sort((a, b) => b.c3 / b.j - a.c3 / a.j), E => fmt1(E.c3 / E.j), E => "cestas de 3 por jogo · " + E.c3 + " no total");
  if (!BIR) addE("rebe", "💪", "Mais rebotes", rows.filter(E => E.reb > 0).sort((a, b) => b.reb / b.j - a.reb / a.j), E => fmt1(E.reb / E.j), E => "rebotes por jogo");
  addE("ase", "🤝", "Jogo mais coletivo", rows.filter(E => E.as > 0).sort((a, b) => b.as / b.j - a.as / a.j), E => fmt1(E.as / E.j), () => "assistências por jogo");
  // cartão de cada equipe: campanha, destaque (maior índice), melhor vitória, pontos fortes (1º ou 2º entre as equipes)
  const rk = (k, asc) => { const o = rows.slice().sort((a, b) => asc ? a[k] - b[k] : b[k] - a[k]); return id => o.findIndex(E => E.e.id === id); };
  const rAt = rk("ppj"), rDe = rk("cpj", true), rApr = rk("aprov");
  const rowsX = rows.map(E => ({ ...E, c3pj: E.c3 / E.j, rebpj: E.reb / E.j, aspj: E.as / E.j, bpj: E.b / E.j }));
  const rC3 = (() => { const o = rowsX.slice().sort((a, b) => b.c3pj - a.c3pj); return id => o.findIndex(E => E.e.id === id); })();
  const rRb = (() => { const o = rowsX.slice().sort((a, b) => b.rebpj - a.rebpj); return id => o.findIndex(E => E.e.id === id); })();
  const rAs = (() => { const o = rowsX.slice().sort((a, b) => b.aspj - a.aspj); return id => o.findIndex(E => E.e.id === id); })();
  const rB = (() => { const o = rowsX.slice().sort((a, b) => b.bpj - a.bpj); return id => o.findIndex(E => E.e.id === id); })();
  const n = rows.length, lugar = i => i === 0 ? "1º" : "2º";
  const equipes = rowsX.sort((a, b) => pos[a.e.id] - pos[b.e.id]).map(E => {
    const id = E.e.id, meus = lista.filter(a => a.e.id === id).sort((a, b) => b.idx - a.idx || b.p - a.p);
    const fortes = [];
    if (n > 2) {
      [[rAt(id), "ataque (" + fmt1(E.ppj) + " por jogo)"], [rDe(id), "defesa (" + fmt1(E.cpj) + " sofridos por jogo)"], [rApr(id), "aproveitamento (" + pct(E.aprov) + ")"],
        ...(BIR ? [[E.b ? rB(id) : 9, "bloqueios"]] : [[E.c3 ? rC3(id) : 9, "bolas de 3 (" + fmt1(E.c3pj) + " por jogo)"], [E.reb ? rRb(id) : 9, "rebotes (" + fmt1(E.rebpj) + " por jogo)"]]),
        [E.as ? rAs(id) : 9, "assistências (" + fmt1(E.aspj) + " por jogo)"]].forEach(([i, t]) => { if (i >= 0 && i <= 1) fortes.push(lugar(i) + " em " + t); });
    }
    return { ...E, pos: pos[id] + 1, destaque: meus[0] || null, outros: meus.slice(1, 3), fortes: fortes.slice(0, 3), forma: E.hist.slice(-5) };
  });
  // momentos: mais disputado, maior placar, recorde, viradas e prorrogações (os mais fortes primeiro, sem repetir jogo demais)
  const mom = [];
  if (maisDisputado && maisDisputado.m < 100) mom.push({ tipo: "disputa", ic: "😱", titulo: "Jogo mais disputado", j: maisDisputado.j, r: maisDisputado.r, txt: BIR ? "decidido no tiebreak, " + Math.abs(maisDisputado.r.pa - maisDisputado.r.pb) + " pontos de diferença no total" : "vitória por " + maisDisputado.m + (maisDisputado.m === 1 ? " ponto" : " pontos"), peso: 9 });
  momentos.sort((a, b) => b.peso - a.peso).forEach(m => { if (!mom.find(z => z.j.id === m.j.id && z.tipo === m.tipo)) mom.push(m); });
  if (maiorPlacar) mom.push({ tipo: "placar", ic: "💯", titulo: BIR ? "Mais pontos de uma equipe" : "Maior pontuação de uma equipe", j: maiorPlacar.j, r: maiorPlacar.r, txt: ((eqDe(maiorPlacar.id) || {}).nome || "") + " fez " + maiorPlacar.v + " pontos", peso: 3 });
  if (recordeInd) { const A = atl[recordeInd.aid]; if (A) mom.push({ tipo: "recorde", ic: "🔥", titulo: "Maior pontuação individual", j: recordeInd.j, r: C.resultado(esporte, recordeInd.j), txt: A.nome + " (" + A.e.nome + ") fez " + recordeInd.v + " pontos", peso: 3, aid: A.id }); }
  // um cartão por jogo: os momentos do mesmo jogo se juntam (ex.: virada + prorrogação)
  const porJogo = [];
  mom.forEach(m => { const z = porJogo.find(q => q.j.id === m.j.id); if (!z) porJogo.push({ ...m, txts: m.txt ? [m.txt] : [] }); else { z.titulo += " · " + m.titulo; if (m.txt) z.txts.push(m.txt); } });
  porJogo.forEach(m => m.txt = m.txts.join(" · "));
  return { BIR, js, filtro: x.filtro || "tudo", lista, eleg, minJ, premios, selecao, equipes, premEq, momentos: porJogo.slice(0, 8), clas };
}
export function nomeJogo(T, j) { const n = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "—"; return n(j.a) + " x " + n(j.b); }
export const FORMULA = { basquete: "Índice = pontos + rebotes + assistências + roubadas + tocos − faltas", biribol: "Índice = pontos + bloqueios + assistências − cartões (amarelo 1, vermelho 2)" };

// assinatura dos dados: muda quando um jogo do filtro muda (para refazer as artes só quando preciso)
export function assinatura(hl) { return hl.js.map(j => j.id + ":" + (j.rev || 0) + ":" + Object.keys(j.stats || {}).length).join(",") + "|" + hl.filtro; }

// dia/etapa/torneio completo depois deste jogo? → chaves para as artes automáticas (uma vez cada)
export function marcosCompletos(T, jogos, j) {
  const real = jogos.filter(z => !z.previsto), ok = z => z.status === "encerrado" || z.wo, out = [];
  const d = diaDe(T, j); if (d) { const doDia = real.filter(z => diaDe(T, z) === d); if (doDia.length && doDia.every(ok)) out.push({ chave: "dia:" + d, filtro: "d:" + d, rot: "do dia" }); }
  if ((T.etapas || []).length > 1) { const et = real.filter(z => (z.etapa || 0) === (j.etapa || 0)); if (et.length && et.every(ok)) out.push({ chave: "etapa:" + (j.etapa || 0), filtro: "e:" + (j.etapa || 0), rot: "da etapa" }); }
  // torneio completo: todos os jogos encerrados e já houve a final (ou a etapa é só todos contra todos)
  const final = real.some(z => z.papel === "final" || /^Final/.test(z.faseNome || "")), soTodos = (T.etapas || []).every(et => et.formato === "todos");
  if ((final || soTodos) && real.length && real.every(ok)) out.push({ chave: "fim", filtro: "tudo", rot: "do torneio" });
  return out;
}

/* ---------- PDF dos highlights: a tela como está no app (cartões em imagem) + as artes ---------- */
const libsPDF = {};
const carregarLib = u => libsPDF[u] || (libsPDF[u] = new Promise((ok, er) => { const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = () => { delete libsPDF[u]; er(new Error("falha ao carregar " + u)); }; document.head.append(s); }));
const blobURL = b => new Promise((ok, er) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = er; r.readAsDataURL(b); });
// col = coluna da aba Highlights; o = {titulo, sub, logo, artes:[{blob,titulo}], arquivo, onProg}
export async function pdfTela(col, o = {}) {
  await carregarLib("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
  await carregarLib("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  const prog = o.onProg || (() => {});
  const fundoDe = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) return c; } return "#ffffff"; };
  const fundo = fundoDe(col.parentElement || document.body), tinta = getComputedStyle(col).color || "#111";
  // cópia fora da tela com largura fixa: o PDF sai igual no celular e no PC
  const caixa = document.createElement("div"); caixa.className = "t-col hl hl-pdf";
  caixa.style.cssText = "position:fixed;left:-20000px;top:0;width:760px;display:flex;flex-direction:column;gap:12px;padding:0;background:" + fundo;
  const cards = [...col.children].filter(c => c.classList && c.classList.contains("t-card") && !c.classList.contains("soc-artes"));
  // cabeçalho
  const cab = document.createElement("div"); cab.style.cssText = "display:flex;align-items:center;gap:14px;padding:6px 4px 2px;color:" + tinta;
  if (o.logo) { const im = document.createElement("img"); im.src = o.logo; im.style.cssText = "width:64px;height:64px;object-fit:contain"; cab.append(im); }
  const tx = document.createElement("div"); tx.innerHTML = "<div style='font-size:24px;font-weight:800;line-height:1.15'></div><div style='opacity:.7;font-size:14px;margin-top:3px'></div>";
  tx.children[0].textContent = "⭐ Highlights · " + (o.titulo || ""); tx.children[1].textContent = o.sub || ""; cab.append(tx);
  caixa.append(cab, ...cards.map(c => { const k = c.cloneNode(true); k.querySelectorAll("button").forEach(b => b.style.cursor = "default"); return k; }));
  document.body.append(caixa); // no body: o app pode redesenhar a aba enquanto o PDF é montado
  const folhaCor = document.createElement("style"); document.head.append(folhaCor);
  try {
    corrigirCores(caixa, folhaCor);
    await Promise.all([...caixa.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait" }), W = 210, H = 297, M = 8, LW = W - 2 * M;
    const rgb = fundo.match(/\d+/g); if (rgb) doc.setFillColor(+rgb[0], +rgb[1], +rgb[2]);
    const fundoPag = () => { if (rgb) { doc.setFillColor(+rgb[0], +rgb[1], +rgb[2]); doc.rect(0, 0, W, H, "F"); } };
    fundoPag(); let y = M, n = 0; const blocos = [...caixa.children];
    for (const el of blocos) {
      prog(++n / (blocos.length + (o.artes || []).length));
      const cv = await window.html2canvas(el, { scale: 2, backgroundColor: fundo, useCORS: true, logging: false });
      let w = LW, hh = cv.height * LW / cv.width;
      if (hh > H - 2 * M) { const r = (H - 2 * M) / hh; w *= r; hh *= r; }
      if (y + hh > H - M && y > M) { doc.addPage(); fundoPag(); y = M; }
      doc.addImage(cv.toDataURL("image/jpeg", 0.9), "JPEG", (W - w) / 2, y, w, hh); y += hh + 4;
    }
    // artes para as redes, uma por página
    for (const a of (o.artes || [])) {
      prog(++n / (blocos.length + o.artes.length));
      const url = await blobURL(a.blob), im = new Image(); im.src = url; await new Promise(r => { im.onload = im.onerror = r; });
      doc.addPage(); fundoPag();
      const r = Math.min(LW / im.naturalWidth, (H - 2 * M - 8) / im.naturalHeight), w = im.naturalWidth * r, hh = im.naturalHeight * r;
      if (rgb) { const cl = (+rgb[0] + +rgb[1] + +rgb[2]) / 3 < 128 ? 235 : 40; doc.setTextColor(cl, cl, cl); }
      doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(String(a.titulo || "Arte").replace(/[^\x20-\xFF]/g, "").trim(), M, M + 3);
      doc.addImage(url, "JPEG", (W - w) / 2, M + 7, w, hh);
    }
    doc.save((o.arquivo || "highlights") + ".pdf");
  } finally { caixa.remove(); folhaCor.remove(); }
}
// o html2canvas 1.4 não entende color()/color-mix()/oklch: troca pelas cores já calculadas em rgba (também nos ::before/::after)
const PROPS_COR = ["color", "background-color", "background-image", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "outline-color", "box-shadow", "text-shadow", "fill", "stroke", "text-decoration-color", "column-rule-color", "caret-color", "-webkit-text-stroke-color", "-webkit-text-fill-color"];
const RE_COR = /\b(?:color|color-mix|oklch|oklab|lab|lch|hwb)\((?:[^()]|\([^()]*\))*\)/g;
let pinc = null;
function rgbaDe(v) {
  if (!pinc) { const c = document.createElement("canvas"); c.width = c.height = 1; pinc = c.getContext("2d", { willReadFrequently: true }); }
  pinc.clearRect(0, 0, 1, 1); pinc.fillStyle = "#000"; pinc.fillStyle = v; pinc.fillRect(0, 0, 1, 1);
  const d = pinc.getImageData(0, 0, 1, 1).data; return "rgba(" + d[0] + "," + d[1] + "," + d[2] + "," + (Math.round(d[3] / 255 * 1000) / 1000) + ")";
}
const trocarCores = v => v && RE_COR.test(v) ? (RE_COR.lastIndex = 0, v.replace(RE_COR, rgbaDe)) : (RE_COR.lastIndex = 0, null);
function corrigirCores(raiz, folha) {
  let n = 0; const regras = [];
  [raiz, ...raiz.querySelectorAll("*")].forEach(el => {
    const cs = getComputedStyle(el);
    PROPS_COR.forEach(pr => { const nv = trocarCores(cs.getPropertyValue(pr)); if (nv) el.style.setProperty(pr, nv, "important"); });
    ["::before", "::after"].forEach(ps => {
      const c2 = getComputedStyle(el, ps); if (!c2 || c2.content === "none" || c2.content === "normal") return;
      const decl = PROPS_COR.map(pr => { const nv = trocarCores(c2.getPropertyValue(pr)); return nv ? pr + ":" + nv + " !important" : ""; }).filter(Boolean);
      if (decl.length) { if (!el.dataset.hlpc) el.dataset.hlpc = String(++n); regras.push("[data-hlpc=\"" + el.dataset.hlpc + "\"]" + ps + "{" + decl.join(";") + "}"); }
    });
  });
  folha.textContent = regras.join("\n");
}
