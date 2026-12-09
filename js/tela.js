// tela.js — modo de apresentação: "Celular / Tablet" (o app estreito de sempre) x "PC / Navegador" (usa a tela toda).
// Mesmo arquivo em todos os apps (Biribol, Basquete, Basquete AEM, LMB, Mococa LMB). Script comum (não módulo),
// carregado no <head> para aplicar o modo antes de desenhar a página (sem "piscar").
// Preferências por aparelho e por app em localStorage "tela-cfg:<app>"; botão 🖥 no canto inferior esquerdo abre o painel.
(function () {
  "use strict";
  if (window.Tela) return;
  const APP = (location.pathname.split("/").filter(Boolean)[0] || "app").replace(/\.html?$/, "");
  const CHAVE = "tela-cfg:" + APP;
  const PADRAO = { modo: "auto", larg: "total", col: "auto", colMin: 400, zoom: 100, minimo: 0, av: "lado", lista: "auto" };
  const LARG = { total: "100%", xl: "1800px", l: "1500px", m: "1200px" };
  let cfg = { ...PADRAO };
  try { cfg = { ...PADRAO, ...(JSON.parse(localStorage.getItem(CHAVE) || "{}") || {}) }; } catch (e) { /* sem localStorage: padrão */ }
  const html = document.documentElement;
  const mqLarga = window.matchMedia("(min-width: 1000px)"), mqMouse = window.matchMedia("(hover: hover) and (pointer: fine)");

  // automático: PC quando a janela é larga E o aparelho tem mouse (tablet deitado continua no modo app)
  const ehPC = () => cfg.modo === "pc" || (cfg.modo === "auto" && mqLarga.matches && mqMouse.matches);

  function aplicar() {
    const pc = ehPC();
    html.classList.toggle("tela-pc", pc);
    html.classList.toggle("tela-app", !pc);
    html.dataset.tela = pc ? "pc" : "app";
    html.classList.toggle("tela-av-cima", cfg.av === "cima");
    const s = html.style;
    s.setProperty("--tl-larg", LARG[cfg.larg] || "100%");
    s.setProperty("--tl-col", Math.max(240, Math.min(800, Number(cfg.colMin) || 400)) + "px");
    const n = Number(cfg.col);
    s.setProperty("--tl-grid", n >= 1 ? "repeat(" + n + ", minmax(0, 1fr))" : "repeat(auto-fill, minmax(min(var(--tl-col), 100%), 1fr))");
    s.setProperty("--tl-zoom", String(Math.max(0.6, Math.min(2, (Number(cfg.zoom) || 100) / 100))));
    s.setProperty("--tl-min", Number(cfg.minimo) > 0 ? Number(cfg.minimo) + "px" : "0px");
    s.setProperty("--tl-lista", cfg.lista === "1" ? "100%" : "300px");
    window.dispatchEvent(new CustomEvent("tela-mudou", { detail: { pc, cfg: { ...cfg } } }));
  }
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(cfg)); } catch (e) { /* ignora */ } aplicar(); }

  // ---------- estilos do modo PC (tudo dentro de html.tela-pc: o modo app fica exatamente como era) ----------
  const G = [
    ".t-abas ~ .t-col:not(.av-multi):not(.av)",          // telas do módulo de torneio (Torneio, Equipes, Chaves, Estatísticas...)
    ".abas ~ .col",                                        // telas do app Mococa LMB
    "#p-met",                                              // métricas do treino
    "section.av:has(> .av-player[hidden]) > .t-col:nth-child(3)"  // Ao vivo sem vídeo: cartões lado a lado
  ].map(x => "html.tela-pc " + x).join(",");
  const SPAN = ":not(.t-card):not(.card):not(details):not(.confirm-box)";
  const css = `
html.tela-pc body{zoom:var(--tl-zoom,1);overflow-x:auto}
html.tela-pc .wrap,html.tela-pc .hero-in{max-width:var(--tl-larg)!important;width:auto}
html.tela-pc .wrap{min-width:var(--tl-min,0px);padding-left:max(28px,env(safe-area-inset-left,0px))!important;padding-right:max(28px,env(safe-area-inset-right,0px))!important}
html.tela-pc :is(${G}):not([hidden]){display:grid!important;grid-template-columns:var(--tl-grid);gap:16px;align-items:start;grid-auto-flow:row dense}
html.tela-pc :is(${G}) > *{min-width:0}
html.tela-pc :is(${G}) > ${SPAN}{grid-column:1/-1}
html.tela-pc :is(${G}) > :is(.t-card,.card):has(table,.t-chave-wrap,.tablebox,.t-grupos,.av-player,.t-tab,.chart),
html.tela-pc :is(${G}) > form.t-card{grid-column:1/-1}
html.tela-pc :is(${G}):not(:has(> :is(.t-card,.card,details) ~ :is(.t-card,.card,details))) > :is(.t-card,.card,details){grid-column:1/-1}
/* abas numa linha só (quebram se não couberem) */
html.tela-pc .t-abas{display:flex!important;flex-wrap:wrap}
html.tela-pc .t-abas > button{flex:1 1 140px}
html.tela-pc nav.abas{display:flex!important;flex-wrap:wrap}
html.tela-pc nav.abas > button{flex:1 1 130px}
/* listas do treino (confirmados, histórico): em colunas, na ordem de cima para baixo */
html.tela-pc ol.list{columns:var(--tl-lista);column-gap:0}
html.tela-pc ol.list li{break-inside:avoid;border-right:1px solid var(--line,#ddd)}
html.tela-pc .tiles{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
/* chaves, grupos e cartões internos */
html.tela-pc .t-grupos{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:14px;align-items:start}
html.tela-pc .t-sumula{max-width:min(1000px,100%)}
html.tela-pc .t-modal .t-card,html.tela-pc .t-conf{max-width:min(720px,100%)}
/* Ao vivo: vídeo grande à esquerda, placar e controles à direita (ou vídeo em cima, no painel 🖥) */
html.tela-pc:not(.tela-av-cima) section.av:not(:has(> .av-player[hidden])){display:grid;grid-template-columns:minmax(0,1.8fr) minmax(360px,1fr);gap:16px;align-items:start}
html.tela-pc:not(.tela-av-cima) section.av:not(:has(> .av-player[hidden])) > :nth-child(1){grid-column:1/-1}
html.tela-pc:not(.tela-av-cima) section.av:not(:has(> .av-player[hidden])) > .av-player{grid-column:1;grid-row:2;position:sticky;top:10px}
html.tela-pc:not(.tela-av-cima) section.av:not(:has(> .av-player[hidden])) > :nth-child(3){grid-column:2;grid-row:2/span 2;min-width:0}
html.tela-pc:not(.tela-av-cima) section.av:not(:has(> .av-player[hidden])) > :nth-child(4){grid-column:1;grid-row:3;min-width:0}
html.tela-pc .rz-box,html.tela-pc .bq-box{max-width:900px;margin-inline:auto}
/* botão e painel de personalização */
#tela-bt{position:fixed;left:calc(10px + env(safe-area-inset-left,0px));bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:70;width:40px;height:40px;border-radius:50%;
  border:1px solid rgb(128 128 128 / .45);background:var(--surface,var(--card,#fff));color:var(--fg,#111);font-size:18px;line-height:1;padding:0;cursor:pointer;opacity:.55;box-shadow:0 2px 10px rgb(0 0 0 / .18)}
#tela-bt:hover,#tela-bt:focus-visible{opacity:1}
html.tela-app #tela-bt{display:none}
@media (min-width:700px){html.tela-app #tela-bt{display:block}}
#tela-pn{position:fixed;left:calc(10px + env(safe-area-inset-left,0px));bottom:calc(58px + env(safe-area-inset-bottom,0px));z-index:71;width:min(360px,calc(100vw - 20px));max-height:calc(100vh - 80px);overflow:auto;
  background:var(--surface,var(--card,#fff));color:var(--fg,#111);border:1px solid rgb(128 128 128 / .4);border-radius:14px;padding:14px;box-shadow:0 10px 40px rgb(0 0 0 / .3);font:14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;zoom:1}
#tela-pn[hidden]{display:none}
#tela-pn h3{margin:0 0 4px;font-size:15px}
#tela-pn p{margin:0 0 10px;font-size:12px;opacity:.75}
#tela-pn .tl-g{margin:10px 0 0}
#tela-pn .tl-g > b{display:block;font-size:12px;margin-bottom:5px;opacity:.85}
#tela-pn .tl-ch{display:flex;flex-wrap:wrap;gap:5px}
#tela-pn .tl-ch button{border:1px solid rgb(128 128 128 / .45);background:transparent;color:inherit;border-radius:999px;padding:5px 10px;font:inherit;font-size:12.5px;cursor:pointer}
#tela-pn .tl-ch button[aria-pressed="true"]{background:var(--accent,#1f5fd1);border-color:var(--accent,#1f5fd1);color:#fff}
#tela-pn input[type=range]{width:100%}
#tela-pn .tl-rod{display:flex;justify-content:space-between;gap:8px;margin-top:14px}
#tela-pn .tl-rod button{border:1px solid rgb(128 128 128 / .45);background:transparent;color:inherit;border-radius:9px;padding:6px 12px;font:inherit;cursor:pointer}
@media print{#tela-bt,#tela-pn{display:none!important}}
`;
  const st = document.createElement("style"); st.id = "tela-css"; st.textContent = css;
  (document.head || html).appendChild(st);
  aplicar();
  const reage = () => { if (cfg.modo === "auto") aplicar(); };
  try { mqLarga.addEventListener("change", reage); mqMouse.addEventListener("change", reage); } catch (e) { mqLarga.addListener(reage); }

  // ---------- painel ----------
  let pn = null, bt = null;
  function chips(rotulo, campo, opcoes, nota) {
    const g = document.createElement("div"); g.className = "tl-g";
    const b = document.createElement("b"); b.textContent = rotulo; g.append(b);
    const c = document.createElement("div"); c.className = "tl-ch";
    opcoes.forEach(([v, t]) => {
      const x = document.createElement("button"); x.type = "button"; x.textContent = t;
      x.setAttribute("aria-pressed", String(String(cfg[campo]) === String(v)));
      x.onclick = () => { cfg[campo] = v; salvar(); desenhar(); };
      c.append(x);
    });
    g.append(c);
    if (nota) { const p = document.createElement("p"); p.style.margin = "4px 0 0"; p.textContent = nota; g.append(p); }
    return g;
  }
  function faixa(rotulo, campo, min, max, passo, fmt) {
    const g = document.createElement("div"); g.className = "tl-g";
    const b = document.createElement("b"); const v = document.createElement("span");
    const atual = () => { v.textContent = fmt(cfg[campo]); };
    b.append(rotulo + ": ", v); atual();
    const r = document.createElement("input"); r.type = "range"; r.min = min; r.max = max; r.step = passo; r.value = cfg[campo];
    r.setAttribute("aria-label", rotulo);
    r.oninput = () => { cfg[campo] = Number(r.value); atual(); aplicar(); };
    r.onchange = () => salvar();
    g.append(b, r); return g;
  }
  function desenhar() {
    if (!pn) return;
    pn.textContent = "";
    const h3 = document.createElement("h3"); h3.textContent = "🖥 Modo de tela";
    const p = document.createElement("p"); p.textContent = "Vale só neste aparelho. No automático, o app abre largo no PC/notebook e estreito no celular e no tablet. Agora: " + (ehPC() ? "PC / Navegador." : "Celular / Tablet.");
    pn.append(h3, p,
      chips("Modo", "modo", [["auto", "Automático"], ["app", "📱 Celular / Tablet"], ["pc", "🖥 PC / Navegador"]]),
      chips("Largura do conteúdo (PC)", "larg", [["total", "Tela toda"], ["xl", "1800 px"], ["l", "1500 px"], ["m", "1200 px"]]),
      chips("Colunas de cartões (PC)", "col", [["auto", "Automático"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]]),
      faixa("Largura mínima de cada coluna (automático)", "colMin", 260, 700, 20, v => v + " px"),
      faixa("Tamanho de tudo (zoom)", "zoom", 70, 160, 5, v => v + "%"),
      chips("Janela estreita: rolar para o lado a partir de", "minimo", [[0, "Nunca (ajusta)"], [1000, "1000 px"], [1280, "1280 px"], [1600, "1600 px"]], "Abaixo dessa largura a página não aperta mais e aparece a barra de rolagem lateral."),
      chips("Ao vivo (PC)", "av", [["lado", "Vídeo ao lado do placar"], ["cima", "Vídeo em cima"]]),
      chips("Listas do treino (PC)", "lista", [["auto", "Em colunas"], ["1", "Uma coluna"]]));
    const rod = document.createElement("div"); rod.className = "tl-rod";
    const z = document.createElement("button"); z.type = "button"; z.textContent = "Restaurar padrão";
    z.onclick = () => { cfg = { ...PADRAO }; salvar(); desenhar(); };
    const f = document.createElement("button"); f.type = "button"; f.textContent = "Fechar";
    f.onclick = () => abrir(false);
    rod.append(z, f); pn.append(rod);
  }
  function abrir(sim) {
    if (!pn) return;
    pn.hidden = !sim; bt.setAttribute("aria-expanded", String(!!sim));
    if (sim) desenhar();
  }
  function montarBotao() {
    if (document.getElementById("tela-bt")) return;
    bt = document.createElement("button"); bt.type = "button"; bt.id = "tela-bt"; bt.textContent = "🖥";
    bt.title = "Modo de tela (celular / PC) e ajustes do layout"; bt.setAttribute("aria-label", bt.title);
    bt.setAttribute("aria-expanded", "false"); bt.setAttribute("aria-controls", "tela-pn");
    pn = document.createElement("div"); pn.id = "tela-pn"; pn.hidden = true; pn.setAttribute("role", "dialog"); pn.setAttribute("aria-label", "Modo de tela");
    bt.onclick = () => abrir(pn.hidden);
    document.addEventListener("keydown", e => { if (e.key === "Escape" && pn && !pn.hidden) abrir(false); });
    document.addEventListener("click", e => { if (pn && !pn.hidden && !pn.contains(e.target) && e.target !== bt) abrir(false); });
    document.body.append(bt, pn);
  }
  if (document.body) montarBotao(); else document.addEventListener("DOMContentLoaded", montarBotao);

  window.Tela = { config: () => ({ ...cfg }), ehPC, definir: (o) => { cfg = { ...cfg, ...(o || {}) }; salvar(); desenhar(); }, abrir: () => abrir(true) };
})();
