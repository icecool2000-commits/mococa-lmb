// Ao vivo: transmissão do YouTube dentro do app, placar ao vivo do jogo em destaque (vem da súmula),
// live do Instagram e lista das transmissões passadas. Marcar "ao vivo" e cadastrar o canal: só organizador/editores.
// Firestore: ao_vivo/{app} = estado da transmissão + canal; ao_vivo/{app}/historico/{id} = transmissões encerradas.
// placar.html?app={app} é o placar transparente para OBS / Streamlabs / Prism (lê o mesmo documento).
import * as C from "./torneio-core.js";
import * as R from "./rodizio.js";
import * as BQ from "./basquete.js";
import * as OC from "./ocorrencias.js";
import * as K from "./cards.js";
import * as PAT from "./patrocinio.js";
import * as SOC from "./social.js";
import { guardarArquivo } from "./midias.js";
import { arrayUnion } from "./contingencia.js";

const dataHora = ms => { if (!ms) return ""; const d = new Date(ms), p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };

// aceita ID (UC...), link /channel/UC..., @handle ou link youtube.com/@handle
export function lerCanal(txt) {
  const s = String(txt || "").trim(); if (!s) return { id: "", handle: "" };
  const id = (s.match(/(UC[\w-]{22})/) || [])[1] || "";
  const handle = (s.match(/@([\w.-]{3,})/) || [])[1] || "";
  return { id, handle };
}
// aceita link do vídeo/live (watch?v=, youtu.be/, /live/, /shorts/, /embed/) ou só o código
export function lerVideo(txt) {
  const s = String(txt || "").trim(); if (!s) return "";
  const m = s.match(/(?:v=|youtu\.be\/|\/live\/|\/shorts\/|\/embed\/)([\w-]{11})/); if (m) return m[1];
  return /^[\w-]{11}$/.test(s) ? s : "";
}
// o player da "live atual do canal" informa "live_stream" no lugar do código: não serve como link
// ⭐ lance bom: tempo do vídeo (vt, em segundos) no instante do clique. iniLive = início da live no YouTube (lido do player do app);
// sem ele, usa o início da transmissão no app (vtF "app", aproximado; a calibragem do Lance 1 em Melhores momentos corrige)
export function tempoVideo(E, em) {
  if (!E) return {};
  if (E.iniLive && em >= E.iniLive) return { vt: Math.round((em - E.iniLive) / 1000), vtF: "youtube" };
  if (E.inicio && em >= E.inicio) return { vt: Math.round((em - E.inicio) / 1000), vtF: "app" };
  return {};
}
const fmtHms = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h + ":" + String(m).padStart(2, "0") + ":" + String(x).padStart(2, "0"); };
export const descLance = l => "às " + new Date(l.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) +
  (l.vt != null ? " · vídeo " + fmtHms(l.vt) + " (trecho " + fmtHms(l.vt - 20) + " → " + fmtHms(l.vt + 10) + ")" : "") + ".";
export const vidValido = v => !!v && /^[\w-]{11}$/.test(v) && v !== "live_stream";
export function rotuloJogo(T, j) {
  if (!T || !j) return "";
  const et = (T.etapas || [])[j.etapa] || {};
  const fase = j.fase === "grupo" ? "Grupo " + C.letraGrupo(j.grupo ?? 0) : C.faseEstat(j) || "";
  return [et.nome, fase].filter(Boolean).join(" · ");
}
// placar para mostrar (biribol: sets + pontos do set atual; basquete: total + período)
export function placarVivo(esporte, j) {
  if (!j) return null;
  const r = C.resultado(esporte, j);
  if (esporte === "biribol") {
    const sets = (j.sets || []).map((s, i) => ({ a: s.a || 0, b: s.b || 0, fechado: C.setFechado(s.a || 0, s.b || 0, i) }));
    let i = sets.findIndex(s => !s.fechado); if (i < 0) i = Math.max(0, sets.length - 1);
    const at = sets[i] || { a: 0, b: 0 };
    return { grande: [r.sa, r.sb], atual: [at.a, at.b], rotAtual: r.fim ? "Final" : (i === 2 ? "Tiebreak" : (i + 1) + "º set"), parciais: sets.filter(s => s.a || s.b).map(s => s.a + "-" + s.b), fim: r.fim || j.status === "encerrado", venc: r.venc, wo: !!j.wo, rotGrande: "Sets" };
  }
  const ps = j.periodos || []; let i = ps.length - 1; while (i > 0 && !(ps[i].a || ps[i].b)) i--;
  if (j.qAtual) { const k = ps.findIndex(x => x.n === j.qAtual); if (k >= 0) i = k; }
  const p = ps[i] || { n: "1Q", a: 0, b: 0 };
  return { grande: [r.pa, r.pb], atual: [p.a || 0, p.b || 0], rotAtual: r.fim ? "Final" : BQ.nomeQ(p.n), parciais: ps.filter(x => x.a || x.b).map(x => x.n + " " + (x.a || 0) + "-" + (x.b || 0)), fim: r.fim, venc: r.venc, wo: !!j.wo, rotGrande: "Pontos" };
}

function hLocal(tag, props, ...kids) {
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
// placar marcado à mão (modo treino/rachão, sem súmula): vira um "jogo" para as mesmas contas
// basquete: periodos (quartos), q = quarto atual, rel = relógio {rest, rod, em}, fim = encerrado
const Q4 = () => ["1Q", "2Q", "3Q", "4Q"].map(n => ({ n, a: 0, b: 0 }));
export function jogoManual(m) {
  if (!m) return null;
  // jogadores dos times montados no treino (ids = K.pidNome: mesma foto dos cards) e o lado de cada um
  const simAtl = {}; ["a", "b"].forEach(l => ((m.jog && m.jog[l]) || []).forEach(p => { simAtl[p.id] = { nome: p.nome, num: p.num ?? p.ini ?? null, lado: l }; }));
  return { id: "manual", a: "A", b: "B", sets: (m.sets || []).map(x => ({ a: x.a || 0, b: x.b || 0 })), periodos: m.sets ? undefined : m.periodos || Q4(), qAtual: m.q || null, mrel: m.rel || null,
    mjog: m.jog ? { jog: m.jog, feq: m.feq || {}, q: m.q } : null, stats: m.stats || {}, simAtl, rodizio: m.rz || null, status: m.fim ? "encerrado" : "andamento" };
}
// iniciais de 2 letras, sem repetir (treino não tem número de touca/camisa): "João Costal" = JC
const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function iniciaisUnicas(nomes, usadas) {
  const out = {}, us = new Set(usadas || []);
  nomes.forEach(n => {
    const p = semAcento(n).replace(/\(.*?\)/g, " ").replace(/[^A-Za-z\s]/g, " ").trim().split(/\s+/).filter(w => w && !/^(da|de|do|das|dos|e)$/i.test(w));
    const f = (p[0] || "X").toUpperCase(), u = p.length > 1 ? p[p.length - 1].toUpperCase() : "";
    let c = [f[0] + (u[0] || ""), f[0] + (f[1] || ""), f[0] + (u[1] || ""), f[0] + (f[2] || "")].find(x => x.length === 2 && !us.has(x));
    if (!c) { let k = 2; while (us.has(f[0] + k)) k++; c = f[0] + k; }
    us.add(c); out[n] = c;
  });
  return out;
}

/* ---------- simulação do BASQUETE: jogo completo pelo relógio (app e placar.html calculam igual) ----------
   E.simBq = { inicio, seed, parado (segundos reais já jogados, quando pausado) }.
   Relógio acelerado: 1 s real = 10 s de jogo (quarto de 10 min ≈ 1 min real; intervalo de 5 s).
   Cestas de 2 e de 3, faltas (com penalidade e lances livres), ofensivas, técnicas, substituições (5 faltas = sai),
   tempos e posse alternada — tudo na mesa (j.mesa), então quadra, faltas de equipe, BÔNUS e tempos aparecem na live. */
const BQ_LAR = [[4, "Thiago"], [5, "Bruno"], [7, "Caio"], [8, "Diego"], [9, "Enzo"], [10, "Fábio"], [11, "Gabriel"], [12, "Heitor"], [13, "Igor"], [14, "João"]];
const BQ_AZU = [[4, "Lucas"], [6, "Mateus"], [7, "Nicolas"], [8, "Otávio"], [9, "Paulo"], [10, "Rafael"], [11, "Samuel"], [12, "Túlio"], [13, "Vitor"], [15, "William"]];
const SEG_Q = 600, VEL = 10, PAUSA = 5; // segundos de jogo por quarto, velocidade, intervalo real entre quartos
const rngDe = seed => { let x = (seed >>> 0) || 7; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const cacheBq = {};
// atletas da simulação: E.simBq.atl = {a:[{id,nome,num}], b:[...]} (equipes reais do torneio) ou os fictícios (Laranja x Azul)
const atlSimBq = sb => {
  if (sb && sb.atl && (sb.atl.a || []).length && (sb.atl.b || []).length) return sb.atl;
  return { a: BQ_LAR.map(([n, nome]) => ({ id: "sbq-a" + n, nome, num: n })), b: BQ_AZU.map(([n, nome]) => ({ id: "sbq-b" + n, nome, num: n })) };
};
function linhaDoTempoBq(seed, atl) {
  atl = atl || atlSimBq(null);
  const chave = seed + "|" + atl.a.map(x => x.id).join(",") + "|" + atl.b.map(x => x.id).join(",");
  if (cacheBq[chave]) return cacheBq[chave];
  const rnd = rngDe(seed), pick = a => a[Math.floor(rnd() * a.length)];
  const ids = { a: atl.a.map(x => x.id), b: atl.b.map(x => x.id) }, quadra = { a: ids.a.slice(0, 5), b: ids.b.slice(0, 5) };
  const ini = { a: [...quadra.a], b: [...quadra.b] }, salto = rnd() < 0.5 ? "a" : "b", fal = {}, ev = [], pts = { a: 0, b: 0 };
  const out = []; // { t (s reais), q, dt (s de jogo no quarto), e: evento da mesa | {pts:[aid, v, l]} }
  let seta = salto === "a" ? "b" : "a", q = 0, quartos = ["1Q", "2Q", "3Q", "4Q"], tempos = { a: [], b: [] };
  const push = (qi, g, e) => out.push({ t: qi * (SEG_Q / VEL + PAUSA) + g / VEL, q: quartos[qi], g, e });
  for (q = 0; q < quartos.length; q++) {
    const Q = quartos[q], dur = /^P/.test(Q) ? 300 : SEG_Q, base = q;
    if (q > 0) { push(base, 0, { t: "pos", l: seta, q: Q }); seta = seta === "a" ? "b" : "a"; }
    const feQ = { a: 0, b: 0 }; if (/^P/.test(Q) || Q === "4Q") ["a", "b"].forEach(l => feQ[l] = ev.filter(e => e.t === "f" && e.l === l && (e.q === "4Q" || /^P/.test(e.q)) && e.quem !== "tec").length);
    let g = 3, ataque = rnd() < 0.5 ? "a" : "b";
    while (true) {
      g += 9 + Math.floor(rnd() * 16); if (g >= dur - 2) break;
      const l = ataque, d = l === "a" ? "b" : "a", x = rnd(), at = pick(quadra[l]), df = pick(quadra[d]);
      const cesta = (aid, lado, v) => { pts[lado] += v; push(base, g, { pts: [aid, v, lado] }); };
      const falta = (quem, ld, tipo, extra) => { const fx = fal[quem] || (fal[quem] = 0); fal[quem] = fx + 1; feQ[ld]++; const e = { t: "f", l: ld, quem, tipo, arr: 0, conv: false, q: Q, ...extra }; ev.push(e); push(base, g, e);
        if (fal[quem] >= 5) { const banco = ids[ld].filter(i => !quadra[ld].includes(i) && (fal[i] || 0) < 5); if (banco.length) { const entra = pick(banco), s = { t: "s", l: ld, sai: quem, entra, q: Q }; quadra[ld][quadra[ld].indexOf(quem)] = entra; ev.push(s); push(base, g + 1, s); } } };
      const lances = (lado, aid, n) => { for (let i = 0; i < n; i++) { const ok = rnd() < 0.74, e = { t: "ll", l: lado, aid, ok, q: Q }; ev.push(e); push(base, g + 1 + i, e); if (ok) cesta(aid, lado, 1); } };
      if (x < 0.40) cesta(at, l, 2);
      else if (x < 0.55) cesta(at, l, 3);
      else if (x < 0.66) { /* erro / rebote do adversário */ }
      else if (x < 0.86) { // falta da defesa
        const arr = rnd() < 0.35 ? (rnd() < 0.2 ? 3 : 2) : 0, pen = feQ[d] >= 4, n = arr || (pen ? 2 : 0);
        falta(df, d, "P", { arr, ll: n, sofreu: n ? at : null }); if (n) lances(l, at, n);
      }
      else if (x < 0.90) falta(at, l, "O", {});
      else if (x < 0.95) { const banco = ids[l].filter(i => !quadra[l].includes(i) && (fal[i] || 0) < 5); if (banco.length) { const k = Math.floor(rnd() * 5), sai = quadra[l][k], entra = pick(banco), s = { t: "s", l, sai, entra, q: Q }; quadra[l][k] = entra; ev.push(s); push(base, g, s); } }
      else if (x < 0.975) { const met = q < 2 ? "1" : q < 4 ? "2" : Q, lim = q < 2 ? 2 : q < 4 ? 3 : 1; if (tempos[d].filter(t => t === met).length < lim) { tempos[d].push(met); const e = { t: "to", l: d, q: Q, u2: false }; ev.push(e); push(base, g, e); } }
      else if (x < 0.985) { falta(df, d, "T", { ll: 1, sofreu: at }); lances(l, at, 1); }
      ataque = d; // posse troca
    }
    if (q === quartos.length - 1 && pts.a === pts.b && quartos.length < 7) quartos.push("P" + (quartos.length - 3)); // empate: prorrogação
  }
  const fimT = (quartos.length) * (SEG_Q / VEL + PAUSA);
  return (cacheBq[chave] = { out, ini, salto, quartos, fimT, ids });
}
export const simBqSegundos = (E, agora) => !E || !E.simBq ? 0 : E.simBq.parado != null ? E.simBq.parado : Math.max(0, (agora - E.simBq.inicio) / 1000);
export function simBqNoTempo(E, agora) {
  if (!E || !E.simBq) return null;
  const AT = atlSimBq(E.simBq), L = linhaDoTempoBq(E.simBq.seed, AT), t = simBqSegundos(E, agora);
  const atl = {}; ["a", "b"].forEach(l => AT[l].forEach((x, i) => atl[x.id] = { nome: x.nome, num: x.num ?? i + 4, cap: i === 0, lado: l }));
  const periodos = L.quartos.map(n => ({ n, a: 0, b: 0 })), stats = {}, ev = [];
  const qi = Math.min(L.quartos.length - 1, Math.floor(t / (SEG_Q / VEL + PAUSA))), dentro = t - qi * (SEG_Q / VEL + PAUSA);
  let ultimo = 0;
  L.out.forEach(o => { if (o.t > t) return; ultimo = Math.max(ultimo, o.t);
    if (o.e.pts) { const [aid, v, l] = o.e.pts, p = periodos.find(x => x.n === o.q); p[l] += v; const st = stats[aid] || (stats[aid] = { p: 0, b: 0, as: 0 }); st.p += v; st["c" + v] = (st["c" + v] || 0) + 1; const pq = st.pq || (st.pq = {}); pq[o.q] = (pq[o.q] || 0) + v; }
    else ev.push(o.e); });
  const fim = t >= L.fimT - PAUSA, dur = /^P/.test(L.quartos[qi]) ? 300 : SEG_Q;
  const rest = fim ? 0 : Math.max(0, Math.round(dur - dentro * VEL)), p24 = Math.max(0, 24 - Math.round((t - ultimo) * VEL) % 25);
  const pausa = E.simBq.parado != null;
  return { id: "simbq", a: "A", b: "B", status: fim ? "encerrado" : "andamento", periodos, stats, simAtl: atl, capitaes: { a: AT.a[0].id, b: AT.b[0].id },
    mesa: { q: L.quartos[qi], ini: L.ini, salto: L.salto, ev, pend: null, rel: { rest, rod: false, p: p24, em: agora } }, simPausado: pausa, simFim: fim };
}

/* ---------- simulação: funções puras (usadas pelo app e pelo placar.html) ---------- */
const SIM_AZUL = [["4", "Marcos"], ["3", "Paulo"], ["1", "Diego"], ["2", "Rafael"], ["5", "Lucas"], ["6", "Bruno"], ["7", "Caio"], ["8", "Tiago"]];
const SIM_VERM = [["3", "André"], ["4", "Felipe"], ["2", "Gustavo"], ["1", "Renato"], ["5", "Vitor"], ["6", "Igor"], ["7", "Murilo"], ["8", "Otávio"]];
// reais = { a: [{id, nome, num, cap}], b: [...] } (atletas do torneio, até 8 por equipe; os 4 primeiros começam na piscina)
export function novaSim(reais) {
  const atl = {}, el = { a: [], b: [] }, simAtl = {}, capitaes = {};
  if (reais && (reais.a || []).length >= 4 && (reais.b || []).length >= 4) {
    ["a", "b"].forEach(l => reais[l].slice(0, 8).forEach((x, k) => { atl[x.id] = { nome: x.nome, num: x.num ?? k + 1, ...(x.cap ? { cap: true } : {}) }; el[l].push(x.id); if (x.cap) capitaes[l] = x.id; }));
  } else [["a", SIM_AZUL], ["b", SIM_VERM]].forEach(([l, lista]) => lista.forEach(([n, nome]) => { const id = "sim-" + l + n, cap = n === (l === "a" ? "4" : "3"); atl[id] = { nome, num: Number(n), ...(cap ? { cap: true } : {}) }; el[l].push(id); if (cap) capitaes[l] = id; }));
  ["a", "b"].forEach(l => el[l].forEach(id => { simAtl[id] = { nome: atl[id].nome, num: atl[id].num, cap: !!atl[id].cap, lado: l }; }));
  // formação igual à ilustração: azul 4 no saque, 3 fundo, 1 rede esq., 2 rede dir.; vermelha 3 no saque, 4 fundo, 2 rede esq., 1 rede dir.
  return { id: "sim", a: "A", b: "B", status: "andamento", sets: [{ a: 0, b: 0 }], stats: {}, simAtl, capitaes,
    rodizio: { toucaA: "azul", atl, elenco: el, sets: [{ ladoA: "esq", saque: "a", pos: { a: el.a.slice(0, 4), b: el.b.slice(0, 4) }, ev: [] }] } };
}
// um ponto para o lado l; devolve { sim (novo) | null, msg }
export function simPonto(esporte, simIn, l) {
  if (C.resultado(esporte, simIn).fim) return { sim: null, msg: "Fim da simulação. Toque em Recomeçar para jogar de novo." };
  const sim = JSON.parse(JSON.stringify(simIn)), i = sim.sets.length - 1, st = sim.sets[i];
  let msg = "";
  st[l] = (st[l] || 0) + 1;
  // quem fez o ponto (sorteio fixo pelo placar: quase sempre quem está na rede); alimenta os cards da live
  const e0 = R.estado(sim.rodizio, i), quem = e0 && e0.pos[l] ? e0.pos[l][[2, 3, 2, 1, 3, 0, 2][(st.a + st.b + i) % 7]] : null;
  if (quem) { const ss = sim.stats || (sim.stats = {}), x = ss[quem] || (ss[quem] = { p: 0, b: 0, as: 0 }); x.p++; const pq = x.pq || (x.pq = {}); pq["S" + (i + 1)] = (pq["S" + (i + 1)] || 0) + 1;
    if ((st.a * 7 + st.b * 3 + i) % 9 === 0) x.b++; }
  R.registrarPonto(sim, i, l, 1);
  if (C.setFechado(st.a, st.b, i)) {
    const r = C.resultado(esporte, sim);
    if (r.fim) { sim.status = "encerrado"; msg = "Fim da simulação: vitória da " + (r.venc === "A" ? "Equipe Azul" : "Equipe Vermelha") + "."; }
    else { // novo set: trocam de lado, saca quem não sacou no início do set anterior, mesma formação inicial
      const ant = sim.rodizio.sets[i];
      sim.sets.push({ a: 0, b: 0 });
      sim.rodizio.sets.push({ ladoA: R.estado(sim.rodizio, i).ladoA === "esq" ? "dir" : "esq", saque: R.outro(ant.saque), pos: { a: [...ant.pos.a], b: [...ant.pos.b] }, ev: [] });
      msg = "Fim do set " + (i + 1) + ". As equipes trocaram de lado.";
    }
  } else if (i === 2 && st[l] === 8 && st[R.outro(l)] < 8) msg = "Tiebreak: 8 pontos! As equipes trocaram de lado.";
  return { sim, msg };
}
export const simPassos = (E, agora) => E && E.simAuto ? Math.max(0, Math.floor((agora - E.simAuto.inicio) / (E.simAuto.intervalo || 3000))) : 0;
// estado da simulação agora: com automático ligado, aplica os pontos sorteados desde o início (mesmo sorteio em todas as telas)
export function simNoTempo(esporte, E, agora) {
  if (!E || !E.sim) return null;
  if (!E.simAuto || !E.simAuto.base) return E.sim;
  let sim = E.simAuto.base, seed = (E.simAuto.seed >>> 0) || 1;
  const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = Math.min(simPassos(E, agora), 400);
  for (let k = 0; k < n; k++) {
    const est = R.estado(sim.rodizio, sim.rodizio.sets.length - 1), sac = est ? est.saque : "a";
    const r = simPonto(esporte, sim, rnd() < 0.55 ? sac : R.outro(sac));
    if (!r.sim) break; sim = r.sim;
  }
  return sim;
}

// placar para o histórico: sets (ou pontos) e, se o jogo não terminou, o set em andamento
const txtPlacar = p => !p ? null : p.grande.join(" x ") + (!p.fim && p.rotGrande === "Sets" && (p.atual[0] || p.atual[1]) ? " (" + p.atual.join("-") + " no " + p.rotAtual + ")" : "");

/* ---------- várias transmissões ao mesmo tempo (ex.: Piscina 1 e Piscina 2) ----------
   Transmissão 1 = ao_vivo/{app} (como sempre); a n-ésima = ao_vivo/{app}-tx{n}. Cada uma tem jogo em destaque, link da live,
   placar da live (placar.html?app={app}&tx={n}), cards, simulação e histórico próprios. ao_vivo/{app}.nTx = quantas existem.
   segue = "Piscina 1": quando um jogo daquela piscina/quadra começa na súmula, a transmissão troca para ele sozinha. */
export const docTx = (app, n) => n > 1 ? app + "-tx" + n : app;
// links do placar.html para o PRISM/OBS (mesmos da aba Ao vivo), prontos antes de a transmissão começar
export function linksObs(app, n, esporte) {
  let base = "placar.html?app=" + app + (n > 1 ? "&tx=" + n : "");
  try { base = new URL(base, location.href).href; } catch (e) {}
  const bir = esporte === "biribol";
  return [
    [bir ? "Placar + rodízio à direita" : "Placar + quadra à direita", base + (bir ? "&rodizio=1&quadrapos=dir&quadraop=20" : "&quadra=1&quadrapos=dir&quadraop=20"), "Fonte 1 · tela cheia 1920x1080"],
    ["Cards dos jogadores", base + "&so=card", "Fonte 2 · tela cheia 1920x1080, por cima do placar"],
    [bir ? "Tudo junto (placar + rodízio + cards)" : "Tudo junto (placar + quadra + cards)", base + (bir ? "&rodizio=1&quadrapos=dir&quadraop=20" : "&quadra=1&quadrapos=dir&quadraop=20") + "&card=1", "Uma fonte só, no lugar das duas acima"],
    ["Só o placar", base, "Opcional"]];
}
export function cartaoLinksObs(app, n, esporte, toast, opts) {
  opts = opts || {}; const h = opts.h || hLocal;
  const copiar = (u, r) => { const ok = () => toast(r + ": link copiado."); try { navigator.clipboard.writeText(u).then(ok, () => toast(u)); } catch (e) { toast(u); } };
  return h("details", { class: "t-card av-links", open: opts.aberto !== false },
    h("summary", { text: "🔗 Links para o PRISM / OBS" + (opts.nome ? " · " + opts.nome : "") }),
    h("p", { class: "cap", text: "Já pode configurar o PRISM antes do jogo: os links não mudam. Sem transmissão no ar eles mostram só a faixa com o logo (ou nada, nos cards); quando você começar a live com o jogo, o placar e os cards aparecem sozinhos. No PRISM: Widget › Web, cole o link e deixe em tela cheia (16:9)." },),
    ...linksObs(app, n, esporte).map(([r, u, dica]) => h("div", { class: "av-link" },
      h("div", { class: "av-link-t" }, h("b", { text: r }), h("small", { class: "cap", text: " · " + dica })),
      h("input", { readonly: true, value: u, onfocus: e => e.target.select() }),
      h("div", { class: "t-linha" }, h("button", { type: "button", class: "ghost t-mini", onclick: () => copiar(u, r) }, "Copiar"),
        h("a", { class: "av-btn ghost t-mini", href: u, target: "_blank", rel: "noopener" }, "Abrir")))));
}
export function montarAoVivo(ctx) {
  const h = ctx.h || hLocal, { db, toast } = ctx, { doc, onSnapshot, setDoc } = ctx.fs, BASE = ctx.app;
  const insts = {}, MAX = 4, lsK = "av-tx:" + BASE;
  let nTx = 1, atual = 1, escolheu = false;
  try { const v = +localStorage.getItem(lsK); if (v > 0) { atual = v; escolheu = true; } } catch (e) {}
  const sec = h("section", { class: "t-col av-multi" }), barra = h("div", { class: "t-col" }), slot = h("div", { class: "t-col" });
  // patrocinadores: faixa para todos e painel (cadastro + relatório) para organizador/editores
  PAT.iniciar(BASE, db);
  const patFaixa = PAT.faixaApp("aovivo:" + BASE), patBox = h("div", { class: "t-col" });
  let patPainel = null;
  sec.append(barra, patFaixa, slot, patBox);
  const nomeTx = n => { const E = insts[n] && insts[n].estado(); return (E && E.nomeTx) || "Transmissão " + n; };
  const vivoTx = n => { const E = insts[n] && insts[n].estado(); return !!(E && E.aoVivo); };
  const outras = n => Object.keys(insts).map(Number).filter(k => k !== n && k <= nTx).map(k => ({ n: k, nome: nomeTx(k), E: insts[k].estado() }));
  function inst(n) {
    if (!insts[n]) insts[n] = montarTx({ ...ctx, app: docTx(BASE, n), appBase: BASE, tx: n, canalDe: n > 1 ? BASE : ctx.canalDe, outrasTx: () => outras(n), multi: () => nTx > 1,
      nomeTx: () => nomeTx(n), mudou: () => { pintarBarra(); }, mudouVivo: () => { pintarBarra(); if (ctx.mudouVivo) ctx.mudouVivo(); } });
    return insts[n];
  }
  inst(1);
  onSnapshot(doc(db, "ao_vivo", BASE), s => {
    const v = Math.min(MAX, Math.max(1, +((s.exists() && s.data().nTx) || 1)));
    if (v === nTx && insts[v]) return;
    nTx = v; for (let n = 1; n <= nTx; n++) inst(n);
    if (atual > nTx) atual = 1;
    if (!escolheu) { const vv = [...Array(nTx)].map((_, i) => i + 1).find(vivoTx); if (vv) atual = vv; }
    if (sec.isConnected) tela();
  }, () => {});
  function escolher(n) { atual = n; escolheu = true; try { localStorage.setItem(lsK, String(n)); } catch (e) {} tela(); }
  async function mudarN(v) { try { await setDoc(doc(db, "ao_vivo", BASE), { nTx: v }, { merge: true }); } catch (e) { console.error(e); toast("Não deu para salvar. Verifique se você está logado como editor."); } }
  function pintarBarra() {
    barra.textContent = "";
    const ed = ctx.podeEditar();
    if (nTx < 2 && !ed) return;
    const chips = h("div", { class: "chips av-txs" }, [...Array(nTx)].map((_, i) => i + 1).map(n =>
      h("button", { type: "button", "aria-pressed": String(n === atual), class: vivoTx(n) ? "av-txvivo" : null, onclick: () => escolher(n) }, (vivoTx(n) ? "● " : "") + nomeTx(n))),
      ed && nTx < MAX && h("button", { type: "button", class: "ghost", onclick: () => { mudarN(nTx + 1); atual = nTx + 1; escolheu = true; } }, "+ Transmissão"));
    const card = h("div", { class: "t-card av-txcard" }, chips);
    if (ed && nTx > 1) {
      const E = insts[atual] && insts[atual].estado();
      card.append(h("div", { class: "t-linha" },
        h("label", { class: "t-lbl", style: "flex:1" }, "Nome desta transmissão", h("input", { value: (E && E.nomeTx) || "", placeholder: (ctx.esporte === "biribol" ? "Piscina " : "Quadra ") + atual, maxlength: 30,
          onchange: e => setDoc(doc(db, "ao_vivo", docTx(BASE, atual)), { nomeTx: e.target.value.trim() }, { merge: true }).catch(er => { console.error(er); toast("Não deu para salvar."); }) })),
        atual === nTx && !vivoTx(nTx) && h("button", { type: "button", class: "ghost t-mini", onclick: () => { atual = nTx - 1; mudarN(nTx - 1); } }, "Tirar esta transmissão")),
        h("p", { class: "cap", text: "Cada transmissão tem o seu jogo, o seu link da live, o seu link do placar para o PRISM/OBS e os seus cards. No YouTube, cada live usa a sua chave de transmissão; cole o link de cada live aqui para cada uma mostrar o vídeo certo." }));
    } else if (ed) card.append(h("p", { class: "cap", text: "Dois jogos ao mesmo tempo (duas piscinas/quadras)? Toque em \"+ Transmissão\": cada uma tem o seu jogo, placar e cards." }));
    barra.append(card);
  }
  function tela() {
    pintarBarra();
    if (ctx.podeEditar()) { if (!patPainel) patPainel = PAT.painel({ app: BASE, db, toast, podeEditar: () => ctx.podeEditar(), marca: ctx.marca }); if (patBox.firstChild !== patPainel) { patBox.textContent = ""; patBox.append(patPainel); } }
    else patBox.textContent = "";
    const I = inst(atual), el = I.tela();
    if (slot.firstChild !== el) { slot.textContent = ""; slot.append(el); }
    return sec;
  }
  // a súmula avisa quando um jogo começa: a transmissão que segue aquela piscina/quadra troca para ele
  function jogoComecou(T, j, forcar) {
    for (let n = 1; n <= nTx; n++) if (insts[n]) insts[n].seguir(T, j, forcar);
  }
  // ⭐ lance bom marcado na súmula: entra nas transmissões no ar com esse jogo (para os melhores momentos)
  async function marcarLance(j, l) {
    let n = 0;
    for (let k = 1; k <= nTx; k++) { const E = insts[k] && insts[k].estado(); if (E && E.aoVivo && E.jogoId === j.id) { try { const lk = { ...l, ...tempoVideo(E, l.em) }; await setDoc(doc(db, "ao_vivo", docTx(BASE, k)), { lances: arrayUnion(lk) }, { merge: true }); n++; if (!l.vt && lk.vt != null) { l.vt = lk.vt; l.vtF = lk.vtF; } } catch (e) { console.error(e); } } }
    return n;
  }
  // súmula: transmitir um jogo já (mesmo antes da bola ao alto), para os cards e o placar entrarem na live desde o aquecimento
  const transmissoes = () => [...Array(nTx)].map((_, i) => i + 1).map(n => { const E = insts[n] && insts[n].estado(); return { n, app: BASE, nome: nomeTx(n), vivo: !!(E && E.aoVivo), jogoId: E && E.aoVivo ? E.jogoId || null : null, sim: !!(E && (E.sim || E.simBq)) }; });
  async function transmitirJogo(T, j, n) {
    const E = insts[n] && insts[n].estado(), vivoAntes = !!(E && E.aoVivo), eq = id => (T.equipes || []).find(e => e.id === id) || {};
    const d = { aoVivo: true, col: ctx.col, torneioId: T.id, torneioNome: T.nome, jogoId: j.id, nomeA: eq(j.a).nome || null, nomeB: eq(j.b).nome || null,
      escudoA: eq(j.a).escudo || null, escudoB: eq(j.b).escudo || null, rotulo: rotuloJogo(T, j), esporte: ctx.esporte, marca: ctx.marca || null,
      autor: ctx.autor ? ctx.autor() || null : null, atualizado: Date.now(), sim: null, simBq: null };
    if (!vivoAntes) Object.assign(d, { inicio: Date.now(), titulo: T.nome, videoId: null, videoIdAuto: null, lances: [], videos: null, iniLive: null, igAtivo: false, segue: null });
    await setDoc(doc(db, "ao_vivo", docTx(BASE, n)), d, { merge: true });
    escolher(n);
  }
  return { tela, elemento: sec, estado: () => { for (let n = 1; n <= nTx; n++) if (vivoTx(n)) return insts[n].estado(); return insts[1].estado(); }, jogoComecou, marcarLance, transmissoes, transmitirJogo };
}

function montarTx(ctx) {
  const h = ctx.h || hLocal, MANUAL = !!ctx.placarManual;
  const { db, toast, esporte, col } = ctx, { collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc } = ctx.fs;
  const APP = ctx.app, refEstado = doc(db, "ao_vivo", APP), podeEditar = () => ctx.podeEditar();
  const CARDS = true; // cards de jogadores na live (basquete e biribol; listas de estatísticas por esporte em cards.js)
  K.definirEsporte(esporte);
  const BIRC = esporte === "biribol";
  let cd = null, cdPrev = null, cdStatus = null, cdAberto = false;
  const fotos = {}, unsubFoto = {}, coresEsc = {}, salvarFotoT = {};
  const padrao = { ...(ctx.canal || {}) };
  let E = null, carregou = false, hist = [], jogo = null, unsubJogo = null, jogoChave = "";
  let rasc = null, verCanal = false, histAberto = null, editHist = null, editCanal = false, ytPlayer = null;
  let srcAtual = "", painelSujo = true, chaveEditor = "";
  let abrePts = true, abreRz = false, abreTimes = null; // blocos do treino abertos/fechados
  const novoJid = () => Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);

  // elementos persistentes: o player não pode ser recriado a cada ponto (o vídeo recarregaria)
  const sec = h("section", { class: "t-col av" });
  const boxTopo = h("div", { class: "t-col" });
  const boxPlayer = h("div", { class: "av-player", hidden: true });
  const boxDin = h("div", { class: "t-col" });
  const boxEditor = h("div", { class: "t-col" });
  sec.append(boxTopo, boxPlayer, boxDin, boxEditor);

  const canalId = () => (E && E.canalId) || padrao.id || "";
  const canalHandle = () => (E && E.canalHandle != null ? E.canalHandle : padrao.handle) || "";
  const linkCanal = () => canalHandle() ? "https://www.youtube.com/@" + canalHandle() : canalId() ? "https://www.youtube.com/channel/" + canalId() : "";
  const linkLive = () => E && E.videoId ? "https://www.youtube.com/watch?v=" + E.videoId : canalHandle() ? "https://www.youtube.com/@" + canalHandle() + "/live" : canalId() ? "https://www.youtube.com/channel/" + canalId() + "/live" : "";
  const igUser = () => ((E && E.igUsuario) || ctx.instagram || "").replace(/^@/, "");
  const qTx = "placar.html?app=" + (ctx.appBase || APP) + (ctx.tx > 1 ? "&tx=" + ctx.tx : "");
  const urlPlacar = () => { try { return new URL(qTx, location.href).href; } catch (e) { return qTx; } };

  onSnapshot(refEstado, s => { const antes = !!(E && E.aoVivo); E = s.exists() ? s.data() : null; if (antes !== !!(E && E.aoVivo) && ctx.mudouVivo) setTimeout(ctx.mudouVivo, 0); carregou = true; painelSujo = true; seguirJogo(); atualizar(); if (ctx.mudou) ctx.mudou(); }, e => { console.error(e); carregou = true; atualizar(); });
  // outro app com o mesmo canal (ex.: Mococa LMB usa o canal da Liga): se aqui não tiver canal, usa o de lá
  if (ctx.canalDe) onSnapshot(doc(db, "ao_vivo", ctx.canalDe), s => { const d = s.exists() ? s.data() : {}; if (d.canalId) padrao.id = d.canalId; if (d.canalHandle) padrao.handle = d.canalHandle; painelSujo = true; atualizar(); }, () => {});
  onSnapshot(collection(db, "ao_vivo", APP, "historico"), s => { hist = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.inicio || 0) - (a.inicio || 0)); atualizar(); }, e => console.error(e));

  function seguirJogo() {
    const k = E && E.torneioId && E.jogoId ? (E.col || col) + "/" + E.torneioId + "/" + E.jogoId : "";
    if (k === jogoChave) return;
    jogoChave = k; if (unsubJogo) unsubJogo(); unsubJogo = null; jogo = null;
    if (k) unsubJogo = onSnapshot(doc(db, E.col || col, E.torneioId, "jogos", E.jogoId), s => { jogo = s.exists() ? { id: s.id, ...s.data() } : null; atualizar(); }, e => console.error(e));
  }

  /* ---------- player do YouTube ---------- */
  function srcDesejado() {
    if (!E || !E.aoVivo) return verCanal && canalId() ? "https://www.youtube.com/embed/live_stream?channel=" + canalId() + "&enablejsapi=1&playsinline=1" : "";
    if (E.videoId) return "https://www.youtube.com/embed/" + E.videoId + "?enablejsapi=1&playsinline=1&autoplay=1&mute=1";
    return canalId() ? "https://www.youtube.com/embed/live_stream?channel=" + canalId() + "&enablejsapi=1&playsinline=1&autoplay=1&mute=1" : "";
  }
  // a chave inclui o início da transmissão: começar uma nova transmissão sempre recarrega o player
  const chavePlayer = src => src ? src + "|" + ((E && E.aoVivo && E.inicio) || "") + "|" + recarregas : "";
  let recarregas = 0, tentativa = null;
  function recarregarPlayer() { recarregas++; srcAtual = "-"; atualizarPlayer(); }
  function atualizarPlayer() {
    const src = srcDesejado(), k = chavePlayer(src);
    if (k === srcAtual) return;
    srcAtual = k; ytPlayer = null; boxPlayer.textContent = ""; clearTimeout(tentativa);
    boxPlayer.hidden = !src;
    if (!src) return;
    const fr = h("iframe", { src, title: "Transmissão no YouTube", allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
    boxPlayer.append(fr);
    if (E && E.aoVivo) vigiarLive(fr, k);
  }
  // "live atual do canal": o YouTube decide o vídeo quando o player carrega. Se ainda não havia live,
  // o player fica vazio; então conferimos e recarregamos a cada 20 s até a live aparecer.
  // O editor também guarda o código do vídeo (vai para o histórico).
  function vigiarLive(fr, k) {
    const usar = () => { try {
      ytPlayer = new window.YT.Player(fr, { events: { onReady: ev => { let n = 0; const t = setInterval(() => {
        n++; let vid = ""; try { vid = (ev.target.getVideoData() || {}).video_id || ""; } catch (e) {}
        if (!vidValido(vid)) { try { vid = lerVideo(ev.target.getVideoUrl() || ""); } catch (e) { vid = ""; } }
        if (!vidValido(vid)) vid = ""; // embed da "live atual do canal" responde "live_stream", que não é um vídeo
        if (srcAtual !== k) { clearInterval(t); return; }
        if (vid) { clearInterval(t); if (E && E.aoVivo && !E.videoId && !E.videoIdAuto && podeEditar()) updateDoc(refEstado, { videoIdAuto: vid }).catch(() => {}); guardarIniLive(); [5000, 15000, 45000].forEach(ms => setTimeout(() => { if (srcAtual === k) guardarIniLive(); }, ms)); return; }
        if (n >= 4) { clearInterval(t); tentativa = setTimeout(() => { if (srcAtual === k && sec.isConnected && E && E.aoVivo && !E.videoId) recarregarPlayer(); }, 20000); }
      }, 1500); } } });
    } catch (e) {} };
    if (window.YT && window.YT.Player) return usar();
    const ant = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (ant) ant(); usar(); };
    if (!document.getElementById("yt-api")) document.head.append(h("script", { id: "yt-api", src: "https://www.youtube.com/iframe_api" }));
  }

  /* ---------- telas ---------- */
  function tela() { atualizar(true); return sec; }
  // tempo do vídeo (s) no instante do lance: player do YouTube no app (exato) > início da live lido pelo player (iniLive) > início da transmissão no app
  function guardarIniLive() { const c = tempoAgoraPlayer(); if (c == null || !E || !E.aoVivo || !podeEditar()) return; const ini = Math.round(Date.now() - c * 1000);
    if (!E.iniLive || Math.abs(E.iniLive - ini) > 5000) updateDoc(refEstado, { iniLive: ini }).catch(() => {}); }
  function tempoAgoraPlayer() { try { if (ytPlayer && ytPlayer.getCurrentTime) { const d = ytPlayer.getVideoData ? ytPlayer.getVideoData() : {}; const c = ytPlayer.getCurrentTime(); if (d && d.isLive && c > 0) return c; } } catch (e) {} return null; }
  function atualizar(forcar) {
    if (!forcar && !sec.isConnected) return;
    boxTopo.textContent = ""; boxDin.textContent = "";
    if (!carregou) { boxTopo.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Carregando…" }))); return; }
    boxTopo.append(cabecalho());
    atualizarPlayer();
    if (E && E.aoVivo && !srcAtual) boxDin.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "O canal do YouTube ainda não foi cadastrado no app." }), linkLive() && h("a", { class: "av-btn", href: linkLive(), target: "_blank", rel: "noopener" }, "Assistir no YouTube")));
    if (E && E.aoVivo && E.simBq) { jogo = simBqNoTempo(E, Date.now()); boxDin.append(cartaoPlacar()); if (podeEditar()) boxDin.append(controlesSimBq()); }
    else if (!MANUAL && E && E.aoVivo && E.sim) { jogo = simAtual(); boxDin.append(cartaoPlacar()); if (podeEditar()) boxDin.append(controlesSim()); }
    else if (MANUAL && E && E.aoVivo && E.manual) { jogo = jogoManual(E.manual); boxDin.append(cartaoPlacar()); if (podeEditar()) boxDin.append(cartaoTimes(), controlesPlacar()); if (esporte !== "biribol" && (podeEditar() || (E.manual.ocorr || []).length)) boxDin.append(cartaoOcorr()); }
    else if (E && E.jogoId) boxDin.append(cartaoPlacar());
    if (E && E.aoVivo && E.igAtivo && igUser()) boxDin.append(h("a", { class: "av-btn av-ig", href: "https://www.instagram.com/" + igUser() + "/live/", target: "_blank", rel: "noopener" }, "● Ao vivo também no Instagram @" + igUser()));
    if (E && E.aoVivo && podeEditar() && !E.sim && !E.simBq) boxDin.append(cartaoLance());
    boxDin.append(cartaoHistorico());
    const vOk = v => vidValido(v) ? v : null;
    if (podeEditar()) { momentos.atualizar([...(E && E.aoVivo && E.inicio ? [{ tr: E.inicio, titulo: E.titulo, videoId: vOk(E.videoId) || vOk(E.videoIdAuto), videos: E.videos || null, vivo: true, lances: E.lances || [] }] : []),
      ...hist.filter(x => !x.simulacao).map(x => ({ tr: x.inicio, titulo: x.titulo, fim: x.fim, videoId: vOk(x.videoId), videos: x.videos || null, hid: x.id, lances: x.lances || [] }))]); boxDin.append(momentos.el); }
    const { T: tA, js: jA } = jogosDisponiveis(), chave = podeEditar() + "|" + (tA ? tA.id : "") + "|" + jA.map(j => j.id).join(",");
    if (chave !== chaveEditor) { chaveEditor = chave; painelSujo = true; }
    if (painelSujo) { painelSujo = false; boxEditor.textContent = ""; if (podeEditar()) { // cada cartão montado à parte: um erro num deles não pode apagar o painel inteiro (Encerrar transmissão, cards...)
        const fab = [() => cartaoLinksObs(ctx.appBase || APP, ctx.tx || 1, esporte, toast, { h, aberto: !(E && E.aoVivo) }), () => E && E.aoVivo && (E.sim || E.simBq) ? null : painelEditor(), () => CARDS ? cartaoCards() : null, () => !MANUAL && esporte === "biribol" && !(E && E.aoVivo && E.sim) ? cartaoSim() : null, () => esporte !== "biribol" && !(E && E.aoVivo && E.simBq) ? cartaoSimBq() : null, cartaoCanal, cartaoOverlay];
        boxEditor.append(...fab.map(f => { try { return f(); } catch (e) { console.error(e); return h("p", { class: "cap", text: "⚠ Uma parte deste painel não abriu (" + (e && e.message || e) + "). O resto continua funcionando." }); } }).filter(Boolean)); } } // append nativo escreveria "null"
    if (CARDS) desenharCards();
  }

  // ⭐ lance bom: marca o momento da live (vira link do YouTube no minuto certo e corte nos melhores momentos)
  const momentos = SOC.painelMomentos({ titulo: ctx.esporte === "biribol" ? "biribol" : "basquete", toast, podeEditar,
    inicioVideo: t => PAT.inicioVideo(APP, t.tr),
    // vídeo do YouTube de cada jogo (uma transmissão do app pode passar por vários dias/vídeos): videos.{jogo} = {vid, ini}
    salvarVideo: (t, k, cfg) => t.vivo ? updateDoc(refEstado, { ["videos." + k]: cfg }) : updateDoc(doc(db, "ao_vivo", APP, "historico", t.hid), { ["videos." + k]: cfg }),
    guardar: ctx.midiasApp ? (file, titulo) => guardarArquivo({ db, fs: ctx.fs, app: ctx.midiasApp, file, titulo, torneio: E && E.torneioId ? { id: E.torneioId, nome: E.torneioNome || "" } : null, autor: ctx.autor ? ctx.autor() : null, extra: { auto: "momentos" } }) : null });
  async function marcarLance() {
    const em = Date.now(), cur = tempoAgoraPlayer();
    const p = jogo ? placarVivo(esporte, jogo) : null, l = { em, por: ctx.autor ? ctx.autor() || null : null, txt: p ? txtPlacar(p) : null, jogo: (E && (E.jogoId || (E.manual && E.manual.jid))) || null,
      ...(cur != null ? { vt: Math.round(cur), vtF: "player" } : tempoVideo(E, em)) };
    if (cur != null) guardarIniLive();
    try { await setDoc(refEstado, { lances: arrayUnion(l) }, { merge: true }); toast("⭐ Lance " + (((E && E.lances) || []).length + 1) + " marcado " + descLance(l)); }
    catch (e) { console.error(e); toast("Não deu para marcar. Verifique se você está logado como editor."); }
  }
  function cartaoLance() {
    const n = ((E && E.lances) || []).length;
    return h("div", { class: "t-card av-lance" }, h("button", { type: "button", class: "lance-bom", onclick: marcarLance }, "⭐ Lance bom"),
      h("small", { class: "cap", text: n ? n + " lance" + (n > 1 ? "s" : "") + " marcado" + (n > 1 ? "s" : "") + " nesta live (veja em Melhores momentos)" : "Toque logo depois de uma jogada bonita: ela vai para os melhores momentos." }));
  }
  function cabecalho() {
    const vivo = E && E.aoVivo;
    return h("div", { class: "t-card av-cab" + (vivo ? " on" : "") },
      h("div", { class: "t-linha t-entre" },
        h("span", { class: "av-sinal" + (vivo ? " on" : "") }, (vivo ? "● AO VIVO" : "Fora do ar") + (ctx.multi && ctx.multi() ? " · " + ctx.nomeTx() : "")),
        vivo && E.inicio && h("span", { class: "cap", text: "desde " + dataHora(E.inicio).slice(11) })),
      h("h3", { text: vivo ? (E.titulo || "Transmissão ao vivo") : "Nenhuma transmissão agora" }),
      !vivo && h("p", { class: "cap", text: "Quando o organizador começar uma transmissão, o vídeo e o placar aparecem aqui. As transmissões passadas ficam na lista abaixo." }),
      h("div", { class: "t-linha" },
        linkCanal() && h("a", { class: "av-btn ghost", href: vivo ? linkLive() : linkCanal(), target: "_blank", rel: "noopener" }, vivo ? "Abrir no YouTube" : "Canal no YouTube"),
        !vivo && canalId() && h("button", { type: "button", class: "ghost", onclick: () => { verCanal = !verCanal; atualizar(); } }, verCanal ? "Fechar player" : "Ver se o canal está ao vivo"),
        vivo && srcAtual && h("button", { type: "button", class: "ghost", onclick: () => { recarregarPlayer(); toast("Recarregando o vídeo…"); } }, "↻ Recarregar vídeo"),
        !vivo && igUser() && h("a", { class: "av-btn ghost", href: "https://www.instagram.com/" + igUser() + "/", target: "_blank", rel: "noopener" }, "Instagram @" + igUser())));
  }

  function cartaoPlacar() {
    const p = placarVivo(esporte, jogo);
    const nA = E.nomeA || "Equipe A", nB = E.nomeB || "Equipe B";
    if (!p) return h("div", { class: "t-card" }, h("p", { class: "cap", text: "Jogo em destaque: " + nA + " x " + nB + " (ainda sem placar)." }));
    const cls = lado => p.fim && p.venc ? (p.venc === (lado ? jogo.b : jogo.a) ? " venc" : " perd") : "";
    return h("div", { class: "t-card av-placar" },
      h("div", { class: "t-linha t-entre" }, h("span", { class: "t-sub", text: E.rotulo || "Placar" }), h("span", { class: "av-st" + (p.fim ? "" : " on"), text: p.fim ? "Encerrado" : jogo.status === "andamento" ? "Em andamento" : "Aguardando" })),
      h("div", { class: "av-pl" },
        h("b", { class: "av-eq" + cls(0) }, E.escudoA && h("img", { class: "av-esc", src: E.escudoA, alt: "" }), h("span", { text: nA })),
        h("div", { class: "av-num" }, h("span", { text: p.grande[0] }), h("small", { text: p.rotGrande }), h("span", { text: p.grande[1] })),
        h("b", { class: "av-eq dir" + cls(1) }, E.escudoB && h("img", { class: "av-esc", src: E.escudoB, alt: "" }), h("span", { text: nB }))),
      !p.fim && !p.wo && h("div", { class: "av-atual" }, h("span", { text: p.atual[0] }), h("small", { text: p.rotAtual }), h("span", { text: p.atual[1] })),
      jogo.mrel && !p.fim && h("p", { class: "t-centro av-relm" }, "⏱ ", h("b", { class: "av-rel", "data-r": "j", text: BQ.fmtRel((BQ.relogioAgora({ rel: jogo.mrel }) || { rest: 0 }).rest) })),
      p.parciais.length > 0 && h("p", { class: "cap t-centro", text: (esporte === "biribol" ? "Sets: " : "") + p.parciais.join(" · ") }),
      rodizioVivo(nA, nB),
      mesaVivo(nA, nB),
      !MANUAL && ctx.abrirSumula && ctx.torneioId && ctx.torneioId() === E.torneioId && h("button", { type: "button", class: "ghost", onclick: () => ctx.abrirSumula(E.jogoId) }, podeEditar() ? "Abrir súmula (marcar pontos)" : "Ver súmula"));
  }

  // basquete: quadra com quem está em quadra, faltas, posse alternada, relógios e tempos (vem da mesa da súmula)
  function mesaVivo(nA, nB) {
    if (esporte === "biribol" || !jogo || !(jogo.mesa || jogo.mjog)) return null;
    if (jogo.mjog && MANUAL && podeEditar()) return null; // o mesário já vê a quadra nos controles
    const est = jogo.mesa ? BQ.estado(jogo) : BQ.estadoManual(jogo.mjog); if (!est) return null;
    const T = ctx.torneio ? ctx.torneio() : null, eqs = (T && T.equipes) || [], eq = id => eqs.find(e => e.id === id) || {};
    const num = id => { if (jogo.mjog) return BQ.numManual(jogo.mjog, id); if (jogo.simAtl && jogo.simAtl[id]) return jogo.simAtl[id].num; for (const e of eqs) { const a = (e.atletas || []).find(x => x.id === id); if (a) return a.num; } return null; };
    const ra = BQ.relogioAgora(jogo.mesa), nomes = { a: nA, b: nB };
    const linha = l => { const fe = BQ.faltasEquipe(est, l), td = est.manual ? null : BQ.temposDisponiveis(est, l, est.q, ra ? ra.rest : null);
      return h("div", { class: "bq-lin", style: "--c:" + BQ.CORES[l].c }, h("span", { text: nomes[l] }), h("span", { class: "bq-dots" }, [0, 1, 2, 3, 4].map(i => h("i", { class: i < fe ? (i >= 4 ? "on pen" : "on") : "" }))),
        h("b", { class: fe >= 4 ? "bq-pen" : "", text: fe >= 4 ? "PENALIDADE" : fe + " falta(s)" }), td != null && h("small", { text: "· " + td + " tempo(s)" })); };
    return h("div", { class: "rz bq rz-vivo" },
      !est.manual && h("div", { class: "bq-rel" }, h("div", { class: "bq-relj" }, h("small", { text: BQ.nomeQ(est.q) }), h("b", { class: "av-rel", "data-r": "j", text: ra ? BQ.fmtRel(ra.rest) : "–" })),
        h("div", { class: "bq-rel24" }, h("small", { text: "Posse" }), h("b", { class: "av-rel", "data-r": "p", text: ra ? ra.p : "–" }))),
      h("div", { class: "rz-box bq-box" }, BQ.quadra({ est, num, foto: fotoMan, nomes, capitaes: jogo.capitaes || { a: eq(jogo.a).capitao, b: eq(jogo.b).capitao } })),
      h("div", { class: "bq-eq" }, linha("a"), linha("b"), est.seta && h("p", { class: "cap", text: "Posse alternada: " + nomes[est.seta] })));
  }
  // relógios da mesa andando na tela de quem assiste
  setInterval(() => { if (!jogo || !(jogo.mesa || jogo.mrel)) return; const els = document.querySelectorAll(".av-rel"); if (!els.length) return; const ra = BQ.relogioAgora(jogo.mesa || { rel: jogo.mrel }); if (!ra) return;
    els.forEach(e => { e.textContent = e.dataset.r === "j" ? BQ.fmtRel(ra.rest) : ra.p; }); }, 1000);
  // piscina com o rodízio (quando o mesário cadastrou a formação na súmula)
  function rodizioVivo(nA, nB) {
    const rz = jogo && jogo.rodizio; if (!rz || esporte !== "biribol" || (MANUAL && podeEditar())) return null; // no treino o mesário já vê a piscina no bloco do rodízio
    const iSet = Math.max(0, (jogo.sets || []).length - 1), i = R.setComFormacao(rz, iSet); if (i < 0) return null;
    const est = R.estado(rz, i), nomes = { a: nA, b: nB };
    return h("div", { class: "rz rz-vivo" }, h("div", { class: "rz-box" }, R.piscina({ rz, est, nomes, chave: "vivo:" + jogo.id + ":" + i, foto: fotoMan })), R.legenda(h, rz, est, nomes));
  }

  function cartaoHistorico() {
    const w = h("div", { class: "t-card" }, h("h3", { text: "Transmissões passadas" }));
    if (!hist.length) { w.append(h("p", { class: "cap", text: "Nenhuma ainda. Ao encerrar uma transmissão, ela entra aqui com o placar final." })); return w; }
    const lista = h("div", { class: "av-hist" });
    hist.forEach(x => {
      const aberto = histAberto === x.id && x.videoId;
      const item = h("div", { class: "av-hi" },
        aberto ? h("div", { class: "av-player" }, h("iframe", { src: "https://www.youtube.com/embed/" + x.videoId + "?playsinline=1&autoplay=1", title: x.titulo || "Transmissão", allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true }))
          : h("button", { type: "button", class: "av-thumb", disabled: !x.videoId, onclick: () => { histAberto = x.id; atualizar(); } },
            x.videoId ? h("img", { src: "https://i.ytimg.com/vi/" + x.videoId + "/hqdefault.jpg", alt: "", loading: "lazy" }) : h("span", { class: "cap", text: "sem vídeo" }),
            x.videoId && h("span", { class: "av-play", text: "▶" })),
        h("div", { class: "av-hi-txt" },
          h("b", { text: x.titulo || "Transmissão" }),
          h("span", { class: "cap", text: dataHora(x.inicio) + (x.rotulo ? " · " + x.rotulo : "") }),
          x.nomeA && h("span", { text: x.nomeA + " " + (x.placar || "x") + " " + x.nomeB }),
          h("div", { class: "t-linha" },
            x.videoId && h("a", { class: "av-link", href: "https://www.youtube.com/watch?v=" + x.videoId, target: "_blank", rel: "noopener" }, "YouTube"),
            podeEditar() && h("button", { type: "button", class: "ghost mini", onclick: () => { editHist = editHist === x.id ? null : x.id; atualizar(); } }, "Editar"),
            podeEditar() && h("button", { type: "button", class: "ghost mini", onclick: ev => { const tirar = () => deleteDoc(doc(db, "ao_vivo", APP, "historico", x.id)).catch(() => toast("Não deu para apagar."));
              if (ctx.perguntar) return ctx.perguntar("Tirar \"" + (x.titulo || "Transmissão") + "\" da lista? O vídeo continua no YouTube.", tirar, "Tirar da lista");
              const b = ev.currentTarget; if (b.dataset.armado) return tirar(); b.dataset.armado = "1"; b.textContent = "Confirmar"; setTimeout(() => { delete b.dataset.armado; b.textContent = "Tirar"; }, 4000); } }, "Tirar")),
          editHist === x.id && formHist(x)));
      lista.append(item);
    });
    w.append(lista); return w;
  }
  function formHist(x) {
    const f = h("form", { class: "t-form t-col", onsubmit: async e => {
      e.preventDefault();
      const link = f.querySelector(".hv").value, vid = lerVideo(link);
      if (link.trim() && !vid) { toast("Não reconheci esse link do YouTube."); return; }
      try { await updateDoc(doc(db, "ao_vivo", APP, "historico", x.id), { titulo: f.querySelector(".ht").value.trim() || "Transmissão", videoId: vid || null }); editHist = null; atualizar(); }
      catch (er) { console.error(er); toast("Não deu para salvar."); }
    } },
      h("label", { class: "t-lbl" }, "Título", h("input", { class: "ht", value: x.titulo || "" })),
      h("label", { class: "t-lbl" }, "Link do vídeo no YouTube", h("input", { class: "hv", value: x.videoId ? "https://youtu.be/" + x.videoId : "", placeholder: "https://youtu.be/…" })),
      h("button", { type: "submit" }, "Salvar"));
    return f;
  }

  /* ---------- várias transmissões: piscina/quadra de cada jogo (j.quadra) ---------- */
  const emOutra = id => { const o = (ctx.outrasTx ? ctx.outrasTx() : []).find(x => x.E && x.E.aoVivo && x.E.jogoId === id); return o ? o.nome : ""; };
  const quadrasDe = js => [...new Set(js.map(j => (j.quadra || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const proximoDa = (js, q) => js.find(j => j.quadra === q && j.status === "andamento") || js.find(j => j.quadra === q && j.status !== "encerrado");
  // chamado pela súmula: um jogo da piscina/quadra que esta transmissão segue começou (ou foi aberto)
  function seguir(T, j, forcar) {
    if (MANUAL || !podeEditar() || !E || !E.aoVivo || !E.segue || E.sim || E.simBq || !T || !j || j.quadra !== E.segue || E.jogoId === j.id) return;
    if (!forcar) { const cur = (ctx.jogos() || []).find(x => x.id === E.jogoId); if (cur && cur.status === "andamento" && cur.quadra === E.segue) return; }
    const eq = id => T.equipes.find(e => e.id === id) || {};
    setDoc(refEstado, { col, torneioId: T.id, torneioNome: T.nome, jogoId: j.id, nomeA: eq(j.a).nome || null, nomeB: eq(j.b).nome || null, escudoA: eq(j.a).escudo || null, escudoB: eq(j.b).escudo || null,
      rotulo: rotuloJogo(T, j), atualizado: Date.now() }, { merge: true }).then(() => toast((ctx.nomeTx ? ctx.nomeTx() : "A transmissão") + " passou para " + (eq(j.a).nome || "") + " x " + (eq(j.b).nome || "") + "."), e => console.error(e));
  }

  /* ---------- organizador / editores ---------- */
  function jogosDisponiveis() {
    const T = ctx.torneio(), js = (ctx.jogos() || []).filter(j => j.a && j.b && !j.wo && !j.previsto);
    const ordem = j => j.status === "andamento" ? 0 : j.status === "encerrado" ? 2 : 1;
    return { T, js: js.sort((a, b) => ordem(a) - ordem(b) || (a.etapa || 0) - (b.etapa || 0) || (a.ordem || 0) - (b.ordem || 0)) };
  }
  function painelEditor() {
    const vivo = E && E.aoVivo, { T, js } = jogosDisponiveis();
    if (!rasc || rasc.vivo !== !!vivo) rasc = { vivo: !!vivo, titulo: vivo ? E.titulo || "" : (T ? T.nome : ""), jogoId: E && E.jogoId && E.torneioId === (T && T.id) ? E.jogoId : ((js.find(j => j.status === "andamento" && !emOutra(j.id)) || {}).id || ""), segue: E && E.segue || "", link: vivo && E.videoId ? "https://youtu.be/" + E.videoId : "", ig: vivo ? !!E.igAtivo : false, igUser: igUser(),
      nomeA: E && E.manual && E.manual.nomeA || "Time A", nomeB: E && E.manual && E.manual.nomeB || "Time B", rotulo: vivo && E.rotulo || ctx.rotuloManual || "Rachão" };
    const nome = id => (T && T.equipes.find(e => e.id === id) || {}).nome || "—";
    const quadras = quadrasDe(js), outraDe = id => { const o = emOutra(id); return o ? " (na " + o + ")" : ""; };
    const f = h("form", { class: "t-card t-form", onsubmit: e => { e.preventDefault(); iniciar(T, js); } },
      h("h3", { text: vivo ? "Transmissão no ar" : "Começar transmissão" }),
      !vivo && h("p", { class: "cap", text: "1) Comece a live no YouTube (celular, Streamlabs, Prism ou OBS). 2) Aqui, escolha o jogo e toque em Começar: todos veem o vídeo e o placar da súmula no app." }),
      h("label", { class: "t-lbl" }, "Título", h("input", { id: "av-tit", value: rasc.titulo, oninput: e => rasc.titulo = e.target.value, placeholder: "Ex.: 5ª etapa · Final" })),
      MANUAL && ctx.rotulosManual && h("div", { class: "chips" }, ctx.rotulosManual.map(r => h("button", { type: "button", "aria-pressed": String(rasc.rotulo === r), onclick: () => { rasc.rotulo = r; painelSujo = true; atualizar(); } }, r))),
      MANUAL && ctx.sugestoes && rasc.rotulo === "Amistoso" && (() => { const sg = ctx.sugestoes() || []; return sg.length ? h("div", { class: "t-linha" }, sg.map(x => h("button", { type: "button", class: "ghost t-mini", onclick: () => { rasc.nomeA = x.nomeA; rasc.nomeB = x.nomeB; rasc.titulo = x.titulo || rasc.titulo; painelSujo = true; atualizar(); } }, "🆚 " + x.nomeB + (x.quando ? " · " + x.quando : "")))) : h("p", { class: "cap", text: "Nenhum amistoso cadastrado: crie a lista do amistoso na aba Treino ou digite os times abaixo." }); })(),
      MANUAL && h("div", { class: "av-times" },
        h("label", { class: "t-lbl" }, "Time A", h("input", { id: "av-na", value: rasc.nomeA, oninput: e => rasc.nomeA = e.target.value, placeholder: "Time A", maxlength: 30 })),
        h("label", { class: "t-lbl" }, "Time B", h("input", { id: "av-nb", value: rasc.nomeB, oninput: e => rasc.nomeB = e.target.value, placeholder: "Time B", maxlength: 30 }))),
      MANUAL && h("p", { class: "cap", text: "O placar é marcado aqui mesmo, com os botões que aparecem acima quando a transmissão está no ar" + (esporte === "biribol" ? "." : " (+1, +2, +3, quartos e relógio).") }),
      !MANUAL && h("label", { class: "t-lbl" }, "Jogo em destaque (placar ao vivo)",
        h("select", { id: "av-jogo", onchange: e => rasc.jogoId = e.target.value },
          h("option", { value: "", selected: !rasc.jogoId }, "Nenhum (só o vídeo)"),
          js.map(j => h("option", { value: j.id, selected: rasc.jogoId === j.id }, (j.status === "andamento" ? "● " : j.status === "encerrado" ? "✓ " : "") + nome(j.a) + " x " + nome(j.b) + " — " + rotuloJogo(T, j) + (j.quadra ? " · " + j.quadra : "") + outraDe(j.id))))),
      !MANUAL && quadras.length > 0 && h("label", { class: "t-lbl" }, "Seguir sozinha a " + (BIRC ? "piscina" : "quadra"),
        h("select", { onchange: e => { rasc.segue = e.target.value; } },
          h("option", { value: "", selected: !rasc.segue }, "Não (eu escolho o jogo)"),
          quadras.map(q => h("option", { value: q, selected: rasc.segue === q }, q)))),
      !MANUAL && rasc.segue && h("p", { class: "cap", text: "Quando o próximo jogo da " + rasc.segue + " começar na súmula (primeiro ponto), esta transmissão passa para ele sozinha: placar, cards e escudos." }),
      h("label", { class: "t-lbl" }, "Link da live no YouTube (opcional)", h("input", { id: "av-link", value: rasc.link, oninput: e => rasc.link = e.target.value, placeholder: "Vazio = live atual do canal" })),
      h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: rasc.ig, onchange: e => { rasc.ig = e.target.checked; painelSujo = true; atualizar(); } }), "Também ao vivo no Instagram"),
      rasc.ig && h("label", { class: "t-lbl" }, "Perfil do Instagram", h("input", { id: "av-ig", value: rasc.igUser, oninput: e => rasc.igUser = e.target.value, placeholder: "usuario" })),
      h("div", { class: "t-linha" },
        h("button", { type: "submit" }, vivo ? "Atualizar" : "Começar transmissão"),
        vivo && h("button", { type: "button", class: "danger", onclick: ev => { if (ctx.perguntar) return ctx.perguntar("Encerrar a transmissão? Ela vai para a lista de transmissões passadas.", encerrar, "Encerrar");
          const b = ev.currentTarget; if (b.dataset.armado) return encerrar(); b.dataset.armado = "1"; b.textContent = "Toque de novo para encerrar"; setTimeout(() => { delete b.dataset.armado; b.textContent = "Encerrar transmissão"; }, 4000); } }, "Encerrar transmissão")),
      ctx.multi && ctx.multi() && !rasc.link && h("p", { class: "cap av-aviso", text: "Com duas transmissões ao mesmo tempo, cole o link desta live: o \"live atual do canal\" mostra só uma delas." }),
      vivo && !E.videoId && h("p", { class: "cap", text: E.videoIdAuto ? "Vídeo da live identificado: ele entra no histórico ao encerrar." : "Dica: cole o link da live para o histórico guardar o vídeo certo (ou abra esta aba durante a live para o app identificar sozinho)." }));
    return f;
  }
  async function iniciar(T, js) {
    const link = rasc.link.trim(), vid = lerVideo(link);
    if (link && !vid) { toast("Não reconheci esse link do YouTube."); return; }
    if (!canalId() && !vid) toast("Cadastre o canal do YouTube (abaixo) ou cole o link da live para o vídeo aparecer.");
    const j = js.find(x => x.id === rasc.jogoId) || (rasc.segue ? proximoDa(js, rasc.segue) : null), nome = id => (T && T.equipes.find(e => e.id === id) || {}).nome || "";
    const escudo = id => (T && T.equipes.find(e => e.id === id) || {}).escudo || null;
    const vivoAntes = E && E.aoVivo;
    const d = {
      aoVivo: true, titulo: rasc.titulo.trim() || (T ? T.nome : MANUAL ? (ctx.rotuloManual || "Rachão") + " " + dataHora(Date.now()).slice(0, 5) : "Transmissão ao vivo"), videoId: vid || null,
      inicio: vivoAntes && E.inicio ? E.inicio : Date.now(), igAtivo: !!rasc.ig, igUsuario: (rasc.igUser || "").replace(/^@/, "").trim(),
      col, torneioId: j && T ? T.id : null, torneioNome: j && T ? T.nome : null, jogoId: j ? j.id : null,
      nomeA: j ? nome(j.a) : null, nomeB: j ? nome(j.b) : null, rotulo: j ? rotuloJogo(T, j) : null, esporte,
      escudoA: j ? escudo(j.a) : null, escudoB: j ? escudo(j.b) : null,
      marca: ctx.marca || null, autor: ctx.autor ? ctx.autor() || null : null, atualizado: Date.now(), segue: MANUAL ? null : rasc.segue || null,
      canalAtual: canalId() || null
    };
    if (!vivoAntes) { d.videoIdAuto = null; d.lances = []; d.videos = null; d.iniLive = null; }
    d.sim = null; d.simBq = null;
    if (MANUAL) {
      const nA = (rasc.nomeA || "").trim() || "Time A", nB = (rasc.nomeB || "").trim() || "Time B", rot = rasc.rotulo || ctx.rotuloManual || "Rachão";
      const ant = vivoAntes && E.manual ? E.manual : null;
      Object.assign(d, { nomeA: nA, nomeB: nB, rotulo: rot, torneioId: null, jogoId: null, escudoA: null, escudoB: null,
        manual: esporte === "biribol" ? { ...(ant || {}), nomeA: nA, nomeB: nB, sets: ant && ant.sets ? ant.sets : [{ a: 0, b: 0 }], jid: ant && ant.jid || novoJid() }
          : { ...(ant || {}), nomeA: nA, nomeB: nB, jid: ant && ant.jid || novoJid(), periodos: ant && ant.periodos ? ant.periodos : Q4(), q: ant && ant.q || "1Q", minQ: ant && ant.minQ || 10, minP: ant && ant.minP || 5, rel: ant && ant.rel || { rest: Math.round((ant && ant.minQ || 10) * 60), rod: false, em: Date.now() }, fim: false } });
      if (!rasc.titulo.trim()) d.titulo = rot + (rot === "Amistoso" ? " · " + nA + " x " + nB : " " + dataHora(Date.now()).slice(0, 5));
    }
    // o placar à mão vai inteiro (updateDoc troca o campo): com merge, um jogo novo herdaria times e pontos da transmissão anterior
    const man = d.manual; delete d.manual; if (MANUAL && !vivoAntes) d.fotosMan = null;
    try { await setDoc(refEstado, d, { merge: true }); if (man) await updateDoc(refEstado, { manual: man }); toast(vivoAntes ? "Transmissão atualizada." : "Transmissão no ar no app."); rasc = null; painelSujo = true; }
    catch (e) { console.error(e); toast("Não deu para salvar. Verifique se você está logado como editor."); }
  }
  async function encerrar() {
    if (!E) return;
    const p = placarVivo(esporte, MANUAL && E.manual ? jogoManual(E.manual) : jogo);
    const item = { titulo: E.titulo || "Transmissão", videoId: [E.videoId, E.videoIdAuto].find(vidValido) || null, inicio: E.inicio || Date.now(), fim: Date.now(),
      rotulo: E.rotulo || null, nomeA: E.nomeA || null, nomeB: E.nomeB || null, placar: txtPlacar(p), torneioNome: E.torneioNome || null, canalId: canalId() || null, lances: E.lances || [], videos: E.videos || null, iniLive: E.iniLive || null };
    try {
      await setDoc(doc(db, "ao_vivo", APP, "historico", "v" + item.inicio), item);
      await updateDoc(refEstado, { aoVivo: false, videoId: null, videoIdAuto: null, igAtivo: false, fim: Date.now() });
      rasc = null; painelSujo = true; toast("Transmissão encerrada e guardada na lista.");
    } catch (e) { console.error(e); toast("Não deu para encerrar. Verifique se você está logado como editor."); }
  }

  /* ---------- simulação (teste do placar e do rodízio sem jogo real) ---------- */
  // O automático não depende deste aparelho ficar aberto: grava só { inicio, seed, base } e cada tela
  // (app e placar da live) calcula sozinha os pontos pelo relógio (simNoTempo).
  const simAtual = () => (E && E.sim ? simNoTempo(esporte, E, Date.now()) : null);
  let simN = -1;
  setInterval(() => { if (!E || !E.aoVivo || !E.simAuto || !sec.isConnected) return; const n = simPassos(E, Date.now()); if (n !== simN) { simN = n; atualizar(); } }, 1000);
  let simEqB = null; // biribol: equipes do torneio aberto para a simulação {a, b}
  function cartaoSim() {
    const T = ctx.torneio ? ctx.torneio() : null, eqs = ((T && T.equipes) || []).filter(e => (e.atletas || []).length >= 4);
    if (!simEqB || (simEqB.a && !eqs.some(e => e.id === simEqB.a)) || (simEqB.b && !eqs.some(e => e.id === simEqB.b))) {
      const doJ = jogo && eqs.some(e => e.id === jogo.a) && eqs.some(e => e.id === jogo.b);
      simEqB = eqs.length >= 2 ? { a: doJ ? jogo.a : eqs[0].id, b: doJ ? jogo.b : eqs[1].id } : { a: "", b: "" };
    }
    const sel = l => h("select", { onchange: e => { simEqB[l] = e.target.value; } }, h("option", { value: "", selected: !simEqB[l] }, l === "a" ? "Equipe Azul (fictícia)" : "Equipe Vermelha (fictícia)"), eqs.map(e => h("option", { value: e.id, selected: simEqB[l] === e.id }, e.nome)));
    return h("div", { class: "t-card t-form" },
      h("h3", { text: "Testar sem jogo real" }),
      E && E.aoVivo && h("p", { class: "cap", text: "Há uma transmissão marcada como no ar: a simulação toma o lugar dela (o jogo em destaque sai do ar até você começar de novo)." }),
      eqs.length >= 2 ? h("div", { class: "av-times" }, h("label", { class: "t-lbl" }, "Equipe A", sel("a")), h("label", { class: "t-lbl" }, "Equipe B", sel("b"))) : null,
      h("p", { class: "cap", text: "Cria uma partida de simulação " + (eqs.length >= 2 ? "entre as equipes escolhidas (nomes, escudos, atletas e capitães do torneio; os 4 primeiros começam na piscina)" : "(Equipe Azul x Equipe Vermelha, já com a formação confirmada)") + " e coloca no ar aqui e no placar da live (Prism/Streamlabs/OBS). Os pontos vão para os atletas da rede, para testar os cards. Nada entra no torneio nem no histórico." }),
      h("button", { type: "button", onclick: async () => {
        const ea = eqs.find(e => e.id === simEqB.a), eb = eqs.find(e => e.id === simEqB.b);
        if (ea && eb && ea.id === eb.id) { toast("Escolha duas equipes diferentes."); return; }
        const reais = ea && eb ? { a: lista(ea), b: lista(eb) } : null;
        try { await setDoc(refEstado, { aoVivo: true, titulo: "Teste de transmissão", inicio: Date.now(), videoId: null, videoIdAuto: null, igAtivo: false, col, torneioId: null, jogoId: null, torneioNome: reais && T ? T.nome : null,
          escudoA: reais ? ea.escudo || null : null, escudoB: reais ? eb.escudo || null : null, simBq: null,
          simInfo: reais ? { atl: reais, cores: { a: [ea.cor1 || null, ea.cor2 || null], b: [eb.cor1 || null, eb.cor2 || null] }, tor: T && T.id ? { col, id: T.id } : null, eids: { a: ea.id, b: eb.id } } : null,
          nomeA: reais ? ea.nome : "Equipe Azul", nomeB: reais ? eb.nome : "Equipe Vermelha", rotulo: "Simulação", esporte, marca: ctx.marca || null, manual: null, sim: novaSim(reais), simAuto: null, atualizado: Date.now() }, { merge: true });
          rasc = null; painelSujo = true; toast("Simulação no ar. Marque pontos ou ligue o automático."); }
        catch (e) { console.error(e); toast("Não deu para começar. Verifique se você está logado como editor."); }
      } }, "Simular partida"));
  }
  // atletas de uma equipe para a simulação: capitão primeiro, depois pelo número
  const lista = e => (e.atletas || []).map(a => ({ id: a.id, nome: a.nome, num: a.num ?? null, cap: a.id === e.capitao }))
    .sort((x, y) => (y.cap ? 1 : 0) - (x.cap ? 1 : 0) || (x.num ?? 999) - (y.num ?? 999));
  // ----- simulação do basquete -----
  setInterval(() => { if (!E || !E.aoVivo || !E.simBq || E.simBq.parado != null || !sec.isConnected) return; atualizar(); }, 1000);
  let simEq = null; // equipes escolhidas para a simulação {a, b} (ids das equipes do torneio aberto; "" = fictícias)
  function cartaoSimBq() {
    const T = !MANUAL && ctx.torneio ? ctx.torneio() : null, eqs = ((T && T.equipes) || []).filter(e => (e.atletas || []).length >= 5);
    if (!simEq || (simEq.a && !eqs.some(e => e.id === simEq.a)) || (simEq.b && !eqs.some(e => e.id === simEq.b))) {
      const doJ = jogo && eqs.some(e => e.id === jogo.a) && eqs.some(e => e.id === jogo.b);
      simEq = eqs.length >= 2 ? { a: doJ ? jogo.a : eqs[0].id, b: doJ ? jogo.b : eqs[1].id } : { a: "", b: "" };
    }
    const sel = l => h("select", { onchange: e => { simEq[l] = e.target.value; } }, eqs.map(e => h("option", { value: e.id, selected: simEq[l] === e.id }, e.nome)));
    return h("div", { class: "t-card t-form" },
      h("h3", { text: "Testar sem jogo real" }),
      E && E.aoVivo && h("p", { class: "cap", text: "Há uma transmissão marcada como no ar: a simulação toma o lugar dela até você começar outra." }),
      eqs.length >= 2 ? h("div", { class: "av-times" }, h("label", { class: "t-lbl" }, "Equipe A", sel("a")), h("label", { class: "t-lbl" }, "Equipe B", sel("b"))) : null,
      h("p", { class: "cap", text: "Simula um jogo completo " + (eqs.length >= 2 ? "entre as equipes escolhidas (nomes, escudos e atletas do torneio)" : "(Equipe Laranja x Equipe Azul)") + " em tempo acelerado: cada quarto dura cerca de 1 minuto, com cestas de 2 e de 3, faltas, lances livres, BÔNUS, tempos, substituições e posse alternada. Aparece aqui, no placar e nos cards da live (Prism/Streamlabs/OBS). Nada entra no torneio." }),
      h("button", { type: "button", onclick: async () => {
        const ea = eqs.find(e => e.id === simEq.a), eb = eqs.find(e => e.id === simEq.b);
        if (ea && eb && ea.id === eb.id) { toast("Escolha duas equipes diferentes."); return; }
        const lista = e => (e.atletas || []).map((a, i) => ({ id: a.id, nome: a.nome, num: a.num ?? null }))
          .sort((x, y) => (x.id === e.capitao ? -1 : y.id === e.capitao ? 1 : 0));
        const reais = ea && eb;
        try { await setDoc(refEstado, { aoVivo: true, titulo: "Teste de transmissão", inicio: Date.now(), videoId: null, videoIdAuto: null, igAtivo: false, col, torneioId: null, jogoId: null, torneioNome: reais && T ? T.nome : null,
          escudoA: reais ? ea.escudo || null : null, escudoB: reais ? eb.escudo || null : null,
          nomeA: reais ? ea.nome : "Equipe Laranja", nomeB: reais ? eb.nome : "Equipe Azul", rotulo: "Simulação", esporte, marca: ctx.marca || null, manual: null, sim: null, simAuto: null,
          simBq: { inicio: Date.now(), seed: Math.floor(Math.random() * 1e9), parado: null, atl: reais ? { a: lista(ea), b: lista(eb) } : null,
            cores: reais ? { a: [ea.cor1 || null, ea.cor2 || null], b: [eb.cor1 || null, eb.cor2 || null] } : null,
            tor: reais && T && T.id ? { col, id: T.id } : null, eids: reais ? { a: ea.id, b: eb.id } : null }, atualizado: Date.now() }, { merge: true });
          rasc = null; painelSujo = true; toast("Simulação no ar: o jogo anda sozinho (1 quarto ≈ 1 minuto)."); }
        catch (e) { console.error(e); toast("Não deu para começar. Verifique se você está logado como editor."); }
      } }, "Simular partida"));
  }
  async function salvarSimBq(simBq) { E.simBq = simBq; atualizar(); try { await setDoc(refEstado, { simBq, atualizado: Date.now() }, { merge: true }); } catch (e) { console.error(e); toast("Não deu para salvar a simulação."); } }
  function controlesSimBq() {
    const sb = E.simBq, parado = sb.parado != null, j = jogo, fim = j && j.simFim;
    return h("div", { class: "t-card av-ctl" },
      h("span", { class: "t-sub", text: "Simulação · " + (fim ? "fim de jogo" : parado ? "pausada" : "rodando (1 s = 10 s de jogo)") }),
      h("div", { class: "t-linha" },
        !fim && h("button", { type: "button", class: parado ? "" : "ghost", onclick: () => salvarSimBq(parado ? { ...sb, inicio: Date.now() - sb.parado * 1000, parado: null } : { ...sb, parado: simBqSegundos(E, Date.now()) }) }, parado ? "▶ Continuar" : "⏸ Pausar"),
        h("button", { type: "button", class: "ghost", onclick: () => salvarSimBq({ ...sb, parado: null, inicio: Date.now() - Math.min(simBqSegundos(E, Date.now()) + 65, 9999) * 1000 }) }, "Pular quarto ⏭"),
        h("button", { type: "button", class: "ghost", onclick: () => salvarSimBq({ ...sb, inicio: Date.now(), seed: Math.floor(Math.random() * 1e9), parado: null }) }, "Recomeçar"),
        h("button", { type: "button", class: "danger", onclick: async () => {
          const p = placarVivo(esporte, jogo);
          const item = { titulo: E.titulo || "Teste de transmissão", videoId: E.videoId || E.videoIdAuto || null, inicio: E.inicio || Date.now(), fim: Date.now(), simulacao: true,
            rotulo: "Simulação", nomeA: E.nomeA || "Equipe Laranja", nomeB: E.nomeB || "Equipe Azul", placar: txtPlacar(p), torneioNome: null, canalId: canalId() || null };
          try {
            await setDoc(doc(db, "ao_vivo", APP, "historico", "v" + item.inicio), item);
            await setDoc(refEstado, { aoVivo: false, simBq: null, videoId: null, videoIdAuto: null, fim: Date.now() }, { merge: true });
            rasc = null; painelSujo = true; toast("Simulação encerrada e guardada nas transmissões passadas.");
          } catch (e) { console.error(e); toast("Não deu para encerrar."); }
        } }, "Encerrar simulação")),
      h("label", { class: "t-lbl" }, "Link da live no YouTube (opcional, para testar com live não listada)",
        h("div", { class: "t-linha av-linkrow" },
          h("input", { id: "av-simlinkbq", value: E.videoId ? "https://youtu.be/" + E.videoId : "", placeholder: "Vazio = live pública atual do canal" }),
          h("button", { type: "button", class: "ghost", onclick: async () => { const v = document.getElementById("av-simlinkbq").value.trim(), vid = lerVideo(v); if (v && !vid) { toast("Não reconheci esse link do YouTube."); return; }
            try { await setDoc(refEstado, { videoId: vid || null }, { merge: true }); srcAtual = "-"; toast(vid ? "Link da live salvo." : "Voltou para a live atual do canal."); } catch (e) { toast("Não deu para salvar."); } } }, "Usar link"))));
  }
  async function salvarSim(sim, extra) {
    E.sim = sim; E.simAuto = extra && "simAuto" in extra ? extra.simAuto : null; atualizar();
    try { await setDoc(refEstado, { sim, simAuto: E.simAuto, atualizado: Date.now() }, { merge: true }); } catch (e) { console.error(e); toast("Não deu para salvar a simulação."); }
  }
  function pontoSim(l) {
    const r = simPonto(esporte, simAtual(), l);
    if (r.msg) toast(r.msg);
    if (r.sim) salvarSim(r.sim); // marcar à mão para o automático
  }
  function desfazerSim() {
    const sim = JSON.parse(JSON.stringify(simAtual()));
    let i = sim.sets.length - 1;
    if (!(sim.sets[i].a || sim.sets[i].b) && i > 0) { sim.sets.pop(); sim.rodizio.sets.pop(); i--; }
    const ev = sim.rodizio.sets[i].ev, l = ev.pop(); if (!l) return;
    sim.sets[i][l] = Math.max(0, sim.sets[i][l] - 1); sim.status = "andamento";
    salvarSim(sim);
  }
  function controlesSim() {
    const sim = simAtual(), auto = !!E.simAuto, fim = C.resultado(esporte, sim).fim;
    const est = R.estado(sim.rodizio, sim.rodizio.sets.length - 1) || { saque: "a" };
    const bt = (l, nome, cor) => h("button", { type: "button", class: "rz-ponto", style: "--c:" + cor[0] + ";--e:" + cor[1], onclick: () => pontoSim(l) }, h("small", { text: est.saque === l ? "sacando" : "recebendo" }), "Ponto " + nome);
    return h("div", { class: "t-card av-ctl" },
      h("span", { class: "t-sub", text: "Simulação · marcar pontos" }),
      fim && h("p", { class: "cap", text: "Fim da simulação. Toque em Recomeçar para jogar de novo." }),
      h("div", { class: "rz-pts" }, (() => { const nA = E.simInfo ? E.nomeA || "A" : "Azul", nB = E.simInfo ? E.nomeB || "B" : "Vermelha", ba = bt("a", nA, ["#1f5fd1", "#123b8a"]), bb = bt("b", nB, ["#d8262d", "#8f1218"]); return est.ladoA === "dir" ? [bb, ba] : [ba, bb]; })()),
      h("div", { class: "t-linha" },
        h("button", { type: "button", class: auto ? "" : "ghost", onclick: () => {
          const atual = simAtual();
          if (auto) salvarSim(atual);
          else salvarSim(atual, { simAuto: { inicio: Date.now(), seed: Math.floor(Math.random() * 1e9), intervalo: 3000, base: atual } });
        } }, auto ? "⏸ Parar automático" : "▶ Pontos automáticos (a cada 3 s)"),
        h("button", { type: "button", class: "ghost", onclick: desfazerSim }, "Desfazer"),
        h("button", { type: "button", class: "ghost", onclick: () => salvarSim(novaSim(E.simInfo && E.simInfo.atl)) }, "Recomeçar"),
        h("button", { type: "button", class: "danger", onclick: async () => {
          const p = placarVivo(esporte, simAtual());
          const item = { titulo: E.titulo || "Teste de transmissão", videoId: E.videoId || E.videoIdAuto || null, inicio: E.inicio || Date.now(), fim: Date.now(), simulacao: true,
            rotulo: "Simulação", nomeA: E.nomeA || "Equipe Azul", nomeB: E.nomeB || "Equipe Vermelha", placar: txtPlacar(p), torneioNome: null, canalId: canalId() || null };
          try {
            await setDoc(doc(db, "ao_vivo", APP, "historico", "v" + item.inicio), item);
            await setDoc(refEstado, { aoVivo: false, sim: null, simAuto: null, simInfo: null, videoId: null, videoIdAuto: null, fim: Date.now() }, { merge: true });
            rasc = null; painelSujo = true; toast("Simulação encerrada e guardada nas transmissões passadas.");
          } catch (e) { console.error(e); toast("Não deu para encerrar."); }
        } }, "Encerrar simulação")),
      h("label", { class: "t-lbl" }, "Link da live no YouTube (opcional, para testar com live não listada)",
        h("div", { class: "t-linha av-linkrow" },
          h("input", { id: "av-simlink", value: E.videoId ? "https://youtu.be/" + E.videoId : "", placeholder: "Vazio = live pública atual do canal" }),
          h("button", { type: "button", class: "ghost", onclick: async () => {
            const txt = document.getElementById("av-simlink").value, vid = lerVideo(txt);
            if (txt.trim() && !vid) { toast("Não reconheci esse link do YouTube."); return; }
            try { await setDoc(refEstado, { videoId: vid || null }, { merge: true }); toast(vid ? "Vídeo da live atualizado." : "Usando a live atual do canal."); }
            catch (e) { console.error(e); toast("Não deu para salvar o link."); }
          } }, "Usar link"))),
      h("p", { class: "cap", text: auto ? "Automático ligado: os pontos continuam saindo na live mesmo com o app fechado ou em segundo plano." : "Ponto de quem saca: não roda. Ponto de quem recebe: roda e passa a sacar. Deixe o Prism aberto com o link do placar para ver tudo mudando na live." }));
  }

  // montar os times na hora do treino/rachão com os confirmados da lista (fotos do elenco nos cards e na quadra/piscina)
  function cartaoTimes() {
    const m = E.manual, jog = { a: [...((m.jog && m.jog.a) || [])], b: [...((m.jog && m.jog.b) || [])] };
    const nomes = { a: m.nomeA || E.nomeA || "Time A", b: m.nomeB || E.nomeB || "Time B" }, BIR = esporte === "biribol";
    const igual = (x, y) => String(x || "").toLowerCase() === String(y || "").toLowerCase();
    const ladoDe = n => jog.a.some(p => igual(p.nome, n)) ? "a" : jog.b.some(p => igual(p.nome, n)) ? "b" : "";
    const pres = ((ctx.presentes && ctx.presentes()) || []).filter(Boolean);
    const todos = [...pres]; jog.a.concat(jog.b).forEach(p => { if (!todos.some(n => igual(n, p.nome))) todos.push(p.nome); });
    todos.sort((x, y) => String(x).localeCompare(String(y), "pt"));
    const gravar = novo => {
      // iniciais: quem já tinha continua com as suas; os novos ganham iniciais sem repetir
      const velhos = {}; jog.a.concat(jog.b).forEach(p => { velhos[p.nome.toLowerCase()] = p; });
      const usadas = [], ini = {};
      ["a", "b"].forEach(l => novo[l].forEach(n => { const v = velhos[n.toLowerCase()]; if (v && v.ini) { ini[n] = v.ini; usadas.push(v.ini); } }));
      Object.assign(ini, iniciaisUnicas(novo.a.concat(novo.b).filter(n => !ini[n]), usadas));
      const out = { a: [], b: [] };
      ["a", "b"].forEach(l => novo[l].forEach(n => { const v = velhos[n.toLowerCase()];
        out[l].push(v ? { ...v, ini: v.num != null ? v.ini || null : ini[n] } : { id: K.pidNome(n), nome: n, num: null, ini: ini[n], f: 0, on: false }); }));
      // basquete: completa os 5 em quadra de cada time
      if (!BIR) ["a", "b"].forEach(l => { let on = out[l].filter(p => p.on).length; out[l].forEach(p => { if (!p.on && on < 5 && !((p.f || 0) >= 5)) { p.on = true; on++; } }); });
      ["a", "b"].forEach(l => out[l].forEach(p => { Object.keys(p).forEach(k => { if (p[k] === undefined) delete p[k]; }); }));
      const fotos = {}; out.a.concat(out.b).forEach(p => { const f = ctx.mini ? ctx.mini(p.nome) : null; if (f) fotos[p.id] = f; });
      salvarManual({ ...m, jog: out }, { fotosMan: fotos });
    };
    const atual = () => ({ a: jog.a.map(p => p.nome), b: jog.b.map(p => p.nome) });
    const mover = (n, l) => { const t = atual(); t.a = t.a.filter(x => !igual(x, n)); t.b = t.b.filter(x => !igual(x, n)); if (l) t[l].push(n); gravar(t); };
    const sortear = () => {
      const lista = [...todos]; for (let i = lista.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [lista[i], lista[k]] = [lista[k], lista[i]]; }
      gravar({ a: lista.filter((x, i) => i % 2 === 0), b: lista.filter((x, i) => i % 2 === 1) }); toast("Times sorteados.");
    };
    const pontosNoJogo = Object.values(m.stats || {}).some(x => x && x.p);
    const chip = (n, l, txt) => h("button", { type: "button", class: "avt-ch avt-" + (l || "x"), "aria-pressed": String(ladoDe(n) === l), "aria-label": n + ": " + (l ? nomes[l] : "sem time"), onclick: () => { if (ladoDe(n) !== l) mover(n, l); } }, txt);
    const iniDe = n => { const p = jog.a.concat(jog.b).find(x => igual(x.nome, n)); return p ? p.num ?? p.ini ?? "" : ""; };
    const faixa = l => h("div", { class: "avt-faixa avt-" + l },
      h("b", { text: nomes[l] + " · " + jog[l].length }),
      h("div", { class: "avt-mini" }, jog[l].length ? jog[l].map(p => h("span", { class: "avt-m", title: p.nome }, avatar(p.nome), h("small", { text: p.num ?? p.ini ?? "" }))) : h("small", { class: "cap", text: "ninguém ainda" })));
    const aberto = abreTimes != null ? abreTimes : !(jog.a.length && jog.b.length);
    return h("details", { class: "t-card avt", open: aberto, ontoggle: e => { abreTimes = e.currentTarget.open; } },
      h("summary", { text: "👥 Montar os times" + (jog.a.length || jog.b.length ? " · " + jog.a.length + " x " + jog.b.length : "") }),
      h("p", { class: "cap", text: "Toque em " + nomes.a + " ou " + nomes.b + " ao lado de cada confirmado da lista. Sem número de " + (BIR ? "touca" : "camisa") + ": na " + (BIR ? "piscina" : "quadra") + " e na live cada um aparece pelas iniciais e pela foto do elenco; os cards usam a mesma foto." }),
      h("div", { class: "avt-faixas" }, faixa("a"), faixa("b")),
      h("div", { class: "t-linha" },
        h("button", { type: "button", class: "ghost", disabled: todos.length < 2, onclick: ev => { if (pontosNoJogo) { const b = ev.currentTarget; if (!b.dataset.armado) { b.dataset.armado = "1"; b.textContent = "Já tem pontos: toque de novo"; setTimeout(() => { delete b.dataset.armado; b.textContent = "🎲 Sortear os times"; }, 4000); return; } } sortear(); } }, "🎲 Sortear os times"),
        (jog.a.length || jog.b.length) ? h("button", { type: "button", class: "ghost", onclick: ev => { const b = ev.currentTarget; if (!b.dataset.armado) { b.dataset.armado = "1"; b.textContent = "Toque de novo para limpar"; setTimeout(() => { delete b.dataset.armado; b.textContent = "Limpar os times"; }, 4000); return; } gravar({ a: [], b: [] }); } }, "Limpar os times") : null),
      todos.length ? h("div", { class: "avt-lista" }, todos.map(n => h("div", { class: "avt-lin" + (ladoDe(n) ? " " + "em-" + ladoDe(n) : "") },
        avatar(n), h("span", { class: "avt-nome" }, h("span", { text: n }), iniDe(n) !== "" && h("small", { text: String(iniDe(n)) }), !pres.some(x => igual(x, n)) && h("small", { class: "avt-fora", text: "fora da lista" })),
        h("div", { class: "avt-chs" }, chip(n, "a", "A"), chip(n, "b", "B"), chip(n, "", "—")))))
        : h("p", { class: "cap", text: "Ninguém confirmado na lista de hoje ainda. Dá para pôr nomes abaixo." }),
      h("form", { class: "avt-add", onsubmit: ev => { ev.preventDefault(); const f = ev.currentTarget, n = (f.nome.value || "").trim().replace(/\s+/g, " "); if (!n) return; if (ladoDe(n)) { toast(n + " já está num time."); return; } mover(n, ev.submitter && ev.submitter.value === "b" ? "b" : "a"); f.reset(); } },
        h("input", { name: "nome", placeholder: "Outro nome (fora da lista)", maxlength: 40, "aria-label": "Nome de quem não está na lista" }),
        h("button", { type: "submit", class: "ghost t-mini", value: "a" }, "+ " + nomes.a), h("button", { type: "submit", class: "ghost t-mini", value: "b" }, "+ " + nomes.b)));
  }

  // placar à mão (treino/rachão): grava o objeto "manual" inteiro (updateDoc troca o campo todo; setDoc com merge
  // juntaria mapas antigos, como as estatísticas do jogo anterior)
  async function salvarManual(novo, extra) {
    E.manual = novo; atualizar(); agendarRegistro(novo);
    try { await updateDoc(refEstado, { manual: novo, ...(extra || {}), atualizado: Date.now() }); } catch (e) { console.error(e); toast("Não deu para salvar o placar."); }
  }
  /* jogos do treino guardados para a aba Desempenho: doc ao_vivo/tj_{app}_{jid} (mesma regra do Ao vivo, sem regra nova)
     { tj: app, esporte, jid, dia, em, rotulo, titulo, nomeA, nomeB, sets|periodos, pts:{a,b}, setsG:{a,b}, venc: "a"|"b"|null, fim,
       jog: {a:[{id,nome,f}], b}, stats: {pid:{p,b,as,c1,c2,c3,pq}} } — gravado 3 s depois do último lance (e na hora, ao trocar de jogo) */
  let pendTj = null;
  function agendarRegistro(m) {
    if (!MANUAL || !m || !m.jid) return;
    if (pendTj && pendTj.jid !== m.jid) { clearTimeout(pendTj.t); registrarJogoTreino(pendTj.m, pendTj.rot); pendTj = null; }
    const jog = m.jog || {}; if (!((jog.a || []).length + (jog.b || []).length)) return;
    if (pendTj) clearTimeout(pendTj.t);
    const snap = JSON.parse(JSON.stringify(m)), rot = E && E.rotulo || ctx.rotuloManual || "Rachão", tit = E && E.titulo || null;
    pendTj = { jid: m.jid, m: snap, rot: [rot, tit], t: setTimeout(() => { const p = pendTj; pendTj = null; if (p) registrarJogoTreino(p.m, p.rot); }, 3000) };
  }
  if (MANUAL && typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && pendTj) { clearTimeout(pendTj.t); const p = pendTj; pendTj = null; registrarJogoTreino(p.m, p.rot); } });
  // relato de ocorrências do rachão/amistoso (E.manual.ocorr), igual ao da súmula do torneio
  function cartaoOcorr() {
    const m = E.manual, jog = m.jog || {};
    const eqs = { a: { nome: m.nomeA || E.nomeA || "Time A", atletas: (jog.a || []).map(p => ({ id: p.id, nome: p.nome, num: p.num ?? p.ini ?? null })) }, b: { nome: m.nomeB || E.nomeB || "Time B", atletas: (jog.b || []).map(p => ({ id: p.id, nome: p.nome, num: p.num ?? p.ini ?? null })) } };
    const pl = () => { const t = { a: 0, b: 0 }; (m.periodos || []).forEach(p => { t.a += p.a || 0; t.b += p.b || 0; }); return t.a + " x " + t.b; };
    return h("div", { class: "t-card" }, OC.painel({ h, lista: () => E.manual.ocorr || [], gravar: l => salvarManual({ ...E.manual, ocorr: l }), eqs, ed: podeEditar(), toast, render: () => atualizar(true),
      contexto: () => { const r = BQ.relogioAgora ? BQ.relogioAgora(E.manual) : null; return { q: E.manual.q || null, rel: r && r.rest != null ? BQ.fmtRel(Math.max(0, Math.round(r.rest))) : null, placar: pl() }; },
      por: ctx.autor ? ctx.autor() || null : null, nomeQ: BQ.nomeQ, titulo: eqs.a.nome + " x " + eqs.b.nome }));
  }
  async function registrarJogoTreino(m, [rotulo, titulo]) {
    try {
      const bir = esporte === "biribol", pts = { a: 0, b: 0 }, setsG = { a: 0, b: 0 };
      let venc = null, fim = !!m.fim, placar = {};
      if (bir) {
        const ss = (m.sets || []).map(x => ({ a: x.a || 0, b: x.b || 0 })).filter((x, i) => i === 0 || x.a || x.b);
        ss.forEach((x, i) => { pts.a += x.a; pts.b += x.b; if (C.setFechado(x.a, x.b, i)) setsG[x.a > x.b ? "a" : "b"]++; });
        const r = C.resultado(esporte, { a: "A", b: "B", sets: ss }); if (r.fim) { fim = true; venc = setsG.a > setsG.b ? "a" : "b"; }
        placar = { sets: ss };
      } else {
        const ps = (m.periodos || []).map(x => ({ n: x.n, a: x.a || 0, b: x.b || 0 })); ps.forEach(x => { pts.a += x.a; pts.b += x.b; });
        if (fim && pts.a !== pts.b) venc = pts.a > pts.b ? "a" : "b"; placar = { periodos: ps };
      }
      const stats = m.stats || {}, temPts = pts.a + pts.b > 0 || (m.ocorr || []).length > 0 || Object.values(stats).some(s => (s.p || 0) + (s.b || 0) + (s.as || 0) + (s.ro || 0) + (s.rd || 0) + (s.rb || 0) > 0);
      if (!temPts) return;
      const jog = {}; ["a", "b"].forEach(l => { jog[l] = ((m.jog || {})[l] || []).map(p => ({ id: p.id, nome: p.nome, ...(p.f ? { f: p.f } : {}) })); });
      const d = new Date(), dia = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      const rec = JSON.parse(JSON.stringify({ tj: ctx.appBase || ctx.app, esporte, jid: m.jid, dia, em: Date.now(), rotulo: rotulo || null, titulo: titulo || null, nomeA: m.nomeA || "Time A", nomeB: m.nomeB || "Time B",
        ...placar, pts, setsG, venc, fim, jog, stats, ocorr: m.ocorr || [] }));
      await setDoc(doc(db, "ao_vivo", "tj_" + (ctx.appBase || ctx.app) + "_" + m.jid), rec);
    } catch (e) { console.error("registro do treino", e); }
  }
  // pontos por atleta no treino (cards da live): stats[pid] = { p, pq:{"S1"|"1Q": n}, c1/c2/c3 no basquete }; hist = pilha para desfazer
  function somarAtleta(m, pid, l, n, q, desfazer, tipo) {
    const stats = JSON.parse(JSON.stringify(m.stats || {})), st = stats[pid] || (stats[pid] = { p: 0 }), hist = [...(m.hist || [])];
    const k = desfazer ? -1 : 1;
    // bloqueio/toco (b) e assistência (as): só a estatística do atleta, o placar não muda
    if (tipo) { st[tipo] = Math.max(0, (st[tipo] || 0) + k); if (!desfazer) { hist.push({ pid, l, t: tipo, q }); while (hist.length > 80) hist.shift(); } return { stats, hist }; }
    st.p = Math.max(0, (st.p || 0) + k * n); st.pq = { ...(st.pq || {}) }; st.pq[q] = Math.max(0, (st.pq[q] || 0) + k * n);
    if (esporte !== "biribol") st["c" + n] = Math.max(0, (st["c" + n] || 0) + k);
    if (!desfazer) { hist.push({ pid, l, n, q }); while (hist.length > 80) hist.shift(); }
    return { stats, hist };
  }
  // +bloqueio/+assistência do atleta e o desfazer deles (sem mexer no placar)
  const extraAtl = (m, pid, l, tipo, q) => { if (m.fim) { toast("Jogo encerrado. Toque em Novo jogo."); return; } salvarManual({ ...m, ...somarAtleta(m, pid, l, 0, q, false, tipo) }); };
  const tirarExtra = (m, k) => { const hh = m.hist[k], r = somarAtleta(m, hh.pid, hh.l, 0, hh.q, true, hh.t); const hs = [...r.hist]; hs.splice(k, 1); salvarManual({ ...m, stats: r.stats, hist: hs }); };
  const rotStat = esporte === "biribol" ? { b: "Bloq", as: "Ast" } : { b: "Toco", as: "Ast", ro: "RO", rd: "RD", rb: "Rou" };
  const titStat = { b: esporte === "biribol" ? "Bloqueio" : "Toco", as: "Assistência", ro: "Rebote ofensivo", rd: "Rebote defensivo", rb: "Roubada de bola" };
  const botoesExtra = (m, l, p, q) => (esporte === "biribol" ? ["b", "as"] : ["b", "as", "ro", "rd", "rb"]).map(t => h("button", { type: "button", class: "ghost t-mini avp-x", title: titStat[t] + " de " + p.nome, onclick: () => extraAtl(m, p.id, l, t, q) }, "+" + rotStat[t]));
  const linhaStat = (m, id) => { const st = (m.stats || {})[id] || {}; return (st.p || 0) + " pts" + (st.b ? " · " + st.b + " " + rotStat.b.toLowerCase() : "") + (st.as ? " · " + st.as + " ast" : "") + ((st.ro || 0) + (st.rd || 0) ? " · " + ((st.ro || 0) + (st.rd || 0)) + " reb" : "") + (st.rb ? " · " + st.rb + " rou" : ""); };
  const ultimoDe = (m, pid) => { const hs = m.hist || []; for (let i = hs.length - 1; i >= 0; i--) if (hs[i].pid === pid) return i; return -1; };
  const avatar = n => ctx.avatar ? ctx.avatar(n) : h("span", { class: "el-av el-ini", "aria-hidden": "true", text: (iniciaisUnicas([n])[n] || "?") });
  const fotoMan = id => (E && E.fotosMan && E.fotosMan[id]) || null;
  // lista de atletas com os botões de ponto (treino com times montados)
  function blocoPontosJog(m, nomes, botoes, ptsDe) {
    const jog = m.jog || {}, temJog = (jog.a || []).length + (jog.b || []).length;
    if (!temJog) return null;
    const lin = (l, p) => h("div", { class: "avp-lin" + (esporte !== "biribol" && !p.on ? " banco" : "") },
      avatar(p.nome), h("span", { class: "avp-ini", text: p.num ?? p.ini ?? "" }), h("span", { class: "avp-nome", text: p.nome }), h("b", { class: "avp-pts", text: linhaStat(m, p.id) }),
      h("div", { class: "avp-bts" }, botoes(l, p)));
    return h("details", { class: "t-card avp", open: abrePts, ontoggle: e => { abrePts = e.currentTarget.open; } },
      h("summary", { text: "Pontos, " + (esporte === "biribol" ? "bloqueios e assistências" : "tocos, assistências, rebotes e roubadas") + " por atleta (cards da live e Desempenho)" }),
      h("p", { class: "cap", text: "O ponto do atleta já soma no placar do time; " + (esporte === "biribol" ? "bloqueio e assistência contam" : "toco, assistência, rebote (RO = ofensivo, RD = defensivo) e roubada (Rou) contam") + " só para o atleta. \"−\" desfaz o último lance dele. Os números ficam guardados na aba Desempenho." }),
      ["a", "b"].map(l => h("div", { class: "avp-eq", style: "--c:" + (l === "a" ? "#1f5fd1" : "#d8262d") }, h("b", { class: "avp-tit", text: nomes[l] }),
        ...[...(jog[l] || [])].sort((x, y) => (esporte !== "biribol" ? (y.on ? 1 : 0) - (x.on ? 1 : 0) : 0) || String(x.nome).localeCompare(String(y.nome), "pt")).map(p => lin(l, p)))));
  }

  // botões do placar manual (biribol: sets de 21/21/15 com 2 de vantagem, como na súmula)
  function controlesPlacar() {
    if (esporte !== "biribol") return controlesBasquete();
    const m = E.manual;
    const sets = () => (m.sets || []).map(x => ({ a: x.a || 0, b: x.b || 0 }));
    // ponto do time (d = +1/−1); pid = atleta que marcou (treino com times montados)
    const mais = (lado, n, pid, desfazer) => {
      let ss = sets(); if (!ss.length) ss = [{ a: 0, b: 0 }];
      const r = C.resultado(esporte, { a: "A", b: "B", sets: ss });
      let i = ss.findIndex((x, k) => !C.setFechado(x.a, x.b, k));
      if (n > 0) {
        if (r.fim) { toast("Jogo encerrado. Toque em Novo jogo para começar outro."); return; }
        if (i < 0) { ss.push({ a: 0, b: 0 }); i = ss.length - 1; }
      } else {
        if (i < 0 || (!ss[i].a && !ss[i].b && i > 0)) { if (i > 0 && !ss[i].a && !ss[i].b) ss.splice(i, 1); i = ss.length - 1; }
        if (!ss[i][lado]) return;
      }
      ss[i] = { ...ss[i], [lado]: ss[i][lado] + n };
      const novo = { ...m, sets: ss };
      // rodízio do treino (mesma regra da súmula: ponto de quem recebe roda e passa o saque)
      if (m.rz) { const rz = JSON.parse(JSON.stringify(m.rz)); R.registrarPonto({ rodizio: rz }, i, lado, n > 0 ? 1 : -1); novo.rz = rz; }
      if (pid) Object.assign(novo, somarAtleta(m, pid, lado, 1, desfazer ? desfazer.q : "S" + (i + 1), !!desfazer));
      if (desfazer) { const hs = [...(novo.hist || m.hist || [])]; hs.splice(desfazer.k, 1); novo.hist = hs; }
      // set fechado e jogo continua: já abre o próximo set (formação do rodízio do set seguinte)
      if (n > 0 && C.setFechado(ss[i].a, ss[i].b, i) && !C.resultado(esporte, { a: "A", b: "B", sets: ss }).fim) { ss.push({ a: 0, b: 0 }); toast("Fim do " + (i < 2 ? (i + 1) + "º set" : "tiebreak") + ". Trocam de lado."); }
      salvarManual(novo);
    };
    const tirarAtl = (l, pid) => { const k = ultimoDe(m, pid); if (k < 0) { toast("Esse atleta não tem lance para desfazer."); return; } const hh = m.hist[k]; if (hh.t) { tirarExtra(m, k); return; } mais(hh.l, -1, pid, { k, q: hh.q }); };
    const setAtual = () => { const ss = (m.sets || []).map(x => ({ a: x.a || 0, b: x.b || 0 })); const i = ss.findIndex((x, k) => !C.setFechado(x.a, x.b, k)); return "S" + ((i < 0 ? Math.max(0, ss.length - 1) : i) + 1); };
    const nA = m.nomeA || E.nomeA || "Time A", nB = m.nomeB || E.nomeB || "Time B", nomes = { a: nA, b: nB };
    const jog = m.jog || {}, temTimes = (jog.a || []).length >= 4 && (jog.b || []).length >= 4;
    const ptsDe = id => ((m.stats || {})[id] || {}).p || 0;
    const ctl = h("div", { class: "t-card av-ctl" },
      h("span", { class: "t-sub", text: "Marcar pontos" }),
      h("div", { class: "av-ctl-g" },
        h("button", { type: "button", class: "av-mais", onclick: () => mais("a", 1) }, "+1 " + nA),
        h("button", { type: "button", class: "av-mais", onclick: () => mais("b", 1) }, "+1 " + nB),
        h("button", { type: "button", class: "ghost", onclick: () => mais("a", -1) }, "−1 " + nA),
        h("button", { type: "button", class: "ghost", onclick: () => mais("b", -1) }, "−1 " + nB)),
      h("button", { type: "button", class: "ghost", onclick: ev => { const b = ev.currentTarget; if (!b.dataset.armado) { b.dataset.armado = "1"; b.textContent = "Toque de novo para zerar"; setTimeout(() => { delete b.dataset.armado; b.textContent = "Novo jogo (zerar placar)"; }, 4000); return; }
        salvarManual({ ...m, sets: [{ a: 0, b: 0 }], stats: {}, hist: [], rz: null, fim: false, jid: novoJid() }); } }, "Novo jogo (zerar placar)"));
    const pj = blocoPontosJog(m, nomes, (l, p) => [h("button", { type: "button", class: "av-mais t-mini", onclick: () => mais(l, 1, p.id) }, "+1"), ...botoesExtra(m, l, p, setAtual()),
      h("button", { type: "button", class: "ghost t-mini", "aria-label": "Desfazer o último lance de " + p.nome, onclick: () => tirarAtl(l, p.id) }, "−")], ptsDe);
    // rodízio na piscina (opcional): o mesmo painel da súmula, com as iniciais no lugar do número da touca
    let rzBox = null;
    if (temTimes) {
      const jm = { id: "treino" + (m.jid || ""), sets: m.sets && m.sets.length ? m.sets : [{ a: 0, b: 0 }], rodizio: m.rz ? JSON.parse(JSON.stringify(m.rz)) : null, sancoes: [] };
      const at = l => (jog[l] || []).map(p => ({ id: p.id, nome: p.nome, num: p.ini || null }));
      rzBox = h("details", { class: "t-card avrz", open: abreRz || !!m.rz, ontoggle: e => { abreRz = e.currentTarget.open; } },
        h("summary", { text: "Rodízio na piscina (opcional) — aparece no app e na live" }),
        R.painel({ h, j: jm, nomeA: nA, nomeB: nB, atletas: { a: at("a"), b: at("b") }, ed: true, fim: !!m.fim, iniciais: true, foto: fotoMan, toast,
          salvar: () => salvarManual({ ...E.manual, rz: jm.rodizio }), ponto: (l, d) => mais(l, d), render: () => { painelSujo = true; atualizar(); } }));
    }
    return h("div", null, ctl, pj, rzBox);
  }

  // basquete à mão (rachão/amistoso): +1/+2/+3, quartos de 10 min (prorrogação de 5), relógio que anda sozinho na live
  function controlesBasquete() {
    const m = E.manual, ps = (m.periodos || Q4()).map(x => ({ ...x })), q = m.q || "1Q", nA = m.nomeA || "Time A", nB = m.nomeB || "Time B";
    // tempo dos quartos do jogo à mão (minutos; padrão 10 e prorrogação 5), guardado no próprio placar
    const mQ = Number(m.minQ) > 0 ? Number(m.minQ) : 10, mP = Number(m.minP) > 0 ? Number(m.minP) : 5;
    const dur = n => Math.round((/^P/.test(n) ? mP : mQ) * 60);
    const ra = BQ.relogioAgora({ rel: m.rel || { rest: dur(q), rod: false, em: Date.now() } }) || { rest: dur(q), rod: false };
    const salvar = (novo, extra) => salvarManual({ ...m, ...novo }, extra);
    const relAgora = (rod, rest) => ({ rest: rest != null ? rest : ra.rest, rod, em: Date.now(), p: 24 });
    const pts = (l, n, pid, desf) => { if (m.fim) { toast("Jogo encerrado. Toque em Novo jogo."); return; } const qq = desf ? desf.q : q, i = ps.findIndex(x => x.n === qq); if (i < 0) return; if (n < 0 && !(ps[i][l] >= -n)) return; ps[i] = { ...ps[i], [l]: (ps[i][l] || 0) + n };
      const novo = { periodos: ps }; if (pid) Object.assign(novo, somarAtleta(m, pid, l, Math.abs(n), qq, !!desf)); if (desf) { const hs = [...novo.hist]; hs.splice(desf.k, 1); novo.hist = hs; } salvar(novo); };
    const tirarAtl = (l, pid) => { const k = ultimoDe(m, pid); if (k < 0) { toast("Esse jogador não tem lance para desfazer."); return; } const hh = m.hist[k]; if (hh.t) { tirarExtra(m, k); return; } pts(hh.l, -hh.n, pid, { k, q: hh.q }); };
    const ta = ps.reduce((t, x) => t + (x.a || 0), 0), tb = ps.reduce((t, x) => t + (x.b || 0), 0), iq = ps.findIndex(x => x.n === q), ultimo = iq === ps.length - 1;
    const proximo = () => {
      if (!ultimo) { const n = ps[iq + 1].n; salvar({ q: n, rel: relAgora(false, dur(n)) }); toast(BQ.nomeQ(n) + " — relógio em " + BQ.fmtRel(dur(n)) + "."); return; }
      if (ta === tb) { const n = "P" + (ps.filter(x => /^P/.test(x.n)).length + 1); ps.push({ n, a: 0, b: 0 }); salvar({ periodos: ps, q: n, rel: relAgora(false, dur(n)) }); toast("Empate: " + BQ.nomeQ(n) + " de " + String(mP).replace(".", ",") + " minutos."); return; }
      toast("Fim do tempo normal: toque em Encerrar jogo.");
    };
    const lado = (l, nome) => h("div", { class: "avb-lado" }, h("b", { text: nome }),
      h("div", { class: "avb-bts" }, [1, 2, 3].map(n => h("button", { type: "button", class: "av-mais", onclick: () => pts(l, n) }, "+" + n))),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => pts(l, -1) }, "−1 (corrigir)"));
    // jogadores (opcional): nome, número, em quadra, faltas — aparece a quadra no app e na live
    const jog = { a: [...((m.jog && m.jog.a) || [])], b: [...((m.jog && m.jog.b) || [])] }, feq = JSON.parse(JSON.stringify(m.feq || {})), qf = BQ.qFaltas(q);
    const nomes = { a: nA, b: nB };
    const falta = (l, id, d) => { const i = jog[l].findIndex(p => p.id === id); if (i < 0) return; const f = Math.max(0, (jog[l][i].f || 0) + d); if (f === (jog[l][i].f || 0)) return;
      jog[l][i] = { ...jog[l][i], f }; const x = feq[qf] || (feq[qf] = { a: 0, b: 0 }); x[l] = Math.max(0, (x[l] || 0) + d); salvar({ jog, feq });
      if (d > 0) { const fe = x[l]; toast("Falta de " + (jog[l][i].num != null ? "nº " + jog[l][i].num : jog[l][i].ini || jog[l][i].nome) + " (" + f + "ª)." + (f >= 5 ? " 5 faltas: tem que sair." : "") + (fe >= 5 ? " " + nomes[l] + " na PENALIDADE (" + fe + " faltas no quarto)." : "")); } };
    const emQuadra = (l, id) => { const i = jog[l].findIndex(p => p.id === id); if (i < 0) return; const on = !jog[l][i].on;
      if (on && jog[l].filter(p => p.on).length >= 5) { toast("Já há 5 em quadra: tire um antes."); return; } jog[l][i] = { ...jog[l][i], on }; salvar({ jog }); };
    const novoJog = (l, nome, num) => { nome = (nome || "").trim(); if (!nome) return; const usados = new Set(jog[l].map(p => p.num)); let n = num === "" || num == null ? null : Number(num); if (n != null && (Number.isNaN(n) || usados.has(n))) { n = 4; while (usados.has(n)) n++; }
      if (jog.a.concat(jog.b).some(p => p.nome.toLowerCase() === nome.toLowerCase())) { toast(nome + " já está num dos times."); return; }
      // sem número (treino): id = mesmo dos cards (foto do elenco) e iniciais no lugar do número
      const ini = n == null ? iniciaisUnicas([nome], jog.a.concat(jog.b).map(p => p.ini).filter(Boolean))[nome] : null;
      jog[l].push({ id: n == null ? K.pidNome(nome) : l + Date.now().toString(36) + Math.floor(Math.random() * 99), nome, num: n, ...(ini ? { ini } : {}), f: 0, on: jog[l].filter(p => p.on).length < 5 });
      salvar({ jog }, n == null && ctx.mini && ctx.mini(nome) ? { fotosMan: { ...(E.fotosMan || {}), [K.pidNome(nome)]: ctx.mini(nome) } } : null); };
    const est = BQ.estadoManual({ jog, feq, q });
    const sugest = (ctx.presentes && ctx.presentes()) || [];
    const ladoJog = l => h("div", { class: "avj-lado", style: "--c:" + BQ.CORES[l].c },
      h("b", { text: nomes[l] + " · " + jog[l].filter(p => p.on).length + "/5 em quadra · faltas no quarto: " + ((feq[qf] && feq[qf][l]) || 0) }),
      ...jog[l].sort((x, y) => (x.num ?? 999) - (y.num ?? 999) || String(x.nome).localeCompare(String(y.nome), "pt")).map(p => h("div", { class: "avj-linha" + (p.on ? " on" : "") },
        h("button", { type: "button", class: "avj-num", title: p.on ? "Em quadra (toque para mandar ao banco)" : "No banco (toque para pôr em quadra)", onclick: () => emQuadra(l, p.id) }, String(p.num ?? p.ini ?? "–")),
        h("span", { class: "avj-nome", text: p.nome + (p.on ? "" : " · banco") }),
        h("span", { class: "bq-dots mini" }, [0, 1, 2, 3, 4].map(i => h("i", { class: i < (p.f || 0) ? ((p.f || 0) >= 4 ? "on pen" : "on") : "" }))),
        h("button", { type: "button", class: "ghost t-mini", onclick: () => falta(l, p.id, 1) }, "+ falta"),
        h("button", { type: "button", class: "ghost t-mini", onclick: () => falta(l, p.id, -1), "aria-label": "Tirar falta" }, "−"),
        h("button", { type: "button", class: "ghost t-mini", "aria-label": "Remover jogador", onclick: () => { jog[l] = jog[l].filter(x => x.id !== p.id); salvar({ jog }); } }, "×"))),
      h("form", { class: "avj-add", onsubmit: ev => { ev.preventDefault(); const f = ev.currentTarget; novoJog(l, f.nome.value, f.num.value); } },
        h("input", { name: "num", type: "number", min: 0, max: 99, placeholder: "Nº", "aria-label": "Número" }), h("input", { name: "nome", placeholder: "Nome do jogador", maxlength: 40 }), h("button", { type: "submit", class: "ghost t-mini" }, "+ Jogador")),
      sugest.length ? h("div", { class: "avj-sug" }, h("small", { text: "Confirmados na lista: " }), ...sugest.filter(n => !jog.a.concat(jog.b).some(p => p.nome === n)).slice(0, 24).map(n => h("button", { type: "button", class: "ghost t-mini", onclick: () => novoJog(l, n) }, "+ " + n))) : null);
    const blocoJog = h("details", { class: "t-card avj", open: !!(m.jog && (m.jog.a || []).length + (m.jog.b || []).length) },
      h("summary", { text: "Jogadores e faltas (opcional) — mostra a quadra no app e na live" }),
      est && h("div", { class: "rz-box bq-box" }, BQ.quadra({ est, num: id => BQ.numManual({ jog }, id), foto: fotoMan, nomes, clicar: (l, id) => falta(l, id, 1) })),
      est && h("p", { class: "cap", text: "Toque num jogador da quadra para marcar falta. Toque no número para mandar ao banco ou pôr em quadra." }),
      ladoJog("a"), ladoJog("b"));
    return h("div", null, h("div", { class: "t-card av-ctl" },
      h("span", { class: "t-sub", text: "Marcar pontos · " + BQ.nomeQ(q) + (m.fim ? " · ENCERRADO" : "") }),
      h("div", { class: "avb" }, lado("a", nA), lado("b", nB)),
      h("div", { class: "bq-rel" }, h("div", { class: "bq-relj" }, h("small", { text: BQ.nomeQ(q) }), h("b", { class: "av-rel", "data-r": "j", text: BQ.fmtRel(ra.rest) })),
        h("div", { class: "bq-relb" },
          h("button", { type: "button", onclick: () => salvar({ rel: relAgora(!ra.rod) }) }, ra.rod ? "⏸ Parar" : "▶ Iniciar"),
          h("button", { type: "button", class: "ghost t-mini", onclick: () => salvar({ rel: relAgora(false, dur(q)) }) }, "Zerar " + BQ.fmtRel(dur(q))))),
      h("div", { class: "t-linha avb-tempos" },
        h("label", { class: "t-lbl" }, "Min. por quarto", h("input", { type: "number", min: 1, max: 30, step: 0.5, inputmode: "decimal", value: mQ, onchange: e => { const v = Number(e.target.value); if (!(v >= 1 && v <= 30)) { toast("Entre 1 e 30 minutos."); e.target.value = mQ; return; } salvar({ minQ: v, ...(!ra.rod && !/^P/.test(q) ? { rel: relAgora(false, Math.round(v * 60)) } : {}) }); toast("Quartos de " + String(v).replace(".", ",") + " minutos."); } })),
        h("label", { class: "t-lbl" }, "Min. da prorrogação", h("input", { type: "number", min: 1, max: 15, step: 0.5, inputmode: "decimal", value: mP, onchange: e => { const v = Number(e.target.value); if (!(v >= 1 && v <= 15)) { toast("Entre 1 e 15 minutos."); e.target.value = mP; return; } salvar({ minP: v, ...(!ra.rod && /^P/.test(q) ? { rel: relAgora(false, Math.round(v * 60)) } : {}) }); } }))),
      h("div", { class: "t-linha" },
        h("button", { type: "button", class: "ghost", disabled: iq <= 0, onclick: () => salvar({ q: ps[iq - 1].n }) }, "◀ Quarto anterior"),
        h("button", { type: "button", class: "ghost", onclick: proximo }, ultimo ? (ta === tb ? "Prorrogação ▶" : "Fim do jogo?") : "Próximo quarto ▶")),
      h("div", { class: "t-linha" },
        !m.fim && h("button", { type: "button", class: "ghost", onclick: () => salvar({ fim: true, rel: relAgora(false) }) }, "Encerrar jogo"),
        m.fim && h("button", { type: "button", class: "ghost", onclick: () => salvar({ fim: false }) }, "Reabrir jogo"),
        h("button", { type: "button", class: "ghost", onclick: ev => { const b = ev.currentTarget; if (!b.dataset.armado) { b.dataset.armado = "1"; b.textContent = "Toque de novo para zerar"; setTimeout(() => { delete b.dataset.armado; b.textContent = "Novo jogo (zerar placar)"; }, 4000); return; } salvar({ periodos: Q4(), q: "1Q", rel: relAgora(false, dur("1Q")), fim: false, feq: {}, stats: {}, hist: [], jid: novoJid(), jog: { a: jog.a.map(p => ({ ...p, f: 0 })), b: jog.b.map(p => ({ ...p, f: 0 })) } }); } }, "Novo jogo (zerar placar)"))),
      blocoPontosJog(m, nomes, (l, p) => [1, 2, 3].map(n => h("button", { type: "button", class: "av-mais t-mini", onclick: () => pts(l, n, p.id) }, "+" + n))
        .concat(botoesExtra(m, l, p, q), h("button", { type: "button", class: "ghost t-mini", "aria-label": "Desfazer o último lance de " + p.nome, onclick: () => tirarAtl(l, p.id) }, "−")), id => ((m.stats || {})[id] || {}).p || 0),
      blocoJog);
  }

  function cartaoCanal() {
    const w = h("div", { class: "t-card t-form" }, h("h3", { text: "Canal do YouTube" }));
    if (!editCanal) {
      w.append(h("p", { class: "cap", text: canalId() || canalHandle() ? (canalHandle() ? "@" + canalHandle() : "") + (canalId() ? " · ID " + canalId() : " · falta o ID do canal (precisa dele para o vídeo abrir dentro do app)") : "Nenhum canal cadastrado." }),
        h("div", { class: "t-linha" }, h("button", { type: "button", class: "ghost", onclick: () => { editCanal = true; painelSujo = true; atualizar(); } }, canalId() ? "Trocar canal" : "Cadastrar canal")));
      return w;
    }
    const iId = h("input", { id: "av-cid", value: canalId(), placeholder: "UC… ou link youtube.com/channel/UC…" });
    const iH = h("input", { id: "av-ch", value: canalHandle() ? "@" + canalHandle() : "", placeholder: "@nomedocanal" });
    w.append(h("label", { class: "t-lbl" }, "ID do canal", iId), h("label", { class: "t-lbl" }, "Nome de usuário (@)", iH),
      h("p", { class: "cap", text: "O ID está no YouTube em Configurações › Configurações avançadas (começa com UC). Também vale colar o link do canal." }),
      h("div", { class: "t-linha" },
        h("button", { type: "button", onclick: async () => {
          const a = lerCanal(iId.value), b = lerCanal(iH.value), id = a.id || b.id, handle = b.handle || a.handle;
          if (iId.value.trim() && !id) { toast("O ID do canal começa com UC e tem 24 caracteres."); return; }
          try { await setDoc(refEstado, { canalId: id || "", canalHandle: handle || "" }, { merge: true }); editCanal = false; painelSujo = true; srcAtual = "-"; toast("Canal salvo."); }
          catch (e) { console.error(e); toast("Não deu para salvar."); }
        } }, "Salvar canal"),
        h("button", { type: "button", class: "ghost", onclick: () => { editCanal = false; painelSujo = true; atualizar(); } }, "Cancelar")));
    return w;
  }

  // transparência da quadra (basquete) / piscina do rodízio (biribol) na live: ao_vivo/{app}.transpRz = % 0–90;
  // vale para todos os links já colados no PRISM/OBS (tem prioridade sobre o &quadraop do link)
  function sliderTranspRz() {
    const nome = esporte === "biribol" ? "piscina do rodízio" : "quadra";
    const atual = E && E.transpRz != null ? E.transpRz : null, val = atual != null ? atual : (esporte === "biribol" && !MANUAL ? 0 : 70); // treino do biribol: piscina 70% transparente
    const r = h("b", { text: val + "%" });
    return h("label", { class: "t-lbl av-transp" }, h("span", null, "Transparência do fundo da " + nome + " na live: ", r,
        atual == null ? h("small", { text: esporte === "biribol" && !MANUAL ? " (padrão: o do link)" : " (padrão: o do link, 70%)" }) : null),
      h("input", { type: "range", min: 0, max: 90, step: 10, value: val,
        oninput: e => { r.textContent = e.target.value + "%"; },
        onchange: e => { const v = Number(e.target.value); setDoc(refEstado, { transpRz: v, atualizado: Date.now() }, { merge: true })
          .then(() => toast("Transparência da " + nome + " aplicada na live (" + v + "%)."), err => { console.error(err); toast("Não deu para salvar."); }); } }),
      h("small", { class: "cap", text: "Só o fundo (" + (esporte === "biribol" ? "deck e água" : "piso e linhas") + ") fica transparente; jogadores, números e nomes continuam inteiros. Muda na hora em todos os links abertos no PRISM/OBS." }));
  }
  function cartaoOverlay() {
    const url = urlPlacar();
    const campo = h("input", { readonly: true, value: url, onfocus: e => e.target.select() });
    return h("details", { class: "t-card av-ov" },
      h("summary", { text: "Placar na transmissão (OBS, Streamlabs, Prism)" }),
      h("p", { class: "cap", text: "Página de placar com fundo transparente que acompanha a súmula em tempo real. Adicione como fonte de navegador (Browser Source / Web) na live:" }),
      campo,
      h("div", { class: "t-linha" },
        h("button", { type: "button", onclick: () => { navigator.clipboard && navigator.clipboard.writeText(url).then(() => toast("Link copiado."), () => { campo.select(); toast("Copie o link selecionado."); }); } }, "Copiar link"),
        h("a", { class: "av-btn ghost", href: url, target: "_blank", rel: "noopener" }, "Abrir o placar"),
        esporte !== "biribol" && h("button", { type: "button", class: "ghost", onclick: () => { const u = url + "&quadra=1"; navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast("Link do placar + quadra copiado."), () => toast(u)); } }, "Copiar link placar + quadra"),
        esporte !== "biribol" && h("button", { type: "button", class: "ghost", onclick: () => { const u = url + "&quadra=1&quadrapos=dir&quadraop=20"; navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast("Link do placar + quadra à direita (80% transparente) copiado."), () => toast(u)); } }, "Copiar link placar + quadra à direita"),
        esporte !== "biribol" && h("button", { type: "button", class: "ghost", onclick: () => { const u = url + "&so=quadra"; navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast("Link da quadra copiado."), () => toast(u)); } }, "Copiar link só da quadra"),
        esporte === "biribol" && h("button", { type: "button", class: "ghost", onclick: () => { const op = MANUAL ? 30 : 20, u = url + "&rodizio=1&quadrapos=dir&quadraop=" + op; navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast("Link do placar + rodízio à direita (" + (100 - op) + "% transparente) copiado."), () => toast(u)); } }, "Copiar link placar + rodízio à direita"),
        esporte === "biribol" && h("button", { type: "button", class: "ghost", onclick: () => { const u = url + "&so=rodizio"; navigator.clipboard && navigator.clipboard.writeText(u).then(() => toast("Link do rodízio copiado."), () => toast(u)); } }, "Copiar link do rodízio")),
      podeEditar() && sliderTranspRz(),
      h("ul", { class: "cap av-dicas" },
        h("li", { text: "OBS / Streamlabs Desktop: Fontes › + › Navegador (Browser). Cole o link, largura 1280 e altura 200, e posicione no topo do vídeo." }),
        h("li", { text: "Prism Live (celular): Widget › Web (ou Navegador) e cole o link." }),
        h("li", { text: "Para placar embaixo, use o link com &pos=baixo; para só os números, &compacto=1." }),
        esporte !== "biribol" && h("li", null, "Quadra na live (jogadores em quadra com as faltas, faltas de equipe e posse): placar + quadra juntos com ", h("code", { text: "&quadra=1" }), "; só a quadra, num widget separado, com ", h("code", { text: "&so=quadra" }), " (tamanho com &largura=600). No torneio vem da mesa da súmula; no rachão/amistoso, dos jogadores cadastrados no placar à mão."),
        esporte === "biribol" && h("li", null, "Rodízio na live: placar + piscina juntos com ", h("code", { text: "&rodizio=1" }), "; só a piscina, num widget separado, com ", h("code", { text: "&so=rodizio" }), " (tamanho com &largura=600). Aparece quando o mesário cadastrou a formação na súmula do jogo em destaque."),
        h("li", { text: "O placar mostra o jogo em destaque escolhido em \"Transmissão no ar\". Troque o jogo aqui e ele muda na live." }),
        h("li", { text: "Sem transmissão começada aqui no app, ou sem jogo escolhido, aparece só a faixa com a logo e o título. Os números entram quando você toca em Começar transmissão com um jogo escolhido." })));
  }

  /* ---------- cards de jogadores (estilo NBA) na live ----------
     Jogadores, números, equipes, escudos e estatísticas vêm do que já existe (torneio + súmula/mesa, simulação ou
     placar à mão do rachão). Foto, enquadramento e posição de cada atleta ficam em ao_vivo/foto_{pid}.
     Mostrar/Ocultar grava ao_vivo/{app}.card, que o placar.html?app=X&so=card desenha por cima do vídeo. */
  function pedirFoto(pid) {
    if (!pid || unsubFoto[pid]) return;
    unsubFoto[pid] = onSnapshot(doc(db, "ao_vivo", K.fotoDoc(pid)), s => { if (salvarFotoT[pid]) return; fotos[pid] = s.exists() ? s.data() : null; painelSujo = true; atualizar(); }, () => { fotos[pid] = null; });
  }
  // cores do time: cadastradas na aba Equipes (cor1/cor2); senão as cores do escudo; senão as do app
  function coresAuto(src) {
    if (coresEsc[src] !== undefined) return coresEsc[src];
    coresEsc[src] = null; K.coresDaImagem(src).then(c => { coresEsc[src] = c; painelSujo = true; atualizar(); }, () => {});
    return null;
  }
  const marcaCor = l => { const m = ctx.marca || {}; return l === "b" ? ["#1f4fd1", "#f5b301"] : [m.cor || "#d7262c", m.destaque || "#f5b301"]; };
  function jogoCards() {
    if (E && E.simBq) return simBqNoTempo(E, Date.now());
    if (!MANUAL && E && E.sim) return simAtual();
    if (MANUAL) return E && E.manual ? jogoManual(E.manual) : null;
    return jogo;
  }
  function jogadoresCard() {
    const out = [], add = x => { if (x && x.pid && !out.some(y => y.pid === x.pid)) out.push(x); };
    if (E && (E.simBq || (!MANUAL && E.sim))) {
      const J = jogoCards(), cs = (E.simBq ? E.simBq.cores : E.simInfo && E.simInfo.cores) || {}, esc = l => (l === "a" ? E.escudoA : E.escudoB) || null;
      const cor = l => cs[l] && cs[l][0] ? [cs[l][0], cs[l][1] || cs[l][0]] : esc(l) && coresAuto(esc(l)) || (l === "a" ? ["#ec6a2c", "#1d1d1f"] : ["#2a6fdb", "#0d1b3a"]);
      Object.entries((J && J.simAtl) || {}).forEach(([id, a]) => { const l = a.lado || (id.startsWith("sbq-a") ? "a" : "b");
        add({ pid: id, lado: l, nome: a.nome, num: a.num, eq: l === "a" ? E.nomeA || "Equipe A" : E.nomeB || "Equipe B", escudo: esc(l), c: cor(l) }); });
      return out;
    }
    if (MANUAL) {
      const m = (E && E.manual) || {};
      ["a", "b"].forEach(l => ((m.jog && m.jog[l]) || []).forEach(p => add({ pid: p.id, lado: l, nome: p.nome, num: p.num, eq: l === "a" ? m.nomeA || "Time A" : m.nomeB || "Time B", escudo: null, c: marcaCor(l) })));
      (ctx.presentes ? ctx.presentes() || [] : []).forEach(n => { if (!out.some(y => (y.nome || "").toLowerCase() === String(n).toLowerCase())) add({ pid: K.pidNome(n), lado: "a", nome: n, num: null, eq: (ctx.marca && ctx.marca.titulo) || "", escudo: null, c: marcaCor("a") }); });
      return out;
    }
    const T = ctx.torneio ? ctx.torneio() : null; if (!T) return out;
    // jogo em destaque deste torneio = as duas equipes dele; senão (outro torneio ou nenhum) = todas as equipes
    const doT = jogo && jogo.a && jogo.b && (T.equipes || []).some(e => e.id === jogo.a) && (T.equipes || []).some(e => e.id === jogo.b);
    const eids = doT ? [jogo.a, jogo.b] : (T.equipes || []).map(e => e.id);
    eids.forEach((eid, i) => { const eq = (T.equipes || []).find(e => e.id === eid); if (!eq) return;
      const l = doT && jogo.b === eid ? "b" : "a", c = eq.cor1 ? [eq.cor1, eq.cor2 || eq.cor1] : (eq.escudo && coresAuto(eq.escudo)) || marcaCor(i % 2 ? "b" : "a");
      [...(eq.atletas || [])].sort((x, y) => (x.num ?? 999) - (y.num ?? 999)).forEach(a => add({ pid: a.id, lado: l, eid, nome: a.nome, num: a.num ?? null, eq: eq.nome, escudo: eq.escudo || null, c })); });
    return out;
  }
  function estadoCard(jl, completo) {
    if (K.definirLados) K.definirLados(id => (jl.find(y => y.pid === id) || {}).lado);
    const J = jogoCards(), T = !MANUAL && !(E && E.simBq) && ctx.torneio ? ctx.torneio() : null;
    const pids = [cd.p1, cd.modelo === "mu" ? cd.p2 : null].filter(Boolean);
    const p = pids.map(pid => { const x = jl.find(y => y.pid === pid); if (!x) return null; const f = fotos[pid] || {};
      return { pid, lado: x.lado, nome: x.nome || "", num: x.num ?? null, pos: f.pos || "", eq: x.eq || "", escudo: x.escudo || null, c1: x.c[0], c2: x.c[1],
        foto: f.foto || fotoMan(pid), z: f.z ?? 1, x: f.x ?? 0, y: f.y ?? 0, sj: K.statsJogo(J, pid), tor: completo && T && x.eid ? K.statsTorneio(ctx.jogos ? ctx.jogos() : [], pid, x.eid) : null }; }).filter(Boolean);
    return { modelo: cd.modelo, estilo: cd.estilo || "tv", transp: cd.transp || 0, rot: (cd.rot || "").trim().slice(0, 40), st: cd.st.slice(0, 3), dur: cd.dur || 0, p };
  }
  const cardNoAr = () => { const c = E && E.card; return !!(c && c.on && (!c.dur || Date.now() < (c.em || 0) + c.dur * 1000)); };
  async function mostrarCard(animar) {
    const jl = jogadoresCard(), est = estadoCard(jl, true);
    if (!est.p.length || (est.modelo === "mu" && est.p.length < 2)) { toast(est.modelo === "mu" ? "Escolha os dois jogadores." : "Escolha o jogador."); return; }
    const agora = Date.now(), ant = (E && E.card) || {};
    const card = { ...est, on: true, ver: animar || !ant.ver ? agora : ant.ver, rev: agora, em: animar || !ant.em ? agora : ant.em };
    try { await setDoc(refEstado, { card, atualizado: agora }, { merge: true }); toast(animar ? "Card na tela." : "Card atualizado na tela."); }
    catch (e) { console.error(e); toast("Não deu para mostrar o card. Verifique se você está logado como editor."); }
  }
  // equipes x equipes (escudos): "vs" = abertura; "fim" = placar final e vencedor (o overlay monta com o jogo em destaque)
  async function mostrarEquipes(tipo) {
    const agora = Date.now(), card = { on: true, modelo: "eq", eq: tipo, estilo: cd.estilo || "tv", transp: cd.transp || 0, rot: tipo === "fim" ? "Fim de jogo" : "Hoje tem jogo", st: [], p: [], dur: tipo === "fim" ? 15 : 12, ver: agora, rev: agora, em: agora };
    try { await setDoc(refEstado, { card, atualizado: agora }, { merge: true }); toast(tipo === "fim" ? "Placar final das equipes na tela (15 s)." : "VS das equipes na tela (12 s)."); }
    catch (e) { console.error(e); toast("Não deu para mostrar. Verifique se você está logado como editor."); }
  }
  async function ocultarCard() {
    try { await setDoc(refEstado, { card: { on: false, em: Date.now() } }, { merge: true }); toast("Card saindo da tela."); }
    catch (e) { console.error(e); toast("Não deu para ocultar."); }
  }
  function salvarFoto(pid, campos, ja) {
    fotos[pid] = { ...(fotos[pid] || {}), ...campos }; desenharCards();
    clearTimeout(salvarFotoT[pid]); salvarFotoT[pid] = setTimeout(async () => {
      try { await setDoc(doc(db, "ao_vivo", K.fotoDoc(pid)), { ...campos, em: Date.now() }, { merge: true }); } catch (e) { console.error(e); toast("Não deu para salvar a foto."); }
      salvarFotoT[pid] = null; }, ja ? 0 : 500);
  }
  function desenharCards() {
    if (!cd || !cdPrev || !cdPrev.isConnected) return;
    const jl = jogadoresCard(), J = jogoCards(), est = estadoCard(jl, true);
    cdPrev.textContent = "";
    if (est.p.length && !(est.modelo === "mu" && est.p.length < 2)) { const e = K.desenhar(est, est.p.map(p => K.statsJogo(J, p.pid))); e.classList.add("nc-sem-anim"); cdPrev.append(e); }
    if (cdStatus) { const c = E && E.card, on = cardNoAr(); cdStatus.textContent = on ? "● No ar: " + ((K.MODELOS.find(m => m[0] === c.modelo) || [])[1] || "card") + " · " + (c.p || []).map(p => p.nome).join(" x ") + (c.dur ? " (sai sozinho)" : "") : "Nenhum card na tela agora"; cdStatus.classList.toggle("on", on); }
  }
  setInterval(() => { if (CARDS && cdStatus && cdStatus.isConnected && E && E.card && E.card.on && E.card.dur) desenharCards(); }, 1000);
  // cards automáticos: só a configuração fica aqui; quem decide o que mostrar é o overlay (placar.html, K.criarAuto)
  const autoCfg = () => ({ ...K.AUTO_PADRAO, ...((E && E.cardAuto) || {}) });
  async function salvarAuto(campos, msg) {
    const novo = { ...autoCfg(), ...campos }; E = E || {}; E.cardAuto = novo; painelSujo = true; atualizar();
    try { await setDoc(refEstado, { cardAuto: novo, atualizado: Date.now() }, { merge: true }); if (msg) toast(msg); }
    catch (e) { console.error(e); toast("Não deu para salvar. Verifique se você está logado como editor."); }
  }
  function blocoAuto() {
    const a = autoCfg(), regra = (k, txt) => h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: !!a[k], disabled: !a.on, onchange: e => salvarAuto({ [k]: e.target.checked }) }), " " + txt);
    return h("div", { class: "nc-auto" + (a.on ? " on" : "") },
      h("label", { class: "t-chk nc-auto-on" }, h("input", { type: "checkbox", checked: !!a.on,
        onchange: e => salvarAuto({ on: e.target.checked, estilo: cd.estilo || "tv", transp: cd.transp || 0, st: cd.st.slice(0, 3) }, e.target.checked ? "Cards automáticos ligados." : "Cards automáticos desligados.") }),
        h("b", { text: " Cards automáticos durante o jogo" })),
      h("div", { class: "nc-regras" },
        regra("ini", "Começo do jogo: VS com os escudos das equipes (12 s), capitães frente a frente (20 s) e os destaques de cada equipe no torneio (12 s)"),
        regra("pts", BIRC ? "A cada ponto marcado para um atleta na súmula: tarja inferior de quem marcou (8 s)" : "A cada cesta: tarja inferior de quem marcou (8 s)"),
        regra("q30", BIRC ? "Fim de cada set: card lateral do destaque do set (12 s) e frente a frente dos destaques de cada equipe no set (12 s)" : "Faltando 30 s de cada quarto: card lateral do destaque do quarto (12 s) e frente a frente dos destaques de cada equipe no quarto (12 s)"),
        regra("fim", BIRC ? "Fim do jogo: card lateral do maior pontuador (12 s), frente a frente dos maiores pontuadores de cada equipe (12 s) e dos capitães (12 s) e, por último, o placar final com os escudos e o vencedor (15 s)" : "Fim do jogo: card lateral do cestinha (12 s), frente a frente dos cestinhas de cada equipe (12 s), dos capitães (12 s) e, por último, o placar final com os escudos e o vencedor (15 s)")),
      a.on && h("div", { class: "t-linha" },
        h("button", { type: "button", class: "ghost", onclick: () => salvarAuto({ abre: Date.now() }, "Abertura na live: capitães e destaques.") }, "▶ Abertura agora (capitães + destaques)"),
        h("button", { type: "button", class: "ghost", onclick: () => salvarAuto({ estilo: cd.estilo || "tv", transp: cd.transp || 0, st: cd.st.slice(0, 3) }, "Estilo, transparência e estatísticas dos automáticos atualizados.") }, "Usar estilo e estatísticas escolhidos acima")),
      h("p", { class: "cap", text: "Funciona com o link dos cards (&so=card ou &card=1) aberto no PRISM/OBS: é ele que acompanha a súmula e a mesa e mostra cada card na hora certa, mesmo com o app fechado. O card que você mostrar à mão tem prioridade. " + (BIRC ? "Os pontos de cada atleta vêm da súmula (toque no atleta ao marcar o ponto); ponto só da equipe não mostra tarja." : "Os 30 s do quarto usam o relógio da mesa (rodando).") + " Destaques do torneio aparecem a partir do 2º jogo de cada equipe; sem capitão marcado (aba Equipes), o frente a frente dos capitães é pulado." }));
  }
  function cartaoCards() {
    K.instalarEstilo();
    const jl = jogadoresCard(), noAr = E && E.card;
    if (!cd) cd = { modelo: (noAr && noAr.modelo) || "lt", p1: noAr && noAr.p && noAr.p[0] ? noAr.p[0].pid : "", p2: noAr && noAr.p && noAr.p[1] ? noAr.p[1].pid : "", st: (noAr && noAr.st) || [...K.ST_PADRAO], rot: noAr && noAr.rot != null ? noAr.rot : K.ROTULOS.lt[0], dur: (noAr && noAr.dur) || 0, estilo: (noAr && noAr.estilo) || "tv", transp: (noAr && noAr.transp) || 0 };
    if (!K.ROTULOS[cd.modelo]) { cd.modelo = "lt"; if (!K.ROTULOS.lt.includes(cd.rot)) cd.rot = K.ROTULOS.lt[0]; } // card no ar de equipes (VS/placar final) ou de patrocínio não é modelo do editor
    if (cd.p1 && !jl.some(x => x.pid === cd.p1)) cd.p1 = ""; if (cd.p2 && !jl.some(x => x.pid === cd.p2)) cd.p2 = "";
    if (!cd.p1 && jl[0]) cd.p1 = jl[0].pid;
    const eq1 = (jl.find(y => y.pid === cd.p1) || {}).eq;
    if (!cd.p2 || (cd.modelo !== "mu" && (jl.find(y => y.pid === cd.p2) || {}).eq === eq1)) { const o = jl.find(x => x.pid !== cd.p1 && x.eq !== eq1) || jl.find(x => x.pid !== cd.p1); if (o) cd.p2 = o.pid; }
    const mu = cd.modelo === "mu", pids = [cd.p1, mu ? cd.p2 : null].filter(Boolean); pids.forEach(pedirFoto);
    const redesenhar = () => { painelSujo = true; atualizar(); };
    const selJog = (k, rot) => { const grupos = {}; jl.forEach(x => (grupos[x.eq || "Atletas"] = grupos[x.eq || "Atletas"] || []).push(x));
      return h("label", { class: "t-lbl" }, rot, h("select", { onchange: e => { cd[k] = e.target.value; redesenhar(); } },
        !jl.length && h("option", { value: "" }, "Nenhum jogador encontrado"),
        Object.entries(grupos).map(([g, xs]) => h("optgroup", { label: g }, xs.map(x => h("option", { value: x.pid, selected: cd[k] === x.pid }, (x.num != null && x.num !== "" ? "#" + x.num + " " : "") + x.nome)))))); };
    const fotoCtl = pid => { const x = jl.find(y => y.pid === pid); if (!x) return null; const f = fotos[pid] || {};
      const inp = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async e => { const fl = e.target.files && e.target.files[0]; if (!fl) return;
        try { salvarFoto(pid, { foto: await K.reduzirFoto(fl), nome: x.nome || "", z: 1, x: 0, y: 0 }, true); redesenhar(); toast("Foto de " + x.nome + " salva."); } catch (er) { console.error(er); toast("Não deu para usar essa imagem."); } } });
      const faixa = (rot, k, min, max, passo, pad) => h("label", { class: "nc-aj" }, h("span", { text: rot }), h("input", { type: "range", min, max, step: passo, value: f[k] ?? pad, oninput: e => salvarFoto(pid, { [k]: +e.target.value }) }));
      return h("div", { class: "nc-ctl" },
        h("b", { text: (x.num != null && x.num !== "" ? "#" + x.num + " " : "") + x.nome }),
        h("div", { class: "t-linha" },
          f.foto ? h("img", { class: "nc-mini", src: f.foto, alt: "" }) : h("span", { class: "cap", text: "Sem foto" }),
          h("button", { type: "button", class: "ghost t-mini", onclick: () => inp.click() }, f.foto ? "Trocar foto" : "+ Foto"),
          f.foto && h("button", { type: "button", class: "ghost t-mini", onclick: () => { salvarFoto(pid, { foto: null }, true); redesenhar(); } }, "Tirar"), inp,
          h("select", { "aria-label": "Posição de " + x.nome, onchange: e => salvarFoto(pid, { pos: e.target.value }, true) }, h("option", { value: "" }, "Posição"), K.POSICOES.map(p => h("option", { value: p, selected: f.pos === p }, p)))),
        f.foto && h("div", { class: "nc-ajs" }, faixa("Zoom", "z", 0.5, 2.5, 0.02, 1), faixa("Esq. / dir.", "x", -60, 60, 1, 0), faixa("Sobe / desce", "y", -50, 50, 1, 0),
          h("button", { type: "button", class: "ghost t-mini", onclick: () => { salvarFoto(pid, { z: 1, x: 0, y: 0 }, true); redesenhar(); } }, "Centralizar")));
    };
    const caixaPrev = h("div", { class: "nc-prev" });
    cdStatus = h("span", { class: "nc-status" });
    const urlCard = urlPlacar() + "&so=card";
    const det = h("details", { class: "t-card t-form av-cards", open: cdAberto, ontoggle: e => { cdAberto = e.target.open; if (cdAberto) desenharCards(); } },
      h("summary", { text: "Cards de jogadores na live (estilo NBA)" }),
      cdStatus,
      blocoAuto(),
      h("div", { class: "chips" }, K.MODELOS.map(([k, r]) => h("button", { type: "button", "aria-pressed": String(cd.modelo === k), onclick: () => { if (cd.modelo !== k && (K.ROTULOS[cd.modelo].includes(cd.rot) || !cd.rot)) cd.rot = K.ROTULOS[k][0]; cd.modelo = k; redesenhar(); } }, r))),
      cd.modelo !== "lt" && h("div", { class: "t-lbl" }, "Estilo do card", h("div", { class: "chips" }, K.ESTILOS.map(([k, r]) => h("button", { type: "button", "aria-pressed": String((cd.estilo || "tv") === k), onclick: () => { cd.estilo = k; redesenhar(); if (autoCfg().on) salvarAuto({ estilo: k }); } }, r)))),
      !jl.length && h("p", { class: "cap", text: MANUAL ? "Cadastre os jogadores no placar à mão (Jogadores e faltas) ou confirme nomes na lista do treino." : "Escolha um torneio com equipes e atletas (aba Equipes) ou comece a simulação." }),
      selJog("p1", mu ? "Jogador da esquerda" : "Jogador"),
      mu && selJog("p2", "Jogador da direita"),
      h("div", { class: "t-lbl" }, "Estatísticas (até 3)", h("div", { class: "chips" }, K.STATS.map(([k, r]) => h("button", { type: "button", title: r, "aria-pressed": String(cd.st.includes(k)), onclick: () => { cd.st = cd.st.includes(k) ? cd.st.filter(x => x !== k) : [...cd.st, k].slice(-3); if (!cd.st.length) cd.st = ["PTS"]; redesenhar(); } }, k)))),
      h("div", { class: "av-times" },
        h("label", { class: "t-lbl" }, "Faixa / título", h("input", { value: cd.rot, maxlength: 40, list: "nc-rots", oninput: e => { cd.rot = e.target.value; desenharCards(); } }), h("datalist", { id: "nc-rots" }, K.ROTULOS[cd.modelo].map(r => h("option", { value: r })))),
        (() => { const r = h("span", { text: (cd.transp || 0) + "%" });
          return h("label", { class: "t-lbl" }, h("span", null, "Transparência do fundo: ", r), h("input", { type: "range", min: 0, max: 90, step: 10, value: cd.transp || 0,
            oninput: e => { cd.transp = +e.target.value; r.textContent = cd.transp + "%"; desenharCards();
 },
            // card no ar: ao soltar o controle, a transparência muda na live na hora (sem animar de novo)
            onchange: () => { if (autoCfg().on) salvarAuto({ transp: cd.transp }); if (cardNoAr()) setDoc(refEstado, { card: { transp: cd.transp, rev: Date.now() } }, { merge: true }).then(() => toast("Transparência aplicada na live."), er => { console.error(er); toast("Não deu para aplicar na live."); }); } })); })(),
        h("label", { class: "t-lbl" }, "Tempo na tela", h("select", { onchange: e => { cd.dur = +e.target.value; } }, [[0, "Até ocultar"], [8, "8 segundos"], [12, "12 segundos"], [20, "20 segundos"]].map(([v, r]) => h("option", { value: v, selected: cd.dur === v }, r))))),
      caixaPrev,
      pids.map(fotoCtl),
      h("p", { class: "cap", text: "Transparência: 0% = fundo do card cheio; 70% = fundo bem transparente, só os textos e a foto inteiros (com um card na tela, a live muda na hora). Dica: foto em PNG recortada (sem fundo) faz o atleta \"sair\" do card. Foto, posição e enquadramento ficam guardados para as próximas lives. As cores vêm do time (aba Equipes) ou do escudo." }),
      h("div", { class: "t-linha" },
        h("button", { type: "button", onclick: () => mostrarCard(true) }, "▶ Mostrar na live"),
        h("button", { type: "button", class: "danger", onclick: ocultarCard }, "■ Ocultar card"),
        h("button", { type: "button", class: "ghost", onclick: () => mostrarEquipes("vs") }, "🆚 VS das equipes"),
        h("button", { type: "button", class: "ghost", onclick: () => mostrarEquipes("fim") }, "🏁 Placar final"),
        cardNoAr() && h("button", { type: "button", class: "ghost", onclick: () => mostrarCard(false) }, "Atualizar sem animar"),
        h("button", { type: "button", class: "ghost", onclick: () => { const e = cdPrev && cdPrev.firstChild; if (e) { e.classList.remove("nc-sem-anim"); e.getAnimations({ subtree: true }).forEach(a => a.cancel()); K.entrar(e); } } }, "Testar animação")),
      h("details", { class: "av-ov" }, h("summary", { text: "Link dos cards para o PRISM / OBS" }),
        h("input", { readonly: true, value: urlCard, onfocus: e => e.target.select() }),
        h("div", { class: "t-linha" }, h("button", { type: "button", class: "ghost", onclick: () => { navigator.clipboard && navigator.clipboard.writeText(urlCard).then(() => toast("Link dos cards copiado."), () => toast(urlCard)); } }, "Copiar link dos cards"),
          h("a", { class: "av-btn ghost", href: urlCard, target: "_blank", rel: "noopener" }, "Abrir")),
        h("p", { class: "cap", text: "No PRISM: Widget › Web, cole o link e deixe em tela cheia (16:9). O fundo é transparente; o card entra e sai quando você toca em Mostrar/Ocultar aqui. No OBS: fonte Navegador 1920x1080. Para cards e placar na mesma fonte, use o link do placar com &card=1." })));
    // a prévia é o mesmo palco 1920x1080 do overlay, reduzido para a largura do cartão
    requestAnimationFrame(() => { if (!caixaPrev.isConnected) return; caixaPrev.textContent = ""; cdPrev = K.palco(caixaPrev); desenharCards(); });
    return det;
  }

  return { tela, elemento: sec, estado: () => E, seguir };
}
