// Cards de apresentação de jogadores (estilo transmissão da NBA) para a live.
// Usado pelo painel da aba Ao vivo (aovivo.js, prévia + Mostrar/Ocultar) e pelo overlay transparente
// (placar.html?app=X&so=card), que o PRISM / OBS captura. Tudo é desenhado num palco de 1920x1080
// que a página escala para o tamanho da fonte de navegador.
// Estado: ao_vivo/{app}.card = { on, modelo: "lt"|"lat"|"mu", ver (muda = anima a entrada), rev (muda = redesenha sem animar),
//   rot, st:[3 chaves de estatística], dur (s, 0 = fica até ocultar), em, p:[jogador, jogador?] }
// jogador = { pid, lado, nome, num, pos, eq, escudo, c1, c2, foto, z, x, y, sj:{stats no momento}, tor:{j, pts, med} }
// Foto e enquadramento de cada atleta: ao_vivo/foto_{pid} = { foto (WebP com transparência), z, x, y, pos, nome, em }.
import * as BQ from "./basquete.js";
import * as C from "./torneio-core.js";

// estilo do card lateral e do matchup: "tv" = card de transmissão (cantos arredondados) | "fig" = figurinha (moldura prata chanfrada)
export const ESTILOS = [["tv", "TV (clássico)"], ["fig", "Figurinha"]];
export const MODELOS = [["lt", "Tarja inferior"], ["lat", "Card lateral (destaque)"], ["mu", "Matchup (frente a frente)"]]; // + "eq" (equipes x equipes: VS / placar final), mostrado pelos botões próprios do painel
// listas por esporte: definirEsporte("biribol" | "basquete") troca o que o painel e o overlay oferecem
const LISTAS = {
  basquete: { STATS: [["PTS", "Pontos"], ["3PT", "Cestas de 3"], ["2PT", "Cestas de 2"], ["LL", "Lances livres"], ["AST", "Assistências"], ["TOC", "Tocos"], ["REB", "Rebotes"], ["RO", "Rebotes ofensivos"], ["RD", "Rebotes defensivos"], ["ROU", "Roubadas de bola"], ["FAL", "Faltas"]],
    ST_PADRAO: ["PTS", "3PT", "AST"], POSICOES: ["Armador", "Ala-armador", "Ala", "Ala-pivô", "Pivô"],
    ROTULOS: { lt: ["Em quadra", "Cestinha do jogo", "Titular", "Entrou agora"], lat: ["Destaque do jogo", "MVP", "Cestinha", "Jogador da partida"], mu: ["Frente a frente", "Duelo", "Cestinhas"] } },
  biribol: { STATS: [["PTS", "Pontos"], ["BLQ", "Bloqueios"], ["AST", "Assistências"], ["CAR", "Cartões"]],
    ST_PADRAO: ["PTS", "BLQ", "AST"], POSICOES: ["Atacante", "Levantador", "Defensor", "Sacador"],
    ROTULOS: { lt: ["Na piscina", "Maior pontuador", "Titular", "Entrou agora"], lat: ["Destaque do jogo", "MVP", "Maior pontuador", "Jogador da partida"], mu: ["Frente a frente", "Duelo", "Maiores pontuadores"] } } };
export let ESPORTE = "basquete";
export let STATS = LISTAS.basquete.STATS, ST_PADRAO = LISTAS.basquete.ST_PADRAO, POSICOES = LISTAS.basquete.POSICOES, ROTULOS = LISTAS.basquete.ROTULOS;
export function definirEsporte(esp) {
  const k = esp === "biribol" ? "biribol" : "basquete"; if (k === ESPORTE) return; ESPORTE = k;
  ({ STATS, ST_PADRAO, POSICOES, ROTULOS } = LISTAS[k]);
}
export const fotoDoc = pid => "foto_" + String(pid).replace(/[^\w-]/g, "_").slice(0, 120);
export const pidNome = nome => "n-" + String(nome || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/* ---------- estatísticas da partida ---------- */
// lado de cada atleta no jogo ("a"|"b"), informado pelo overlay/app (para a % dos pontos da equipe na gaveta da tarja)
let ladoDe = null;
export function definirLados(fn) { ladoDe = typeof fn === "function" ? fn : null; }
export function statsJogo(J, pid) {
  const s = (J && J.stats && J.stats[pid]) || {};
  let est = null; try { est = J && J.mesa ? BQ.estado(J) : J && J.mjog ? BQ.estadoManual(J.mjog) : null; } catch (e) {}
  const ll = est && est.ll && est.ll[pid], f = est && est.faltas && est.faltas[pid];
  const car = ((J && J.sancoes) || []).filter(x => x && x.quem === pid && /amarelo|vermelho|desq/.test(x.tipo || "")).length;
  // extras da gaveta: aproveitamento de lances livres, % dos pontos da equipe e pontos no quarto atual
  const llp = ll && ll.t ? Math.round(ll.c / ll.t * 100) : null;
  let pct = null; const lado = (J && J.simAtl && J.simAtl[pid] && J.simAtl[pid].lado) || (ladoDe && ladoDe(pid)) || null;
  if (lado && J && J.stats) { let tot = 0; Object.entries(J.stats).forEach(([id, x]) => { const l = (J.simAtl && J.simAtl[id] && J.simAtl[id].lado) || (ladoDe && ladoDe(id)); if (l === lado) tot += (x && x.p) || 0; }); pct = tot ? Math.round((s.p || 0) / tot * 100) : 0; }
  const q = est && est.q, pq = q && s.pq ? s.pq[q] || 0 : null;
  return { PTS: s.p || 0, "3PT": s.c3 || 0, "2PT": s.c2 || 0, LL: ll ? ll.c + "/" + ll.t : s.c1 || 0, AST: s.as || 0, TOC: s.b || 0, BLQ: s.b || 0, REB: (s.ro || 0) + (s.rd || 0), RO: s.ro || 0, RD: s.rd || 0, ROU: s.rb || 0, CAR: car, FAL: f ? f.n || 0 : est ? 0 : "–",
    LLP: llp == null ? "–" : llp + "%", LLCT: ll ? ll.c + "/" + ll.t : "", PCT: pct == null ? "–" : pct + "%", PQ: pq == null ? "–" : pq, QN: q || "" };
}
export const temStats = (J, pid) => !!(J && ((J.stats && J.stats[pid]) || (J.mesa && J.mesa.ev && J.mesa.ev.some(e => e && (e.quem === pid || e.aid === pid)))));
// números do jogador no torneio (jogos que a equipe já jogou e pontos somados)
export function statsTorneio(jogos, pid, eid) {
  let j = 0, pts = 0, as = 0, c3 = 0;
  (jogos || []).forEach(g => { if (g.status === "agendado" || g.wo || !(g.a === eid || g.b === eid)) return; j++; const s = (g.stats || {})[pid]; if (s) { pts += s.p || 0; as += s.as || 0; c3 += s.c3 || 0; } });
  return j ? { j, pts, med: Math.round(pts / j * 10) / 10, as, c3 } : null;
}

/* ---------- cores ---------- */
const hex2 = h => { const m = String(h || "").trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i); if (!m) return null; let x = m[1]; if (x.length === 3) x = x.split("").map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); };
const rgb2hex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mistura = (a, b, t) => rgb2hex(a.map((v, i) => v + (b[i] - v) * t));
export const corValida = c => !!hex2(c);
function tons(c, fb) {
  const x = hex2(c) || hex2(fb) || [30, 60, 120];
  return { c: rgb2hex(x), l: mistura(x, [255, 255, 255], 0.28), d: mistura(x, [0, 0, 0], 0.55), g: "rgba(" + x.join(",") + ",.55)" };
}
// al = opacidade do fundo do card (1 = opaco; card.transp = % de transparência escolhida no painel)
const comAlfa = (hex, al) => al >= 1 ? hex : "rgba(" + hex2(hex).join(",") + "," + al + ")";
function varsCor(p, al = 1) {
  const a = tons(p.c1, "#1d4ed8"), b = tons(p.c2, "#f5b301");
  return "--a:" + al + ";--c1:" + comAlfa(a.c, al) + ";--c1l:" + comAlfa(a.l, al) + ";--c1d:" + comAlfa(a.d, al) + ";--c1g:" + a.g + ";--c2:" + comAlfa(b.c, al) + ";--c2l:" + comAlfa(b.l, al) + ";--c2d:" + comAlfa(b.d, al) + ";--c2g:" + b.g;
}
const alfaDe = card => Math.round(Math.max(0.1, Math.min(1, 1 - (+card.transp || 0) / 100)) * 100) / 100;
// duas cores dominantes de uma imagem (escudo): ignora transparente, branco, preto e cinza
export async function coresDaImagem(src) {
  if (!src) return null;
  const img = await new Promise((ok, erro) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = erro; i.src = src; });
  const S = 48, cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, S, S); const d = g.getImageData(0, 0, S, S).data, cont = {};
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue; const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (mx - mn < 40 || mx < 45 || mn > 225) continue;
    const k = (r >> 5) + "," + (gg >> 5) + "," + (b >> 5), x = cont[k] || (cont[k] = { n: 0, r: 0, g: 0, b: 0 }); x.n++; x.r += r; x.g += gg; x.b += b;
  }
  const lista = Object.values(cont).sort((a, b) => b.n - a.n).map(x => [x.r / x.n, x.g / x.n, x.b / x.n]);
  if (!lista.length) return null;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const c1 = lista[0], c2 = lista.find(c => dist(c, c1) > 110) || mistura(c1, [255, 255, 255], 0.55);
  return [rgb2hex(c1), typeof c2 === "string" ? c2 : rgb2hex(c2)];
}
// foto do atleta: reduz para no máximo 720 px de altura e mantém a transparência (PNG recortado vira WebP com alfa)
export async function reduzirFoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
    const k = Math.min(1, 720 / img.naturalHeight, 720 / img.naturalWidth), w = Math.round(img.naturalWidth * k), hh = Math.round(img.naturalHeight * k);
    const c = document.createElement("canvas"); c.width = w; c.height = hh; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, w, hh);
    for (const q of [0.84, 0.72, 0.6]) { const out = c.toDataURL("image/webp", q); if (out.startsWith("data:image/webp") && out.length < 420000) return out; }
    return c.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- desenho ---------- */
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
// sobrenome em Anton cabe na largura: diminui a fonte quando o nome é comprido (~0,47 em por letra)
const caber = (e, max, larg) => { const n = (e.textContent || "").length || 1; e.style.fontSize = Math.round(Math.min(max, larg / (0.47 * n))) + "px"; return e; };
// "Eduardo Shinaiser (Du)" → ["Eduardo “Du”", "Shinaiser"]: o apelido entre parênteses vai para a linha de cima, entre aspas
const partes = nome => {
  const m = String(nome || "").trim().match(/^(.*?)\s*\(([^)]+)\)\s*$/), ap = m ? m[2].trim() : "", base = m ? m[1] : String(nome || "").trim();
  const p = base.split(/\s+/).filter(Boolean), ult = p.length ? p.pop() : "Atleta";
  return [[p.join(" "), ap ? "“" + ap + "”" : ""].filter(Boolean).join(" "), ult];
};
const ROT_ST = { PTS: "PTS", "3PT": "3PTS", "2PT": "2PTS", LL: "LL", AST: "AST", TOC: "TOCOS", REB: "REB", RO: "REB OF", RD: "REB DEF", ROU: "ROUBOS", FAL: "FALTAS", BLQ: "BLOQ", CAR: "CARTÕES" };
// foto com zoom e posição (z = escala, x/y = deslocamento em % do quadro); sem foto = silhueta com o número
function foto(p, cls) {
  const box = el("div", "nc-fq " + (cls || "")), w = el("div", "nc-fw");
  if (p.foto) { const im = el("img", "nc-img"); im.alt = ""; im.src = p.foto; im.style.transform = "translate(calc(-50% + " + (+p.x || 0) + "%), " + (+p.y || 0) + "%) scale(" + (+p.z || 1) + ")"; w.append(im); }
  else { w.innerHTML = '<svg class="nc-sil" viewBox="0 0 200 240" aria-hidden="true"><circle cx="100" cy="70" r="42"/><path d="M18 240c4-70 38-108 82-108s78 38 82 108z"/></svg>'; }
  box.append(w); return box;
}
function escudo(p, cls) { if (!p.escudo) return null; const i = el("img", "nc-esc " + (cls || "")); i.alt = ""; i.src = p.escudo; return i; }
function valor(p, k, st) { const v = (st && st[k] != null) ? st[k] : (p.sj && p.sj[k] != null ? p.sj[k] : 0); const s = el("b", "nc-v", String(v)); s.dataset.v = p.pid + "|" + k; return s; }

// card = estado salvo; stats = [stats do jogador 1, stats do jogador 2] calculadas agora (ou null = usa o retrato salvo)
export function desenhar(card, stats) {
  const m = card.modelo || "lt", ps = (card.p || []).filter(Boolean), st = (card.st && card.st.length ? card.st : ST_PADRAO).slice(0, 3);
  const fig = card.estilo === "fig", raiz = el("div", "nc nc-" + m + (fig ? " nc-fig" : " nc-tv"));
  const moldura = () => fig ? [el("i", "nc-moldura"), el("i", "nc-fundo"), el("i", "nc-faixas")] : [];
  if (m === "pat") return oferecimento(raiz, card);
  if (m === "eq") return comOf(equipes(raiz, card, moldura), card);
  if (!ps.length) return raiz;
  if (m === "mu" && ps.length > 1) return comOf(matchup(raiz, card, ps, st, stats || [], moldura), card);
  const p = ps[0], s0 = (stats || [])[0];
  raiz.style.cssText = varsCor(p, alfaDe(card));
  const [pn, un] = partes(p.nome);
  if (m === "lat") {
    raiz.append(...moldura(), el("i", "nc-brilho"));
    const fq = foto(p, "lat-foto"); fq.prepend(el("span", "lat-marca", p.num ?? ""));
    const topo = el("div", "lat-topo"); const e = escudo(p); if (e) topo.append(e); topo.append(el("span", "lat-eq", p.eq || ""));
    const nome = el("div", "lat-nome"); if (pn) nome.append(el("span", "nc-pn", pn)); nome.append(caber(el("b", "nc-un", un), fig ? 80 : 84, fig ? 360 : 420));
    nome.append(el("small", "lat-sub", [p.num != null && p.num !== "" ? "#" + p.num : "", p.pos].filter(Boolean).join(" · ")));
    const box = el("div", "lat-box"), sec = t => { const x = el("div", "lat-sec"); x.append(el("span", null, t)); return x; };
    box.append(sec("No jogo")); const g1 = el("div", "lat-grid"); st.forEach(k => { const c = el("div", "lat-st"); c.append(valor(p, k, s0), el("small", null, ROT_ST[k] || k)); g1.append(c); }); box.append(g1);
    if (p.tor) { box.append(sec("No torneio")); const g2 = el("div", "lat-grid"); [["JOGOS", p.tor.j], ["PTS", p.tor.pts], ["MÉDIA", String(p.tor.med).replace(".", ",")]].forEach(([r, v]) => { const c = el("div", "lat-st"); c.append(el("b", "nc-v", String(v)), el("small", null, r)); g2.append(c); }); box.append(g2); }
    const baixo = el("div", "lat-baixo"); baixo.append(nome, box);
    raiz.append(...[fq, topo, card.rot ? el("div", "lat-rot", card.rot) : null, baixo].filter(Boolean));
    return comOf(raiz, card);
  }
  // tarja inferior
  const fq = foto(p, "lt-foto");
  const num = el("div", "lt-num"); num.append(el("span", null, p.num ?? "–"));
  const mid = el("div", "lt-mid"), nome = el("div", "lt-nome"); if (pn) nome.append(el("span", "nc-pn", pn)); nome.append(caber(el("b", "nc-un", un), 76, 690));
  const sub = el("div", "lt-sub"); const e = escudo(p); if (e) sub.append(e); sub.append(el("span", null, [p.eq, p.pos].filter(Boolean).join("  ·  ")));
  mid.append(el("i", "nc-brilho"), nome, sub);
  const sts = el("div", "lt-stats"); st.forEach(k => { const c = el("div", "lt-st"); c.append(valor(p, k, s0), el("small", null, ROT_ST[k] || k)); sts.append(c); });
  raiz.append(fq, num, mid, sts); if (card.rot) raiz.append(el("div", "lt-tag", card.rot));
  // patrocinador da vez na tarja (card.pat = { nome, logo })
  if (card.pat && card.pat.logo) { const bx = el("div", "lt-pat"), im = el("img"); im.alt = card.pat.nome || ""; im.src = card.pat.logo; bx.append(el("small", null, "Patrocínio"), im); raiz.append(bx); }
  // gaveta (basquete): faltas, aproveitamento de LL, % dos pontos da equipe e pontos no quarto
  if (ESPORTE === "basquete" && card.gav !== false) { const g = gaveta(p, s0 || p.sj || {}); if (g) { raiz.append(g); raiz.classList.add("com-gav"); } }
  return raiz;
}
// "oferecido por": faixa do patrocinador embaixo do card (card.of = { nome, logo, texto })
function comOf(raiz, card) {
  const o = card && card.of; if (!o || !o.logo) return raiz;
  const bx = el("div", "nc-of"), im = el("img"); im.alt = o.nome || ""; im.src = o.logo;
  const tx = el("div", "nc-of-tx"); tx.append(el("small", null, card.modelo === "eq" ? "Oferecimento" : "Oferecido por"), el("b", null, o.nome || ""));
  if (o.texto) tx.append(el("em", null, o.texto));
  bx.append(im, tx); raiz.append(bx); raiz.classList.add("com-of"); return raiz;
}
// card de patrocinadores (abertura / fim de jogo): card.pats = [{ nome, logo }]
function oferecimento(raiz, card) {
  raiz.classList.add("nc-mu", "nc-pat"); raiz.style.setProperty("--a", alfaDe(card));
  const ps = (card.pats || []).filter(p => p && p.logo), topo = el("div", "mu-topo"); topo.append(el("b", null, card.rot || "Oferecimento"));
  const g = el("div", "ncp-grade" + (ps.length === 1 ? " ncp-um" : ps.length <= 4 ? " ncp-pouco" : ""));
  ps.forEach(p => { const it = el("div", "ncp-it"), im = el("img"); im.alt = p.nome || ""; im.src = p.logo; it.append(im); if (ps.length <= 4 && p.nome) it.append(el("small", null, p.nome)); g.append(it); });
  if (card.sub) raiz.append(topo, g, el("div", "ncp-sub", card.sub)); else raiz.append(topo, g);
  return raiz;
}
const nomeQc = q => !q ? "PTS NO QUARTO" : /^P/.test(q) ? "PTS NA PRORROG." : "PTS NO " + q.replace("Q", "º QUARTO");
function gaveta(p, s) {
  const g = el("div", "lt-gav"), x = el("div", "lt-gav-in"); g.append(x);
  const caixa = (k, rot, extra) => { const c = el("div", "lt-g"); const v = el("b", "nc-v", String(s[k] ?? "–")); v.dataset.v = p.pid + "|" + k; c.append(v, el("small", null, rot)); if (extra) c.append(extra); return c; };
  // faltas com as 5 bolinhas (vermelhas a partir da 4ª)
  const nf = Number(s.FAL) || 0, bol = el("i", "lt-bol"); bol.dataset.fal = p.pid;
  for (let i = 1; i <= 5; i++) bol.append(el("i", i <= nf ? (nf >= 4 ? "on alerta" : "on") : null));
  const barra = (k, v) => { const b = el("i", "lt-barra"), f = el("i"); f.style.width = Math.max(0, Math.min(100, parseInt(v, 10) || 0)) + "%"; f.dataset.barra = p.pid + "|" + k; b.append(f); return b; };
  const llct = el("em", "lt-gsub", s.LLCT ? s.LLCT + " convertidos" : "sem tentativas"); llct.dataset.v = p.pid + "|LLCT";
  x.append(caixa("FAL", "FALTAS", bol), caixa("LLP", "LANCE LIVRE", llct), caixa("PCT", "DOS PONTOS DO TIME", barra("PCT", s.PCT)), caixa("PQ", nomeQc(s.QN)));
  return g;
}
function matchup(raiz, card, ps, st, stats, moldura) {
  raiz.style.setProperty("--a", alfaDe(card));
  const topo = el("div", "mu-topo"); topo.append(el("b", null, card.rot || "Frente a frente"));
  const lado = (p, i) => {
    const c = el("div", "mu-lado mu-" + (i ? "b" : "a")); c.style.cssText = varsCor(p, alfaDe(card));
    const [pn, un] = partes(p.nome), fq = foto(p, "mu-foto"); fq.prepend(el("span", "lat-marca", p.num ?? ""));
    const info = el("div", "mu-info"), nm = el("div", "mu-nome"); if (pn) nm.append(el("span", "nc-pn", pn)); nm.append(caber(el("b", "nc-un", un), 74, 440));
    nm.append(el("small", "lat-sub", [p.num != null && p.num !== "" ? "#" + p.num : "", p.pos].filter(Boolean).join(" · ")));
    const eq = el("div", "mu-eq"); const e = escudo(p); if (e) eq.append(e); eq.append(el("span", null, p.eq || ""));
    info.append(nm, eq); c.append(...moldura(), el("i", "nc-brilho"), fq, info); return c;
  };
  const centro = el("div", "mu-centro"); centro.append(el("div", "mu-vs", "VS"));
  const linhas = st.map(k => [ROT_ST[k] || k, k]);
  if (ps[0].tor || ps[1].tor) linhas.push(["MÉDIA NO TORNEIO", "_med"]);
  const v = (i, k) => k === "_med" ? (ps[i].tor ? ps[i].tor.med : 0) : ((stats[i] && stats[i][k] != null) ? stats[i][k] : ps[i].sj && ps[i].sj[k] != null ? ps[i].sj[k] : 0);
  const num = x => typeof x === "number" ? x : parseFloat(String(x).split("/")[0]) || 0;
  linhas.forEach(([rot, k]) => {
    const a = v(0, k), b = v(1, k), na = num(a), nb = num(b), tot = na + nb, menor = k === "FAL";
    const ln = el("div", "mu-lin"), va = el("b", "nc-v mu-va", String(a).replace(".", ",")), vb = el("b", "nc-v mu-vb", String(b).replace(".", ","));
    if (k !== "_med") { va.dataset.v = ps[0].pid + "|" + k; vb.dataset.v = ps[1].pid + "|" + k; }
    if (na !== nb) ((na > nb) !== menor ? va : vb).classList.add("lider");
    const barra = el("div", "mu-barra"), ba = el("i", "mu-ba"), bb = el("i", "mu-bb");
    ba.style.cssText = "flex:" + (tot ? na / tot : 0.5) + ";background:" + tons(ps[0].c1).c; bb.style.cssText = "flex:" + (tot ? nb / tot : 0.5) + ";background:" + tons(ps[1].c1).c;
    barra.append(ba, bb); ln.append(va, el("span", "mu-rot", rot), vb, barra); centro.append(ln);
  });
  raiz.append(topo, lado(ps[0], 0), centro, lado(ps[1], 1));
  return raiz;
}
// equipes frente a frente: "vs" (abertura) ou "fim" (placar final e vencedor). card.t = {a:{nome,escudo,c1,c2}, b, eq, pa, pb, sets:[{a,b}], venc:"a"|"b"|null, sub}
function equipes(raiz, card, moldura) {
  raiz.classList.add("nc-mu", "nc-eq"); raiz.style.setProperty("--a", alfaDe(card));
  const t = card.t || {}, fim = t.eq === "fim", topo = el("div", "mu-topo");
  topo.append(el("b", null, card.rot || (fim ? "Fim de jogo" : "Hoje tem jogo")));
  const lado = l => {
    const x = t[l] || {}, c = el("div", "mu-lado mu-" + l + (fim && t.venc && t.venc !== l ? " eq-perd" : "")); c.style.cssText = varsCor(x, alfaDe(card));
    const caixa = el("div", "eq-escbox"); if (x.escudo) { const i = el("img", "eq-esc"); i.alt = ""; i.src = x.escudo; caixa.append(i); } else caixa.append(el("b", "eq-ini", (x.nome || "?").trim().slice(0, 1).toUpperCase()));
    const nome = caber(el("b", "eq-nome", x.nome || ""), 64, 430);
    c.append(...moldura(), el("i", "nc-brilho"), caixa, nome);
    if (fim && t.venc === l) c.append(el("div", "eq-venc", "Vencedor"));
    return c;
  };
  const centro = el("div", "mu-centro eq-centro");
  if (fim) {
    const pl = el("div", "eq-placar"); const a = el("b", null, String(t.pa ?? 0)), b = el("b", null, String(t.pb ?? 0));
    if (t.venc === "a") a.classList.add("lider"); if (t.venc === "b") b.classList.add("lider");
    pl.append(a, el("span", null, "x"), b); centro.append(el("div", "eq-fim", "Placar final"), pl);
    if ((t.sets || []).length) centro.append(el("div", "eq-sets", t.sets.map(x => (x.a || 0) + "–" + (x.b || 0)).join("   ·   ")));
  } else { centro.append(el("div", "mu-vs", "VS")); centro.append(el("div", "eq-sub", t.sub || "")); }
  raiz.append(topo, lado("a"), centro, lado("b"));
  return raiz;
}
// atualiza só os números (sem redesenhar nem animar)
export function atualizarValores(raiz, card, stats) {
  (card.p || []).forEach((p, i) => { if (!p) return; const s = stats[i]; if (!s) return;
    raiz.querySelectorAll("[data-v^=\"" + CSS.escape(p.pid) + "|\"]").forEach(e => { const k = e.dataset.v.split("|")[1]; let t = s[k]; if (k === "LLCT") t = s.LLCT ? s.LLCT + " convertidos" : "sem tentativas"; if (t != null && e.textContent !== String(t)) e.textContent = String(t); });
    raiz.querySelectorAll("[data-barra^=\"" + CSS.escape(p.pid) + "|\"]").forEach(e => { const k = e.dataset.barra.split("|")[1]; e.style.width = Math.max(0, Math.min(100, parseInt(s[k], 10) || 0)) + "%"; });
    raiz.querySelectorAll("[data-fal=\"" + CSS.escape(p.pid) + "\"]").forEach(b => { const nf = Number(s.FAL) || 0; [...b.children].forEach((d, i) => { d.className = i < nf ? (nf >= 4 ? "on alerta" : "on") : ""; }); }); });
}

/* ---------- cards automáticos (decididos no overlay, pelo que acontece na súmula/mesa) ----------
   ao_vivo/{app}.cardAuto = { on, ini, pts, q30, fim (regras ligadas), estilo, transp, st, abre (toque em "Abertura agora") }.
   1) começo do jogo: matchup dos capitães (20 s) e matchup dos destaques de cada equipe no torneio (12 s);
   2) cada cesta: tarja inferior de quem marcou (8 s);
   3) faltando 30 s de cada quarto: card lateral do destaque do quarto (12 s) e matchup dos destaques do quarto por equipe (12 s);
      no biribol (sem relógio): quando cada set termina (menos o último, que vira o fim do jogo), com os destaques do set (pq = {"S1": n});
   4) fim do jogo: card lateral do cestinha (12 s), matchup dos cestinhas de cada equipe (12 s) e dos capitães (12 s).
   O card manual (Mostrar na live) tem prioridade: enquanto ele está na tela, os automáticos não aparecem. */
export const AUTO_PADRAO = { on: false, ini: true, pts: true, q30: true, fim: true };
export const AUTO_DUR = { eq: 12, cap: 20, dest: 12, pt: 8, q: 12, fim: 12, placar: 15, pat: 8 };
const ROT_CESTA = { 1: "Lance livre convertido", 2: "Cesta de 2", 3: "Cesta de 3" };
const nomeQ = q => !q ? "" : /^S\d/.test(q) ? "do " + q.slice(1) + "º set" : /^P/.test(q) ? "da prorrogação" + (q === "P1" ? "" : " " + q.slice(1)) : "do " + q.replace("Q", "º quarto");
// o = { J, chave, agora, cfg, lado(pid) → "a"|"b", capitaes:{a,b}, destaques:{a,b}|null, num(pid), pats (há patrocinador para a abertura) }  →  item na tela | null
export function criarAuto() {
  let chave = null, base = {}, fila = [], atual = null, pend = null, livre = 0, n = 0, fimVisto = false, ultQ = null, ultRest = null, qFeito = {}, local = {}, abreVisto;
  const pontos = J => { const o = {}; Object.entries((J && J.stats) || {}).forEach(([id, s]) => { o[id] = (s && s.p) || 0; }); return o; };
  const feito = k => { try { return localStorage.getItem("nc-auto:" + k) === "1"; } catch (e) { return false; } };
  const marcar = k => { try { localStorage.setItem("nc-auto:" + k, "1"); } catch (e) {} };
  const item = (modelo, pids, rot, dur, tipo) => ({ modelo, pids: pids.filter(Boolean), rot, dur, tipo });
  const pq = (J, id, q) => { const s = J.stats && J.stats[id]; if (s && s.pq && s.pq[q] != null) return s.pq[q]; return (local[q] && local[q][id]) || 0; };
  // melhor por pontos (desempate: cestas de 3, depois número menor)
  const melhor = (J, ids, valor) => ids.map(id => ({ id, v: valor(id), c3: ((J.stats || {})[id] || {}).c3 || 0 }))
    .sort((x, y) => y.v - x.v || y.c3 - x.c3)[0] || null;
  const todos = (o, l) => { const s = new Set(Object.keys(o.J.stats || {})); Object.keys(o.J.simAtl || {}).forEach(x => s.add(x)); (o.ids || []).forEach(x => s.add(x)); return [...s].filter(id => !l || o.lado(id) === l); };
  function abertura(o) {
    fila = []; atual = null; pend = null;
    const c = o.capitaes || {}, d = o.destaques || {};
    fila.push({ ...item("eq", [], "Hoje tem jogo", AUTO_DUR.eq, "ini"), eq: "vs" });
    if (o.pats) fila.push(item("pat", [], "Oferecimento", AUTO_DUR.pat, "ini"));
    if (c.a && c.b) fila.push(item("mu", [c.a, c.b], "Capitães", AUTO_DUR.cap, "ini"));
    if (d.a && d.b) fila.push(item("mu", [d.a, d.b], "Destaques das equipes", AUTO_DUR.dest, "ini"));
  }
  function fimQuarto(o, q) {
    if (atual && atual.tipo === "pt") atual = null; pend = null;
    const J = o.J, ids = todos(o), comPts = ids.filter(id => pq(J, id, q) > 0);
    const top = melhor(J, comPts, id => pq(J, id, q));
    if (top) fila.push(item("lat", [top.id], "Destaque " + nomeQ(q), AUTO_DUR.q, "q"));
    const por = l => { const x = melhor(J, todos(o, l).filter(id => pq(J, id, q) > 0), id => pq(J, id, q)) || melhor(J, todos(o, l), id => ((J.stats || {})[id] || {}).p || 0); return x && x.id; };
    const a = por("a"), b = por("b"); if (a && b) fila.push(item("mu", [a, b], "Destaques " + nomeQ(q), AUTO_DUR.q, "q"));
  }
  function fimJogo(o) {
    fila = []; atual = null; pend = null;
    const J = o.J, p = id => ((J.stats || {})[id] || {}).p || 0, venc = J.venc === J.a ? "a" : J.venc === J.b ? "b" : null;
    const ids = todos(o).filter(id => p(id) > 0), mvp = ids.map(id => ({ id, v: p(id), w: o.lado(id) === venc ? 1 : 0, c3: ((J.stats || {})[id] || {}).c3 || 0 }))
      .sort((x, y) => y.v - x.v || y.w - x.w || y.c3 - x.c3)[0];
    if (mvp) fila.push(item("lat", [mvp.id], "Melhor do jogo", AUTO_DUR.fim, "fim"));
    const a = melhor(J, todos(o, "a"), p), b = melhor(J, todos(o, "b"), p);
    if (a && b) fila.push(item("mu", [a.id, b.id], !J.periodos && Array.isArray(J.sets) ? "Maiores pontuadores" : "Cestinhas do jogo", AUTO_DUR.fim, "fim"));
    const c = o.capitaes || {}; if (c.a && c.b) fila.push(item("mu", [c.a, c.b], "Capitães", AUTO_DUR.fim, "fim"));
    fila.push({ ...item("eq", [], "Fim de jogo", AUTO_DUR.placar, "fim"), eq: "fim" });
    if (o.pats) fila.push(item("pat", [], "Oferecimento", AUTO_DUR.pat, "fim"));
  }
  function passo(o) {
    const cfg = o.cfg || {}, J = o.J, agora = o.agora || Date.now();
    if (!cfg.on || !J || !o.chave) { chave = null; atual = null; fila = []; pend = null; return null; }
    if (o.chave !== chave) { // jogo novo na live: começa a acompanhar daqui (não repete o que já passou)
      chave = o.chave; base = pontos(J); fila = []; atual = null; pend = null; local = {}; qFeito = {}; ultQ = null; ultRest = null;
      fimVisto = J.status === "encerrado"; abreVisto = cfg.abre || null;
      const tot = Object.values(base).reduce((s, v) => s + v, 0);
      if (cfg.ini && !fimVisto && tot === 0 && !feito(chave + ":ini")) { marcar(chave + ":ini"); abertura(o); }
      else if (cfg.abre && agora - cfg.abre < 15000) abertura(o); // tocou em "Abertura agora" logo antes de o overlay abrir
    }
    if ((cfg.abre || null) !== abreVisto) { abreVisto = cfg.abre || null; if (cfg.abre && agora - cfg.abre < 120000) abertura(o); }
    const bir = !J.periodos && Array.isArray(J.sets);
    // set em andamento no biribol (pontos por set = "S1", "S2"...); quarto da mesa no basquete
    const est = J.mesa || null, q = bir ? "S" + Math.max(1, J.sets.length) : est && est.q ? est.q : null;
    // cestas: compara os pontos de cada atleta com a última leitura
    const agoraPts = pontos(J); let quem = null, dq = 0;
    Object.entries(agoraPts).forEach(([id, v]) => { const d = v - (base[id] || 0); if (d > 0) { if (q) { const L = local[q] || (local[q] = {}); L[id] = (L[id] || 0) + d; } if (d > dq) { dq = d; quem = id; } } });
    base = agoraPts;
    if (quem && cfg.pts && !fimVisto && J.status !== "encerrado") {
      const it = item("lt", [quem], bir ? (dq > 1 ? "+" + dq + " pontos" : "Ponto!") : ROT_CESTA[dq] || "+" + dq + " pontos", AUTO_DUR.pt, "pt");
      if (!fila.length && (!atual || atual.tipo === "pt")) { if (atual && agora - atual.em < 4000) pend = it; else { atual = { ...it, id: ++n, em: agora }; pend = null; } }
    }
    // faltando 30 s do quarto (só quando o relógio passa pelos 30 s com o app/overlay acompanhando)
    const ra = est && est.rel ? (() => { const r = est.rel, dd = r.rod ? Math.floor((agora - r.em) / 1000) : 0; return Math.max(0, r.rest - dd); })() : null;
    if (q && ra != null) {
      if (q === ultQ && ultRest != null && ultRest > 30 && ra <= 30 && ra > 0 && !qFeito[q] && cfg.q30) { qFeito[q] = true; fimQuarto(o, q); }
      ultQ = q; ultRest = ra;
    }
    // biribol: fim de cada set (o set que fecha e não encerra o jogo)
    if (bir) {
      const fechados = J.sets.filter((x, i) => x && C.setFechado(x.a || 0, x.b || 0, i)).length;
      if (ultQ != null && fechados > ultQ && J.status !== "encerrado" && cfg.q30) { const sq = "S" + fechados; if (!qFeito[sq]) { qFeito[sq] = true; fimQuarto(o, sq); } }
      ultQ = fechados;
    }
    // fim do jogo
    if (J.status === "encerrado" && !fimVisto) { fimVisto = true; if (cfg.fim) fimJogo(o); }
    else if (J.status !== "encerrado") fimVisto = false;
    // avança a fila (0,7 s de folga entre um card e outro para a saída terminar)
    if (atual && agora >= atual.em + atual.dur * 1000) { atual = null; livre = agora + 700; }
    if (!atual && agora >= livre) {
      if (fila.length) atual = { ...fila.shift(), id: ++n, em: agora };
      else if (pend) { atual = { ...pend, id: ++n, em: agora }; pend = null; }
    } else if (atual && atual.tipo === "pt" && pend && agora - atual.em >= 4000) { atual = { ...pend, id: ++n, em: agora }; pend = null; }
    return atual;
  }
  return { passo, limpar: () => { chave = null; atual = null; fila = []; pend = null; } };
}

/* ---------- animações (estilo TV) ---------- */
const EASE = "cubic-bezier(.2,.85,.25,1)";
const anim = (e, kf, o) => e ? e.animate(kf, { fill: "both", easing: EASE, ...o }) : null;
export function entrar(raiz) {
  const m = raiz.classList.contains("nc-lat") ? "lat" : raiz.classList.contains("nc-mu") ? "mu" : "lt", q = s => raiz.querySelector(s), qa = s => [...raiz.querySelectorAll(s)];
  if (m === "lt") {
    anim(raiz, [{ clipPath: "inset(-400px 100% -200px -200px)" }, { clipPath: "inset(-400px -200px -200px -200px)" }], { duration: 650, fill: "backwards" });
    anim(q(".lt-foto .nc-fw"), [{ transform: "translateY(70px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 600, delay: 260 });
    anim(q(".lt-num span"), [{ transform: "scale(1.8)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 450, delay: 380 });
    anim(q(".lt-nome"), [{ transform: "translateX(-50px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 420 });
    anim(q(".lt-sub"), [{ transform: "translateX(-30px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 520 });
    qa(".lt-st").forEach((e, i) => anim(e, [{ transform: "translateY(30px) scale(.8)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, delay: 560 + i * 90 }));
    anim(q(".lt-tag"), [{ transform: "translateY(30px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, delay: 760 });
    // gaveta abrindo: desliza de dentro da tarja para baixo (com um tranco no fim), depois os números entram
    const gv = q(".lt-gav-in");
    if (gv) {
      anim(gv, [{ transform: "translateY(-104%)" }, { transform: "translateY(6%)", offset: .78 }, { transform: "translateY(-2%)", offset: .9 }, { transform: "none" }], { duration: 760, delay: 1050, easing: "cubic-bezier(.3,.7,.2,1)" });
      qa(".lt-g").forEach((e, i) => anim(e, [{ transform: "translateY(-14px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, delay: 1500 + i * 110 }));
      qa(".lt-bol i").forEach((e, i) => anim(e, [{ transform: "scale(0)" }, { transform: "scale(1.3)", offset: .6 }, { transform: "none" }], { duration: 300, delay: 1650 + i * 60 }));
      qa(".lt-barra i").forEach(e => anim(e, [{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 700, delay: 1800 }));
    }
  } else if (m === "lat") {
    anim(raiz, [{ transform: "translateX(-140%) skewX(-6deg)", opacity: 0 }, { transform: "translateX(6%) skewX(0)", opacity: 1, offset: .75 }, { transform: "none", opacity: 1 }], { duration: 760 });
    anim(q(".lat-foto .nc-fw"), [{ transform: "translateY(90px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 650, delay: 300 });
    anim(q(".lat-marca"), [{ opacity: 0, transform: "scale(1.4)" }, { opacity: 1, transform: "none" }], { duration: 700, delay: 250 });
    anim(q(".lat-nome"), [{ transform: "translateY(40px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 480 });
    anim(q(".lat-rot"), [{ transform: "translateX(60px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 460, delay: 620 });
    qa(".lat-st, .lat-sec").forEach((e, i) => anim(e, [{ transform: "translateY(24px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, delay: 620 + i * 60 }));
  } else {
    anim(q(".mu-a"), [{ transform: "translateX(-520px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 700 });
    anim(q(".mu-b"), [{ transform: "translateX(520px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 700 });
    anim(q(".mu-topo"), [{ transform: "translateY(-60px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 500, delay: 250 });
    anim(q(".mu-vs"), [{ transform: "scale(0) rotate(-200deg)" }, { transform: "scale(1.2) rotate(8deg)", offset: .7 }, { transform: "none" }], { duration: 700, delay: 380 });
    qa(".mu-foto .nc-fw").forEach(e => anim(e, [{ transform: "translateY(90px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 620, delay: 380 }));
    qa(".mu-lin").forEach((e, i) => anim(e, [{ transform: "scaleX(.3)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, delay: 600 + i * 100 }));
    qa(".eq-esc,.eq-ini").forEach((e, i) => anim(e, [{ transform: "scale(.2) rotate(-25deg)", opacity: 0 }, { transform: "scale(1.12) rotate(4deg)", opacity: 1, offset: .7 }, { transform: "none", opacity: 1 }], { duration: 800, delay: 300 + i * 120 }));
    anim(q(".eq-placar"), [{ transform: "scale(.4)", opacity: 0 }, { transform: "scale(1.1)", opacity: 1, offset: .7 }, { transform: "none", opacity: 1 }], { duration: 650, delay: 500 });
    anim(q(".eq-venc"), [{ transform: "translate(-50%,40px) scale(.6)", opacity: 0 }, { transform: "translate(-50%,0)", opacity: 1 }], { duration: 520, delay: 1000 });
    qa(".ncp-it").forEach((e, i) => anim(e, [{ transform: "translateY(40px) scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 300 + i * 110 }));
  }
  anim(q(".nc-of"), [{ transform: "translateY(30px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 900 });
  anim(q(".lt-pat"), [{ transform: "translateX(-40px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 480, delay: 820 });
}
export function sair(raiz) {
  const m = raiz.classList.contains("nc-lat") ? "lat" : raiz.classList.contains("nc-mu") ? "mu" : "lt";
  const kf = m === "lt" ? [{ clipPath: "inset(-400px -200px -200px -200px)", opacity: 1 }, { clipPath: "inset(-400px -200px -200px 100%)", opacity: .6 }]
    : m === "lat" ? [{ transform: "none", opacity: 1 }, { transform: "translateX(-120%)", opacity: 0 }]
    : [{ transform: "translate(-50%,-50%)", opacity: 1 }, { transform: "translate(-50%,-50%) scale(.92)", opacity: 0 }];
  const gv = m === "lt" && raiz.querySelector(".lt-gav-in");
  const fecha = gv ? gv.animate([{ transform: "none" }, { transform: "translateY(-104%)" }], { duration: 380, easing: "cubic-bezier(.6,0,.8,.3)", fill: "forwards" }).finished.catch(() => {}) : Promise.resolve();
  return fecha.then(() => { const a = raiz.animate(kf, { duration: 480, easing: "cubic-bezier(.6,0,.8,.3)", fill: "forwards" }); return a.finished; }).then(() => raiz.remove(), () => raiz.remove());
}

/* ---------- palco 1920x1080 que acompanha o tamanho da janela/caixa ---------- */
export function palco(box) {
  const st = el("div", "nc-palco");
  const ajustar = () => { const w = box.clientWidth || window.innerWidth, hh = box.clientHeight || window.innerHeight; const k = box === document.body ? Math.min(w / 1920, hh / 1080) : w / 1920;
    st.style.transform = "scale(" + k + ")"; if (box !== document.body) box.style.height = Math.round(1080 * k) + "px"; else { st.style.left = Math.round((w - 1920 * k) / 2) + "px"; st.style.top = Math.round((hh - 1080 * k) / 2) + "px"; } };
  box.append(st); ajustar();
  if (window.ResizeObserver) new ResizeObserver(ajustar).observe(box === document.body ? document.documentElement : box); else window.addEventListener("resize", ajustar);
  return st;
}

export function instalarEstilo(doc = document) {
  if (doc.getElementById("nc-css")) return;
  const ln = doc.createElement("link"); ln.rel = "stylesheet"; ln.href = "https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@400;500;600;700&display=swap"; doc.head.append(ln);
  const s = doc.createElement("style"); s.id = "nc-css"; s.textContent = CSS_CARDS; doc.head.append(s);
}

const CSS_CARDS = `
/* estilo TV (clássico): card arredondado com degradê metálico na cor do time */
.nc-lat.nc-tv{filter:none;border-radius:24px;background:repeating-linear-gradient(125deg,rgba(255,255,255,.05) 0 2px,transparent 2px 18px),linear-gradient(165deg,var(--c1l) 0%,var(--c1) 34%,var(--c1d) 70%,rgba(6,7,10,var(--a,1)) 100%);box-shadow:0 0 0 1px rgba(255,255,255,.22),0 0 44px -8px var(--c1g),0 30px 50px rgba(0,0,0,.55)}
.nc-lat.nc-tv::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 2px 0 rgba(255,255,255,.35),inset 0 0 0 2px rgba(255,255,255,.06);pointer-events:none}
.nc-tv .lat-foto{left:0!important;right:0!important;top:-160px!important}
.nc-tv .lat-marca{right:14px!important;top:176px!important}
.nc-tv .lat-topo{left:22px!important;top:22px!important;transform:none!important;justify-content:flex-start!important;max-width:420px!important;padding:0!important;background:none!important;border:0!important;clip-path:none!important}
.nc-tv .lat-topo .nc-esc{width:72px!important;height:72px!important}
.nc-tv .lat-rot{top:116px!important}
.nc-tv .lat-baixo{left:18px!important;right:18px!important;bottom:18px!important;gap:14px!important}
.nc-tv .lat-nome{padding:0 12px!important;text-align:left!important;background:none!important;border:0!important;clip-path:none!important;box-shadow:none!important;text-shadow:0 3px 10px rgba(0,0,0,.6)}
.nc-tv .lat-sub{margin-top:8px!important;color:var(--c2l)!important;opacity:1!important}
.nc-mu.nc-tv .mu-lado{filter:none;border-radius:24px;background:repeating-linear-gradient(125deg,rgba(255,255,255,.05) 0 2px,transparent 2px 18px),linear-gradient(170deg,var(--c1l) 0%,var(--c1) 36%,var(--c1d) 74%,rgba(6,7,10,var(--a,1)) 100%);box-shadow:0 0 0 1px rgba(255,255,255,.22),0 0 44px -8px var(--c1g),0 30px 50px rgba(0,0,0,.55)}
.nc-tv .mu-foto{left:0!important;right:0!important}
.nc-tv .mu-info{left:26px!important;right:26px!important;bottom:22px!important}
.nc-palco{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;pointer-events:none;overflow:visible}
.nc{position:absolute;font-family:Oswald,"Arial Narrow",Arial,sans-serif;color:#fff;-webkit-font-smoothing:antialiased}
.nc *{box-sizing:border-box}
.nc-v,.nc-un,.lt-num span,.lat-marca,.mu-vs,.mu-topo b{font-family:Anton,Impact,"Arial Black",sans-serif;font-weight:400}
.nc-pn{display:block;font-weight:500;letter-spacing:.12em;text-transform:uppercase;opacity:.85}
.nc-un{display:block;text-transform:uppercase;line-height:.92;letter-spacing:.01em;white-space:nowrap;text-shadow:0 3px 0 rgba(0,0,0,.25)}
.nc-fq{position:relative;overflow:visible}
.nc-fw{position:absolute;inset:0}
.nc-img{position:absolute;left:50%;bottom:0;height:118%;width:auto;max-width:none;transform-origin:50% 100%;filter:drop-shadow(0 10px 18px rgba(0,0,0,.45))}
.nc-sil{position:absolute;left:50%;bottom:0;height:92%;transform:translateX(-50%);fill:rgba(255,255,255,.16)}
.nc-esc{object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.4))}
.nc-brilho{position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.22) 47%,rgba(255,255,255,.04) 53%,transparent 62%);background-size:260% 100%;background-position:120% 0;animation:nc-brilho 1.6s .9s ease-out 1 both;mix-blend-mode:screen;border-radius:inherit}
@keyframes nc-brilho{to{background-position:-60% 0}}
.nc-sem-anim .nc-brilho{animation:none;opacity:0}
/* patrocínio: tarja, "oferecido por" e card de oferecimento */
.lt-pat{flex:none;align-self:center;margin-left:16px;height:140px;min-width:170px;max-width:260px;padding:10px 18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:16px;background:#fff;box-shadow:0 0 0 3px var(--c1),0 18px 30px rgba(0,0,0,.45)}
.lt-pat small{font:700 15px Oswald,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#555}
.lt-pat img{max-width:220px;max-height:92px;object-fit:contain}
.nc-of{position:absolute;left:50%;top:calc(100% + 16px);transform:translateX(-50%);display:flex;align-items:center;gap:20px;min-width:440px;max-width:780px;height:86px;padding:8px 26px 8px 10px;border-radius:14px;background:#fff;color:#14161b;box-shadow:0 0 0 3px rgba(255,255,255,.35),0 18px 30px rgba(0,0,0,.5);white-space:nowrap}
.nc-of img{height:70px;max-width:220px;object-fit:contain;flex:none}
.nc-of-tx{display:flex;flex-direction:column;line-height:1.05;min-width:0}
.nc-of-tx small{font:700 16px Oswald,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#777}
.nc-of-tx b{font:600 32px Oswald,sans-serif;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis}
.nc-of-tx em{font:500 18px Oswald,sans-serif;font-style:normal;color:#555;overflow:hidden;text-overflow:ellipsis}
.nc-lat .nc-of{top:auto;bottom:-104px;min-width:0;width:calc(100% + 40px)}
.nc-mu.com-of{top:48%}
.nc-mu.nc-pat{display:flex;flex-direction:column;align-items:center;gap:34px;width:auto;min-width:900px;max-width:1640px;height:auto;padding:150px 70px 60px;border-radius:28px;background:linear-gradient(180deg,rgba(18,21,28,calc(.94*var(--a,1))),rgba(6,7,10,calc(.96*var(--a,1))));box-shadow:0 0 0 1px rgba(255,255,255,.16),0 30px 60px rgba(0,0,0,.55)}
.nc-pat .mu-topo{top:24px}
.ncp-grade{display:flex;flex-wrap:wrap;justify-content:center;gap:26px;max-width:1500px}
.ncp-it{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;width:300px;height:180px;padding:16px;border-radius:18px;background:#fff;box-shadow:0 14px 26px rgba(0,0,0,.4)}
.ncp-it img{max-width:100%;max-height:120px;object-fit:contain}
.ncp-it small{font:600 20px Oswald,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ncp-pouco .ncp-it{width:360px;height:230px}.ncp-pouco .ncp-it img{max-height:160px}
.ncp-um .ncp-it{width:620px;height:340px}.ncp-um .ncp-it img{max-height:260px}
.ncp-sub{font:600 24px Oswald,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#cfd5dd}
/* tarja inferior */
.nc-lt{left:110px;bottom:84px;height:168px;display:flex;align-items:stretch;filter:drop-shadow(0 22px 34px rgba(0,0,0,.6))}
.lt-foto{width:236px;flex:none;border-radius:16px 0 0 16px;background:repeating-linear-gradient(118deg,rgba(255,255,255,.07) 0 3px,transparent 3px 16px),radial-gradient(120% 90% at 50% 100%,var(--c1l),var(--c1) 55%,var(--c1d));clip-path:inset(-90px 0 0 0 round 0 0 0 16px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
.lt-foto .nc-img{height:128%}
.lt-num{width:128px;flex:none;display:flex;align-items:center;justify-content:center;background:linear-gradient(180deg,var(--c2l),var(--c2) 48%,var(--c2d));box-shadow:inset 0 2px 0 rgba(255,255,255,.35),inset 0 -3px 0 rgba(0,0,0,.25)}
.lt-num span{font-size:96px;line-height:1;background:linear-gradient(180deg,#fff 0%,#f1f3f6 45%,#b9c0ca 55%,#fff 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 2px rgba(0,0,0,.45))}
.lt-mid{position:relative;overflow:hidden;min-width:560px;max-width:760px;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:0 40px 0 34px;background:linear-gradient(180deg,rgba(35,40,51,var(--a,1)) 0%,rgba(20,24,32,var(--a,1)) 52%,rgba(10,12,17,var(--a,1)) 100%);box-shadow:inset 0 2px 0 rgba(255,255,255,.12)}
.lt-mid::before{content:"";position:absolute;left:0;right:0;top:0;height:7px;background:linear-gradient(90deg,var(--c1l),var(--c1),var(--c2))}
.lt-nome .nc-pn{font-size:30px}
.lt-nome .nc-un{font-size:76px}
.lt-sub{display:flex;align-items:center;gap:12px;font-size:25px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#d9dde4}
.lt-sub .nc-esc{width:38px;height:38px}
.lt-stats{display:flex;border-radius:0 16px 16px 0;overflow:hidden;background:linear-gradient(180deg,var(--c1l),var(--c1) 50%,var(--c1d));box-shadow:inset 0 2px 0 rgba(255,255,255,.3),0 0 34px -6px var(--c1g)}
.lt-st{width:138px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-left:1px solid rgba(255,255,255,.2)}
.lt-st:first-child{border-left:0}
.lt-st .nc-v{font-size:70px;line-height:1;text-shadow:0 3px 0 rgba(0,0,0,.3)}
.lt-st small{font-size:21px;font-weight:600;letter-spacing:.22em;opacity:.9}
.nc-lt.com-gav{bottom:150px}
.lt-gav{position:absolute;left:364px;right:0;top:100%;height:86px;overflow:hidden;pointer-events:none}
.lt-gav-in{height:78px;margin-top:0;display:flex;border-radius:0 0 16px 16px;background:linear-gradient(180deg,rgba(14,17,24,var(--a,1)),rgba(26,30,40,var(--a,1)));box-shadow:inset 0 6px 10px -4px rgba(0,0,0,.7),inset 0 -3px 0 var(--c1);border-top:2px solid rgba(255,255,255,.08)}
.lt-g{flex:1 1 auto;min-width:0;position:relative;display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto auto;column-gap:10px;row-gap:4px;align-content:center;align-items:center;padding:0 14px;border-left:1px solid rgba(255,255,255,.12)}
.lt-g:first-child{border-left:0}
.lt-g .nc-v{grid-row:1/3;font-size:42px;line-height:1;color:#fff}
.lt-g small{font-size:13px;font-weight:700;letter-spacing:.08em;color:#c9ced8;line-height:1.15}
.lt-gsub{font-style:normal;font-size:14px;color:#9aa3b2;white-space:nowrap}
.lt-bol{display:flex;gap:6px}
.lt-bol i{width:13px;height:13px;border-radius:50%;background:rgba(255,255,255,.18);box-shadow:inset 0 1px 2px rgba(0,0,0,.5)}
.lt-bol i.on{background:var(--c2l);box-shadow:0 0 8px var(--c2)}
.lt-bol i.alerta{background:#ff3b3b;box-shadow:0 0 10px #ff3b3b}
.lt-barra{display:block;height:8px;border-radius:4px;background:rgba(255,255,255,.14);overflow:hidden;width:100%}
.lt-barra i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,var(--c2),var(--c2l));transform-origin:left;transition:width .6s}
.lt-tag{position:absolute;left:236px;top:-44px;height:44px;display:flex;align-items:center;padding:0 26px 0 20px;font-size:24px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#111;background:linear-gradient(180deg,var(--c2l),var(--c2));clip-path:polygon(0 0,100% 0,calc(100% - 18px) 100%,0 100%)}
/* card lateral */
.nc-lat{left:96px;top:190px;width:470px;height:780px;filter:drop-shadow(0 0 22px var(--c1g)) drop-shadow(0 26px 30px rgba(0,0,0,.55))}
/* moldura de figurinha: prata escovada com cantos chanfrados, fundo na cor do time e faixas diagonais nas laterais */
.nc-moldura,.nc-fundo,.nc-faixas{position:absolute;pointer-events:none}
.nc-moldura{opacity:var(--a,1);inset:0;clip-path:polygon(40px 0,calc(100% - 40px) 0,100% 40px,100% calc(100% - 40px),calc(100% - 40px) 100%,40px 100%,0 calc(100% - 40px),0 40px);background:linear-gradient(135deg,#fbfcfd 0%,#c3c9d1 18%,#eef1f4 34%,#8e959e 50%,#dfe3e8 66%,#a9b0b9 82%,#f4f6f8 100%)}
.nc-fundo{inset:11px;clip-path:polygon(32px 0,calc(100% - 32px) 0,100% 32px,100% calc(100% - 32px),calc(100% - 32px) 100%,32px 100%,0 calc(100% - 32px),0 32px);background:repeating-linear-gradient(125deg,rgba(255,255,255,.05) 0 2px,transparent 2px 18px),linear-gradient(165deg,var(--c1l) 0%,var(--c1) 34%,var(--c1d) 70%,rgba(6,7,10,var(--a,1)) 100%);box-shadow:inset 0 0 40px rgba(0,0,0,.45)}
.nc-faixas{inset:11px;clip-path:polygon(32px 0,calc(100% - 32px) 0,100% 32px,100% calc(100% - 32px),calc(100% - 32px) 100%,32px 100%,0 calc(100% - 32px),0 32px);background:repeating-linear-gradient(135deg,var(--c2) 0 10px,transparent 10px 26px) left 170px/22px 150px no-repeat,repeating-linear-gradient(45deg,var(--c2) 0 10px,transparent 10px 26px) right 170px/22px 150px no-repeat,repeating-linear-gradient(45deg,var(--c1l) 0 10px,transparent 10px 26px) left calc(100% - 210px)/22px 120px no-repeat,repeating-linear-gradient(135deg,var(--c1l) 0 10px,transparent 10px 26px) right calc(100% - 210px)/22px 120px no-repeat;opacity:.9}
.nc-lat .nc-brilho,.mu-lado .nc-brilho{inset:11px;clip-path:polygon(32px 0,calc(100% - 32px) 0,100% 32px,100% calc(100% - 32px),calc(100% - 32px) 100%,32px 100%,0 calc(100% - 32px),0 32px);border-radius:0}
.lat-foto{position:absolute;left:11px;right:11px;top:-150px;height:580px;clip-path:inset(-200px 0 0 0);-webkit-mask-image:linear-gradient(180deg,#000 82%,transparent);mask-image:linear-gradient(180deg,#000 82%,transparent)}
.lat-marca{position:absolute;right:20px;top:200px;font-size:300px;line-height:.8;color:rgba(255,255,255,.12);z-index:0}
.lat-foto .nc-fw{z-index:1}
.lat-foto .nc-img,.mu-foto .nc-img{height:100%;top:auto}
.lat-topo{position:absolute;left:50%;top:0;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;gap:10px;z-index:2;max-width:360px;padding:6px 26px 8px;background:linear-gradient(180deg,rgba(27,31,39,var(--a,1)),rgba(10,12,16,var(--a,1)));border:2px solid #cfd4da;border-top:0;clip-path:polygon(0 0,100% 0,calc(100% - 18px) 100%,18px 100%)}
.lat-topo .nc-esc{width:46px;height:46px}
.lat-eq{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:22px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;text-shadow:0 2px 6px rgba(0,0,0,.6)}
.lat-rot{position:absolute;right:-14px;top:96px;z-index:3;padding:8px 22px;font-size:24px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#111;background:linear-gradient(180deg,var(--c2l),var(--c2));border-radius:6px 0 0 6px;box-shadow:0 6px 14px rgba(0,0,0,.4)}
.lat-rot::after{content:"";position:absolute;right:0;bottom:-14px;border-left:14px solid var(--c2d);border-bottom:14px solid transparent}
.lat-baixo{position:absolute;left:26px;right:26px;bottom:28px;z-index:2;display:flex;flex-direction:column;gap:12px}
.lat-nome{position:relative;padding:8px 18px 10px;text-align:center;text-shadow:0 3px 10px rgba(0,0,0,.5);background:linear-gradient(180deg,var(--c1l),var(--c1) 55%,var(--c1d));border:2px solid #d8dde3;clip-path:polygon(14px 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,14px 100%,0 50%);box-shadow:inset 0 2px 0 rgba(255,255,255,.35)}
.lat-nome .nc-pn{font-size:30px}
.lat-nome .nc-un{font-size:84px}
.lat-sub{display:block;margin-top:4px;font-size:22px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#fff;opacity:.9}
.lat-box{padding:14px 16px 16px;border-radius:16px;background:linear-gradient(180deg,rgba(0,0,0,calc(.5*var(--a,1))),rgba(0,0,0,calc(.7*var(--a,1))));box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.lat-sec{display:flex;align-items:center;gap:10px;margin:2px 0 6px;font-size:17px;font-weight:600;letter-spacing:.24em;text-transform:uppercase;color:var(--c2l)}
.lat-sec::after{content:"";flex:1;height:2px;background:linear-gradient(90deg,var(--c2),transparent)}
.lat-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px}
.lat-st{display:flex;flex-direction:column;align-items:center;padding:6px 0;border-radius:10px;background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.02))}
.lat-st .nc-v{font-size:52px;line-height:1}
.lat-st small{font-size:17px;font-weight:600;letter-spacing:.2em;opacity:.85}
/* matchup */
.nc-eq .mu-lado{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;height:600px;padding:30px 24px}
.eq-escbox{width:300px;height:300px;display:flex;align-items:center;justify-content:center;position:relative;z-index:2}
.eq-esc{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 14px 22px rgba(0,0,0,.55))}
.eq-ini{font-family:Anton,Impact,sans-serif;font-size:220px;color:#fff;opacity:.9}
.eq-nome{position:relative;z-index:2;font-family:Anton,Impact,sans-serif;font-weight:400;color:#fff;text-transform:uppercase;letter-spacing:.02em;text-align:center;line-height:1.05;text-shadow:0 4px 14px rgba(0,0,0,.6)}
.eq-perd{filter:grayscale(.75) brightness(.6)!important}
.eq-venc{position:absolute;left:50%;bottom:-34px;transform:translateX(-50%);z-index:3;padding:12px 34px;border-radius:40px;font:700 30px Oswald,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#1a1300;background:linear-gradient(180deg,#ffe47a,#f1b80d 60%,#c98d00);box-shadow:0 10px 26px rgba(0,0,0,.5),0 0 30px rgba(255,200,40,.55);white-space:nowrap}
.eq-centro{padding:110px 26px 40px;text-align:center;color:#fff}
.eq-sub{font:600 26px Oswald,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#cfd5dd;margin-top:10px;white-space:pre-line}
.eq-fim{font:600 26px Oswald,sans-serif;letter-spacing:.3em;text-transform:uppercase;color:#cfd5dd;margin-top:-60px;margin-bottom:12px}
.eq-placar{display:flex;align-items:center;justify-content:center;gap:28px;font-family:Anton,Impact,sans-serif}
.eq-placar b{font-size:170px;line-height:1;font-weight:400;color:rgba(255,255,255,.6)}
.eq-placar b.lider{color:#fff;text-shadow:0 0 30px rgba(255,255,255,.35)}
.eq-placar span{font-size:60px;color:#8e959f}
.eq-sets{margin-top:18px;font:600 30px Oswald,sans-serif;letter-spacing:.08em;color:#e3e7ec}
.nc-mu{left:50%;top:52%;transform:translate(-50%,-50%);width:1560px;height:760px;display:grid;grid-template-columns:500px 1fr 500px;align-items:end}
.mu-topo{position:absolute;left:50%;top:-78px;transform:translateX(-50%);text-align:center;white-space:nowrap}
.mu-topo b{display:block;font-size:64px;letter-spacing:.04em;text-transform:uppercase;background:linear-gradient(180deg,#fff 0%,#eef1f5 45%,#a8b0bb 55%,#fff 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 6px rgba(0,0,0,.7))}
.mu-lado{position:relative;height:640px;filter:drop-shadow(0 0 22px var(--c1g)) drop-shadow(0 26px 30px rgba(0,0,0,.55))}
.mu-foto{position:absolute;left:11px;right:11px;top:-180px;height:610px;clip-path:inset(-200px 0 0 0);-webkit-mask-image:linear-gradient(180deg,#000 80%,transparent);mask-image:linear-gradient(180deg,#000 80%,transparent)}
.mu-foto .lat-marca{top:200px}
.mu-b .lat-marca{right:auto;left:14px}
.mu-info{position:absolute;left:38px;right:38px;bottom:34px;z-index:2;text-shadow:0 3px 10px rgba(0,0,0,.6)}
.mu-b .mu-info{text-align:right}
.mu-info .nc-pn{font-size:28px}.mu-info .nc-un{font-size:74px}
.mu-nome .lat-sub{display:block;margin-top:6px;font-size:22px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--c2l)}
.mu-eq{display:flex;align-items:center;gap:10px;margin-top:10px;font-size:22px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}
.mu-b .mu-eq{justify-content:flex-end}
.mu-eq .nc-esc{width:46px;height:46px}
.mu-centro{position:relative;align-self:center;margin:0 28px;padding:96px 26px 26px;border-radius:22px;background:linear-gradient(180deg,rgba(18,21,28,calc(.92*var(--a,1))),rgba(6,7,10,calc(.95*var(--a,1))));box-shadow:0 0 0 1px rgba(255,255,255,.14),0 26px 44px rgba(0,0,0,.55)}
.mu-vs{position:absolute;left:50%;top:-58px;margin-left:-62px;width:124px;height:124px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:56px;color:#1a1d24;background:linear-gradient(180deg,#fdfdfd 0%,#d5d9df 46%,#8e959f 54%,#e9ecf0 100%);box-shadow:0 0 0 4px rgba(255,255,255,.25),0 10px 24px rgba(0,0,0,.6)}
.mu-lin{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:6px 14px;padding:10px 0 12px;border-top:1px solid rgba(255,255,255,.1);transform-origin:50% 50%}
.mu-lin:first-of-type{border-top:0}
.mu-va,.mu-vb{font-size:64px;line-height:1;color:rgba(255,255,255,.62)}
.mu-va{text-align:left}.mu-vb{text-align:right}
.mu-lin .lider{color:#fff;text-shadow:0 0 18px rgba(255,255,255,.55)}
.mu-rot{font-size:21px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:#cfd5dd;text-align:center}
.mu-barra{grid-column:1/-1;display:flex;gap:4px;height:8px}
.mu-barra i{border-radius:4px;min-width:4px}
`;
