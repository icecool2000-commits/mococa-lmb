// Conteúdo para as redes: artes do fim de cada jogo (resultado no story e no feed, craque do jogo, classificação e chave
// atualizadas) e "melhores momentos" (lances marcados com ⭐ durante a live → links do YouTube no minuto certo e cortes
// do arquivo da gravação, feitos no próprio aparelho). Mesmo arquivo nos apps (Mococa LMB em js/).
import * as C from "./torneio-core.js";

const FONTES = "https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@500;600;700&display=swap";
async function fontes() {
  if (!document.querySelector('link[data-soc-fontes]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = FONTES; l.dataset.socFontes = "1"; document.head.append(l); }
  try { await Promise.race([Promise.all(["120px Anton", "600 40px Oswald", "700 40px Oswald", "500 40px Oswald"].map(f => document.fonts.load(f))), new Promise(ok => setTimeout(ok, 4000))]); } catch (e) { /* segue com a fonte do sistema */ }
}
const img = src => !src ? Promise.resolve(null) : new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const hex2 = h => { const m = String(h || "").trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i); if (!m) return [40, 40, 48]; let x = m[1]; if (x.length === 3) x = x.split("").map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); };
const rgb = (c, a = 1) => "rgba(" + c.join(",") + "," + a + ")";
const mist = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const luz = c => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const ANTON = "Anton, Impact, 'Arial Black', sans-serif", OSW = "Oswald, 'Arial Narrow', Arial, sans-serif";
function caber(g, txt, maxW, size, peso, fam) { let s = size; do { g.font = (peso ? peso + " " : "") + s + "px " + fam; if (g.measureText(txt).width <= maxW) break; s -= 2; } while (s > 12); return s; }
function texto(g, txt, x, y, maxW, size, o = {}) {
  txt = String(txt ?? ""); const s = caber(g, txt, maxW, size, o.peso || "", o.fam || OSW);
  g.fillStyle = o.cor || "#fff"; g.textAlign = o.al || "center"; g.textBaseline = o.base || "alphabetic";
  if (o.sombra) { g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = o.sombra; g.shadowOffsetY = o.sombra / 3; }
  g.fillText(txt, x, y); g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0; return s;
}
function conter(g, im, x, y, w, h) { if (!im) return; const k = Math.min(w / im.width, h / im.height); const dw = im.width * k, dh = im.height * k; g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); }
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fundo(g, W, H, m) {
  const e = hex2(m.escura), c = hex2(m.cor), gr = g.createLinearGradient(0, 0, W * 0.3, H);
  gr.addColorStop(0, rgb(mist(c, e, 0.35))); gr.addColorStop(0.55, rgb(e)); gr.addColorStop(1, rgb(mist(e, [0, 0, 0], 0.55)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.06; g.strokeStyle = "#fff"; g.lineWidth = 3; for (let x = -H; x < W; x += 34) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H * 0.6, 0); g.stroke(); } g.restore();
  const v = g.createRadialGradient(W / 2, H * 0.45, W * 0.2, W / 2, H * 0.5, W * 0.95); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.45)"); g.fillStyle = v; g.fillRect(0, 0, W, H);
  g.fillStyle = m.destaque || "#f6d20b"; g.fillRect(0, 0, W, 14); g.fillStyle = m.cor || "#1597dc"; g.fillRect(0, 14, W, 6);
}
async function cabecalho(g, W, x, m, tit, sub) {
  const lg = await img(x.logo || m.logo); if (lg) { g.save(); rr(g, 50, 56, 128, 128, 22); g.fillStyle = "#fff"; g.fill(); g.restore(); conter(g, lg, 58, 64, 112, 112); }
  texto(g, tit, lg ? 200 : W / 2, 112, W - (lg ? 250 : 100), 46, { peso: 700, al: lg ? "left" : "center" });
  texto(g, sub, lg ? 200 : W / 2, 162, W - (lg ? 250 : 100), 30, { peso: 500, al: lg ? "left" : "center", cor: "rgba(255,255,255,.75)" });
}
async function faixaPat(g, W, H, pats, m) {
  const ps = (pats || []).filter(p => p && p.logo).slice(0, 6);
  if (!ps.length) { texto(g, m.titulo || "", W / 2, H - 50, W - 120, 28, { peso: 600, cor: "rgba(255,255,255,.6)" }); return; }
  const hb = 150; g.fillStyle = "#fff"; g.fillRect(0, H - hb, W, hb); g.fillStyle = m.destaque || "#f6d20b"; g.fillRect(0, H - hb, W, 6);
  texto(g, "OFERECIMENTO", W / 2, H - hb + 38, W, 22, { peso: 700, cor: "#777" });
  const ims = await Promise.all(ps.map(p => img(p.logo))), n = ims.length, cw = Math.min(260, (W - 80) / n);
  ims.forEach((im, i) => conter(g, im, (W - cw * n) / 2 + i * cw + 12, H - hb + 52, cw - 24, 84));
}
function escudoOuInicial(g, im, nome, cx, cy, r, cor) {
  if (im) { g.save(); g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 24; conter(g, im, cx - r, cy - r, r * 2, r * 2); g.restore(); return; }
  g.beginPath(); g.arc(cx, cy, r * 0.9, 0, Math.PI * 2); g.fillStyle = cor || "#444"; g.fill(); g.lineWidth = 8; g.strokeStyle = "rgba(255,255,255,.7)"; g.stroke();
  texto(g, (nome || "?").trim().slice(0, 1).toUpperCase(), cx, cy + r * 0.38, r * 1.4, r, { fam: ANTON });
}
const blobDe = c => new Promise(ok => c.toBlob(ok, "image/jpeg", 0.9));
const tela = (W, H) => { const c = document.createElement("canvas"); c.width = W; c.height = H; return [c, c.getContext("2d")]; };

/* ---------- dados do jogo ---------- */
// x = { T, jogos, j, esporte, marca, fotoDe(aid) → Promise<url|null>, pats: [{ nome, logo }], hashtags }
function dadosJogo(x) {
  const { T, j, esporte } = x, BIR = esporte === "biribol", r = C.resultado(esporte, j);
  const eq = id => (T.equipes || []).find(e => e.id === id) || { nome: "—", atletas: [] };
  const A = eq(j.a), B = eq(j.b), et = (T.etapas || [])[j.etapa] || {};
  const parc = BIR ? (j.sets || []).filter(s => s && (s.a || s.b)).map(s => (s.a || 0) + "–" + (s.b || 0))
    : (j.periodos || []).filter(p => p && (p.a || p.b) && p.n !== "BO").map(p => (p.n || "") + " " + (p.a || 0) + "–" + (p.b || 0));
  const atl = aid => { for (const e of [A, B]) { const a = (e.atletas || []).find(z => z.id === aid); if (a) return { ...a, eq: e }; } return null; };
  const st = j.stats || {}, p = id => (st[id] && st[id].p) || 0, ladoV = r.venc === j.a ? "a" : r.venc === j.b ? "b" : null;
  const cand = Object.keys(st).map(id => ({ id, a: atl(id), v: p(id), w: (atl(id) || {}).eq === (ladoV === "a" ? A : ladoV === "b" ? B : null) ? 1 : 0, x: ((st[id] || {}).c3 || 0) + ((st[id] || {}).b || 0) }))
    .filter(c => c.a && c.v > 0).sort((a, b) => b.v - a.v || b.w - a.w || b.x - a.x);
  const mvp = cand[0] || null;
  const data = (() => { const s = j.data || et.data; if (!s) return ""; const [y, mm, d] = s.split("-"); return d + "/" + mm + "/" + y; })();
  return { BIR, r, A, B, et, parc, mvp, st, data, fase: j.faseNome || "", venc: ladoV, pa: BIR ? r.sa : r.pa, pb: BIR ? r.sb : r.pb };
}
const corEq = (e, pad) => e && e.cor1 ? e.cor1 : pad;

/* ---------- arte do resultado (feed 1080x1350 ou story 1080x1920) ---------- */
async function arteResultado(x, d, story) {
  const W = 1080, H = story ? 1920 : 1350, [c, g] = tela(W, H), m = x.marca || {};
  fundo(g, W, H, m);
  await cabecalho(g, W, { logo: x.T.logo }, m, x.T.nome || "", [d.fase, d.data].filter(Boolean).join(" · "));
  const y0 = story ? 420 : 270;
  g.save(); rr(g, W / 2 - 230, y0 - 64, 460, 84, 42); g.fillStyle = m.destaque || "#f6d20b"; g.fill(); g.restore();
  texto(g, "FIM DE JOGO", W / 2, y0 - 6, 420, 50, { fam: ANTON, cor: luz(hex2(m.destaque)) > 0.6 ? "#111" : "#fff" });
  const [ea, eb] = await Promise.all([img(d.A.escudo), img(d.B.escudo)]), ye = y0 + (story ? 300 : 190), r = story ? 170 : 110;
  escudoOuInicial(g, ea, d.A.nome, W * 0.25, ye, r, corEq(d.A, "#555")); escudoOuInicial(g, eb, d.B.nome, W * 0.75, ye, r, corEq(d.B, "#555"));
  texto(g, d.A.nome.toUpperCase(), W * 0.25, ye + r + (story ? 64 : 56), W * 0.46, story ? 46 : 40, { peso: 700, sombra: 8 });
  texto(g, d.B.nome.toUpperCase(), W * 0.75, ye + r + (story ? 64 : 56), W * 0.46, story ? 46 : 40, { peso: 700, sombra: 8 });
  const yp = ye + r + (story ? 330 : 236), sz = story ? 260 : 200;
  const dourado = m.destaque || "#f6d20b";
  texto(g, String(d.pa), W * 0.3, yp, 380, sz, { fam: ANTON, cor: d.venc === "a" ? dourado : "#fff", sombra: 16 });
  texto(g, "x", W / 2, yp - sz * 0.25, 120, sz * 0.4, { fam: ANTON, cor: "rgba(255,255,255,.6)" });
  texto(g, String(d.pb), W * 0.7, yp, 380, sz, { fam: ANTON, cor: d.venc === "b" ? dourado : "#fff", sombra: 16 });
  let y = yp + (story ? 80 : 66);
  if (d.parc.length) { texto(g, (d.BIR ? "Sets: " : "") + d.parc.join("   ·   "), W / 2, y, W - 120, 34, { peso: 500, cor: "rgba(255,255,255,.8)" }); y += story ? 70 : 60; }
  if (d.venc) { texto(g, "VITÓRIA DE " + (d.venc === "a" ? d.A : d.B).nome.toUpperCase(), W / 2, y, W - 100, 48, { peso: 700, cor: dourado }); y += story ? 80 : 60; }
  else if (d.r.empate) { texto(g, "EMPATE", W / 2, y, W - 100, 48, { peso: 700, cor: dourado }); y += story ? 80 : 60; }
  if (d.mvp) {
    const s = d.st[d.mvp.id] || {}, det = d.BIR ? [s.p + " pts", s.b ? s.b + " bloq." : "", s.as ? s.as + " assist." : ""] : [s.p + " pts", s.c3 ? s.c3 + " de 3" : "", s.as ? s.as + " assist." : ""];
    const yb = story ? Math.max(y + 60, H - 560) : Math.min(H - 150 - 136, Math.max(y + 6, H - 330)), hb = 120;
    g.save(); rr(g, 70, yb, W - 140, hb, 24); g.fillStyle = "rgba(0,0,0,.35)"; g.fill(); g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.25)"; g.stroke(); g.restore();
    texto(g, "⭐ DESTAQUE", 110, yb + 48, 300, 28, { peso: 700, al: "left", cor: dourado });
    texto(g, d.mvp.a.nome + " · " + det.filter(Boolean).join(" · "), 110, yb + 94, W - 220, 38, { peso: 600, al: "left" });
  }
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
/* ---------- craque do jogo (1080x1350) ---------- */
async function arteCraque(x, d) {
  if (!d.mvp) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, a = d.mvp.a, s = d.st[d.mvp.id] || {};
  const cor = hex2(a.eq.cor1 || m.cor), cor2 = hex2(a.eq.cor2 || m.destaque);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, rgb(mist(cor, [255, 255, 255], 0.12))); gr.addColorStop(0.55, rgb(cor)); gr.addColorStop(1, rgb(mist(cor, [0, 0, 0], 0.7)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.08; g.strokeStyle = "#fff"; g.lineWidth = 4; for (let k = -H; k < W; k += 40) { g.beginPath(); g.moveTo(k, H); g.lineTo(k + H * 0.5, 0); g.stroke(); } g.restore();
  // número gigante atrás
  g.save(); g.globalAlpha = 0.14; texto(g, a.num != null && a.num !== "" ? String(a.num) : "★", W * 0.62, 900, 900, 760, { fam: ANTON }); g.restore();
  const foto = x.fotoDe ? await img(await x.fotoDe(a.id).catch(() => null)) : null;
  if (foto) { const hh = 980, k = hh / foto.height, w = foto.width * k; g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 40; g.drawImage(foto, W * 0.58 - w / 2, H - 330 - hh + 40, w, hh); g.restore(); }
  else { g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(W * 0.6, 560, 230, 0, Math.PI * 2); g.fill(); texto(g, (a.nome || "?").slice(0, 1).toUpperCase(), W * 0.6, 650, 300, 260, { fam: ANTON, cor: "rgba(255,255,255,.5)" }); }
  // título
  g.save(); rr(g, 50, 60, 560, 96, 20); g.fillStyle = rgb(cor2); g.fill(); g.restore();
  texto(g, "CRAQUE DO JOGO", 330, 128, 520, 62, { fam: ANTON, cor: luz(cor2) > 0.6 ? "#111" : "#fff" });
  texto(g, [d.A.nome + " " + d.pa + " x " + d.pb + " " + d.B.nome].join(""), 56, 206, W * 0.62, 30, { peso: 600, al: "left", cor: "rgba(255,255,255,.85)" });
  texto(g, x.T.nome || "", 56, 248, W * 0.62, 26, { peso: 500, al: "left", cor: "rgba(255,255,255,.65)" });
  // nome + stats na base
  const sombra = g.createLinearGradient(0, H - 520, 0, H); sombra.addColorStop(0, "rgba(0,0,0,0)"); sombra.addColorStop(1, "rgba(0,0,0,.85)"); g.fillStyle = sombra; g.fillRect(0, H - 520, W, 520);
  // "João Pedro (Pepe)": nome em cima, apelido grande; senão o sobrenome grande
  const ap = String(a.nome || "").trim().match(/^(.*?)\s*\((.+)\)\s*$/), partes = String(ap ? ap[1] : a.nome || "").trim().split(/\s+/);
  const un = ap ? "“" + ap[2] + "”" : partes.length > 1 ? partes.pop() : partes[0], pn = ap ? ap[1] : partes.length ? partes.join(" ") : "";
  if (pn) texto(g, pn.toUpperCase(), 60, H - 352, W - 120, 44, { peso: 500, al: "left" });
  texto(g, un.toUpperCase(), 56, H - 236, W - 110, 120, { fam: ANTON, al: "left", sombra: 10 });
  const esc = await img(a.eq.escudo); if (esc) conter(g, esc, W - 190, H - 360, 130, 130);
  const itens = d.BIR ? [["PTS", s.p || 0], ["BLOQ", s.b || 0], ["AST", s.as || 0]] : [["PTS", s.p || 0], ["3PT", s.c3 || 0], ["AST", s.as || 0], ["TOCOS", s.b || 0]];
  const bw = (W - 120 - (itens.length - 1) * 16) / itens.length;
  itens.forEach(([r2, v], i) => { const bx = 60 + i * (bw + 16), by = H - 200; g.save(); rr(g, bx, by, bw, 150, 18); g.fillStyle = "rgba(255,255,255,.12)"; g.fill(); g.restore();
    texto(g, String(v), bx + bw / 2, by + 98, bw - 20, 84, { fam: ANTON, cor: rgb(cor2) }); texto(g, r2, bx + bw / 2, by + 136, bw - 20, 26, { peso: 700, cor: "rgba(255,255,255,.8)" }); });
  const of = (x.pats || [])[0];
  if (of && of.logo) { const lg = await img(of.logo); g.save(); rr(g, W - 330, 50, 280, 110, 16); g.fillStyle = "#fff"; g.fill(); g.restore(); texto(g, "OFERECIDO POR", W - 190, 76, 260, 16, { peso: 700, cor: "#777" }); conter(g, lg, W - 320, 84, 260, 68); }
  return c;
}
/* ---------- classificação (1080x1350) ---------- */
function tabelaDoJogo(x) {
  const { T, jogos, j, esporte } = x, et = (T.etapas || [])[j.etapa] || {}, js = jogos.filter(z => z.etapa === j.etapa);
  const nome = id => ((T.equipes || []).find(e => e.id === id) || {}).nome || "—";
  if (j.fase === "grupo") {
    const gs = C.gruposDe(et), out = [];
    const idx = gs.length > 2 ? [j.grupo] : gs.map((_, i) => i); // até 2 grupos inteiros; com mais, só o grupo do jogo
    idx.forEach(gi => { const g = gs[gi]; if (!g) return; const jg = js.filter(z => z.fase === "grupo" && z.grupo === gi);
      out.push({ titulo: gs.length > 1 ? "Grupo " + C.letraGrupo(gi) : et.formato === "todos" ? "Classificação" : "Grupo", rows: C.classificacao(esporte, g, jg, nome) }); });
    return out;
  }
  if (j.fase === "serie" && et.series && et.series[j.serie]) {
    const eqs = et.series[j.serie].equipes || [], jg = js.filter(z => z.serie === j.serie && z.fase === "serie");
    return [{ titulo: C.SERIES[j.serie] || "Série", rows: C.classificacao(esporte, eqs, jg, nome) }];
  }
  return [];
}
async function arteClassificacao(x, d) {
  const tabs = tabelaDoJogo(x); if (!tabs.length) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, BIR = d.BIR, pts = BIR && C.REGRA.pontosSets;
  fundo(g, W, H, m);
  await cabecalho(g, W, { logo: x.T.logo }, m, "CLASSIFICAÇÃO", [x.T.nome, d.et.nome].filter(Boolean).join(" · "));
  const nr = tabs.reduce((s, t) => s + t.rows.length, 0), cab = pts ? ["P", "J", "V", "D", "SG"] : BIR ? ["J", "V", "D", "SG", "PF"] : ["J", "V", "E", "D", "SG"];
  const espaco = H - 260 - 180 - tabs.length * 70, lh = Math.max(48, Math.min(86, espaco / Math.max(1, nr)));
  let y = 250; const xNum = W - 60 - cab.length * 92;
  const escs = {}; await Promise.all((x.T.equipes || []).map(async e => { escs[e.id] = await img(e.escudo); }));
  for (const t of tabs) {
    texto(g, t.titulo.toUpperCase(), 60, y + 40, 600, 34, { peso: 700, al: "left", cor: m.destaque || "#f6d20b" });
    cab.forEach((k, i) => texto(g, k, xNum + i * 92 + 46, y + 40, 90, 26, { peso: 700, cor: "rgba(255,255,255,.7)" }));
    y += 60;
    t.rows.forEach((r, i) => {
      const atual = r.eid === x.j.a || r.eid === x.j.b;
      g.save(); rr(g, 50, y, W - 100, lh - 8, 14); g.fillStyle = atual ? "rgba(255,255,255,.18)" : i % 2 ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.1)"; g.fill(); g.restore();
      const cy = y + (lh - 8) / 2;
      texto(g, (i + 1) + "º", 96, cy + 12, 70, Math.min(36, lh * 0.5), { peso: 700, cor: i < 3 ? (m.destaque || "#f6d20b") : "#fff" });
      const e = (x.T.equipes || []).find(z => z.id === r.eid) || {}, es = escs[r.eid], s = lh - 22;
      if (es) conter(g, es, 140, cy - s / 2, s, s);
      texto(g, e.nome || "—", 140 + (es ? s + 16 : 0), cy + 12, xNum - 160 - (es ? s + 16 : 0), Math.min(36, lh * 0.48), { peso: 600, al: "left" });
      const vals = pts ? [r.pg, r.j, r.v, r.d, (r.saldo > 0 ? "+" : "") + r.saldo] : BIR ? [r.j, r.v, r.d, (r.saldo > 0 ? "+" : "") + r.saldo, r.pf] : [r.j, r.v, r.e, r.d, (r.saldo > 0 ? "+" : "") + r.saldo];
      vals.forEach((v, k) => texto(g, String(v), xNum + k * 92 + 46, cy + 12, 88, Math.min(34, lh * 0.46), { fam: k === 0 && pts ? ANTON : OSW, peso: k === 0 && pts ? "" : 600 }));
      y += lh;
    });
    y += 24;
  }
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
/* ---------- chave do mata-mata (1080x1350) ---------- */
function chaveDoJogo(x) {
  const { jogos, j } = x, js = jogos.filter(z => z.etapa === j.etapa);
  const mesma = z => (j.serie == null ? z.serie == null : z.serie === j.serie);
  const mj = js.filter(z => z.fase === "mata" && mesma(z));
  if (mj.length) {
    const princ = mj.filter(z => !z.perd), rods = [...new Set(princ.map(z => z.rodada))].sort((a, b) => a - b);
    return { cols: rods.map(r => princ.filter(z => z.rodada === r).sort((a, b) => a.ordem - b.ordem)), titulos: rods.map(r => (princ.find(z => z.rodada === r) || {}).faseNome || ""), terc: mj.find(z => z.perd) || null };
  }
  const lj = js.filter(z => z.fase === "livre");
  if (lj.length) { const rl = C.rodadasLivre(lj); return { cols: rl.cols, titulos: rl.titulos, terc: rl.terc }; }
  return null;
}
async function arteChave(x, d) {
  const ch = chaveDoJogo(x); if (!ch || !ch.cols.length) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, esp = x.esporte, T = x.T;
  fundo(g, W, H, m);
  await cabecalho(g, W, { logo: T.logo }, m, "CHAVE " + (x.j.serie != null ? "· " + (C.SERIES[x.j.serie] || "").toUpperCase() : "DO MATA-MATA"), [T.nome, d.et.nome].filter(Boolean).join(" · "));
  const escs = {}; await Promise.all((T.equipes || []).map(async e => { escs[e.id] = await img(e.escudo); }));
  const nome = id => ((T.equipes || []).find(e => e.id === id) || {}).nome;
  const nc = ch.cols.length, top = 270, bottom = H - (ch.terc ? 430 : 240), gap = 26, cw = (W - 80 - gap * (nc - 1)) / nc;
  const pos = [];
  ch.cols.forEach((col, ci) => {
    const x0 = 40 + ci * (cw + gap); texto(g, (ch.titulos[ci] || "").toUpperCase(), x0 + cw / 2, top - 14, cw, 26, { peso: 700, cor: m.destaque || "#f6d20b" });
    const n = col.length, slot = (bottom - top) / n, bh = Math.min(150, slot - 16);
    pos[ci] = col.map((z, i) => { const cy = top + slot * (i + 0.5); return { z, x0, cy, bh }; });
  });
  // linhas entre as rodadas
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3;
  for (let ci = 1; ci < pos.length; ci++) pos[ci].forEach((p, i) => { [pos[ci - 1][i * 2], pos[ci - 1][i * 2 + 1]].filter(Boolean).forEach(q => { const xm = q.x0 + cw + gap / 2; g.beginPath(); g.moveTo(q.x0 + cw, q.cy); g.lineTo(xm, q.cy); g.lineTo(xm, p.cy); g.lineTo(p.x0, p.cy); g.stroke(); }); });
  const caixa = (z, x0, cy, bh, w) => {
    const r = C.resultado(esp, z), fim = z.status === "encerrado", BIR = esp === "biribol", atual = z.id === x.j.id;
    g.save(); rr(g, x0, cy - bh / 2, w, bh, 14); g.fillStyle = atual ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.35)"; g.fill(); g.lineWidth = atual ? 4 : 2; g.strokeStyle = atual ? (m.destaque || "#f6d20b") : "rgba(255,255,255,.2)"; g.stroke(); g.restore();
    [["a", z.a, BIR ? r.sa : r.pa], ["b", z.b, BIR ? r.sb : r.pb]].forEach(([l, id, v], k) => {
      const ly = cy - bh / 2 + bh * (k ? 0.73 : 0.33), fs = Math.min(30, bh * 0.24), venc = fim && r.venc && r.venc === id;
      const es = id && escs[id], s = fs * 1.4;
      if (es) conter(g, es, x0 + 10, ly - s / 2 - fs * 0.15, s, s);
      texto(g, id ? nome(id) || "—" : z["rot" + l.toUpperCase()] || "A definir", x0 + 14 + (es ? s + 6 : 0), ly + fs * 0.35, w - 80 - (es ? s + 6 : 0), fs, { peso: venc ? 700 : 500, al: "left", cor: id ? (fim && !venc ? "rgba(255,255,255,.55)" : "#fff") : "rgba(255,255,255,.45)" });
      if (fim || z.status === "andamento") texto(g, String(v ?? ""), x0 + w - 14, ly + fs * 0.35, 70, fs * 1.1, { fam: ANTON, al: "right", cor: venc ? (m.destaque || "#f6d20b") : "#fff" });
    });
  };
  pos.forEach(col => col.forEach(p => caixa(p.z, p.x0, p.cy, p.bh, cw)));
  const fin = ch.cols[ch.cols.length - 1][0], rf = fin && fin.status === "encerrado" ? C.resultado(esp, fin) : null;
  if (rf && rf.venc) { texto(g, "🏆 CAMPEÃ: " + (nome(rf.venc) || "").toUpperCase(), W / 2, bottom + 56, W - 80, 44, { peso: 700, cor: m.destaque || "#f6d20b" }); }
  if (ch.terc) { const yT = bottom + 120; texto(g, (ch.terc.faseNome || "Disputa de 3º lugar").toUpperCase(), W / 2, yT, W, 26, { peso: 700, cor: "rgba(255,255,255,.75)" }); caixa(ch.terc, W / 2 - 260, yT + 80, 110, 520); }
  await faixaPat(g, W, H, x.pats, m);
  return c;
}

// gera as artes do jogo encerrado → [{ tipo, titulo, legenda, blob, w, h }]
export async function gerarArtes(x) {
  await fontes();
  const d = dadosJogo(x), out = [], tag = x.hashtags ? "\n" + x.hashtags : "";
  const pl = d.A.nome + " " + d.pa + " x " + d.pb + " " + d.B.nome, cab = [x.T.nome, d.fase].filter(Boolean).join(" · ");
  const leg = "🏁 Fim de jogo: " + pl + "\n" + cab + (d.parc.length ? "\n" + (d.BIR ? "Sets: " : "") + d.parc.join(" · ") : "") + (d.mvp ? "\n⭐ Destaque: " + d.mvp.a.nome + " (" + d.mvp.v + " pts)" : "") + tag;
  const add = async (tipo, titulo, cv, legenda) => { if (!cv) return; const blob = await blobDe(cv); if (blob) out.push({ tipo, titulo, legenda, blob, w: cv.width, h: cv.height }); };
  await add("story", "Resultado (story) – " + pl, await arteResultado(x, d, true), leg);
  await add("feed", "Resultado (feed) – " + pl, await arteResultado(x, d, false), leg);
  await add("craque", "Craque do jogo – " + (d.mvp ? d.mvp.a.nome : ""), await arteCraque(x, d), d.mvp ? "⭐ Craque do jogo: " + d.mvp.a.nome + " (" + d.mvp.a.eq.nome + ") – " + d.mvp.v + " pontos\n" + pl + "\n" + cab + tag : "");
  await add("classificacao", "Classificação – " + (d.et.nome || x.T.nome), await arteClassificacao(x, d), "📊 Classificação atualizada depois de " + pl + "\n" + cab + tag);
  await add("chave", "Chave – " + (d.et.nome || x.T.nome), await arteChave(x, d), "🏆 Chave atualizada: " + pl + "\n" + cab + tag);
  return out;
}

/* ---------- painel das artes na súmula ---------- */
function hh(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "style") e.style.cssText = v; else e.setAttribute(k, v === true ? "" : v); }
  kids.flat(9).forEach(c => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
}
const nomeArq = s => (s || "arte").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 80);
export async function compartilhar(blob, nome, texto, toast) {
  const file = new File([blob], nome, { type: blob.type });
  try { if (texto) await navigator.clipboard.writeText(texto); } catch (e) { /* sem área de transferência */ }
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: texto || "" }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  baixar(blob, nome); if (toast) toast("Arquivo baixado." + (texto ? " A legenda foi copiada." : ""));
}
export function baixar(blob, nome) { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
const cache = {}; // jogo → artes já geradas (chave = id + atualização)
// ctx = { dados() → x (para gerarArtes), chave, toast, guardar(artes) (opcional: salva em Mídias) }
export function painelArtes(ctx) {
  instalarCSS();
  const box = hh("details", { class: "t-card soc-artes" }); let estado = cache[ctx.chave] || null, gerando = false;
  const pintar = () => {
    const ab = box.open; box.textContent = ""; box.open = ab;
    box.append(hh("summary", null, "📸 Artes para as redes (resultado, craque, classificação e chave)"));
    if (gerando) { box.append(hh("p", { class: "cap", text: "Montando as artes…" })); return; }
    if (!estado) { box.append(hh("p", { class: "cap", text: "O app monta sozinho as artes do jogo no formato do Instagram (story e feed)." }), hh("button", { type: "button", onclick: gerar }, "Gerar as artes")); return; }
    box.append(hh("div", { class: "soc-grade" }, estado.map(a => {
      if (!a.url) a.url = URL.createObjectURL(a.blob);
      const arq = nomeArq(a.titulo) + ".jpg";
      return hh("figure", { class: "soc-fig soc-" + a.tipo }, hh("img", { src: a.url, alt: a.titulo, loading: "lazy" }), hh("figcaption", null,
        hh("b", { text: { story: "Story", feed: "Feed", craque: "Craque do jogo", classificacao: "Classificação", chave: "Chave" }[a.tipo] || a.tipo }),
        hh("div", { class: "soc-bts" }, hh("button", { type: "button", class: "t-mini", onclick: () => compartilhar(a.blob, arq, a.legenda, ctx.toast) }, "Compartilhar"),
          hh("button", { type: "button", class: "ghost t-mini", onclick: () => baixar(a.blob, arq) }, "Baixar"))));
    })), hh("p", { class: "cap", text: "Compartilhar abre o Instagram/WhatsApp do celular com a imagem; a legenda já vai copiada, é só colar." }),
      hh("div", { class: "t-linha" }, hh("button", { type: "button", class: "ghost t-mini", onclick: gerar }, "Gerar de novo"),
        ctx.guardar && hh("button", { type: "button", class: "ghost t-mini", onclick: async () => { try { await ctx.guardar(estado); ctx.toast && ctx.toast("Artes guardadas na aba Mídias."); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para guardar."); } } }, "Guardar em Mídias")));
  };
  async function gerar() { gerando = true; pintar(); try { estado = cache[ctx.chave] = await gerarArtes(ctx.dados()); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para montar as artes."); } gerando = false; pintar(); }
  box.addEventListener("toggle", () => { if (box.open && !estado && !gerando) gerar(); });
  pintar();
  return box;
}

/* ---------- melhores momentos: lances marcados com ⭐ ---------- */
// lance = { em (ms), por, txt (placar no momento), jogo }
export const fmtSeg = s => { s = Math.max(0, Math.round(s)); const hr = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (hr ? hr + ":" + String(m).padStart(2, "0") : m) + ":" + String(ss).padStart(2, "0"); };
// corta [ini, fim] (segundos) do arquivo de vídeo, no próprio aparelho (toca no tempo real: 20 s de corte = 20 s)
// juntar = vários trechos no mesmo arquivo (melhores momentos). onProg(0..1)
export async function cortar(file, trechos, { onProg, largura = 1280 } = {}) {
  const url = URL.createObjectURL(file), v = document.createElement("video");
  v.src = url; v.playsInline = true; v.preload = "auto"; v.muted = false; v.crossOrigin = "anonymous";
  await new Promise((ok, erro) => { v.onloadedmetadata = ok; v.onerror = () => erro(new Error("Não consegui abrir o vídeo")); });
  const k = Math.min(1, largura / (v.videoWidth || largura)), W = Math.round((v.videoWidth || 1280) * k / 2) * 2, H = Math.round((v.videoHeight || 720) * k / 2) * 2;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  const fluxo = cv.captureStream(30);
  let ac = null; try { ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination(); src.connect(dest); dest.stream.getAudioTracks().forEach(t => fluxo.addTrack(t)); } catch (e) { v.muted = true; }
  // H.264 primeiro (Instagram/WhatsApp aceitam melhor); Safari grava MP4, Chrome antigo só WebM
  const tipos = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,opus", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const mime = tipos.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
  const rec = new MediaRecorder(fluxo, { mimeType: mime || undefined, videoBitsPerSecond: 4500000 }), partes = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
  let desenhando = true; const pinta = () => { if (!desenhando) return; g.drawImage(v, 0, 0, W, H); (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(pinta) : requestAnimationFrame(pinta)); };
  const total = trechos.reduce((s, t) => s + (t.fim - t.ini), 0); let feito = 0;
  const ir = t => new Promise(ok => { v.onseeked = ok; v.currentTime = Math.max(0, t); });
  try {
    for (let i = 0; i < trechos.length; i++) {
      const t = trechos[i]; await ir(t.ini); g.drawImage(v, 0, 0, W, H);
      if (i === 0) rec.start(500); else rec.resume();
      pinta(); await v.play();
      await new Promise(ok => { const ver = () => { if (v.currentTime >= t.fim || v.ended) { v.pause(); ok(); return; } if (onProg) onProg(Math.min(1, (feito + v.currentTime - t.ini) / total)); setTimeout(ver, 100); }; ver(); });
      feito += t.fim - t.ini; if (i < trechos.length - 1) rec.pause();
    }
  } finally {
    desenhando = false;
    await new Promise(ok => { rec.onstop = ok; try { rec.stop(); } catch (e) { ok(); } });
    try { ac && ac.close(); } catch (e) { /* nada */ }
    URL.revokeObjectURL(url);
  }
  const tipo = (mime || "video/webm").split(";")[0];
  return new Blob(partes, { type: tipo });
}
// ctx = { titulo, toast, podeEditar(), guardar(blob, titulo) (opcional, Mídias), inicioVideo(tr) → Promise<ms|null> }
// atualizar(lista) com as transmissões: [{ tr (início), titulo, fim, videoId, lances: [...] }]
export function painelMomentos(ctx) {
  instalarCSS();
  const box = hh("details", { class: "t-card soc-mom" });
  let lista = [], sel = null, antes = 20, depois = 8, ajuste = 0, arquivo = null, prog = null, saida = [], inicioYT = {};
  const ancora = t => inicioYT[t.tr] || t.tr; // segundo 0 do vídeo = início real no YouTube (se lido pela API) ou início da transmissão no app
  const pos = (t, l) => (l.em - ancora(t)) / 1000 + ajuste;
  function pintar() {
    const ab = box.open; box.textContent = ""; box.open = ab;
    const comL = lista.filter(t => (t.lances || []).length);
    box.append(hh("summary", null, "🎬 Melhores momentos" + (comL.length ? (n => " · " + n + (n === 1 ? " lance marcado" : " lances marcados"))(comL.reduce((s, t) => s + t.lances.length, 0)) : "")));
    box.append(hh("p", { class: "cap", text: "Durante a live, o mesário toca em ⭐ Lance bom (na súmula ou aqui no Ao vivo). Depois, cada lance vira um link do YouTube no minuto certo, e o app corta os trechos do arquivo da gravação (baixado do YouTube Studio ou gravado no PRISM/OBS)." }));
    if (!comL.length) { box.append(hh("p", { class: "cap", text: "Nenhum lance marcado ainda." })); return; }
    const t = comL.find(x => x.tr === sel) || comL[0]; sel = t.tr;
    box.append(hh("div", { class: "chips soc-txs" }, comL.slice(0, 12).map(x => hh("button", { type: "button", "aria-pressed": String(x.tr === sel), onclick: () => { sel = x.tr; saida = []; pintar(); } }, (x.titulo || "Transmissão") + " · " + new Date(x.tr).toLocaleDateString("pt-BR") + " (" + x.lances.length + ")"))));
    if (!inicioYT[t.tr] && ctx.inicioVideo && inicioYT[t.tr] !== null) { inicioYT[t.tr] = null; ctx.inicioVideo(t).then(v => { if (v) { inicioYT[t.tr] = v; pintar(); } }); }
    const ls = [...t.lances].sort((a, b) => a.em - b.em);
    box.append(hh("ol", { class: "soc-lances" }, ls.map((l, i) => {
      const s = pos(t, l), ini = Math.max(0, s - antes);
      return hh("li", null, hh("b", { text: "Lance " + (i + 1) }), hh("span", { text: " · " + fmtSeg(s) + " da live" + (l.txt ? " · " + l.txt : "") }),
        t.videoId && hh("a", { href: "https://www.youtube.com/watch?v=" + t.videoId + "&t=" + Math.floor(ini) + "s", target: "_blank", rel: "noopener", class: "soc-yt" }, "▶ Ver no YouTube"));
    })));
    if (!t.videoId) box.append(hh("p", { class: "cap", text: "Sem o link do vídeo desta live: cole o link na transmissão do histórico para os botões do YouTube aparecerem." }));
    box.append(hh("div", { class: "t-linha soc-ajustes" },
      hh("label", { class: "t-lbl" }, "Segundos antes", hh("input", { type: "number", min: 3, max: 90, value: antes, onchange: e => { antes = Math.max(3, +e.target.value || 20); pintar(); } })),
      hh("label", { class: "t-lbl" }, "Segundos depois", hh("input", { type: "number", min: 0, max: 60, value: depois, onchange: e => { depois = Math.max(0, +e.target.value || 0); pintar(); } })),
      hh("label", { class: "t-lbl" }, "Ajuste fino (s)", hh("input", { type: "number", step: 1, value: ajuste, title: "Use se os cortes saírem adiantados (+) ou atrasados (−)", onchange: e => { ajuste = +e.target.value || 0; pintar(); } }))));
    box.append(hh("p", { class: "cap", text: inicioYT[t.tr] ? "O segundo zero é o início real da live no YouTube (lido pela API)." : "O segundo zero é quando a transmissão começou no app. Se o vídeo começou antes ou depois, corrija no ajuste fino." }));
    const inp = hh("input", { type: "file", accept: "video/*", hidden: true, onchange: e => { arquivo = e.target.files[0] || null; saida = []; pintar(); } });
    box.append(hh("div", { class: "t-linha" }, inp, hh("button", { type: "button", class: "ghost", onclick: () => inp.click() }, arquivo ? "Trocar o arquivo (" + arquivo.name.slice(0, 28) + ")" : "Escolher o arquivo da gravação")));
    if (arquivo && !prog) box.append(hh("div", { class: "t-linha" },
      hh("button", { type: "button", onclick: () => fazer(t, ls, false) }, "✂ Cortar cada lance"),
      hh("button", { type: "button", class: "ghost", onclick: () => fazer(t, ls, true) }, "🎞 Um vídeo com todos (melhores momentos)")));
    if (prog) box.append(hh("div", { class: "soc-prog" }, hh("i", { style: "width:" + Math.round(prog.p * 100) + "%" }), hh("span", { text: prog.txt })));
    if (saida.length) box.append(hh("div", { class: "soc-grade" }, saida.map(o => { if (!o.url) o.url = URL.createObjectURL(o.blob);
      const ext = o.blob.type.includes("mp4") ? "mp4" : "webm", arq = nomeArq((ctx.titulo || "") + " " + o.titulo) + "." + ext;
      return hh("figure", { class: "soc-fig" }, hh("video", { src: o.url, controls: true, playsinline: true, preload: "metadata" }),
        hh("figcaption", null, hh("b", { text: o.titulo }), hh("small", { text: Math.round(o.blob.size / 104857.6) / 10 + " MB" }),
          hh("div", { class: "soc-bts" }, hh("button", { type: "button", class: "t-mini", onclick: () => compartilhar(o.blob, arq, o.titulo, ctx.toast) }, "Compartilhar"),
            hh("button", { type: "button", class: "ghost t-mini", onclick: () => baixar(o.blob, arq) }, "Baixar"),
            ctx.guardar && o.blob.size < 50 * 1048576 && hh("button", { type: "button", class: "ghost t-mini", onclick: async ev => { ev.currentTarget.disabled = true; try { await ctx.guardar(new File([o.blob], arq, { type: o.blob.type }), o.titulo); ctx.toast && ctx.toast("Vídeo guardado em Mídias."); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para guardar."); } } }, "Guardar em Mídias"))));
    })));
  }
  async function fazer(t, ls, juntar) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { ctx.toast && ctx.toast("Este navegador não corta vídeo. Use o Chrome no computador ou no Android."); return; }
    saida = []; const tre = ls.map((l, i) => ({ ini: Math.max(0, pos(t, l) - antes), fim: pos(t, l) + depois, titulo: "Lance " + (i + 1) }));
    try {
      if (juntar) { prog = { p: 0, txt: "Montando os melhores momentos… (o vídeo toca no tempo real)" }; pintar();
        saida.push({ titulo: "Melhores momentos", blob: await cortar(arquivo, tre, { onProg: p => { prog.p = p; atualizaProg(); } }) }); }
      else for (let i = 0; i < tre.length; i++) { prog = { p: 0, txt: "Cortando o lance " + (i + 1) + " de " + tre.length + "…" }; pintar();
        saida.push({ titulo: tre[i].titulo, blob: await cortar(arquivo, [tre[i]], { onProg: p => { prog.p = p; atualizaProg(); } }) }); }
    } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para cortar: " + (e.message || "erro no vídeo")); }
    prog = null; pintar();
  }
  function atualizaProg() { const b = box.querySelector(".soc-prog i"); if (b && prog) b.style.width = Math.round(prog.p * 100) + "%"; }
  pintar();
  return { el: box, atualizar(l) { lista = (l || []).filter(x => x && x.tr); if (!prog) pintar(); } };
}

function instalarCSS() {
  if (document.getElementById("soc-css")) return;
  const s = document.createElement("style"); s.id = "soc-css"; s.textContent = `
.soc-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:10px 0}
.soc-fig{margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.soc-fig img,.soc-fig video{width:100%;border-radius:10px;background:#000;display:block}
.soc-fig figcaption{display:flex;flex-direction:column;gap:4px;font-size:13px}
.soc-fig small{opacity:.7}
.soc-bts{display:flex;gap:6px;flex-wrap:wrap}
.soc-lances{margin:8px 0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:14px}
.soc-yt{margin-left:8px;font-weight:700;white-space:nowrap}
.soc-ajustes{flex-wrap:wrap}.soc-ajustes .t-lbl{flex:1;min-width:110px}.soc-ajustes input{width:100%}
.soc-prog{position:relative;height:26px;border-radius:13px;background:rgba(127,127,127,.2);overflow:hidden;margin:8px 0}
.soc-prog i{position:absolute;left:0;top:0;bottom:0;background:var(--accent,#2a6fdb);transition:width .3s}
.soc-prog span{position:relative;display:block;text-align:center;line-height:26px;font-size:12px;font-weight:700}
.soc-txs{margin:6px 0}
.lance-bom{font-weight:800}
`; document.head.append(s);
}
