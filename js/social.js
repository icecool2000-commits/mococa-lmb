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
  const nj = e => ({ ...e, atletas: C.numsJogo(e.atletas || [], j) }), A = nj(eq(j.a)), B = nj(eq(j.b)), et = (T.etapas || [])[j.etapa] || {};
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
  const itens = d.BIR ? [["PTS", s.p || 0], ["BLOQ", s.b || 0], ["AST", s.as || 0]] : [["PTS", s.p || 0], ["3PT", s.c3 || 0], ["AST", s.as || 0], ...((s.ro || 0) + (s.rd || 0) ? [["REB", (s.ro || 0) + (s.rd || 0)]] : [["TOCOS", s.b || 0]])];
  const bw = (W - 120 - (itens.length - 1) * 16) / itens.length;
  itens.forEach(([r2, v], i) => { const bx = 60 + i * (bw + 16), by = H - 200; g.save(); rr(g, bx, by, bw, 150, 18); g.fillStyle = "rgba(255,255,255,.12)"; g.fill(); g.restore();
    texto(g, String(v), bx + bw / 2, by + 98, bw - 20, 84, { fam: ANTON, cor: rgb(cor2) }); texto(g, r2, bx + bw / 2, by + 136, bw - 20, 26, { peso: 700, cor: "rgba(255,255,255,.8)" }); });
  const of = (x.pats || [])[0];
  if (of && of.logo) { const lg = await img(of.logo); g.save(); rr(g, W - 330, 50, 280, 110, 16); g.fillStyle = "#fff"; g.fill(); g.restore(); texto(g, "OFERECIDO POR", W - 190, 76, 260, 16, { peso: 700, cor: "#777" }); conter(g, lg, W - 320, 84, 260, 68); }
  return c;
}
/* ---------- destaques da partida de cada equipe (1080x1350) ---------- */
// até 3 atletas da equipe que mais produziram no jogo (pontos, depois cestas de 3/bloqueios/tocos e assistências)
function destaquesDe(d, e) {
  const ids = new Set((e.atletas || []).map(a => a.id));
  return Object.keys(d.st).filter(id => ids.has(id)).map(id => { const s = d.st[id] || {}; return { id, a: { ...(e.atletas.find(a => a.id === id)), eq: e }, s, v: s.p || 0, x: (s.c3 || 0) + (s.b || 0) + (s.as || 0) + (s.ro || 0) + (s.rd || 0) + (s.rb || 0) }; })
    .filter(c => c.v > 0 || (c.s.b || 0) + (c.s.as || 0) + (c.s.ro || 0) + (c.s.rd || 0) + (c.s.rb || 0) > 0).sort((a, b) => b.v - a.v || b.x - a.x).slice(0, 3);
}
const partesNome = nome => { const ap = String(nome || "").trim().match(/^(.*?)\s*\((.+)\)\s*$/), ps = String(ap ? ap[1] : nome || "").trim().split(/\s+/);
  return ap ? { cima: ap[1], grande: "“" + ap[2] + "”" } : ps.length > 1 ? { cima: ps.slice(0, -1).join(" "), grande: ps[ps.length - 1] } : { cima: "", grande: ps[0] || "?" }; };
async function arteDestaques(x, d, lado) {
  const e = lado === "a" ? d.A : d.B, lista = destaquesDe(d, e); if (!lista.length) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {};
  const c0 = hex2(e.cor1 || m.cor), cor = luz(c0) > 0.6 ? mist(c0, [0, 0, 0], 0.55) : c0, cor2 = hex2(e.cor2 || m.destaque), dourT = luz(cor2) < 0.25 ? hex2(m.destaque || "#f6d20b") : cor2, dour = rgb(dourT), tDour = luz(dourT) > 0.6 ? "#111" : "#fff";
  const gr = g.createLinearGradient(0, 0, W * 0.25, H); gr.addColorStop(0, rgb(mist(cor, [255, 255, 255], 0.1))); gr.addColorStop(0.5, rgb(cor)); gr.addColorStop(1, rgb(mist(cor, [0, 0, 0], 0.72)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.07; g.strokeStyle = "#fff"; g.lineWidth = 4; for (let k = -H; k < W; k += 40) { g.beginPath(); g.moveTo(k, H); g.lineTo(k + H * 0.5, 0); g.stroke(); } g.restore();
  const esc = await img(e.escudo);
  if (esc) { g.save(); g.globalAlpha = 0.1; conter(g, esc, W - 620, 120, 700, 700); g.restore(); }
  // título
  g.save(); rr(g, 50, 60, 640, 96, 20); g.fillStyle = dour; g.fill(); g.restore();
  texto(g, "DESTAQUES DA PARTIDA", 370, 128, 600, 58, { fam: ANTON, cor: tDour });
  if (esc) conter(g, esc, W - 200, 44, 150, 150); else escudoOuInicial(g, null, e.nome, W - 125, 119, 70, rgb(mist(cor, [0, 0, 0], 0.3)));
  texto(g, e.nome.toUpperCase(), 56, 236, W - 300, 54, { fam: ANTON, al: "left", sombra: 8 });
  const ven = d.venc === lado, emp = !d.venc, pl = d.A.nome + " " + d.pa + " x " + d.pb + " " + d.B.nome;
  texto(g, (ven ? "VITÓRIA" : emp ? "EMPATE" : "DERROTA") + " · " + pl, 58, 290, W - 120, 30, { peso: 600, al: "left", cor: ven ? dour : "rgba(255,255,255,.85)" });
  texto(g, [x.T.nome, d.fase, d.data].filter(Boolean).join(" · "), 58, 330, W - 120, 24, { peso: 500, al: "left", cor: "rgba(255,255,255,.65)" });
  // cartões dos atletas
  const n = lista.length, gap = 24, cw = Math.min(400, (W - 100 - gap * 2) / 3), x0 = (W - (cw * n + gap * (n - 1))) / 2, top = 380, chh = H - top - 190;
  const fotos = await Promise.all(lista.map(l => x.fotoDe ? x.fotoDe(l.id).catch(() => null).then(img) : null));
  lista.forEach((l, i) => {
    const bx = x0 + i * (cw + gap), a = l.a, s = l.s, mvp = d.mvp && d.mvp.id === l.id;
    g.save(); rr(g, bx, top, cw, chh, 26); g.fillStyle = "rgba(0,0,0,.28)"; g.fill(); g.lineWidth = mvp ? 6 : 2; g.strokeStyle = mvp ? dour : "rgba(255,255,255,.22)"; g.stroke();
    g.clip();
    const fh = chh - 350;
    g.save(); g.globalAlpha = 0.16; texto(g, a.num != null && a.num !== "" ? String(a.num) : "★", bx + cw / 2, top + fh * 0.86, cw, fh * 0.8, { fam: ANTON }); g.restore();
    const ft = fotos[i];
    if (ft) { const k = Math.min((fh - 20) / ft.height, (cw * 1.05) / ft.width), w = ft.width * k, h2 = ft.height * k; g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 24; g.drawImage(ft, bx + cw / 2 - w / 2, top + fh - h2 + 10, w, h2); g.restore(); }
    else { g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(bx + cw / 2, top + fh * 0.55, cw * 0.3, 0, Math.PI * 2); g.fill(); texto(g, (a.nome || "?").slice(0, 1).toUpperCase(), bx + cw / 2, top + fh * 0.55 + cw * 0.12, cw * 0.5, cw * 0.34, { fam: ANTON, cor: "rgba(255,255,255,.55)" }); }
    const sb = g.createLinearGradient(0, top + fh - 160, 0, top + fh + 40); sb.addColorStop(0, "rgba(0,0,0,0)"); sb.addColorStop(1, "rgba(0,0,0,.75)"); g.fillStyle = sb; g.fillRect(bx, top + fh - 160, cw, 200);
    g.restore();
    // posição / craque
    g.save(); rr(g, bx + 16, top + 16, mvp ? 150 : 62, 50, 14); g.fillStyle = mvp ? dour : "rgba(0,0,0,.55)"; g.fill(); g.restore();
    texto(g, mvp ? "⭐ CRAQUE" : (i + 1) + "º", bx + 16 + (mvp ? 75 : 31), top + 52, mvp ? 136 : 56, 26, { peso: 700, cor: mvp ? tDour : "#fff" });
    const nm = partesNome(a.nome); let y = top + fh + 6;
    if (nm.cima) texto(g, nm.cima.toUpperCase(), bx + cw / 2, y + 30, cw - 24, 24, { peso: 500, cor: "rgba(255,255,255,.85)" });
    texto(g, nm.grande.toUpperCase(), bx + cw / 2, y + 84, cw - 24, 50, { fam: ANTON, sombra: 6 });
    texto(g, String(s.p || 0), bx + cw / 2, y + 188, cw - 40, 104, { fam: ANTON, cor: dour, sombra: 8 });
    texto(g, "PONTOS", bx + cw / 2, y + 222, cw - 40, 24, { peso: 700, cor: "rgba(255,255,255,.8)" });
    const mini = d.BIR ? [["BLOQ", s.b || 0], ["AST", s.as || 0]] : [["3PT", s.c3 || 0], ["REB", (s.ro || 0) + (s.rd || 0)], ["AST", s.as || 0], ["ROUBOS", s.rb || 0], ["LL", s.c1 || 0], ["TOCOS", s.b || 0]];
    const vis = mini.filter(([, v]) => v > 0).slice(0, 3), mw = (cw - 32) / Math.max(1, vis.length);
    if (vis.length) vis.forEach(([r2, v], k) => { const mx = bx + 16 + k * mw; texto(g, String(v), mx + mw / 2, y + 282, mw - 8, 44, { fam: ANTON }); texto(g, r2, mx + mw / 2, y + 310, mw - 8, 18, { peso: 700, cor: "rgba(255,255,255,.7)" }); });
  });
  await faixaPat(g, W, H, x.pats, m);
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
  for (const l of ["a", "b"]) { const e = l === "a" ? d.A : d.B, ls = destaquesDe(d, e);
    await add("destaques", "Destaques – " + e.nome, await arteDestaques(x, d, l), ls.length ? "🔥 Destaques de " + e.nome + ": " + ls.map(z => z.a.nome + " (" + (z.s.p || 0) + " pts)").join(", ") + "\n" + pl + "\n" + cab + tag : ""); }
  await add("classificacao", "Classificação – " + (d.et.nome || x.T.nome), await arteClassificacao(x, d), "📊 Classificação atualizada depois de " + pl + "\n" + cab + tag);
  await add("chave", "Chave – " + (d.et.nome || x.T.nome), await arteChave(x, d), "🏆 Chave atualizada: " + pl + "\n" + cab + tag);
  return out;
}

/* ---------- ⭐ highlights do torneio (MVP, seleção, prêmios e equipes) ---------- */
// hl = calcular() de highlights.js; x = { T, esporte, marca, fotoDe, pats, hashtags, rot ("do torneio" / "do dia 13/12"), sub }
const f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
function fundoEq(g, W, H, c0) {
  const cor = luz(c0) > 0.6 ? mist(c0, [0, 0, 0], 0.55) : c0, gr = g.createLinearGradient(0, 0, W * 0.25, H);
  gr.addColorStop(0, rgb(mist(cor, [255, 255, 255], 0.1))); gr.addColorStop(0.5, rgb(cor)); gr.addColorStop(1, rgb(mist(cor, [0, 0, 0], 0.72)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.07; g.strokeStyle = "#fff"; g.lineWidth = 4; for (let k = -H; k < W; k += 40) { g.beginPath(); g.moveTo(k, H); g.lineTo(k + H * 0.5, 0); g.stroke(); } g.restore();
  return cor;
}
const ouro = (m, c2) => { const d = c2 && luz(c2) >= 0.25 ? c2 : hex2(m.destaque || "#f6d20b"); return { d, css: rgb(d), txt: luz(d) > 0.6 ? "#111" : "#fff" }; };
function faixaTitulo(g, txt, x0, y0, w, O) { g.save(); rr(g, x0, y0, w, 96, 20); g.fillStyle = O.css; g.fill(); g.restore(); texto(g, txt, x0 + w / 2, y0 + 68, w - 40, 58, { fam: ANTON, cor: O.txt }); }
async function arteMVP(x, hl) {
  const p = hl.premios.find(z => z.chave === "mvp"); if (!p) return null;
  const a = p.a, W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, O = ouro(m, hex2(a.e.cor2 || m.destaque));
  fundoEq(g, W, H, hex2(a.e.cor1 || m.cor));
  g.save(); g.globalAlpha = 0.14; texto(g, a.num != null && a.num !== "" ? String(a.num) : "★", W * 0.62, 900, 900, 760, { fam: ANTON }); g.restore();
  const foto = x.fotoDe ? await img(await x.fotoDe(a.id).catch(() => null)) : null;
  if (foto) { const hh2 = 980, k = hh2 / foto.height, w = foto.width * k; g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 40; g.drawImage(foto, W * 0.58 - w / 2, H - 330 - hh2 + 40, w, hh2); g.restore(); }
  else { g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(W * 0.6, 560, 230, 0, Math.PI * 2); g.fill(); texto(g, (a.nome || "?").slice(0, 1).toUpperCase(), W * 0.6, 650, 300, 260, { fam: ANTON, cor: "rgba(255,255,255,.5)" }); }
  faixaTitulo(g, (hl.BIR ? "CRAQUE " : "MVP ") + (x.rot || "do torneio").toUpperCase(), 50, 60, 620, O);
  texto(g, x.T.nome || "", 56, 206, W * 0.62, 30, { peso: 600, al: "left", cor: "rgba(255,255,255,.85)" });
  texto(g, x.sub || "", 56, 248, W * 0.62, 26, { peso: 500, al: "left", cor: "rgba(255,255,255,.65)" });
  const sombra = g.createLinearGradient(0, H - 520, 0, H); sombra.addColorStop(0, "rgba(0,0,0,0)"); sombra.addColorStop(1, "rgba(0,0,0,.85)"); g.fillStyle = sombra; g.fillRect(0, H - 520, W, 520);
  const nm = partesNome(a.nome);
  if (nm.cima) texto(g, nm.cima.toUpperCase(), 60, H - 352, W - 120, 44, { peso: 500, al: "left" });
  texto(g, nm.grande.toUpperCase(), 56, H - 236, W - 260, 120, { fam: ANTON, al: "left", sombra: 10 });
  const esc = await img(a.e.escudo); if (esc) conter(g, esc, W - 190, H - 360, 130, 130);
  const pj = v => f1(v / a.jogos);
  const itens = hl.BIR ? [["PTS/J", pj(a.p)], ["BLOQ", a.b], ["AST", a.as], ["JOGOS", a.jogos]]
    : [["PTS/J", pj(a.p)], ...(a.reb ? [["REB/J", pj(a.reb)]] : [["3PT", a.c3]]), ["AST/J", pj(a.as)], ["JOGOS", a.jogos]];
  const bw = (W - 120 - (itens.length - 1) * 16) / itens.length;
  itens.forEach(([r2, v], i) => { const bx = 60 + i * (bw + 16), by = H - 200; g.save(); rr(g, bx, by, bw, 150, 18); g.fillStyle = "rgba(255,255,255,.12)"; g.fill(); g.restore();
    texto(g, String(v), bx + bw / 2, by + 98, bw - 20, 80, { fam: ANTON, cor: O.css }); texto(g, r2, bx + bw / 2, by + 136, bw - 20, 26, { peso: 700, cor: "rgba(255,255,255,.8)" }); });
  const of = (x.pats || [])[0];
  if (of && of.logo) { const lg = await img(of.logo); g.save(); rr(g, W - 330, 50, 280, 110, 16); g.fillStyle = "#fff"; g.fill(); g.restore(); texto(g, "OFERECIDO POR", W - 190, 76, 260, 16, { peso: 700, cor: "#777" }); conter(g, lg, W - 320, 84, 260, 68); }
  return c;
}
async function arteSelecao(x, hl) {
  const sel = hl.selecao; if (sel.length < 2) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, O = ouro(m, null);
  fundo(g, W, H, m);
  faixaTitulo(g, "SELEÇÃO " + (x.rot || "do torneio").toUpperCase(), 50, 56, W - 100, O);
  texto(g, [x.T.nome, x.sub].filter(Boolean).join(" · "), W / 2, 206, W - 100, 28, { peso: 600, cor: "rgba(255,255,255,.8)" });
  const fotos = await Promise.all(sel.map(a => x.fotoDe ? x.fotoDe(a.id).catch(() => null).then(img) : null)), escs = await Promise.all(sel.map(a => img(a.e.escudo)));
  const linhas = sel.length === 5 ? [sel.slice(0, 2), sel.slice(2)] : sel.length === 4 ? [sel.slice(0, 2), sel.slice(2)] : [sel];
  const top0 = 250, bot = x.pats && x.pats.some(p => p && p.logo) ? 160 : 70, lh = (H - top0 - bot - 24 * (linhas.length - 1)) / linhas.length; let k = 0;
  linhas.forEach((ln, li) => {
    const n = ln.length, gap = 22, cw = Math.min(330, (W - 80 - gap * (n - 1)) / n), x0 = (W - (cw * n + gap * (n - 1))) / 2, y0 = top0 + li * (lh + 24);
    ln.forEach((a, i) => {
      const bx = x0 + i * (cw + gap), ft = fotos[k], es = escs[k], idx = k++, cor = hex2(a.e.cor1 || m.cor);
      g.save(); rr(g, bx, y0, cw, lh, 24); const gr = g.createLinearGradient(0, y0, 0, y0 + lh); gr.addColorStop(0, rgb(mist(cor, [255, 255, 255], 0.08), 0.95)); gr.addColorStop(1, rgb(mist(cor, [0, 0, 0], 0.65), 0.95)); g.fillStyle = gr; g.fill();
      g.lineWidth = idx === 0 ? 6 : 2; g.strokeStyle = idx === 0 ? O.css : "rgba(255,255,255,.25)"; g.stroke(); g.clip();
      const fh = lh - 150;
      if (es) { g.save(); g.globalAlpha = 0.14; conter(g, es, bx + cw * 0.1, y0 + 20, cw * 0.8, fh * 0.8); g.restore(); }
      if (ft) { const kk = Math.min((fh - 10) / ft.height, cw * 1.05 / ft.width), w = ft.width * kk, h2 = ft.height * kk; g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 20; g.drawImage(ft, bx + cw / 2 - w / 2, y0 + fh - h2 + 8, w, h2); g.restore(); }
      else { g.fillStyle = "rgba(255,255,255,.14)"; g.beginPath(); g.arc(bx + cw / 2, y0 + fh * 0.55, cw * 0.28, 0, Math.PI * 2); g.fill(); texto(g, (a.nome || "?").slice(0, 1).toUpperCase(), bx + cw / 2, y0 + fh * 0.55 + cw * 0.11, cw * 0.5, cw * 0.3, { fam: ANTON, cor: "rgba(255,255,255,.55)" }); }
      const sb = g.createLinearGradient(0, y0 + fh - 120, 0, y0 + lh); sb.addColorStop(0, "rgba(0,0,0,0)"); sb.addColorStop(0.45, "rgba(0,0,0,.7)"); sb.addColorStop(1, "rgba(0,0,0,.85)"); g.fillStyle = sb; g.fillRect(bx, y0 + fh - 120, cw, lh - fh + 120);
      g.restore();
      if (es) conter(g, es, bx + cw - 74, y0 + 14, 60, 60);
      if (idx === 0) { g.save(); rr(g, bx + 14, y0 + 14, 120, 44, 12); g.fillStyle = O.css; g.fill(); g.restore(); texto(g, hl.BIR ? "👑 CRAQUE" : "👑 MVP", bx + 74, y0 + 46, 110, 24, { peso: 700, cor: O.txt }); }
      const nm = partesNome(a.nome);
      texto(g, nm.grande.toUpperCase(), bx + cw / 2, y0 + fh + 36, cw - 20, 42, { fam: ANTON, sombra: 6 });
      texto(g, a.e.nome, bx + cw / 2, y0 + fh + 70, cw - 20, 22, { peso: 500, cor: "rgba(255,255,255,.75)" });
      texto(g, f1(a.p / a.jogos) + " PTS/J" + (!hl.BIR && a.reb ? " · " + f1(a.reb / a.jogos) + " REB" : "") + " · " + f1(a.as / a.jogos) + " AST", bx + cw / 2, y0 + fh + 118, cw - 20, 26, { peso: 700, cor: O.css });
    });
  });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
async function artePremios(x, hl) {
  const ps = hl.premios.slice(0, 9); if (!ps.length) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, O = ouro(m, null);
  fundo(g, W, H, m);
  faixaTitulo(g, "PRÊMIOS " + (x.rot || "do torneio").toUpperCase(), 50, 56, W - 100, O);
  texto(g, [x.T.nome, x.sub].filter(Boolean).join(" · "), W / 2, 206, W - 100, 28, { peso: 600, cor: "rgba(255,255,255,.8)" });
  const top0 = 240, bot = x.pats && x.pats.some(p => p && p.logo) ? 170 : 70, rh = Math.min(118, (H - top0 - bot) / ps.length), escs = await Promise.all(ps.map(p => img(p.a.e.escudo)));
  ps.forEach((p, i) => {
    const y = top0 + i * rh;
    g.save(); rr(g, 50, y + 6, W - 100, rh - 12, 18); g.fillStyle = i % 2 ? "rgba(255,255,255,.08)" : "rgba(255,255,255,.14)"; g.fill(); g.restore();
    texto(g, p.ic, 104, y + rh / 2 + 18, 70, 50, { fam: "sans-serif" });
    texto(g, p.titulo.toUpperCase(), 160, y + rh / 2 - 8, 520, 24, { peso: 700, al: "left", cor: O.css });
    texto(g, p.a.nome + " · " + p.a.e.nome, 160, y + rh / 2 + 28, 600, 32, { peso: 600, al: "left" });
    if (escs[i]) conter(g, escs[i], W - 330, y + 14, rh - 28, rh - 28);
    texto(g, String(p.val), W - 80, y + rh / 2 + 22, 190, 62, { fam: ANTON, al: "right", cor: O.css });
  });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
async function arteEquipes(x, hl) {
  const es = hl.equipes.slice(0, 8); if (es.length < 2) return null;
  const W = 1080, H = 1350, [c, g] = tela(W, H), m = x.marca || {}, O = ouro(m, null);
  fundo(g, W, H, m);
  faixaTitulo(g, "DESTAQUES DAS EQUIPES", 50, 56, W - 100, O);
  texto(g, [x.T.nome, x.sub].filter(Boolean).join(" · "), W / 2, 206, W - 100, 28, { peso: 600, cor: "rgba(255,255,255,.8)" });
  const top0 = 240, bot = x.pats && x.pats.some(p => p && p.logo) ? 170 : 70, rh = Math.min(150, (H - top0 - bot) / es.length);
  const escs = await Promise.all(es.map(E => img(E.e.escudo))), fotos = await Promise.all(es.map(E => E.destaque && x.fotoDe ? x.fotoDe(E.destaque.id).catch(() => null).then(img) : null));
  es.forEach((E, i) => {
    const y = top0 + i * rh, cor = hex2(E.e.cor1 || m.cor);
    g.save(); rr(g, 50, y + 6, W - 100, rh - 12, 18); const gr = g.createLinearGradient(50, 0, W - 50, 0); gr.addColorStop(0, rgb(cor, 0.85)); gr.addColorStop(0.6, "rgba(0,0,0,.35)"); gr.addColorStop(1, "rgba(0,0,0,.25)"); g.fillStyle = gr; g.fill(); g.clip();
    const ft = fotos[i]; if (ft) { const k = (rh - 12) * 1.15 / ft.height, w = ft.width * k; g.drawImage(ft, W - 60 - w, y + 6, w, ft.height * k); }
    g.restore();
    texto(g, E.pos + "º", 96, y + rh / 2 + 16, 70, 44, { fam: ANTON, cor: O.css });
    escudoOuInicial(g, escs[i], E.e.nome, 180, y + rh / 2, (rh - 30) / 2, rgb(mist(cor, [0, 0, 0], 0.3)));
    texto(g, E.e.nome.toUpperCase(), 250, y + rh / 2 - 10, 440, 38, { fam: ANTON, al: "left", sombra: 6 });
    texto(g, E.v + "V " + E.d + "D" + (E.emp ? " " + E.emp + "E" : "") + " · " + f1(E.ppj) + " pts/jogo", 250, y + rh / 2 + 28, 440, 24, { peso: 600, al: "left", cor: "rgba(255,255,255,.85)" });
    if (E.destaque) { const d = E.destaque; texto(g, "DESTAQUE", W - 250, y + rh / 2 - 22, 300, 18, { peso: 700, al: "right", cor: O.css });
      texto(g, partesNome(d.nome).grande.toUpperCase(), W - 250, y + rh / 2 + 12, 300, 34, { fam: ANTON, al: "right", sombra: 6 });
      texto(g, f1(d.p / d.jogos) + " pts/jogo", W - 250, y + rh / 2 + 42, 300, 22, { peso: 600, al: "right", cor: "rgba(255,255,255,.8)" }); }
  });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
export async function gerarHighlights(x, hl) {
  await fontes();
  const out = [], tag = x.hashtags ? "\n" + x.hashtags : "", rot = x.rot || "do torneio", cab = [x.T.nome, x.sub].filter(Boolean).join(" · ");
  const add = async (tipo, titulo, cv, legenda) => { if (!cv) return; const blob = await blobDe(cv); if (blob) out.push({ tipo, titulo, legenda, blob, w: cv.width, h: cv.height }); };
  const mvp = hl.premios.find(p => p.chave === "mvp");
  await add("mvp", (hl.BIR ? "Craque " : "MVP ") + rot + (mvp ? " – " + mvp.a.nome : ""), await arteMVP(x, hl), mvp ? "👑 " + (hl.BIR ? "Craque " : "MVP ") + rot + ": " + mvp.a.nome + " (" + mvp.a.e.nome + ")\n" + f1(mvp.a.p / mvp.a.jogos) + " pontos por jogo em " + mvp.a.jogos + " jogo(s)\n" + cab + tag : "");
  await add("selecao", "Seleção " + rot, await arteSelecao(x, hl), "⭐ Seleção " + rot + ": " + hl.selecao.map(a => a.nome + " (" + a.e.nome + ")").join(", ") + "\n" + cab + tag);
  await add("premios", "Prêmios " + rot, await artePremios(x, hl), "🏅 Prêmios " + rot + "\n" + hl.premios.map(p => p.ic + " " + p.titulo + ": " + p.a.nome + " (" + p.val + ")").join("\n") + "\n" + cab + tag);
  await add("equipes", "Destaques das equipes " + rot, await arteEquipes(x, hl), "🛡 Destaques das equipes " + rot + "\n" + hl.equipes.filter(E => E.destaque).map(E => E.e.nome + ": " + E.destaque.nome).join("\n") + "\n" + cab + tag);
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
  const box = hh("details", { class: "t-card soc-artes", open: ctx.aberto || null }); let estado = cache[ctx.chave] || null, gerando = false;
  const pintar = () => {
    const ab = box.open; box.textContent = ""; box.open = ab;
    box.append(hh("summary", null, ctx.titulo || "📸 Artes para as redes (resultado, craque, destaques, classificação e chave)"));
    if (gerando) { box.append(hh("p", { class: "cap", text: "Montando as artes…" })); return; }
    if (!estado) { box.append(hh("p", { class: "cap", text: "O app monta sozinho as artes do jogo no formato do Instagram (story e feed)." }), hh("button", { type: "button", onclick: gerar }, "Gerar as artes")); return; }
    box.append(hh("div", { class: "soc-grade" }, estado.map(a => {
      if (!a.url) a.url = URL.createObjectURL(a.blob);
      const arq = nomeArq(a.titulo) + ".jpg";
      return hh("figure", { class: "soc-fig soc-" + a.tipo }, hh("img", { src: a.url, alt: a.titulo, loading: "lazy" }), hh("figcaption", null,
        hh("b", { text: { story: "Story", feed: "Feed", craque: "Craque do jogo", mvp: "MVP / craque", selecao: "Seleção", premios: "Prêmios", equipes: "Destaques das equipes", destaques: a.titulo.replace(/^Destaques – /, "Destaques: "), classificacao: "Classificação", chave: "Chave" }[a.tipo] || a.tipo }),
        hh("div", { class: "soc-bts" }, hh("button", { type: "button", class: "t-mini", onclick: () => compartilhar(a.blob, arq, a.legenda, ctx.toast) }, "Compartilhar"),
          hh("button", { type: "button", class: "ghost t-mini", onclick: () => baixar(a.blob, arq) }, "Baixar"))));
    })), hh("p", { class: "cap", text: "Compartilhar abre o Instagram/WhatsApp do celular com a imagem; a legenda já vai copiada, é só colar." }),
      hh("div", { class: "t-linha" }, hh("button", { type: "button", class: "ghost t-mini", onclick: gerar }, "Gerar de novo"),
        ctx.guardar && hh("button", { type: "button", class: "ghost t-mini", onclick: async () => { try { await ctx.guardar(estado); ctx.toast && ctx.toast("Artes guardadas na aba Mídias."); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para guardar."); } } }, "Guardar em Mídias")));
  };
  async function gerar() { gerando = true; pintar(); try { estado = cache[ctx.chave] = await (ctx.gerar || gerarArtes)(ctx.dados()); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para montar as artes."); } gerando = false; pintar(); }
  box.addEventListener("toggle", () => { if (box.open && !estado && !gerando) gerar(); });
  pintar();
  return box;
}

/* ---------- melhores momentos: lances marcados com ⭐ ---------- */
// lance = { em (ms), por, txt (placar no momento), jogo }
export const fmtSeg = s => { s = Math.max(0, Math.round(s)); const hr = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return hr + ":" + String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0"); };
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
// player do YouTube que começa em ini e para em fim (segundos); seekTo garante o ponto mesmo quando o embed ignora o start
function carregarYT(fn) {
  if (window.YT && window.YT.Player) return fn();
  const ant = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (ant) ant(); fn(); };
  if (!document.getElementById("yt-api")) document.head.append(hh("script", { id: "yt-api", src: "https://www.youtube.com/iframe_api" }));
}
function playerTrecho(vid, ini, fim) {
  const caixa = hh("div", { class: "soc-player" }), alvo = hh("div"); caixa.append(alvo);
  const de = Math.floor(ini), ate = Math.ceil(fim);
  setTimeout(() => carregarYT(() => { if (!alvo.isConnected) return; let t = null;
    new window.YT.Player(alvo, { videoId: vid, playerVars: { start: de, end: ate, autoplay: 1, playsinline: 1, rel: 0 }, events: {
      onReady: ev => { try { ev.target.seekTo(de, true); ev.target.playVideo(); } catch (e) {}
        t = setInterval(() => { if (!caixa.isConnected) { clearInterval(t); return; } try { const c = ev.target.getCurrentTime(); if (c < de - 2) ev.target.seekTo(de, true); else if (c >= ate) { ev.target.pauseVideo(); clearInterval(t); } } catch (e) {} }, 400); } } });
  }), 0);
  return caixa;
}
// duração (s) de um vídeo do YouTube pelo player escondido (IFrame API, sem chave); null se não der
const duracoesYT = {};
function duracaoYT(vid) {
  if (duracoesYT[vid]) return duracoesYT[vid];
  return duracoesYT[vid] = new Promise(ok => {
    let feito = false; const fim = v => { if (feito) return; feito = true; try { cx.remove(); } catch (e) {} ok(v); };
    const cx = hh("div", { style: "position:fixed;left:-9999px;top:0;width:320px;height:180px;opacity:0;pointer-events:none" }), alvo = hh("div"); cx.append(alvo); document.body.append(cx);
    const usar = () => { try { new window.YT.Player(alvo, { videoId: vid, playerVars: { mute: 1, playsinline: 1 }, events: {
      onReady: ev => { let n = 0; const t = setInterval(() => { n++; let d = 0; try { d = ev.target.getDuration(); } catch (e) {} if (d > 0 || n > 20) { clearInterval(t); fim(d > 0 ? d : null); } }, 500); },
      onError: () => fim(null) } }); } catch (e) { fim(null); } };
    setTimeout(() => fim(null), 20000);
    if (window.YT && window.YT.Player) return usar();
    const ant = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { if (ant) ant(); usar(); };
    if (!document.getElementById("yt-api")) document.head.append(hh("script", { id: "yt-api", src: "https://www.youtube.com/iframe_api" }));
  });
}
export function painelMomentos(ctx) {
  instalarCSS();
  const box = hh("details", { class: "t-card soc-mom" });
  let lista = [], sel = null, antes = 20, depois = 10, ajuste = 0, arquivo = null, prog = null, saida = [], inicioYT = {}, editVid = null, estYT = {}, aberto = null;
  // cada JOGO é um grupo (uma transmissão do app pode durar dias e ter vários vídeos no YouTube)
  const vidOk = v => v && /^[\w-]{11}$/.test(v) && v !== "live_stream" ? v : null;
  const lerVid = txt => { const z = String(txt || "").trim(), m = z.match(/(?:v=|youtu\.be\/|\/live\/|\/shorts\/|\/embed\/)([\w-]{11})/); return vidOk(m ? m[1] : z); };
  const diaL = ms => new Date(ms).toLocaleDateString("pt-BR");
  const rotG = ls => { const t = (ls.find(l => l.txt) || {}).txt || ""; const m = t.replace(/\s+\d+\s*x\s*\d+\s+/, " x ").replace(/\s*\(.*\)\s*$/, ""); return m || "Jogo"; };
  const segDoDia = ms => { const d = new Date(ms); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); };
  const pareceHora = (seg, l) => Math.abs(seg - segDoDia(l.em)) < 90; // digitou a hora do relógio no lugar do tempo do player
  const durV = {}; // duração já lida de cada vídeo (s)
  // âncora válida: o Lance 1 não pode cair numa hora do relógio nem depois do fim do vídeo
  const iniValido = (ini, gl) => { if (!ini) return false; const s1 = (gl[0].em - ini) / 1000, sN = (gl[gl.length - 1].em - ini) / 1000;
    return s1 >= 0 && !pareceHora(s1, gl[0]) && s1 < 6 * 3600; };
  function grupos() {
    const out = [];
    lista.forEach(t => { const ls = (t.lances || []).filter(l => l && l.em); if (!ls.length) return;
      const dias = new Set(ls.map(l => diaL(l.em))), mp = {};
      ls.forEach(l => { const k = l.jogo || ("d:" + diaL(l.em)); (mp[k] = mp[k] || []).push(l); });
      Object.entries(mp).forEach(([k, gl]) => { gl.sort((a, b) => a.em - b.em); const cfg = (t.videos || {})[k] || {};
        const mesmoDia = dias.size === 1 && diaL(gl[0].em) === diaL(t.tr);
        out.push({ id: t.tr + "|" + k, t, k, ls: gl, rot: rotG(gl), dia: diaL(gl[0].em), cfg,
          vid: vidOk(cfg.vid) || (dias.size === 1 ? vidOk(t.videoId) : null), ini: iniValido(cfg.ini, gl) ? cfg.ini : null, iniRuim: !!cfg.ini && !iniValido(cfg.ini, gl), mesmoDia });
      });
    });
    return out.sort((a, b) => b.ls[0].em - a.ls[0].em);
  }
  // segundo 0 do vídeo: calibrado à mão > início real lido pela API > começo da transmissão no app (só se for do mesmo dia)
  // estimativa sem calibrar: a live do YouTube terminou ~quando a transmissão foi encerrada no app (ou agora, se ainda no ar) → início = fim − duração do vídeo
  const estimar = g => { if (!g.vid || estYT[g.id] !== undefined) return; estYT[g.id] = null;
    const fimTx = g.t.vivo ? null : g.t.fim; if (!g.t.vivo && (!fimTx || diaL(fimTx) !== g.dia)) return;
    duracaoYT(g.vid).then(d => { if (!d) return; const ref = g.t.vivo ? Date.now() : fimTx; const a = ref - d * 1000;
      if (a <= g.ls[0].em && a >= g.ls[0].em - 6 * 3600e3) { estYT[g.id] = a; pintar(); } }); };
  const cabe = (g, a) => { if (a == null) return false; const d = durV[g.vid]; return !d || (g.ls[g.ls.length - 1].em - a) / 1000 <= d + 30; };
  // âncora gravada no próprio lance (tempo do vídeo no clique): player/YouTube = exato; "app" = início da transmissão no app
  const ancLance = (g, fontes) => { const l = g.ls.find(x => x.vt != null && fontes.includes(x.vtF)); return l ? l.em - l.vt * 1000 : null; };
  const ancora = g => [g.ini, ancLance(g, ["player", "youtube"]), g.vid && inicioYT[g.vid], estYT[g.id], ancLance(g, ["app"]), g.mesmoDia ? g.t.tr : null].find(a => a && cabe(g, a)) || null;
  const pos = (g, l) => { const a = ancora(g); return a == null ? null : (l.em - a) / 1000 + ajuste; };
  const lerTempo = txt => { const p = String(txt || "").trim().split(":").map(Number); if (!p.length || p.some(isNaN)) return null; return p.reduce((s, x) => s * 60 + x, 0); };
  function pintar() {
    const ab = box.open; box.textContent = ""; box.open = ab;
    const gs = grupos();
    box.append(hh("summary", null, "🎬 Melhores momentos" + (gs.length ? (n => " · " + n + (n === 1 ? " lance marcado" : " lances marcados"))(gs.reduce((s, g) => s + g.ls.length, 0)) : "")));
    box.append(hh("p", { class: "cap", text: "Durante a live, o mesário toca em ⭐ Lance bom (na súmula ou aqui no Ao vivo). Os lances ficam separados por jogo; cada um vira um link do YouTube no minuto certo, e o app corta os trechos do arquivo da gravação (baixado do YouTube Studio ou gravado no PRISM/OBS)." }));
    if (!gs.length) { box.append(hh("p", { class: "cap", text: "Nenhum lance marcado ainda." })); return; }
    const g = gs.find(x => x.id === sel) || gs[0]; sel = g.id; const t = g.t;
    box.append(hh("div", { class: "chips soc-txs" }, gs.slice(0, 16).map(x => hh("button", { type: "button", "aria-pressed": String(x.id === sel), onclick: () => { sel = x.id; saida = []; editVid = null; pintar(); } }, x.rot + " · " + x.dia + " (" + x.ls.length + ")"))));
    if (g.vid && inicioYT[g.vid] === undefined && ctx.inicioVideo) { inicioYT[g.vid] = null; ctx.inicioVideo(t, g.vid).then(v => { if (v) { inicioYT[g.vid] = v; pintar(); } }); }
    if (g.vid && durV[g.vid] === undefined) { durV[g.vid] = 0; duracaoYT(g.vid).then(d => { if (d) { durV[g.vid] = d; pintar(); } }); }
    if (!g.ini && !ancLance(g, ["player", "youtube"]) && !(g.vid && inicioYT[g.vid])) estimar(g);
    const ls = g.ls, a0 = ancora(g);
    // vídeo do jogo + calibragem
    const precisa = !g.vid || a0 == null;
    if (g.iniRuim || (g.ini && !cabe(g, g.ini))) box.append(hh("p", { class: "soc-aviso", text: "⚠ O tempo do Lance 1 salvo não serve (parece a hora do relógio ou passa do fim do vídeo). Acerte com o contador do player do YouTube, ex.: 1:02:30." }));
    if (ctx.salvarVideo && (precisa || editVid === g.id)) {
      const iv = hh("input", { value: g.vid ? "https://youtu.be/" + g.vid : "", placeholder: "https://youtu.be/… (link da live deste jogo)" });
      const it = hh("input", { value: a0 != null ? fmtSeg((ls[0].em - a0) / 1000) : "", placeholder: "ex.: 1:23:45", inputmode: "numeric" });
      box.append(hh("div", { class: "soc-cal" }, hh("b", { text: "Vídeo deste jogo no YouTube" }),
        hh("label", { class: "t-lbl" }, "Link da live (YouTube → Compartilhar → Copiar link)", iv),
        hh("label", { class: "t-lbl" }, "Tempo do PLAYER do vídeo em que aparece o Lance 1" + (ls[0].txt ? " (placar " + ls[0].txt.replace(/^.*?(\d+\s*x\s*\d+).*$/, "$1") + ")" : ""), it),
        hh("p", { class: "cap", text: "É o contador do vídeo no YouTube (ex.: 1:02:30 = 1 hora, 2 minutos e 30 segundos desde o começo da live), não a hora do relógio. O lance foi marcado às " + new Date(ls[0].em).toLocaleTimeString("pt-BR") + ". Os outros lances são calculados a partir dele." }),
        hh("div", { class: "t-linha" }, hh("button", { type: "button", onclick: async () => {
          const vid = lerVid(iv.value); if (iv.value.trim() && !vid) { ctx.toast && ctx.toast("Link do YouTube não reconhecido."); return; }
          const seg = lerTempo(it.value);
          if (seg != null && pareceHora(seg, ls[0])) { ctx.toast && ctx.toast("Esse é o horário do relógio. Digite o tempo do player do vídeo (ex.: 1:02:30)."); return; }
          const dv = durV[vid || g.vid]; if (seg != null && dv && seg > dv) { ctx.toast && ctx.toast("Esse tempo passa do fim do vídeo (" + fmtSeg(dv) + ")."); return; }
          const span = (ls[ls.length - 1].em - ls[0].em) / 1000;
          if (seg != null && dv && seg + span > dv + 30) { ctx.toast && ctx.toast("Com o Lance 1 em " + fmtSeg(seg) + ", o último lance cairia em " + fmtSeg(seg + span) + ", depois do fim do vídeo (" + fmtSeg(dv) + "). Confira o tempo no player."); return; }
          const cfg = { vid: vid || null, ini: seg != null ? ls[0].em - seg * 1000 - ajuste * 1000 : (g.cfg.ini || null) };
          try { await ctx.salvarVideo(t, g.k, cfg); g.t.videos = { ...(g.t.videos || {}), [g.k]: cfg }; editVid = null; ctx.toast && ctx.toast("Vídeo do jogo salvo."); pintar(); }
          catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para salvar."); }
        } }, "Salvar"), editVid === g.id && hh("button", { type: "button", class: "ghost", onclick: () => { editVid = null; pintar(); } }, "Cancelar"))));
    }
    const urlLance = (ini, fim, auto) => "https://www.youtube.com/embed/" + g.vid + "?start=" + Math.floor(ini) + "&end=" + Math.ceil(fim) + "&rel=0&playsinline=1" + (auto ? "&autoplay=1" : "");
    box.append(hh("ol", { class: "soc-lances" }, ls.map((l, i) => {
      const s = pos(g, l), ini = s == null ? null : Math.max(0, s - antes), fim = s == null ? null : s + depois, chave = g.id + "|" + i;
      return hh("li", null, hh("b", { text: "Lance " + (i + 1) }),
        hh("span", { text: " · às " + new Date(l.em).toLocaleTimeString("pt-BR") + " · " + (s == null ? "minuto do vídeo: acerte o Lance 1 acima" : "no vídeo em " + fmtSeg(s) + " · trecho " + fmtSeg(ini) + " → " + fmtSeg(fim) + " (" + Math.round(fim - ini) + " s)") + (l.txt ? " · " + l.txt : "") }),
        g.vid && ini != null && hh("div", { class: "soc-bts" },
          hh("button", { type: "button", class: "t-mini", onclick: () => { aberto = aberto === chave ? null : chave; pintar(); } }, aberto === chave ? "✕ Fechar" : "▶ Ver o lance"),
          hh("a", { href: "https://www.youtube.com/watch?v=" + g.vid + "&t=" + Math.floor(ini) + "s", target: "_blank", rel: "noopener", class: "soc-yt", title: "Abre no YouTube já no começo do trecho (lá o vídeo segue depois do lance)" }, "Abrir no YouTube ↗")),
        aberto === chave && g.vid && ini != null && playerTrecho(g.vid, ini, fim));
    })));
    if (!precisa && ctx.salvarVideo && editVid !== g.id) box.append(hh("button", { type: "button", class: "ghost t-mini", onclick: () => { editVid = g.id; pintar(); } }, "✎ Trocar o vídeo / acertar o tempo do Lance 1"));
    if (!g.vid) box.append(hh("p", { class: "cap", text: "Sem o link do vídeo deste jogo: cole o link acima para os botões do YouTube aparecerem." }));
    box.append(hh("div", { class: "t-linha soc-ajustes" },
      hh("label", { class: "t-lbl" }, "Segundos antes", hh("input", { type: "number", min: 3, max: 90, value: antes, onchange: e => { antes = Math.max(3, +e.target.value || 20); pintar(); } })),
      hh("label", { class: "t-lbl" }, "Segundos depois", hh("input", { type: "number", min: 0, max: 60, value: depois, onchange: e => { depois = Math.max(0, +e.target.value || 0); pintar(); } })),
      hh("label", { class: "t-lbl" }, "Ajuste fino (s)", hh("input", { type: "number", step: 1, value: ajuste, title: "Use se os cortes saírem adiantados (+) ou atrasados (−)", onchange: e => { ajuste = +e.target.value || 0; pintar(); } }))));
    box.append(hh("p", { class: "cap", text: g.ini ? "Tempos calculados pelo Lance 1 que você acertou. Cada link toca do trecho escolhido (segundos antes e depois). Se os cortes saírem adiantados ou atrasados, use o ajuste fino." : g.vid && inicioYT[g.vid] ? "O segundo zero é o início real da live no YouTube (lido pela API)." : estYT[g.id] ? "Tempos estimados pelo fim da live e a duração do vídeo. Abra o Lance 1: se não cair no lance, acerte o tempo dele em \"✎ Trocar o vídeo / acertar o tempo do Lance 1\"." : a0 != null ? "O segundo zero é quando a transmissão começou no app. Se o vídeo começou antes ou depois, acerte o tempo do Lance 1 ou use o ajuste fino." : "Acerte o tempo do Lance 1 no vídeo para calcular os outros." }));
    const inp = hh("input", { type: "file", accept: "video/*", hidden: true, onchange: e => { arquivo = e.target.files[0] || null; saida = []; pintar(); } });
    box.append(hh("div", { class: "t-linha" }, inp, hh("button", { type: "button", class: "ghost", onclick: () => inp.click() }, arquivo ? "Trocar o arquivo (" + arquivo.name.slice(0, 28) + ")" : "Escolher o arquivo da gravação")));
    if (arquivo && !prog && a0 != null) box.append(hh("div", { class: "t-linha" },
      hh("button", { type: "button", onclick: () => fazer(g, ls, false) }, "✂ Cortar cada lance"),
      hh("button", { type: "button", class: "ghost", onclick: () => fazer(g, ls, true) }, "🎞 Um vídeo com todos (melhores momentos)")));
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
  async function fazer(g, ls, juntar) {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { ctx.toast && ctx.toast("Este navegador não corta vídeo. Use o Chrome no computador ou no Android."); return; }
    saida = []; const tre = ls.map((l, i) => ({ ini: Math.max(0, pos(g, l) - antes), fim: pos(g, l) + depois, titulo: "Lance " + (i + 1) }));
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
  return { el: box, atualizar(l) { const porTr = new Map(); lista = [];
    (l || []).forEach(x => { if (!x || !x.tr) return; const j = porTr.get(x.tr);
      if (!j) { const c = { ...x }; porTr.set(x.tr, c); lista.push(c); return; }
      // mesma transmissão no ar e no histórico: junta os vídeos salvos nos dois
      j.videos = { ...(x.videos || {}), ...(j.videos || {}) }; if (!vidOk(j.videoId) && vidOk(x.videoId)) j.videoId = x.videoId; });
    if (!prog) pintar(); } };
}


/* ================= DIVULGAÇÃO: capas do YouTube e posts antes dos jogos ================= */
// x = { T, jogos: [{id, num, a, b, rotA, rotB, faseNome, data, hora, local, quadra, status, previsto}], esporte, marca, fotoDe(aid), pats, hashtags, canal: "@handle", local }
const DIAS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"], DIAS_L = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dataBR = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return d + "/" + m; };
const diaSem = (s, longo) => { if (!s) return ""; const [y, m, d] = s.split("-").map(Number), w = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); return (longo ? DIAS_L : DIAS)[w]; };
const eqDe = (T, id) => (T.equipes || []).find(e => e.id === id) || null;
function ladoPromo(T, id, rot) { const e = id && eqDe(T, id); return e ? { nome: e.nome, escudo: e.escudo, cor1: e.cor1, cor2: e.cor2, e } : { nome: rot || "A definir", vaga: true }; }
function quando(j, x) { return [diaSem(j.data) && diaSem(j.data) + " " + dataBR(j.data), j.hora && j.hora.replace(":", "H")].filter(Boolean).join(" · "); }
function localDe(j, x) { const et = ((x.T.etapas || [])[j.etapa || 0]) || {}; return [j.local || et.local || x.local || "", j.quadra || ""].filter(Boolean).join(" · "); }
function fundoDuplo(g, W, H, cA, cB, m) {
  const a = hex2(cA || m.cor), b = hex2(cB || m.escura || "#222"), e = [8, 10, 16];
  const ga = g.createLinearGradient(0, 0, W * 0.55, H); ga.addColorStop(0, rgb(mist(a, [255, 255, 255], 0.08))); ga.addColorStop(1, rgb(mist(a, e, 0.65)));
  g.fillStyle = ga; g.fillRect(0, 0, W, H);
  g.save(); g.beginPath(); g.moveTo(W * 0.58, 0); g.lineTo(W, 0); g.lineTo(W, H); g.lineTo(W * 0.42, H); g.closePath(); g.clip();
  const gb = g.createLinearGradient(W, 0, W * 0.45, H); gb.addColorStop(0, rgb(mist(b, [255, 255, 255], 0.08))); gb.addColorStop(1, rgb(mist(b, e, 0.65)));
  g.fillStyle = gb; g.fillRect(0, 0, W, H); g.restore();
  g.save(); g.globalAlpha = 0.07; g.strokeStyle = "#fff"; g.lineWidth = 3; for (let x = -H; x < W; x += 30) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H * 0.6, 0); g.stroke(); } g.restore();
  // faixa diagonal no meio
  g.save(); g.beginPath(); g.moveTo(W * 0.565, 0); g.lineTo(W * 0.595, 0); g.lineTo(W * 0.435, H); g.lineTo(W * 0.405, H); g.closePath(); g.fillStyle = m.destaque || "#f6d20b"; g.globalAlpha = 0.9; g.fill(); g.restore();
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.8); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.55)"); g.fillStyle = v; g.fillRect(0, 0, W, H);
}
function vaga(g, cx, cy, r, rot) {
  g.save(); g.beginPath(); g.arc(cx, cy, r * 0.85, 0, Math.PI * 2); g.fillStyle = "rgba(0,0,0,.35)"; g.fill(); g.setLineDash([r * 0.12, r * 0.08]); g.lineWidth = Math.max(4, r * 0.04); g.strokeStyle = "rgba(255,255,255,.6)"; g.stroke(); g.restore();
  texto(g, "?", cx, cy + r * 0.32, r, r * 0.9, { fam: ANTON, cor: "rgba(255,255,255,.75)" });
}
function selo(g, x, y, txt, size, cor, corTxt, al = "left") {
  g.font = "700 " + size + "px " + OSW; const w = g.measureText(txt).width + size * 1.4, h = size * 1.7, x0 = al === "right" ? x - w : al === "center" ? x - w / 2 : x;
  g.save(); rr(g, x0, y, w, h, h / 2); g.fillStyle = cor; g.fill(); g.restore();
  texto(g, txt, x0 + w / 2, y + h * 0.69, w, size, { peso: 700, cor: corTxt || "#fff" }); return w;
}
function aoVivo(g, x, y, size, al) {
  const txt = "AO VIVO"; g.font = "700 " + size + "px " + OSW; const w = g.measureText(txt).width + size * 2.4, h = size * 1.7, x0 = al === "right" ? x - w : al === "center" ? x - w / 2 : x;
  g.save(); rr(g, x0, y, w, h, h / 2); g.fillStyle = "#e11d2a"; g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 12; g.fill(); g.restore();
  g.beginPath(); g.arc(x0 + size * 0.9, y + h / 2, size * 0.32, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
  texto(g, txt, x0 + size * 1.4 + (w - size * 1.4) / 2 - size * 0.2, y + h * 0.69, w, size, { peso: 700 });
}
async function logoTopo(g, x, m, x0, y0, s) {
  const lg = await img(x.T.logo || m.logo); if (!lg) return 0;
  g.save(); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 14; rr(g, x0, y0, s, s, s * 0.18); g.fillStyle = "#fff"; g.fill(); g.restore(); conter(g, lg, x0 + s * 0.07, y0 + s * 0.07, s * 0.86, s * 0.86); return s;
}
// capa VS de um jogo: fmt = "yt" (1280x720) | "feed" (1080x1350) | "story" (1080x1920)
async function arteVS(x, j, fmt) {
  const m = x.marca || {}, W = fmt === "yt" ? 1280 : 1080, H = fmt === "yt" ? 720 : fmt === "feed" ? 1350 : 1920, [c, g] = tela(W, H);
  const A = ladoPromo(x.T, j.a, j.rotA), B = ladoPromo(x.T, j.b, j.rotB), dest = m.destaque || "#f6d20b", escTxt = luz(hex2(dest)) > 0.6 ? "#111" : "#fff";
  fundoDuplo(g, W, H, A.cor1 || m.cor, B.cor1 || m.escura, m);
  const [ea, eb] = await Promise.all([img(A.escudo), img(B.escudo)]);
  const yt = fmt === "yt", st = fmt === "story";
  // topo: logo do torneio + nome + fase
  const sL = yt ? 92 : 120, wl = await logoTopo(g, x, m, yt ? 34 : 50, yt ? 28 : 54, sL), tx = (yt ? 34 : 50) + (wl ? wl + 20 : 0);
  if (yt) {
    texto(g, (x.T.nome || "").toUpperCase(), tx, 70, W - tx - 230, 34, { fam: ANTON, al: "left", sombra: 8 });
    texto(g, (j.faseNome || "").toUpperCase(), tx, 112, W - tx - 230, 28, { peso: 700, al: "left", cor: dest, sombra: 6 });
    aoVivo(g, W - 34, 36, 30, "right");
  } else {
    texto(g, (x.T.nome || "").toUpperCase(), wl ? tx : W / 2, st ? 102 : 100, W - (wl ? tx + 50 : 100), 46, { fam: ANTON, al: wl ? "left" : "center", sombra: 8 });
    texto(g, (j.faseNome || "").toUpperCase(), wl ? tx : W / 2, st ? 154 : 150, W - (wl ? tx + 50 : 100), 36, { peso: 700, al: wl ? "left" : "center", cor: dest, sombra: 6 });
  }
  // escudos, nomes e VS
  const r = yt ? 150 : st ? 210 : 150, cyE = yt ? 370 : st ? 760 : 560, xa = yt ? W * 0.24 : W * 0.24, xb = W - xa;
  const pinta = (L, im, cx) => { if (L.vaga) vaga(g, cx, cyE, r, L.nome); else escudoOuInicial(g, im, L.nome, cx, cyE, r, L.cor1); };
  if (st) { // no story os escudos ficam um em cima do outro
    const y1 = 520, y2 = 1150, rr2 = 190;
    const pinta2 = (L, im, cy) => { if (L.vaga) vaga(g, W / 2, cy, rr2, L.nome); else escudoOuInicial(g, im, L.nome, W / 2, cy, rr2, L.cor1); };
    pinta2(A, ea, y1); texto(g, A.nome.toUpperCase(), W / 2, y1 + rr2 + 76, W - 120, 68, { fam: ANTON, sombra: 10 });
    texto(g, "VS", W / 2, (y1 + y2) / 2 + 92, 400, 150, { fam: ANTON, cor: dest, sombra: 22 });
    pinta2(B, eb, y2); texto(g, B.nome.toUpperCase(), W / 2, y2 + rr2 + 76, W - 120, 68, { fam: ANTON, sombra: 10 });
  } else {
    pinta(A, ea, xa); pinta(B, eb, xb);
    const fsN = yt ? 46 : 52, yN = cyE + r + (yt ? 58 : 72), wN = yt ? W * 0.4 : W * 0.46;
    texto(g, A.nome.toUpperCase(), xa, yN, wN, fsN, { fam: ANTON, sombra: 10 }); texto(g, B.nome.toUpperCase(), xb, yN, wN, fsN, { fam: ANTON, sombra: 10 });
    g.save(); g.lineWidth = yt ? 10 : 12; g.strokeStyle = "rgba(0,0,0,.55)"; g.font = (yt ? 170 : 200) + "px " + ANTON; g.textAlign = "center"; g.strokeText("VS", W / 2, cyE + (yt ? 60 : 72)); g.restore();
    texto(g, "VS", W / 2, cyE + (yt ? 60 : 72), 400, yt ? 170 : 200, { fam: ANTON, cor: dest, sombra: 24 });
  }
  // faixa de data, hora e local
  const q = quando(j, x), lc = localDe(j, x);
  if (yt) {
    g.save(); g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(0, H - 92, W, 92); g.fillStyle = dest; g.fillRect(0, H - 92, W, 6); g.restore();
    texto(g, [q, lc].filter(Boolean).join("   ·   "), W / 2, H - 30, W - 80, 40, { fam: ANTON });
  } else {
    const yB = st ? 1570 : 980, hB = st ? 200 : 170;
    g.save(); rr(g, 60, yB, W - 120, hB, 28); g.fillStyle = "rgba(0,0,0,.5)"; g.fill(); g.lineWidth = 4; g.strokeStyle = dest; g.stroke(); g.restore();
    texto(g, q || "DATA A DEFINIR", W / 2, yB + hB * 0.48, W - 180, st ? 74 : 64, { fam: ANTON });
    texto(g, lc || (x.canal ? "AO VIVO NO YOUTUBE " + x.canal : "AO VIVO NO YOUTUBE"), W / 2, yB + hB * 0.82, W - 180, 34, { peso: 600, cor: "rgba(255,255,255,.85)" });
    if (!st || !x.pats || !x.pats.length) aoVivo(g, W / 2, yB - (st ? 110 : 96), 34, "center");
    else aoVivo(g, W / 2, yB - 110, 34, "center");
    if (lc && x.canal) texto(g, "📺 " + x.canal, W / 2, yB + hB + (st ? 60 : 50), W - 120, 30, { peso: 600, cor: "rgba(255,255,255,.8)" });
  }
  if (!yt) await faixaPat(g, W, H, x.pats, m);
  return c;
}
// capa "Jogos do dia" (2 a 4 jogos do mesmo dia numa imagem só): fmt = "yt" (1280x720) | "feed" (1080x1350)
async function arteDia(x, js, fmt) {
  const m = x.marca || {}, yt = fmt === "yt", W = yt ? 1280 : 1080, H = yt ? 720 : 1350, [c, g] = tela(W, H), dest = m.destaque || "#f6d20b", dS = luz(hex2(dest)) > 0.6 ? "#111" : "#fff";
  fundo(g, W, H, m);
  const sL = yt ? 84 : 110, x0 = yt ? 34 : 50, wl = await logoTopo(g, x, m, x0, yt ? 26 : 50, sL), tx = x0 + (wl ? wl + 20 : 0), d = js[0].data;
  texto(g, (x.T.nome || "").toUpperCase(), tx, yt ? 64 : 98, W - tx - (yt ? 230 : 50), yt ? 32 : 44, { fam: ANTON, al: "left", sombra: 8 });
  texto(g, "JOGOS DO DIA" + (d ? " · " + diaSem(d) + " " + dataBR(d) : ""), tx, yt ? 104 : 148, W - tx - (yt ? 230 : 50), yt ? 30 : 38, { peso: 700, al: "left", cor: dest, sombra: 6 });
  if (yt) aoVivo(g, W - 34, 34, 28, "right");
  const top0 = yt ? 136 : 200, bot = yt ? 84 : (x.pats && x.pats.some(p => p && p.logo) ? 300 : 210), n = js.length, gap = yt ? 14 : 24, rh = (H - top0 - bot - gap * (n - 1)) / n;
  const escs = await Promise.all(js.flatMap(j => [ladoPromo(x.T, j.a, j.rotA), ladoPromo(x.T, j.b, j.rotB)].map(L => img(L.escudo))));
  js.forEach((j, i) => {
    const y = top0 + i * (rh + gap), A = ladoPromo(x.T, j.a, j.rotA), B = ladoPromo(x.T, j.b, j.rotB), ca = hex2(A.cor1 || m.cor), cb = hex2(B.cor1 || m.escura || "#333");
    const L = 40, R = W - L, w = R - L, r = Math.min(rh * (yt ? 0.4 : 0.36), yt ? 96 : 110), mid = W / 2;
    g.save(); rr(g, L, y, w, rh, 22); g.clip();
    const gr = g.createLinearGradient(L, 0, R, 0); gr.addColorStop(0, rgb(mist(ca, [0, 0, 0], 0.25), 0.92)); gr.addColorStop(0.47, rgb(mist(ca, [0, 0, 0], 0.55), 0.92)); gr.addColorStop(0.53, rgb(mist(cb, [0, 0, 0], 0.55), 0.92)); gr.addColorStop(1, rgb(mist(cb, [0, 0, 0], 0.25), 0.92));
    g.fillStyle = gr; g.fillRect(L, y, w, rh);
    g.save(); g.globalAlpha = 0.08; g.strokeStyle = "#fff"; g.lineWidth = 3; for (let k = L - rh; k < R; k += 26) { g.beginPath(); g.moveTo(k, y + rh); g.lineTo(k + rh * 0.6, y); g.stroke(); } g.restore();
    g.restore();
    g.save(); rr(g, L, y, w, rh, 22); g.lineWidth = 2; g.strokeStyle = "rgba(255,255,255,.22)"; g.stroke(); g.restore();
    // escudos nas pontas, nomes por dentro, VS no meio com horário e fase
    const xa = yt ? L + 30 + r : L + w * 0.22, xb = yt ? R - 30 - r : R - w * 0.22, cy = y + rh / 2 + (yt ? 0 : -18);
    const pinta = (Lx, im, cx) => { if (Lx.vaga) vaga(g, cx, cy, r, Lx.nome); else escudoOuInicial(g, im, Lx.nome, cx, cy, r, Lx.cor1); };
    pinta(A, escs[i * 2], xa); pinta(B, escs[i * 2 + 1], xb);
    const fsN = yt ? 38 : 44, wN = yt ? (mid - 90) - (xa + r + 18) : W * 0.42;
    if (yt) { texto(g, A.nome.toUpperCase(), xa + r + 18, cy + fsN * 0.36, wN, fsN, { fam: ANTON, al: "left", sombra: 8 }); texto(g, B.nome.toUpperCase(), xb - r - 18, cy + fsN * 0.36, wN, fsN, { fam: ANTON, al: "right", sombra: 8 }); }
    else { texto(g, A.nome.toUpperCase(), xa, cy + r + 52, w * 0.4, fsN, { fam: ANTON, sombra: 8 }); texto(g, B.nome.toUpperCase(), xb, cy + r + 52, w * 0.4, fsN, { fam: ANTON, sombra: 8 }); }
    const fsV = yt ? Math.min(78, rh * 0.42) : Math.min(120, rh * 0.36), yV = yt ? cy + fsV * 0.18 : cy + fsV * 0.34;
    g.save(); g.lineWidth = 8; g.strokeStyle = "rgba(0,0,0,.55)"; g.font = fsV + "px " + ANTON; g.textAlign = "center"; g.strokeText("VS", mid, yV); g.restore();
    texto(g, "VS", mid, yV, 200, fsV, { fam: ANTON, cor: dest, sombra: 16 });
    const hora = j.hora ? j.hora.replace(":", "H") : "", fase = (j.faseNome || "").toUpperCase();
    if (hora) selo(g, mid, y + (yt ? 10 : 16), hora, yt ? 20 : 28, dest, dS, "center");
    if (fase) texto(g, fase, mid, yt ? y + rh - 14 : y + rh - 20, yt ? 220 : 360, yt ? 18 : 26, { peso: 700, cor: "rgba(255,255,255,.9)", sombra: 4 });
  });
  const lc = localDe(js[0], x);
  if (yt) {
    g.save(); g.fillStyle = "rgba(0,0,0,.6)"; g.fillRect(0, H - 64, W, 64); g.fillStyle = dest; g.fillRect(0, H - 64, W, 5); g.restore();
    texto(g, [lc, x.canal ? "AO VIVO NO YOUTUBE " + x.canal : "AO VIVO NO YOUTUBE"].filter(Boolean).join("   ·   "), W / 2, H - 20, W - 80, 30, { fam: ANTON });
  } else {
    aoVivo(g, W / 2, H - bot + 22, 34, "center");
    texto(g, [lc, x.canal].filter(Boolean).join(" · ") || "AO VIVO NO YOUTUBE", W / 2, H - bot + 118, W - 120, 34, { peso: 600, cor: "rgba(255,255,255,.85)" });
    await faixaPat(g, W, H, x.pats, m);
  }
  return c;
}
// tabela de jogos (feed ou story)
async function arteAgenda(x, story) {
  const m = x.marca || {}, W = 1080, H = story ? 1920 : 1350, [c, g] = tela(W, H), T = x.T, dest = m.destaque || "#f6d20b";
  fundo(g, W, H, m);
  await cabecalho(g, W, { logo: T.logo }, m, "TABELA DE JOGOS", T.nome || "");
  const js = [...x.jogos].sort((a, b) => ((a.data || "9") + (a.hora || "")).localeCompare((b.data || "9") + (b.hora || "")) || (a.num || 0) - (b.num || 0));
  const dias = []; js.forEach(j => { const k = j.data || ""; let d = dias.find(z => z.k === k); if (!d) dias.push(d = { k, js: [] }); d.js.push(j); });
  const escs = {}; await Promise.all((T.equipes || []).map(async e => { escs[e.id] = await img(e.escudo); }));
  const top = story ? 260 : 230, fim = H - ((x.pats || []).some(p => p && p.logo) ? 170 : 90), n = js.length, nd = dias.length;
  const lh = Math.min(story ? 120 : 92, (fim - top - nd * 62) / Math.max(1, n)), fs = Math.min(34, lh * 0.42);
  let y = top;
  for (const d of dias) {
    texto(g, d.k ? (diaSem(d.k, true) + ", " + dataBR(d.k)).toUpperCase() : "DATA A DEFINIR", 60, y + 40, W - 120, 32, { peso: 700, al: "left", cor: dest }); y += 58;
    for (const j of d.js) {
      g.save(); rr(g, 50, y, W - 100, lh - 10, 14); g.fillStyle = "rgba(0,0,0,.3)"; g.fill(); g.restore();
      const cy = y + (lh - 10) / 2, s = Math.min(lh - 26, 60);
      texto(g, (j.hora || "--:--"), 120, cy + fs * 0.36, 130, fs * 1.1, { fam: ANTON, cor: "#fff" });
      const lado = (id, rot, xx, al) => { const e = id && eqDe(T, id), es = id && escs[id];
        if (es) conter(g, es, al === "right" ? xx - s : xx, cy - s / 2, s, s);
        texto(g, e ? e.nome : rot || "A definir", al === "right" ? xx - (es ? s + 12 : 0) : xx + (es ? s + 12 : 0), cy + fs * 0.36, 300, fs, { peso: e ? 700 : 500, al: al === "right" ? "right" : "left", cor: e ? "#fff" : "rgba(255,255,255,.6)" }); };
      lado(j.a, j.rotA, 560, "right"); texto(g, "x", 600, cy + fs * 0.36, 40, fs, { peso: 700, cor: dest }); lado(j.b, j.rotB, 640, "left");
      texto(g, (j.faseNome || "").replace(/^Disputa de /, "").toUpperCase(), 1000, cy - lh * 0.18, 150, fs * 0.55, { peso: 600, al: "right", cor: "rgba(255,255,255,.65)" });
      y += lh;
    }
    y += 4;
  }
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
// capa geral do torneio (yt, feed, story): logo, nome, datas e escudos das equipes
async function arteCapa(x, fmt) {
  const m = x.marca || {}, T = x.T, W = fmt === "yt" ? 1280 : 1080, H = fmt === "yt" ? 720 : fmt === "feed" ? 1350 : 1920, [c, g] = tela(W, H), dest = m.destaque || "#f6d20b", yt = fmt === "yt";
  fundo(g, W, H, m);
  const ds = x.jogos.map(j => j.data).filter(Boolean).sort(), per = ds.length ? (ds[0] === ds[ds.length - 1] ? dataBR(ds[0]) : dataBR(ds[0]).slice(0, 2) + " A " + dataBR(ds[ds.length - 1])) + "/" + ds[0].slice(0, 4) : "";
  const lg = await img(T.logo || m.logo), sL = yt ? 300 : fmt === "feed" ? 300 : 520, yL = yt ? 70 : fmt === "feed" ? 60 : 200;
  if (lg) { g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 40; conter(g, lg, yt ? 70 : (W - sL) / 2, yL, sL, sL); g.restore(); }
  const eqs = T.equipes || [], escs = await Promise.all(eqs.map(e => img(e.escudo)));
  if (yt) {
    const x0 = 420, wT = W - x0 - 50;
    texto(g, (T.nome || "").toUpperCase(), x0, 170, wT, 78, { fam: ANTON, al: "left", sombra: 12 });
    texto(g, per, x0, 240, wT, 46, { fam: ANTON, al: "left", cor: dest });
    aoVivo(g, x0, 280, 30, "left");
    const n = eqs.length, s = Math.min(130, (wT + 20) / Math.max(1, Math.ceil(n / (n > 6 ? 2 : 1))) - 20), cols = n > 6 ? Math.ceil(n / 2) : n;
    eqs.forEach((e, i) => { const r = Math.floor(i / cols), k = i % cols; const cx = x0 + k * (s + 20), cy = 390 + r * (s + 30); if (escs[i]) conter(g, escs[i], cx, cy, s, s); else escudoOuInicial(g, null, e.nome, cx + s / 2, cy + s / 2, s / 2, e.cor1); });
    g.save(); g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, H - 76, W, 76); g.fillStyle = dest; g.fillRect(0, H - 76, W, 5); g.restore();
    texto(g, [x.local, x.canal].filter(Boolean).join("   ·   ") || "TRANSMISSÃO AO VIVO", W / 2, H - 24, W - 80, 34, { fam: ANTON });
    return c;
  }
  let y = yL + (lg ? sL + (fmt === "feed" ? 70 : 90) : 160);
  texto(g, (T.nome || "").toUpperCase(), W / 2, y, W - 100, fmt === "story" ? 100 : 84, { fam: ANTON, sombra: 12 }); y += fmt === "story" ? 90 : 76;
  if (per) { texto(g, per, W / 2, y, W - 100, 60, { fam: ANTON, cor: dest }); y += 50; }
  const n = eqs.length, cols = n <= 4 ? n : Math.ceil(n / 2), s = Math.min(fmt === "feed" ? 150 : 170, (W - 120) / cols - 24), y0 = y + 40;
  eqs.forEach((e, i) => { const r = Math.floor(i / cols), k = i % cols, nr = Math.min(cols, n - r * cols), x0 = (W - nr * (s + 24) + 24) / 2 + k * (s + 24), cy = y0 + r * (s + 70);
    if (escs[i]) conter(g, escs[i], x0, cy, s, s); else escudoOuInicial(g, null, e.nome, x0 + s / 2, cy + s / 2, s / 2, e.cor1);
    texto(g, e.nome.toUpperCase(), x0 + s / 2, cy + s + 36, s + 20, 24, { peso: 700, cor: "rgba(255,255,255,.9)" }); });
  y = y0 + Math.ceil(n / cols) * (s + 70) + (fmt === "feed" ? 20 : 50);
  aoVivo(g, W / 2, y, 34, "center"); y += fmt === "feed" ? 100 : 110;
  if (x.local || x.canal) texto(g, [x.local, x.canal].filter(Boolean).join("  ·  "), W / 2, y, W - 120, 36, { peso: 600, cor: "rgba(255,255,255,.85)" });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
// apresentação de cada equipe (feed): escudo, nome e o elenco com foto, número e técnico
async function arteElenco(x, e) {
  const m = x.marca || {}, W = 1080, H = 1350, [c, g] = tela(W, H), dest = m.destaque || "#f6d20b";
  const cor = hex2(e.cor1 || m.cor), cor2 = e.cor2 || dest;
  const gr = g.createLinearGradient(0, 0, W * 0.4, H); gr.addColorStop(0, rgb(mist(cor, [255, 255, 255], 0.1))); gr.addColorStop(0.6, rgb(mist(cor, [10, 10, 14], 0.45))); gr.addColorStop(1, rgb(mist(cor, [0, 0, 0], 0.8)));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.07; g.strokeStyle = "#fff"; g.lineWidth = 3; for (let xx = -H; xx < W; xx += 30) { g.beginPath(); g.moveTo(xx, H); g.lineTo(xx + H * 0.6, 0); g.stroke(); } g.restore();
  g.fillStyle = cor2; g.fillRect(0, 0, W, 12);
  const es = await img(e.escudo); if (es) { g.save(); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 30; conter(g, es, 50, 50, 210, 210); g.restore(); }
  texto(g, "APRESENTANDO", 290, 110, W - 330, 34, { peso: 700, al: "left", cor: luz(hex2(cor2)) < 0.25 ? "#fff" : cor2 });
  texto(g, e.nome.toUpperCase(), 290, 200, W - 330, 90, { fam: ANTON, al: "left", sombra: 12 });
  texto(g, (x.T.nome || ""), 290, 248, W - 330, 30, { peso: 500, al: "left", cor: "rgba(255,255,255,.75)" });
  const ats = (e.atletas || []), n = ats.length, cols = n > 9 ? 4 : 3, rows = Math.ceil(n / cols), top = 310, bot = H - ((x.pats || []).some(p => p && p.logo) ? 230 : 140);
  const cw = (W - 100) / cols, ch = Math.min(260, (bot - top) / Math.max(1, rows)), r = Math.min(cw * 0.36, ch * 0.34);
  const fotos = await Promise.all(ats.map(async a => { try { return await img(x.fotoDe ? await x.fotoDe(a.id) : null); } catch (er) { return null; } }));
  ats.forEach((a, i) => {
    const k = i % cols, rI = Math.floor(i / cols), nr = Math.min(cols, n - rI * cols), cx = (W - nr * cw) / 2 + k * cw + cw / 2, cy = top + rI * ch + r + 6;
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,.12)"; g.fill(); g.clip();
    const f = fotos[i]; if (f) { const k2 = Math.max(2 * r / f.width, 2 * r / f.height) * 1.05; g.drawImage(f, cx - f.width * k2 / 2, cy - r * 1.02, f.width * k2, f.height * k2); }
    else texto(g, (a.nome || "?").replace(/\s*\(.*\)/, "").split(/\s+/).map(p => p[0]).slice(0, 2).join("").toUpperCase(), cx, cy + r * 0.3, r * 1.6, r * 0.8, { fam: ANTON, cor: "rgba(255,255,255,.8)" });
    g.restore();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = e.capitao === a.id ? dest : "rgba(255,255,255,.55)"; g.stroke();
    if (a.num != null && a.num !== "") { g.beginPath(); g.arc(cx + r * 0.72, cy + r * 0.72, r * 0.3, 0, Math.PI * 2); g.fillStyle = cor2; g.fill(); texto(g, String(a.num), cx + r * 0.72, cy + r * 0.84, r * 0.5, r * 0.34, { fam: ANTON, cor: luz(hex2(cor2)) > 0.6 ? "#111" : "#fff" }); }
    const nome = (a.nome || "").replace(/\s*\(([^)]*)\)\s*/, (s0, ap) => " “" + ap + "” ").trim();
    texto(g, nome + (e.capitao === a.id ? " (C)" : ""), cx, cy + r + 38, cw - 16, Math.min(28, ch * 0.13), { peso: 700 });
  });
  if (e.tecnico) texto(g, "Técnico: " + e.tecnico, W / 2, bot + 50, W - 100, 32, { peso: 600, cor: "rgba(255,255,255,.85)" });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
// grupos (feed)
async function arteGrupos(x) {
  const T = x.T, et = (T.etapas || [])[0] || {}, gs = C.gruposDe(et); if (!gs.length || gs.every(gp => !gp.length)) return null;
  const m = x.marca || {}, W = 1080, H = 1350, [c, g] = tela(W, H), dest = m.destaque || "#f6d20b";
  fundo(g, W, H, m);
  await cabecalho(g, W, { logo: T.logo }, m, gs.length > 1 ? "OS GRUPOS" : "AS EQUIPES", T.nome || "");
  const escs = {}; await Promise.all((T.equipes || []).map(async e => { escs[e.id] = await img(e.escudo); }));
  const top = 250, bot = H - ((x.pats || []).some(p => p && p.logo) ? 180 : 80), hg = (bot - top) / gs.length;
  gs.forEach((gp, gi) => { const y0 = top + gi * hg;
    texto(g, gs.length > 1 ? "GRUPO " + C.letraGrupo(gi) : "", W / 2, y0 + 56, W, 52, { fam: ANTON, cor: dest });
    const n = gp.length, s = Math.min(200, (W - 100) / n - 40, hg - 180);
    gp.forEach((id, i) => { const e = eqDe(T, id) || { nome: "—" }, cx = (W - n * (s + 40) + 40) / 2 + i * (s + 40); if (escs[id]) conter(g, escs[id], cx, y0 + 90, s, s); else escudoOuInicial(g, null, e.nome, cx + s / 2, y0 + 90 + s / 2, s / 2, e.cor1);
      texto(g, e.nome.toUpperCase(), cx + s / 2, y0 + 90 + s + 44, s + 36, 30, { peso: 700 }); });
  });
  await faixaPat(g, W, H, x.pats, m);
  return c;
}
const nomeJogoTxt = (T, j) => ladoPromo(T, j.a, j.rotA).nome + " x " + ladoPromo(T, j.b, j.rotB).nome;
function textosYT(x, j) {
  const T = x.T, jt = nomeJogoTxt(T, j), d = j.data ? dataBR(j.data) : "", hr = j.hora || "", lc = localDe(j, x), tag = x.hashtags ? "\n\n" + x.hashtags : "";
  let tit = [T.nome, [j.faseNome, jt].filter(Boolean).join(": "), [d, hr].filter(Boolean).join(" ")].filter(Boolean).join(" | ");
  if (tit.length > 100) tit = [jt, j.faseNome, [d, hr].filter(Boolean).join(" ")].filter(Boolean).join(" | ").slice(0, 100);
  const bola = x.esporte === "biribol" ? "🏐 " : "🏀 ", desc = bola + T.nome + "\n" + (j.faseNome ? j.faseNome + ": " : "") + jt + "\n📅 " + (j.data ? diaSem(j.data, true) + ", " + d + "/" + j.data.slice(0, 4) : "data a definir") + (hr ? " às " + hr : "") + (lc ? "\n📍 " + lc : "") + "\n\nTransmissão ao vivo com placar, estatísticas e destaques dos atletas." + tag;
  return { tit, desc, leg: "🆚 " + jt + "\n" + [T.nome, j.faseNome].filter(Boolean).join(" · ") + "\n📅 " + [j.data ? diaSem(j.data, true) + ", " + d : "", hr].filter(Boolean).join(" às ") + (lc ? "\n📍 " + lc : "") + "\n🔴 Ao vivo no YouTube" + (x.canal ? " " + x.canal : "") + tag };
}
// gera o material de divulgação → [{ grupo, tipo, titulo, legenda, ytTitulo, ytDesc, blob, w, h, arq }]
// opts = { so: jogoId (só um jogo), jogos: true, torneio: true, equipes: true, onProg(i, n) }
export async function gerarPromo(x, opts = {}) {
  await fontes();
  const out = [], T = x.T, tag = x.hashtags ? "\n" + x.hashtags : "", tarefas = [];
  const add = (grupo, tipo, titulo, fn, extra = {}) => tarefas.push(async () => { const cv = await fn(); if (!cv) return; const blob = await new Promise(ok => cv.toBlob(ok, "image/jpeg", 0.92));
    if (blob) out.push({ grupo, tipo, titulo, blob, w: cv.width, h: cv.height, arq: nomeArq(titulo) + ".jpg", ...extra }); });
  const lista = [...x.jogos].filter(j => !opts.so || j.id === opts.so).sort((a, b) => ((a.data || "9") + (a.hora || "")).localeCompare((b.data || "9") + (b.hora || "")) || (a.num || 0) - (b.num || 0));
  if (!opts.so && opts.torneio !== false) {
    const ds = x.jogos.map(j => j.data).filter(Boolean).sort();
    const legT = (x.esporte === "biribol" ? "🏐 " : "🏀 ") + T.nome + (ds.length ? "\n📅 De " + dataBR(ds[0]) + " a " + dataBR(ds[ds.length - 1]) : "") + "\n" + (T.equipes || []).map(e => "• " + e.nome).join("\n") + "\n🔴 Todos os jogos ao vivo no YouTube" + (x.canal ? " " + x.canal : "") + tag;
    add("torneio", "yt", "Capa do torneio (YouTube)", () => arteCapa(x, "yt"), { legenda: legT, ytTitulo: T.nome + " | Ao vivo", ytDesc: legT });
    add("torneio", "feed", "Capa do torneio (feed)", () => arteCapa(x, "feed"), { legenda: legT });
    add("torneio", "story", "Capa do torneio (story)", () => arteCapa(x, "story"), { legenda: legT });
    add("torneio", "feed", "Tabela de jogos (feed)", () => arteAgenda(x, false), { legenda: "📅 Tabela de jogos do " + T.nome + "\n" + lista.map(j => [j.data ? dataBR(j.data) : "", j.hora, "·", nomeJogoTxt(T, j), j.faseNome ? "(" + j.faseNome + ")" : ""].filter(Boolean).join(" ")).join("\n") + tag });
    add("torneio", "story", "Tabela de jogos (story)", () => arteAgenda(x, true), { legenda: "📅 Tabela de jogos do " + T.nome + tag });
    add("torneio", "feed", "Grupos (feed)", () => arteGrupos(x), { legenda: (x.esporte === "biribol" ? "🏐" : "🏀") + " Os grupos do " + T.nome + tag });
  }
  // capa "Jogos do dia" para cada dia com 2 a 4 jogos (uma live com todos os jogos do dia)
  if (!opts.so && opts.dias !== false) { const porDia = {}; lista.forEach(j => { if (j.data) (porDia[j.data] = porDia[j.data] || []).push(j); });
    Object.entries(porDia).filter(([, js]) => js.length >= 2 && js.length <= 4).forEach(([d, js]) => {
      const rot = "Jogos do dia " + dataBR(d), leg = (x.esporte === "biribol" ? "🏐 " : "🏀 ") + T.nome + " · Jogos de " + diaSem(d, true) + ", " + dataBR(d) + "\n" + js.map(j => (j.hora ? "⏰ " + j.hora + " · " : "") + nomeJogoTxt(T, j) + (j.faseNome ? " (" + j.faseNome + ")" : "")).join("\n") + (localDe(js[0], x) ? "\n📍 " + localDe(js[0], x) : "") + "\n🔴 Ao vivo no YouTube" + (x.canal ? " " + x.canal : "") + tag;
      const tit = T.nome + " | " + js.map(j => nomeJogoTxt(T, j)).join(" e ") + " | Ao vivo " + dataBR(d);
      add("dia", "yt", rot + " (capa YouTube)", () => arteDia(x, js, "yt"), { legenda: leg, ytTitulo: tit.length > 100 ? T.nome + " | Jogos do dia " + dataBR(d) + " | Ao vivo" : tit, ytDesc: leg });
      add("dia", "feed", rot + " (feed)", () => arteDia(x, js, "feed"), { legenda: leg }); }); }
  if (!opts.so && opts.equipes !== false) (T.equipes || []).forEach(e => add("equipe", "feed", "Elenco – " + e.nome, () => arteElenco(x, e),
    { legenda: "👥 Apresentando o " + e.nome + " no " + T.nome + "\n" + (e.atletas || []).map(a => (a.num != null && a.num !== "" ? a.num + " · " : "") + a.nome + (e.capitao === a.id ? " (C)" : "")).join("\n") + (e.tecnico ? "\nTécnico: " + e.tecnico : "") + tag }));
  if (opts.jogos !== false) lista.forEach(j => { const t = textosYT(x, j), nm = (j.num ? "Jogo " + j.num + " – " : "") + nomeJogoTxt(T, j);
    add("jogo", "yt", nm + " (capa YouTube)", () => arteVS(x, j, "yt"), { jogo: j.id, legenda: t.leg, ytTitulo: t.tit, ytDesc: t.desc });
    add("jogo", "feed", nm + " (feed)", () => arteVS(x, j, "feed"), { jogo: j.id, legenda: t.leg });
    add("jogo", "story", nm + " (story)", () => arteVS(x, j, "story"), { jogo: j.id, legenda: t.leg }); });
  for (let i = 0; i < tarefas.length; i++) { if (opts.onProg) opts.onProg(i, tarefas.length); try { await tarefas[i](); } catch (e) { console.error(e); } }
  return out;
}
// .zip com todas as imagens + um texto com títulos e descrições do YouTube e legendas
export async function zipPromo(artes, nomeT) {
  if (!window.JSZip) await new Promise((ok, er) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"; s.onload = ok; s.onerror = er; document.head.append(s); });
  const z = new window.JSZip(), pasta = { torneio: "1-torneio", equipe: "2-equipes", jogo: "3-jogos" }; let txt = "";
  artes.forEach(a => { z.file((pasta[a.grupo] || "") + "/" + a.arq, a.blob); txt += "=== " + a.titulo + " (" + a.w + "x" + a.h + ")\n" + (a.ytTitulo ? "Título do YouTube: " + a.ytTitulo + "\nDescrição do YouTube:\n" + a.ytDesc + "\n" : "") + (a.legenda ? "Legenda:\n" + a.legenda + "\n" : "") + "\n"; });
  z.file("titulos-e-legendas.txt", txt);
  return z.generateAsync({ type: "blob" });
}
// painel da divulgação: ctx = { titulo, dados() → x, so (jogoId opcional), toast, guardar(artes) opcional, aberto }
const cachePromo = {};
export function painelPromo(ctx) {
  instalarCSS();
  const box = hh("details", { class: "t-card soc-artes soc-promo" }), chave = ctx.chave || ctx.so || "torneio"; let estado = cachePromo[chave] || null, prog = "";
  const copiar = async (t, ok) => { try { await navigator.clipboard.writeText(t); ctx.toast && ctx.toast(ok); } catch (e) { ctx.toast && ctx.toast("Não deu para copiar."); } };
  const fig = a => { if (!a.url) a.url = URL.createObjectURL(a.blob);
    return hh("figure", { class: "soc-fig soc-t-" + a.tipo }, hh("img", { src: a.url, alt: a.titulo, loading: "lazy" }), hh("figcaption", null, hh("b", { text: a.titulo }), hh("small", { text: a.w + " x " + a.h + (a.tipo === "yt" ? " · capa do YouTube" : a.tipo === "story" ? " · story" : " · feed") }),
      hh("div", { class: "soc-bts" }, hh("button", { type: "button", class: "t-mini", onclick: () => compartilhar(a.blob, a.arq, a.legenda, ctx.toast) }, "Compartilhar"), hh("button", { type: "button", class: "ghost t-mini", onclick: () => baixar(a.blob, a.arq) }, "Baixar"),
        a.ytTitulo && hh("button", { type: "button", class: "ghost t-mini", onclick: () => copiar(a.ytTitulo, "Título do YouTube copiado.") }, "Copiar título"),
        a.ytDesc && hh("button", { type: "button", class: "ghost t-mini", onclick: () => copiar(a.ytDesc, "Descrição do YouTube copiada.") }, "Copiar descrição")))); };
  const pintar = () => {
    const ab = box.open; box.textContent = ""; box.open = ab;
    box.append(hh("summary", null, ctx.titulo || "📣 Divulgação: capas do YouTube e posts"));
    if (prog) { box.append(hh("p", { class: "cap", text: prog })); return; }
    if (!estado) { box.append(hh("p", { class: "cap", text: ctx.so ? "Capa para a live do YouTube (1280x720) e posts de feed e story deste jogo, com escudos, data e horário. Prontos antes do jogo." : "Capas das lives do YouTube (1280x720) de cada jogo, posts de feed e story (VS dos jogos, capa do torneio, tabela de jogos, grupos e o elenco de cada equipe com as fotos). Tudo pronto antes dos jogos, com título e descrição para agendar a live." }),
      hh("button", { type: "button", onclick: gerar }, "Gerar o material")); return; }
    const grupos = [["dia", "Jogos do dia (uma live com todos os jogos)"], ["torneio", "Torneio"], ["equipe", "Equipes"], ["jogo", "Jogos"]];
    grupos.forEach(([k, rot]) => { const as = estado.filter(a => a.grupo === k); if (!as.length) return; if (!ctx.so) box.append(hh("h4", { class: "soc-h", text: rot + " (" + as.length + ")" })); box.append(hh("div", { class: "soc-grade" }, as.map(fig))); });
    box.append(hh("p", { class: "cap", text: "Capa do YouTube: no YouTube Studio, ao agendar a live, envie a imagem em “Miniatura” e cole o título e a descrição. Compartilhar abre o Instagram/WhatsApp com a imagem e a legenda copiada." }),
      hh("div", { class: "t-linha" }, hh("button", { type: "button", class: "t-mini", onclick: async () => { try { const z = await zipPromo(estado); baixar(z, nomeArq("divulgacao " + (ctx.nome || "torneio")) + ".zip"); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para montar o .zip."); } } }, "⬇ Baixar tudo (.zip)"),
        hh("button", { type: "button", class: "ghost t-mini", onclick: gerar }, "Gerar de novo"),
        ctx.guardar && hh("button", { type: "button", class: "ghost t-mini", onclick: async () => { prog = "Guardando na aba Mídias…"; pintar(); try { await ctx.guardar(estado); ctx.toast && ctx.toast("Material guardado na aba Mídias."); } catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para guardar."); } prog = ""; pintar(); } }, "Guardar em Mídias")));
  };
  async function gerar() { prog = "Montando o material…"; pintar();
    try { estado = cachePromo[chave] = await gerarPromo(ctx.dados(), { so: ctx.so, onProg: (i, n) => { prog = "Montando o material… " + (i + 1) + " de " + n; const p = box.querySelector(".cap"); if (p) p.textContent = prog; } }); }
    catch (e) { console.error(e); ctx.toast && ctx.toast("Não deu para montar o material."); }
    prog = ""; pintar(); }
  box.addEventListener("toggle", () => { if (box.open && !estado && !prog && ctx.so) gerar(); });
  pintar(); if (ctx.aberto) box.open = true;
  return box;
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
.soc-txs button{white-space:normal;text-align:left;max-width:100%}.soc-player{position:relative;width:100%;max-width:560px;aspect-ratio:16/9;margin:6px 0}.soc-player iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:8px}.soc-aviso{background:#c4544a22;border:1px solid #c4544a88;border-radius:8px;padding:8px 10px;font-size:.9rem}.soc-cal{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px dashed var(--line,#8884);border-radius:10px;margin:8px 0}.soc-lances{margin:8px 0;padding-left:20px;display:flex;flex-direction:column;gap:6px;font-size:14px}
.soc-yt{margin-left:8px;font-weight:700;white-space:nowrap}
.soc-ajustes{flex-wrap:wrap}.soc-ajustes .t-lbl{flex:1;min-width:110px}.soc-ajustes input{width:100%}
.soc-prog{position:relative;height:26px;border-radius:13px;background:rgba(127,127,127,.2);overflow:hidden;margin:8px 0}
.soc-prog i{position:absolute;left:0;top:0;bottom:0;background:var(--accent,#2a6fdb);transition:width .3s}
.soc-prog span{position:relative;display:block;text-align:center;line-height:26px;font-size:12px;font-weight:700}
.soc-txs{margin:6px 0}
.lance-bom{font-weight:800}
.soc-h{margin:14px 0 4px}
.soc-promo .soc-grade{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}
.soc-promo .soc-t-yt img{aspect-ratio:16/9;object-fit:cover}
`; document.head.append(s);
}
