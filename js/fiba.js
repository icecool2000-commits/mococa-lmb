// fiba.js – súmula no modelo oficial FIBA (folha "Scoresheet"), mesmo arquivo nos 5 apps (Mococa LMB em js/).
// Usada só no basquete. A folha é desenhada a partir dos mesmos dados da súmula do app:
//   j.marc  = [{ l: "a"|"b", a: aid|null, v: 1|2|3, q: "1Q"… }]  placar corrido (ordem das cestas)
//   j.mesa  = mesa do basquete (quinteto, faltas com tipo e lances livres, tempos, substituições)
//   j.fiba  = { lic: { aid|"tec_a"|"atec_a"…: "nº" }, atec: { a, b }, u2, aux, crono, c24, fim: "HH:MM", entrou: { aid: q }, obs }
//   j.arbitros = { a1 (crew chief), a2 (umpire 1) } · j.mesario (scorer)
// Preenchimento direto na folha (editor, jogo não encerrado): toque no placar corrido = cesta; na casa de falta = falta;
// em "Player in" = titular/entrou; nas casas de tempo = pedido de tempo. Tudo grava na mesma mesa do app.
import * as BQ from "./basquete.js";

const PER = ["1Q", "2Q", "3Q", "4Q"];
const COR = q => q === "1Q" || q === "3Q" ? "#c8102e" : q === "2Q" || q === "4Q" ? "#1d3fbf" : "#111";
const ehOT = q => /^P/.test(q || "");
const NOMES_TAB = { "1Q": "1st", "2Q": "2nd", "3Q": "3rd", "4Q": "4th" };
const COD = { P: "P", O: "P", T: "T", U: "U", D: "D", C: "C", B: "B", DT: "D" };
let pop = null, zoom = null;

function css() {
  if (document.getElementById("fb-css")) return;
  const s = document.createElement("style"); s.id = "fb-css";
  s.textContent = `.fb-wrap{display:flex;flex-direction:column;gap:8px}.fb-barra{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.fb-tabs{display:flex;gap:2px;background:#e6e8ec;border-radius:10px;padding:3px}.fb-tabs button{border:0;background:none;padding:6px 12px;border-radius:8px;font:700 14px system-ui;color:#222;cursor:pointer}
.fb-tabs button[aria-pressed=true]{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.fb-rolo{overflow:auto;border:1px solid #bbb;border-radius:8px;background:#9aa0a8;padding:10px;max-height:80vh;-webkit-overflow-scrolling:touch}
.fb{width:800px;background:#fff;color:#111;font:9.5px/1.15 Arial,Helvetica,sans-serif;padding:14px 14px 18px;box-sizing:border-box;margin:0 auto;position:relative}
.fb *{box-sizing:border-box}.fb table{border-collapse:collapse;width:100%}.fb td,.fb th{border:1px solid #111;padding:0 2px;height:15px;vertical-align:middle}
.fb-cab{display:grid;grid-template-columns:64px 1fr 64px;align-items:center;gap:8px;margin-bottom:6px}.fb-cab img{max-width:60px;max-height:44px;object-fit:contain}
.fb-cab h1{margin:0;text-align:center;font:700 13px/1.25 Arial}.fb-cab h1 small{display:block;font-size:16px;letter-spacing:.06em}
.fb-l{display:flex;align-items:flex-end;gap:4px;white-space:nowrap}.fb-l b{font-weight:700}.fb-v{flex:1;border-bottom:1px solid #111;min-height:13px;padding:0 2px;overflow:hidden;text-overflow:ellipsis;font-family:"Segoe Print","Comic Sans MS",cursive;color:#0c2a8a}
.fb input{-webkit-appearance:none;appearance:none;display:block;width:100%!important;max-width:none!important;border:0!important;border-radius:0!important;background:#fffbe0!important;color:#0c2a8a!important;font:inherit!important;font-family:"Segoe Print","Comic Sans MS",cursive!important;padding:0 2px!important;margin:0!important;height:13px!important;min-height:0!important;line-height:13px!important;box-shadow:none!important;outline-offset:0}.fb input:focus{outline:2px solid #f6b400}
.fb-g2{display:grid;grid-template-columns:1fr 1fr;gap:2px 14px;margin-bottom:4px}.fb-g4{display:grid;grid-template-columns:1.2fr .9fr .7fr 1.4fr;gap:2px 10px;border:1px solid #111;padding:3px 5px}
.fb-corpo{display:grid;grid-template-columns:428px 1fr;border:1px solid #111;border-top:0}
.fb-esq{border-right:2px solid #111}.fb-eq{border-bottom:2px solid #111;padding:3px 4px 4px}.fb-eqn{display:flex;gap:6px;align-items:flex-end;margin-bottom:3px}
.fb-tf{display:grid;grid-template-columns:auto auto 1fr;gap:3px 8px;align-items:center;margin-bottom:3px}.fb-bx{display:inline-flex}.fb-bx i{display:inline-flex;width:15px;height:14px;border:1px solid #111;margin-left:-1px;align-items:center;justify-content:center;font:700 9px Arial;font-style:normal;position:relative}
.fb-bx i.x::after{content:"";position:absolute;inset:1px;background:linear-gradient(45deg,transparent 45%,var(--c,#111) 45%,var(--c,#111) 55%,transparent 55%),linear-gradient(-45deg,transparent 45%,var(--c,#111) 45%,var(--c,#111) 55%,transparent 55%)}
.fb-bx i.n{background:#f2f2f2;color:#888}.fb-rot{font-weight:700;font-size:9px}
.fb-pl td{font-size:9.5px}.fb-pl th{font-size:8px;font-weight:700;background:#f4f4f4}.fb-pl .nm{text-align:left;font-family:"Segoe Print","Comic Sans MS",cursive;color:#0c2a8a;white-space:nowrap;overflow:hidden;max-width:180px}
.fb-pl .lic{width:50px;font-size:8.5px}.fb-pl .no{width:24px;text-align:center;font-weight:700}.fb-pl .in{width:26px;text-align:center;font-size:12px;font-weight:700}.fb-pl .f{width:21px;text-align:center;font-weight:700;font-size:10px}
.fb-pl .f sub{font-size:7px}.fb-pl tr.co td{background:#fafafa}.fb-pl .bar{background:repeating-linear-gradient(135deg,transparent 0 3px,#999 3px 4px)}
.fb-of{padding:4px;display:grid;grid-template-columns:1fr;gap:3px}
.fb-dir{display:flex;flex-direction:column}.fb-rs-t{text-align:center;font-weight:700;border-bottom:1px solid #111;padding:2px;font-size:11px}
.fb-rs{display:grid;grid-template-columns:repeat(4,1fr)}.fb-rs table{border-left:2px solid #111}.fb-rs table:first-child{border-left:0}
.fb-rs td{height:15px;width:25%;text-align:center;font-size:9px;padding:0;position:relative}.fb-rs td.v{color:#777}.fb-rs td.pn{font-weight:700;font-size:9px}.fb-rs th{font-size:9px;background:#f4f4f4}
.fb-rs td.m{color:#111;font-weight:700}.fb-rs td.m2::before{content:"";position:absolute;left:3px;right:3px;top:50%;border-top:1.6px solid var(--c);transform:rotate(-55deg)}
.fb-rs td.m1::after{content:"";position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:var(--c)}
.fb-rs td.cir span{display:inline-block;width:14px;height:14px;line-height:12px;border:1.5px solid var(--c);border-radius:50%}
.fb-rs td.fimq{border-bottom:3px solid #111}.fb-rs td.fimq.ult{outline:1.5px solid var(--c);outline-offset:-3px;border-radius:50%}
.fb-rs td.pre{background:repeating-linear-gradient(135deg,transparent 0 3px,#d4d4d4 3px 4px);color:#999}.fb-rs td.clk{cursor:pointer}.fb-rs td.clk:hover{background:#fff6c2}
.fb-sc{border-top:2px solid #111;padding:4px 6px;display:grid;grid-template-columns:1fr;gap:3px}.fb-sc .lq{display:grid;grid-template-columns:90px 1fr 24px 1fr;align-items:end;gap:4px}
.fb-hand{font-family:"Segoe Print","Comic Sans MS",cursive;color:#0c2a8a;text-align:center;border-bottom:1px solid #111;min-height:13px}
.fb-fin{border-top:1px solid #111;padding:4px 6px;display:grid;gap:4px}
.fb .clk{cursor:pointer}.fb i.clk:hover,.fb td.f.clk:hover,.fb td.in.clk:hover{background:#fff6c2}
.fb-pop{position:fixed;inset:0;z-index:9995;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;padding:10px}
.fb-pop>div{background:#fff;color:#111;border-radius:14px;max-width:560px;width:100%;padding:14px;font:14px/1.4 system-ui;display:flex;flex-direction:column;gap:10px;max-height:85vh;overflow:auto}
.fb-pop .ch{display:flex;flex-wrap:wrap;gap:6px}.fb-pop .ch button{border:1px solid #bbb;border-radius:10px;padding:8px 10px;background:#f5f5f5;font:600 14px system-ui;color:#111;cursor:pointer;min-width:44px}
.fb-pop .ch button[aria-pressed=true]{background:#111;color:#fff;border-color:#111}.fb-pop .ch button.big{font-size:17px;padding:10px 16px}.fb-pop .ok{background:#1d3fbf;color:#fff;border:0;border-radius:10px;padding:11px;font:700 15px system-ui;cursor:pointer}
.fb-pop .cap{color:#555;font-size:12.5px}
.fb td.rk,.fb .fb-bx i.rk{position:relative}.fb td.rk::after,.fb .fb-bx i.rk::before{content:"";position:absolute;left:-1px;right:-1px;top:50%;border-top:2px solid #111;z-index:1}
.fb td.mt{border-left:3px solid #111!important}.fb-pl td.vz{padding:0;height:auto;border-top:2.5px solid #111}
.fb-pl td.vz svg{display:block;width:100%;height:100%}.fb .fb-rk{position:relative;display:block;min-height:13px}.fb .fb-rk::after{content:"";position:absolute;left:0;right:0;top:55%;border-top:1.6px solid #111}
.fb-rs td.fimj{border-bottom:4px double #111!important}.fb-ov{position:absolute;inset:0;pointer-events:none;z-index:3}
.fb-sig{display:inline-flex;align-items:center;justify-content:center;min-width:70px;height:14px;vertical-align:middle;position:relative}.fb-sig img{max-height:22px;max-width:120px;margin:-5px 0;object-fit:contain}
.fb-sig.vz{min-width:70px}.fb-sig button{font:700 8px Arial;border:1px dashed #1d3fbf;background:#eef3ff;color:#1d3fbf;border-radius:3px;padding:0 4px;height:12px;line-height:10px;cursor:pointer}
.fb-sig.grande img{max-height:34px;max-width:170px;margin:-8px 0}
.fb-ass{position:fixed;inset:0;z-index:9996;background:#fff;display:flex;flex-direction:column;touch-action:none}
.fb-ass header{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #ddd;font:600 15px system-ui;color:#111}
.fb-ass canvas{flex:1;width:100%;touch-action:none;background:#fff;cursor:crosshair;display:block}
.fb-ass .lin{position:absolute;left:8%;right:8%;bottom:30%;border-top:1px dashed #bbb;pointer-events:none}.fb-ass .tx{position:absolute;left:8%;bottom:calc(30% - 22px);color:#999;font:13px system-ui;pointer-events:none}
.fb-ass footer{display:flex;gap:8px;padding:10px 14px;border-top:1px solid #ddd;flex-wrap:wrap}.fb-ass footer button{flex:1;min-width:110px;border:1px solid #bbb;border-radius:10px;padding:12px;font:700 15px system-ui;background:#f5f5f5;color:#111;cursor:pointer}
.fb-ass footer .ok{background:#1d3fbf;color:#fff;border-color:#1d3fbf}.fb-ass footer .del{color:#c8102e}
.sc-sheet{width:800px;background:#fff;color:#111;font:11px/1.3 Arial,Helvetica,sans-serif;padding:18px;box-sizing:border-box}
.sc-sheet h2{margin:0 0 2px;font-size:16px;text-align:center}.sc-sheet .sub{text-align:center;color:#444;margin-bottom:10px}
.sc-sheet table{border-collapse:collapse;width:100%;margin-bottom:6px}.sc-sheet td,.sc-sheet th{border:1px solid #111;padding:2px 4px;text-align:center;height:18px}
.sc-sheet th{background:#eee;font-size:10px}.sc-sheet td.nm{text-align:left}.sc-sheet tr.tot td{font-weight:700;background:#f6f6f6}
.sc-sheet .eq{font:700 13px Arial;margin:10px 0 4px}.sc-sheet .ass{display:flex;align-items:flex-end;gap:8px;margin:4px 0 14px}.sc-sheet .ass .ln{flex:1;border-bottom:1px solid #111;height:30px;display:flex;align-items:flex-end;justify-content:center}
.sc-sheet .ass img{max-height:34px;max-width:200px}.sc-rolo{overflow:auto;border:1px solid #ccc;border-radius:8px;background:#9aa0a8;padding:8px;-webkit-overflow-scrolling:touch}`;
  document.head.append(s);
}

// placar corrido: { a: {total: {q, v, num}}, b }, fim de período por equipe { a: {total: q}, b }
function corrido(j, numDe) {
  const marc = (j.marc || []).filter(Boolean), cel = { a: {}, b: {} }, pers = j.periodos || [];
  const tot = { a: 0, b: 0 }, sm = { a: 0, b: 0 };
  pers.forEach(p => { tot.a += p.a || 0; tot.b += p.b || 0; });
  marc.forEach(m => { sm[m.l === "b" ? "b" : "a"] += m.v || 0; });
  // pontos marcados antes da súmula FIBA (sem a ordem das cestas) ficam como "anteriores"
  const base = { a: Math.max(0, tot.a - sm.a), b: Math.max(0, tot.b - sm.b) }, t = { ...base };
  marc.forEach(m => { const l = m.l === "b" ? "b" : "a"; t[l] += m.v || 0; if (t[l] > 160) return; cel[l][t[l]] = { q: m.q, v: m.v, num: m.a ? numDe(m.a) : null }; });
  // fim de cada período encerrado: placar acumulado dos períodos
  const fimQ = { a: {}, b: {} }, acum = { a: 0, b: 0 };
  pers.forEach((p, i) => { acum.a += p.a || 0; acum.b += p.b || 0;
    if (i < pers.length - 1 || j.status === "encerrado") ["a", "b"].forEach(l => { if (acum[l] > 0 && acum[l] <= 160) fimQ[l][acum[l]] = p.n; }); });
  return { cel, fimQ, total: t, base };
}

/* ---------- assinatura digital (tela branca, assina com o dedo) ----------
   j.fiba.ass[campo] = { img: data URL (webp/png transparente), nome, em, por }
   campos: tec_a, tec_b, atec_a, atec_b, prot_a, prot_b, scorer, aux, crono, c24, crew, u1, u2 */
let assAberta = null;
const png = url => new Promise(ok => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth || 1; c.height = im.naturalHeight || 1;
  c.getContext("2d").drawImage(im, 0, 0); ok({ url: c.toDataURL("image/png"), w: c.width, h: c.height }); }; im.onerror = () => ok(null); im.src = url; });
export function abrirAssinatura(o, campo, rotulo, nome) {
  css(); assAberta = { campo, rotulo, nome };
  const { h } = o, atual = ((o.j.fiba || {}).ass || {})[campo];
  const cv = h("canvas"), ov = h("div", { class: "fb-ass", role: "dialog", "aria-label": "Assinatura: " + rotulo });
  let tracos = 0, des = false, ult = null, ctx2;
  const fechar = () => { assAberta = null; ov.remove(); };
  const ajustar = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx2 = cv.getContext("2d"); ctx2.scale(d, d);
    ctx2.lineCap = "round"; ctx2.lineJoin = "round"; ctx2.strokeStyle = "#0c2a8a"; ctx2.lineWidth = 2.6; tracos = 0; };
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener("pointerdown", e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); des = true; ult = pt(e); ctx2.beginPath(); ctx2.arc(ult[0], ult[1], 1.2, 0, 7); ctx2.fill(); });
  cv.addEventListener("pointermove", e => { if (!des) return; e.preventDefault(); const p = pt(e); ctx2.beginPath(); ctx2.moveTo(ult[0], ult[1]); ctx2.lineTo(p[0], p[1]); ctx2.stroke(); ult = p; tracos++; });
  const fim = () => { des = false; }; cv.addEventListener("pointerup", fim); cv.addEventListener("pointercancel", fim);
  const confirmar = () => {
    if (tracos < 3) { o.toast && o.toast("Assine no espaço branco antes de confirmar."); return; }
    // recorta a área assinada e reduz (máx. 480 x 160)
    const d = ctx2.getImageData(0, 0, cv.width, cv.height).data; let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
    for (let y = 0; y < cv.height; y += 2) for (let x = 0; x < cv.width; x += 2) if (d[(y * cv.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const m = 8; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(cv.width, x1 + m); y1 = Math.min(cv.height, y1 + m);
    const w = x1 - x0, hh = y1 - y0, esc = Math.min(1, 480 / w, 160 / hh), out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(w * esc)); out.height = Math.max(1, Math.round(hh * esc)); out.getContext("2d").drawImage(cv, x0, y0, w, hh, 0, 0, out.width, out.height);
    let img = out.toDataURL("image/webp", 0.85); if (!img.startsWith("data:image/webp")) img = out.toDataURL("image/png");
    fechar(); o.acoes.assinar(campo, { img, nome: nome || "", em: Date.now() });
  };
  ov.append(h("header", null, h("span", null, "✍ " + rotulo + (nome ? " · " + nome : "")), h("small", { style: "color:#777;font-weight:400", text: "Assine com o dedo ou a caneta" })),
    h("div", { style: "position:relative;flex:1;display:flex" }, cv, h("div", { class: "lin" }), h("div", { class: "tx", text: "Assine acima da linha" })),
    h("footer", null, h("button", { type: "button", onclick: () => ajustar() }, "Limpar"), atual && h("button", { type: "button", class: "del", onclick: () => { fechar(); o.acoes.assinar(campo, null); } }, "Apagar a assinatura"),
      h("button", { type: "button", onclick: fechar }, "Cancelar"), h("button", { type: "button", class: "ok", onclick: confirmar }, "Confirmar assinatura")));
  document.body.append(ov); requestAnimationFrame(ajustar);
}

// traços do fechamento que atravessam várias casas (placar corrido): desenhados num SVG por cima da folha
export function desenharTracos(sheet) {
  if (!sheet || !sheet.isConnected) return;
  sheet.querySelectorAll(":scope > .fb-ov").forEach(x => x.remove());
  const linhas = sheet._tracos || []; if (!linhas.length) return;
  const rs = sheet.getBoundingClientRect(), k = rs.width / (sheet.offsetWidth || rs.width) || 1;
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "fb-ov");
  svg.setAttribute("width", sheet.offsetWidth); svg.setAttribute("height", sheet.offsetHeight);
  linhas.forEach(([a, b]) => { if (!a || !b) return; const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ln = document.createElementNS(NS, "line"); ln.setAttribute("x1", (ra.left - rs.left) / k); ln.setAttribute("y1", (ra.top - rs.top) / k);
    ln.setAttribute("x2", (rb.right - rs.left) / k); ln.setAttribute("y2", (rb.bottom - rs.top) / k); ln.setAttribute("stroke", "#111"); ln.setAttribute("stroke-width", "2"); svg.append(ln); });
  sheet.append(svg);
}

export function folha(o) {
  css();
  const { h, j } = o, ed = !!o.ed && !o.estatico, vivo = ed && !o.fim;
  const fim = !!o.fim || j.status === "encerrado";
  const ass = ((j.fiba || {}).ass) || {};
  // assinatura: imagem, botão (editor) ou risco (jogo encerrado sem assinatura, quando exigido)
  const sig = (campo, rotulo, nome, opt = {}) => {
    const a = ass[campo], cls = "fb-sig" + (opt.grande ? " grande" : "");
    if (a && a.img) return h("span", { class: cls, title: rotulo + (a.nome ? " · " + a.nome : "") + (ed ? " (toque para refazer)" : ""), onclick: ed ? () => abrirAssinatura(o, campo, rotulo, nome) : null, style: ed ? "cursor:pointer" : null }, h("img", { src: a.img, alt: "Assinatura " + rotulo }));
    if (ed && !opt.semBotao) return h("span", { class: cls }, h("button", { type: "button", onclick: () => abrirAssinatura(o, campo, rotulo, nome) }, "✍ Assinar"));
    if (fim && opt.risca !== false) return h("span", { class: cls + " vz" }, h("span", { class: "fb-rk", style: "width:100%" }));
    return h("span", { class: cls + " vz" });
  };
  const per = (j.periodos || []).map(p => p.n);
  const fb = j.fiba || {}, lic = fb.lic || {}, eqs = { a: o.eqA || {}, b: o.eqB || {} };
  const atl = l => [...((eqs[l].atletas) || [])].sort((x, y) => (x.num ?? 999) - (y.num ?? 999));
  const numDe = id => { for (const l of ["a", "b"]) { const a = (eqs[l].atletas || []).find(x => x.id === id); if (a) return a.num ?? "?"; } return "?"; };
  const m = j.mesa || null, ev = (m && m.ev) || [];
  const campo = (path, val, opts) => { opts = opts || {};
    if (ed && !fim && !opts.so) return h("input", { value: val || "", "aria-label": opts.rot || path, onchange: e => o.acoes.campo(path, e.target.value.trim()) });
    return val || "";
  };
  // jogo encerrado: campo vazio fica riscado (não pode ser preenchido depois)
  const L = (rot, val, path, opts) => h("div", { class: "fb-l" }, h("b", { text: rot }), h("span", { class: "fb-v" }, fim && !val ? h("span", { class: "fb-rk" }) : path ? campo(path, val, opts) : (val || "")),
    opts && opts.sig ? sig(...opts.sig) : null);
  const meio = fim || per.some(q => q === "3Q" || q === "4Q" || ehOT(q));  // passou do 1º tempo
  const qAtual = o.periodo || per[per.length - 1] || "1Q";

  const sheet = h("div", { class: "fb", role: "document", "aria-label": "Súmula no modelo FIBA" });
  // cabeçalho
  sheet.append(h("div", { class: "fb-cab" }, o.marca && o.marca.logo ? h("img", { src: o.marca.logo, alt: "" }) : h("span"),
    h("h1", null, "SÚMULA OFICIAL · MODELO FIBA", h("small", { text: "SCORESHEET" })), h("span")));
  sheet.append(h("div", { class: "fb-g2" }, L("Team A", eqs.a.nome), L("Team B", eqs.b.nome)));
  sheet.append(h("div", { class: "fb-g4" },
    L("Competition", o.T && o.T.nome), L("Date", o.data), L("Time", o.hora), L("Crew chief", (j.arbitros || {}).a1, "arbitros.a1", { rot: "Crew chief" }),
    L("Game No.", fb.num || j.num || "", "fiba.num"), h("div", { class: "fb-l", style: "grid-column:span 1" }, h("b", { text: "Place" }), h("span", { class: "fb-v", text: o.local || "" })),
    L("Umpire 1", (j.arbitros || {}).a2, "arbitros.a2"), L("Umpire 2", fb.u2, "fiba.u2")));

  const esq = h("div", { class: "fb-esq" }), dir = h("div", { class: "fb-dir" });
  sheet.append(h("div", { class: "fb-corpo" }, esq, dir));

  // ---------- equipes ----------
  const nLinhas = Math.max(12, Math.min(18, Math.max(atl("a").length, atl("b").length)));
  ["a", "b"].forEach(l => {
    const e = eqs[l], b = h("div", { class: "fb-eq" });
    b.append(h("div", { class: "fb-eqn" }, h("b", { text: "Team " + l.toUpperCase() }), h("span", { class: "fb-v", text: e.nome || "" })));
    // tempos: H1 (2), H2 (3), OT (3)
    const tos = ev.filter(x => x && x.t === "to" && x.l === l);
    const caixas = (lista, n, qs, fecha) => h("span", { class: "fb-bx" }, Array.from({ length: n }, (_, i) => {
      const x = lista[i], livre = !x && i === lista.length && qs.includes(qAtual) && vivo;
      return h("i", { class: (!x && fecha ? "rk" : "") + (livre ? " clk" : ""), style: x ? "color:" + COR(x.q) : null, title: livre ? "Marcar pedido de tempo" : null, onclick: livre ? () => o.acoes.tempo(l) : null, text: x ? String(x.min || "×") : "" });
    }));
    const h1 = tos.filter(x => x.q === "1Q" || x.q === "2Q"), h2 = tos.filter(x => x.q === "3Q" || x.q === "4Q"), ot = tos.filter(x => ehOT(x.q));
    // faltas de equipe por quarto (jogadores; prorrogação conta no 4º)
    const fq = q => ev.filter(x => x && x.t === "f" && x.l === l && x.quem !== "tec" && x.quem !== "banco" && BQ.qFaltas(x.q) === q).length;
    const fechaQ = q => fim || ((q === "1Q" || q === "2Q") && meio) || (q === "3Q" && per.some(x => x === "4Q" || ehOT(x)));
    const tf = q => h("span", { class: "fb-bx" }, h("span", { class: "fb-rot", style: "margin-right:3px", text: "Q" + q[0] }), [1, 2, 3, 4].map(k => h("i", { class: fq(q) >= k ? "x" : fechaQ(q) ? "rk" : "", style: "--c:" + COR(q), text: String(k) })));
    b.append(h("div", { class: "fb-tf" },
      h("span", { class: "fb-rot", text: "Time-outs" }), h("span", { class: "fb-rot", text: "Team fouls" }), h("span"),
      h("span", null, h("span", { class: "fb-rot", text: "H1 " }), caixas(h1, 2, ["1Q", "2Q"], meio)), h("span", null, tf("1Q"), " ", tf("2Q")), h("span"),
      h("span", null, h("span", { class: "fb-rot", text: "H2 " }), caixas(h2, 3, ["3Q", "4Q"], fim)), h("span", null, tf("3Q"), " ", tf("4Q")), h("span"),
      h("span", null, h("span", { class: "fb-rot", text: "OT " }), caixas(ot, 3, per.filter(ehOT), fim)), h("span"), h("span")));
    // jogadores
    const ini = (m && m.ini && m.ini[l]) || [], entrou = new Set([...ev.filter(x => x && x.t === "s" && x.l === l).map(x => x.entra), ...Object.keys(fb.entrou || {})]);
    const tb = h("table", { class: "fb-pl" }, h("tr", null, h("th", { text: "Licence no." }), h("th", { text: "Players" }), h("th", { text: "No." }), h("th", { text: "Player in" }), h("th", { colspan: 5, text: "Fouls  1 · 2 · 3 · 4 · 5" })));
    const lista = atl(l);
    for (let i = 0; i < nLinhas; i++) {
      const a = lista[i];
      if (!a && fim) { const n = nLinhas - i;
        tb.append(h("tr", null, h("td", { class: "vz", colspan: 9, rowspan: n, style: "height:" + (n * 15) + "px" }, (() => { const NS = "http://www.w3.org/2000/svg", sv = document.createElementNS(NS, "svg"), ln = document.createElementNS(NS, "line");
          sv.setAttribute("viewBox", "0 0 100 100"); sv.setAttribute("preserveAspectRatio", "none"); [["x1", 55], ["y1", 0], ["x2", 100], ["y2", 100]].forEach(([k, v]) => ln.setAttribute(k, v));
          ln.setAttribute("stroke", "#111"); ln.setAttribute("stroke-width", "1.6"); ln.setAttribute("vector-effect", "non-scaling-stroke"); sv.append(ln); return sv; })())));
        for (let k = 1; k < n; k++) tb.append(h("tr", { style: "height:15px" }));
        break;
      }
      if (!a) { tb.append(h("tr", null, h("td", { class: "lic" }), h("td", { class: "nm" }), h("td", { class: "no" }), h("td", { class: "in" }), [0, 1, 2, 3, 4].map(() => h("td", { class: "f" })))); continue; }
      const fs = ev.filter(x => x && x.t === "f" && x.quem === a.id), titular = ini.includes(a.id), jogou = titular || entrou.has(a.id);
      const fora = fs.length >= 5 || fs.some(x => x.tipo === "D") || fs.filter(x => x.tipo === "T" || x.tipo === "U").length >= 2;
      const naoComeçou = !(ev.length || (j.marc || []).length);
      const h1n = fs.filter(x => x.q === "1Q" || x.q === "2Q").length;
      tb.append(h("tr", null,
        h("td", { class: "lic" }, ed && !fim ? h("input", { value: lic[a.id] || "", "aria-label": "Licença de " + a.nome, onchange: x => o.acoes.campo("fiba.lic." + a.id, x.target.value.trim()) }) : (lic[a.id] || (fim ? h("span", { class: "fb-rk" }) : ""))),
        h("td", { class: "nm", text: a.nome + ((eqs[l].capitao === a.id) ? " (CAP)" : "") }), h("td", { class: "no", text: a.num ?? "" }),
        h("td", { class: "in" + (vivo ? " clk" : ""), title: vivo ? (naoComeçou ? "Marcar titular (quinteto inicial)" : "Marcar que entrou no jogo") : null, onclick: vivo ? () => o.acoes.entrou(l, a.id, naoComeçou) : null },
          titular ? h("span", { style: "display:inline-block;width:15px;height:15px;line-height:13px;border:1.5px solid #111;border-radius:50%;font-size:10px", text: "×" }) : jogou ? "×" : ""),
        [0, 1, 2, 3, 4].map(k => { const f = fs[k], mt = meio && k === h1n && h1n < 5 ? " mt" : "";
          if (f) return h("td", { class: "f" + mt, style: "color:" + COR(f.q) }, COD[f.tipo] || f.tipo, f.ll ? h("sub", { text: String(f.ll) }) : null);
          const livre = vivo && k === fs.length && !fora;
          return h("td", { class: "f" + mt + (fim ? " rk" : fora && k >= fs.length ? " bar" : "") + (livre ? " clk" : ""), title: livre ? "Marcar falta" : null, onclick: livre ? () => abrir(o, { tipo: "falta", l, quem: a.id }) : null });
        })));
    }
    // técnicos
    const tfs = ev.filter(x => x && x.t === "f" && x.l === l && (x.quem === "tec" || x.quem === "banco"));
    const licTec = k => ed && !fim ? h("input", { value: lic[k + l] || "", "aria-label": "Licença", onchange: x => o.acoes.campo("fiba.lic." + k + l, x.target.value.trim()) }) : (lic[k + l] || (fim ? h("span", { class: "fb-rk" }) : ""));
    const h1t = tfs.filter(x => x.q === "1Q" || x.q === "2Q").length;
    tb.append(h("tr", { class: "co" }, h("td", { class: "lic" }, licTec("tec_")),
      h("td", { class: "nm", colspan: 3 }, h("b", { style: "font-family:Arial;color:#111", text: "Head coach " }), e.tecnico || (fim ? "—" : ""), " ", sig("tec_" + l, "Head coach " + l.toUpperCase(), e.tecnico || "")),
      [0, 1, 2].map(k => { const f = tfs[k]; const livre = vivo && k === tfs.length, mt = meio && k === h1t && h1t < 3 ? " mt" : "";
        return f ? h("td", { class: "f" + mt, style: "color:" + COR(f.q) }, COD[f.tipo] || f.tipo, f.ll ? h("sub", { text: String(f.ll) }) : null)
          : h("td", { class: "f" + mt + (fim ? " rk" : "") + (livre ? " clk" : ""), title: livre ? "Falta do técnico / banco" : null, onclick: livre ? () => abrir(o, { tipo: "faltaTec", l }) : null }); }), h("td", { class: "f bar" }), h("td", { class: "f bar" })));
    const nAt = (fb.atec || {})[l] || "";
    tb.append(h("tr", { class: "co" }, h("td", { class: "lic" }, licTec("atec_")),
      h("td", { class: "nm", colspan: 3 }, h("b", { style: "font-family:Arial;color:#111", text: "1st assistant " }), ed && !fim ? h("input", { style: "width:110px;display:inline-block!important", value: nAt, "aria-label": "Assistente técnico", onchange: x => o.acoes.campo("fiba.atec." + l, x.target.value.trim()) }) : (nAt || (fim ? h("span", { class: "fb-rk", style: "display:inline-block;width:90px" }) : "")),
        " ", nAt ? sig("atec_" + l, "1st assistant " + l.toUpperCase(), nAt) : null),
      [0, 1, 2, 3, 4].map(() => h("td", { class: "f bar" + (fim ? " rk" : "") }))));
    b.append(tb); esq.append(b);
  });
  esq.append(h("div", { class: "fb-of" }, L("Scorer", j.mesario, "mesario", { sig: ["scorer", "Scorer", j.mesario || ""] }), L("Assistant scorer", fb.aux, "fiba.aux", fb.aux ? { sig: ["aux", "Assistant scorer", fb.aux] } : null),
    L("Timer", fb.crono, "fiba.crono", fb.crono ? { sig: ["crono", "Timer", fb.crono] } : null), L("Shot clock operator", fb.c24, "fiba.c24", fb.c24 ? { sig: ["c24", "Shot clock operator", fb.c24] } : null)));

  // ---------- placar corrido ----------
  const R = corrido(j, numDe);
  const tracos = [], ponta = {};  // [célula inicial, célula final] da diagonal do fim do jogo
  dir.append(h("div", { class: "fb-rs-t", text: "RUNNING SCORE" }));
  const rs = h("div", { class: "fb-rs" });
  for (let g = 0; g < 4; g++) {
    const tb = h("table", null, h("tr", null, h("th", { colspan: 2, text: "A" }), h("th", { colspan: 2, text: "B" })));
    for (let r = 1; r <= 40; r++) {
      const n = g * 40 + r;
      const cel = l => {
        const c = R.cel[l][n], fimq = R.fimQ[l][n], cls = ["v"]; let st = "";
        if (n <= R.base[l]) cls.push("pre");
        if (c) { cls.push("m"); st = "--c:" + COR(c.q) + ";color:" + COR(c.q); if (c.v === 1) cls.push("m1"); else cls.push("m2"); }
        if (fimq) { cls.push("fimq"); if (!st) st = "--c:" + COR(fimq); if (c) cls.push("ult"); }
        if (fim && n === R.total[l]) cls.push("fimj");
        const livre = vivo && n > R.total[l] && n <= R.total[l] + 3;
        if (livre) cls.push("clk");
        return h("td", { class: cls.join(" "), style: st || null, title: livre ? "Marcar cesta de " + (eqs[l].nome || l.toUpperCase()) : null, onclick: livre ? () => abrir(o, { tipo: "cesta", l, v: n - R.total[l] }) : null }, c && c.v === 1 ? "" : String(n));
      };
      const pn = l => { const c = R.cel[l][n]; return h("td", { class: "pn" + (c && c.v === 3 ? " cir" : "") + (fim && n === R.total[l] ? " fimj" : ""), style: c ? "--c:" + COR(c.q) + ";color:" + COR(c.q) : null }, c && c.num != null ? (c.v === 3 ? h("span", { text: String(c.num) }) : String(c.num)) : ""); };
      const tds = [pn("a"), cel("a"), cel("b"), pn("b")];
      if (fim) ["a", "b"].forEach((l, li) => { const tot = R.total[l], col = Math.floor(Math.max(0, tot - 1) / 40);
        if (g !== col || tot % 40 === 0 && tot > 0) return;  // a diagonal fica na coluna onde o placar terminou
        const ini = li === 0 ? tds[0] : tds[2], fimC = li === 0 ? tds[1] : tds[3];
        if (n === tot + 1) ponta[l] = ini; if (r === 40 && ponta[l]) tracos.push([ponta[l], fimC]); });
      tb.append(h("tr", null, ...tds));
    }
    rs.append(tb);
  }
  dir.append(rs);
  // placar por período
  const pp = q => (j.periodos || []).find(p => p.n === q);
  const ots = (j.periodos || []).filter(p => ehOT(p.n));
  const tot = l => (j.periodos || []).reduce((s, p) => s + (p[l] || 0), 0);
  dir.append(h("div", { class: "fb-sc" }, h("b", { text: "Scores" }),
    ...PER.map((q, i) => h("div", { class: "lq" }, h("span", { text: "Quarter " + (i + 1) }), h("span", { class: "fb-hand", style: "color:" + COR(q) }, h("span", { style: "float:left;color:#111;font-family:Arial", text: "A" }), pp(q) ? String(pp(q).a) : ""), h("span"),
      h("span", { class: "fb-hand", style: "color:" + COR(q) }, h("span", { style: "float:left;color:#111;font-family:Arial", text: "B" }), pp(q) ? String(pp(q).b) : ""))),
    h("div", { class: "lq" }, h("span", { text: "Overtimes" }), h("span", { class: "fb-hand" }, h("span", { style: "float:left;color:#111;font-family:Arial", text: "A" }), ots.length ? String(ots.reduce((s, p) => s + (p.a || 0), 0)) : fim ? "／" : ""), h("span"),
      h("span", { class: "fb-hand" }, h("span", { style: "float:left;color:#111;font-family:Arial", text: "B" }), ots.length ? String(ots.reduce((s, p) => s + (p.b || 0), 0)) : fim ? "／" : ""))));
  const venc = j.status === "encerrado" ? (tot("a") > tot("b") ? eqs.a.nome : tot("b") > tot("a") ? eqs.b.nome : "Empate") : "";
  dir.append(h("div", { class: "fb-fin" },
    h("div", { class: "lq", style: "display:grid;grid-template-columns:70px 1fr 20px 1fr;gap:4px;align-items:end" }, h("b", { text: "Final Score" }), h("span", { class: "fb-hand", text: j.status === "encerrado" || tot("a") || tot("b") ? "A  " + tot("a") : "" }), h("span", { text: "—" }), h("span", { class: "fb-hand", text: j.status === "encerrado" || tot("a") || tot("b") ? "B  " + tot("b") : "" })),
    L("Name of winning team", venc), L("Game ended at (hh:mm)", fb.fim, "fiba.fim"),
    h("div", { class: "fb-l", style: "margin-top:6px;flex-wrap:wrap" }, h("b", { text: "Captain's signature in case of protest" }),
      ["a", "b"].map(l => { const a = ass["prot_" + l], capId = eqs[l].capitao, cap = (eqs[l].atletas || []).find(x => x.id === capId);
        if (!a && !ed && !fim) return null;
        if (!a && fim && !ed) return null;
        return h("span", { style: "display:inline-flex;align-items:center;gap:3px;margin-left:6px" }, h("small", { text: l.toUpperCase() + ":" }), sig("prot_" + l, "Capitão em protesto (" + (eqs[l].nome || l.toUpperCase()) + ")", cap ? cap.nome : "", { grande: true })); }),
      fim && !ass.prot_a && !ass.prot_b ? h("span", { class: "fb-v" }, h("span", { class: "fb-rk" })) : null)));
  // assinaturas da arbitragem
  const arb = j.arbitros || {};
  sheet.append(h("div", { class: "fb-g4", style: "border-top:0;grid-template-columns:1fr 1fr 1fr" }, L("Crew chief", arb.a1, null, arb.a1 ? { sig: ["crew", "Crew chief", arb.a1] } : null),
    L("Umpire 1", arb.a2, null, arb.a2 ? { sig: ["u1", "Umpire 1", arb.a2] } : null), L("Umpire 2", fb.u2, null, fb.u2 ? { sig: ["u2", "Umpire 2", fb.u2] } : null)));
  sheet._tracos = tracos;
  sheet.append(h("p", { style: "margin:5px 0 0;font-size:8px;color:#444", text: "Placar corrido: / = cesta de 2 · / + nº em círculo = cesta de 3 · ● = lance livre convertido · círculo e traço grosso = fim do período; casas hachuradas = pontos marcados antes do placar corrido. Faltas: P pessoal, T técnica, U antidesportiva, D desqualificante, C técnica do técnico, B técnica do banco; o número pequeno = lances livres. Vermelho = 1º e 3º quartos; azul = 2º e 4º; preto = prorrogações." }));

  if (o.estatico) return sheet;
  requestAnimationFrame(() => desenharTracos(sheet));
  // barra de períodos + zoom
  const wrap = h("div", { class: "fb-wrap" });
  if (zoom == null) zoom = Math.min(1, Math.max(0.42, ((window.innerWidth || 800) - 40) / 820));
  const aplicarZoom = () => { sheet.style.zoom = String(zoom); requestAnimationFrame(() => desenharTracos(sheet)); };
  const barra = h("div", { class: "fb-barra" });
  if (vivo) barra.append(h("div", { class: "fb-tabs", role: "group", "aria-label": "Período" }, [...PER, ...per.filter(ehOT)].map(q => h("button", { type: "button", "aria-pressed": String(q === qAtual), onclick: () => o.acoes.periodo(q) }, NOMES_TAB[q] || "OT" + q.slice(1))),
    !per.some(ehOT) && h("button", { type: "button", title: "Abrir prorrogação", onclick: () => o.acoes.periodo("P1") }, "OT")));
  barra.append(h("button", { type: "button", class: "ghost t-mini", "aria-label": "Diminuir", onclick: () => { zoom = Math.max(0.35, zoom - 0.1); aplicarZoom(); } }, "−"), h("button", { type: "button", class: "ghost t-mini", "aria-label": "Aumentar", onclick: () => { zoom = Math.min(2, zoom + 0.1); aplicarZoom(); } }, "+"),
    ...(vivo && (j.marc || []).length ? [h("button", { type: "button", class: "ghost t-mini", onclick: () => o.acoes.desfazer() }, "↶ Desfazer última cesta")] : []));
  if (vivo) wrap.append(h("p", { class: "cap", text: "Toque no próximo número do placar corrido para marcar uma cesta, na casa de falta do atleta para a falta, em “Player in” para titular/entrou e na casa de tempo para pedido de tempo. Tudo vai para a mesma mesa do app (live, cards e estatísticas)." }));
  aplicarZoom();
  wrap.append(barra, h("div", { class: "fb-rolo" }, sheet));
  if (pop) wrap.append(janela(o, eqs, atl));
  return wrap;
}

function abrir(o, p) { pop = { ...p, aid: p.tipo === "cesta" ? "" : undefined, ftipo: p.tipo === "faltaTec" ? "C" : "P", ll: null }; o.render(); }
function janela(o, eqs, atl) {
  const { h } = o, p = pop, l = p.l, nomeEq = eqs[l].nome || l.toUpperCase();
  const fechar = () => { pop = null; o.render(); };
  const c = h("div");
  if (p.tipo === "cesta") {
    if (p.v == null || p.v > 3) p.v = 2;
    c.append(h("b", { text: "Cesta de " + nomeEq }), h("span", { class: "cap", text: "Quem fez?" }),
      h("div", { class: "ch" }, atl(l).map(a => h("button", { type: "button", "aria-pressed": String(p.aid === a.id), onclick: () => { p.aid = a.id; o.render(); } }, h("b", { text: a.num ?? "–" }), " " + (a.nome || "").split(" ")[0])),
        h("button", { type: "button", "aria-pressed": String(p.aid === null), onclick: () => { p.aid = null; o.render(); } }, "Sem atleta")),
      h("span", { class: "cap", text: "Valor" }),
      h("div", { class: "ch" }, [[1, "1 · lance livre"], [2, "2 pontos"], [3, "3 pontos"]].map(([v, t]) => h("button", { type: "button", class: "big", "aria-pressed": String(p.v === v), onclick: () => { p.v = v; o.render(); } }, t))),
      h("button", { type: "button", class: "ok", disabled: p.aid === "" || p.aid === undefined, onclick: () => { const x = { ...p }; pop = null; o.acoes.cesta(l, x.aid, x.v); } }, "Marcar " + p.v + " ponto" + (p.v > 1 ? "s" : "")));
  } else {
    const tec = p.tipo === "faltaTec", est = BQ.estado(o.j) || { eqQ: { a: {}, b: {} }, q: o.periodo || "1Q" };
    const tipos = tec ? [["C", "C · técnica do técnico"], ["B", "B · técnica do banco"], ["DT", "D · desqualificante"]] : [["P", "P · pessoal"], ["O", "P · ofensiva"], ["T", "T · técnica"], ["U", "U · antidesportiva"], ["D", "D · desqualificante"]];
    const sugerido = BQ.consequencia(est, { tipo: p.ftipo, l, arr: 0 }).ll;
    const ll = p.ll == null ? sugerido : p.ll;
    const a = !tec && atl(l).find(x => x.id === p.quem);
    c.append(h("b", { text: (tec ? "Falta do técnico / banco · " : "Falta de nº " + (a ? (a.num ?? "–") + " " + a.nome : "?") + " · ") + nomeEq }),
      h("div", { class: "ch" }, tipos.map(([k, t]) => h("button", { type: "button", "aria-pressed": String(p.ftipo === k), onclick: () => { p.ftipo = k; p.ll = null; o.render(); } }, t))),
      h("span", { class: "cap", text: "Lances livres para o adversário (o número pequeno na súmula). Sugestão pela regra: " + sugerido + ". Os lances convertidos você marca no placar corrido (1 ponto)." }),
      h("div", { class: "ch" }, [0, 1, 2, 3].map(n => h("button", { type: "button", class: "big", "aria-pressed": String(ll === n), onclick: () => { p.ll = n; o.render(); } }, String(n)))),
      h("button", { type: "button", class: "ok", onclick: () => { const x = { ...p }; pop = null; o.acoes.falta(l, tec ? "tec" : x.quem, x.ftipo, ll); } }, "Registrar falta"));
  }
  c.append(h("button", { type: "button", class: "ghost", onclick: fechar }, "Cancelar"));
  return h("div", { class: "fb-pop", onclick: e => { if (e.target.classList.contains("fb-pop")) fechar(); } }, c);
}

/* ---------- Scout de pontos (modelo da ARB: só os pontos de cada atleta por quarto) ---------- */
export function scout(o) {
  css();
  const { h, j } = o, ed = !!o.ed && !o.estatico, ass = ((j.fiba || {}).ass) || {}, fim = !!o.fim || j.status === "encerrado";
  const eqs = { a: o.eqA || {}, b: o.eqB || {} }, pers = (j.periodos || []).map(p => p.n);
  const cols = [...PER, ...pers.filter(ehOT)], st = j.stats || {};
  const rot = q => NOMES_TAB[q] ? q[0] + "º Q" : "Prorr." + (q.slice(1) > 1 ? " " + q.slice(1) : "");
  const el = h("div", { class: "sc-sheet", role: "document", "aria-label": "Scout de pontos" });
  el.append(h("h2", { text: "SCOUT DE PONTOS" }), h("div", { class: "sub", text: [o.T && o.T.nome, j.faseNome, [o.data, o.hora].filter(Boolean).join(" "), o.local].filter(Boolean).join(" · ") }));
  ["a", "b"].forEach(l => {
    const e = eqs[l], lista = [...(e.atletas || [])].sort((x, y) => (x.num ?? 999) - (y.num ?? 999));
    const tot = (j.periodos || []).reduce((s, p) => s + (p[l] || 0), 0);
    el.append(h("div", { class: "eq", text: "Equipe " + l.toUpperCase() + ": " + (e.nome || "") + "  ·  " + tot + " pontos" }));
    const tb = h("table", null, h("tr", null, h("th", { style: "width:34px", text: "Nº" }), h("th", { text: "Atleta" }), ...cols.map(q => h("th", { style: "width:52px", text: rot(q) })), h("th", { style: "width:56px", text: "Total" })));
    lista.forEach(a => { const x = st[a.id] || {}, pq = x.pq || {};
      tb.append(h("tr", null, h("td", { text: a.num ?? "" }), h("td", { class: "nm", text: a.nome + (e.capitao === a.id ? " (C)" : "") }), ...cols.map(q => h("td", { text: pq[q] ? String(pq[q]) : (fim ? "–" : "") })), h("td", { style: "font-weight:700", text: x.p ? String(x.p) : (fim ? "0" : "") }))); });
    tb.append(h("tr", { class: "tot" }, h("td"), h("td", { class: "nm", text: "Total da equipe" }), ...cols.map(q => { const p = (j.periodos || []).find(x => x.n === q); return h("td", { text: p ? String(p[l] || 0) : (fim ? "／" : "") }); }), h("td", { text: String(tot) })));
    el.append(tb);
    const a = ass["tec_" + l];
    el.append(h("div", { class: "ass" }, h("b", { text: "Técnico: " + (e.tecnico || "") }),
      h("div", { class: "ln", style: ed ? "cursor:pointer" : null, onclick: ed ? () => abrirAssinatura(o, "tec_" + l, "Técnico " + (e.nome || l.toUpperCase()), e.tecnico || "") : null },
        a && a.img ? h("img", { src: a.img, alt: "Assinatura do técnico" }) : ed ? h("small", { style: "color:#1d3fbf", text: "✍ toque para assinar" }) : fim ? h("span", { class: "fb-rk", style: "width:100%" }) : null)));
  });
  el.append(h("div", { class: "ass" }, h("b", { text: "Apontador: " + (j.mesario || "") }), h("div", { class: "ln" }, ass.scorer && ass.scorer.img ? h("img", { src: ass.scorer.img, alt: "" }) : null)));
  return el;
}

/* ---------- PDF: a folha em A4 (imagem) + relato de ocorrências ---------- */
const libs = {};
const carregar = u => libs[u] || (libs[u] = new Promise((ok, er) => { const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = () => { delete libs[u]; er(new Error("falha ao carregar " + u)); }; document.head.append(s); }));
async function paginaScout(doc, o, caixa) {
  const el = scout({ ...o, estatico: true, ed: false }); caixa.append(el);
  const cv = await window.html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false }); el.remove();
  const W = 210, H = 297, r = Math.min((W - 16) / cv.width, (H - 16) / cv.height);
  doc.addPage(); doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", (W - cv.width * r) / 2, 8, cv.width * r, cv.height * r);
}
export async function scoutPDF(o) {
  await carregar("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
  await carregar("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  css();
  const caixa = document.createElement("div"); caixa.style.cssText = "position:fixed;left:-12000px;top:0;width:800px;background:#fff"; document.body.append(caixa);
  try { const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait" }); await paginaScout(doc, o, caixa); doc.deletePage(1); doc.save((o.arquivo || "sumula.pdf").replace(/^sumula-fiba/, "scout").replace(/\.pdf$/, "") + ".pdf"); }
  finally { caixa.remove(); }
}
export async function pdf(o, ocorr) {
  await carregar("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
  await carregar("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  await carregar("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  css();
  const caixa = document.createElement("div"); caixa.style.cssText = "position:fixed;left:-12000px;top:0;width:800px;background:#fff";
  const folhaEl = folha({ ...o, estatico: true, ed: false });
  // na imagem não há campos de digitação
  caixa.append(folhaEl); document.body.append(caixa); desenharTracos(folhaEl);
  try {
    const cv = await window.html2canvas(folhaEl, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: "portrait" }), W = 210, H = 297;
    const r = Math.min((W - 8) / cv.width, (H - 8) / cv.height), w = cv.width * r, hh = cv.height * r;
    doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", (W - w) / 2, 4, w, hh);
    await paginaScout(doc, o, caixa);
    if (ocorr && ocorr.linhas && ocorr.linhas.length) {
      doc.addPage(); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text("Relato de ocorrências", 10, 14);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor("#444"); doc.text(ocorr.titulo || "", 10, 20); doc.setTextColor("#111");
      doc.autoTable({ startY: 24, head: [["Quando", "Tipo", "Equipe", "Quem", "Categoria", "Relato"]], body: ocorr.linhas, styles: { fontSize: 8.5, cellPadding: 1.4, valign: "top" },
        headStyles: { fillColor: [30, 30, 30] }, columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 20 }, 2: { cellWidth: 26 }, 3: { cellWidth: 30 }, 4: { cellWidth: 26 } }, margin: { left: 8, right: 8 } });
      let y = doc.lastAutoTable.finalY + 16; if (y > H - 30) { doc.addPage(); y = 30; }
      const AS = ((o.j.fiba || {}).ass) || {}; doc.setDrawColor("#888");
      for (const [t, x, c] of [["Crew chief", 10, "crew"], ["Umpire 1", 75, "u1"], ["Umpire 2", 140, "u2"]]) { doc.line(x, y, x + 58, y); doc.setFontSize(8); doc.text(t, x, y + 4);
        const g = AS[c] && AS[c].img ? await png(AS[c].img) : null; if (g) { const hh = Math.min(12, 50 * g.h / g.w), ww = hh * g.w / g.h; doc.addImage(g.url, "PNG", x + 3, y - hh - 0.5, ww, hh); } }
    }
    doc.save(o.arquivo || "sumula-fiba.pdf");
  } finally { caixa.remove(); }
}
