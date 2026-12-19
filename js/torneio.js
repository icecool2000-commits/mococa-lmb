// Modo Torneio: cadastro, equipes, etapas, chaveamento, súmula e estatísticas.
// Compartilhado pelos apps do Biribol e do Basquete (o esporte vem em ctx.esporte).
import * as C from "./torneio-core.js";
import { gerarDemo } from "./torneio-demo.js";
import * as X from "./exportar.js";
import { montarMidias, guardarArquivo } from "./midias.js";
import * as PAT from "./patrocinio.js";
import * as SOC from "./social.js";
import { getDoc, runTransaction, deleteField } from "./contingencia.js";
import { montarAoVivo, cartaoLinksObs } from "./aovivo.js";
import * as R from "./rodizio.js";
import * as BQ from "./basquete.js";
import * as FB from "./fiba.js";
import * as OC from "./ocorrencias.js";
import { montarEstatEquipe, botoesRelatorio } from "./estatequipe.js";
import { montarTempoQuadra } from "./tempoquadra.js";
import * as HL from "./highlights.js";

export function montarTorneio(ctx) {
  const { db, fs, esporte, col, maxAtletas, toast } = ctx;
  const { collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch } = fs;
  const BIR = esporte === "biribol";
  const root = ctx.root;
  const podeEditar = () => ctx.podeEditar();
  const LS = k => "torneio-" + esporte + "-" + k;
  const ls = { get(k){ try { return localStorage.getItem(LS(k)); } catch(e){ return null; } }, set(k,v){ try { localStorage.setItem(LS(k), v); } catch(e){} } };

  let torneios = [], tid = ls.get("tid"), T = null, jogos = [], aba = ls.get("aba") || "geral", etapaSel = 0;
  let unsubJogos = null, sumulaJid = null, sumulaLocal = null, salvarTimer = null, filtroEtapa = "todas", filtroFase = "todas", equipeSel = null;
  let formNovo = false, editandoGeral = false, sorteioRascunho = null, confirmar = null, montagem = null, livreEd = null;

  /* ---------- utilitários de tela ---------- */
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") e.style.cssText = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    kids.flat(9).forEach(c => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  const pad = n => String(n).padStart(2, "0");
  const fmtData = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y; };
  const eqNome = id => (T && T.equipes.find(e => e.id === id) || {}).nome || "—";
  const eqDe = id => T && T.equipes.find(e => e.id === id);
  // escudo da equipe (equipe.escudo = imagem pequena em data URL) acompanha o nome em jogos, súmula, classificação e placar
  const escudoDe = id => (eqDe(id) || {}).escudo || null;
  const eqTag = (id, txt) => { const e = escudoDe(id); return h("span", { class: "t-eqn" }, e && h("img", { class: "t-esc", src: e, alt: "" }), h("span", { text: txt ?? eqNome(id) })); };
  // data, horário e local de cada jogo (j.data, j.hora, j.local); sem isso vale o da etapa. et.localUnico !== false = todos no local da etapa
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const fmtDia = s => { if (!s) return ""; const [y, m, d] = s.split("-").map(Number); return DIAS[new Date(y, m - 1, d).getDay()] + " " + pad(d) + "/" + pad(m); };
  const localJogo = j => { const et = T.etapas[j.etapa] || {}; return (et.localUnico === false && j.local) || et.local || j.local || ""; };
  const quandoCurto = j => { const et = T.etapas[j.etapa] || {}; return [j.data || j.hora ? fmtDia(j.data || et.data) : "", j.data || j.hora ? j.hora || et.hora : "", et.localUnico === false && j.local && j.local !== et.local ? j.local : "", j.quadra || ""].filter(Boolean).join(" · "); };
  const quandoCompleto = j => { const et = T.etapas[j.etapa] || {}; return [fmtData(j.data || et.data), j.hora || et.hora, localJogo(j), j.quadra || ""].filter(Boolean).join(" · "); };
  // piscina/quadra de cada jogo (j.quadra = "Piscina 1"): jogos ao mesmo tempo em lugares diferentes, cada um com sua mesa e sua transmissão
  const QUADRA = esporte === "biribol" ? "Piscina" : "Quadra";
  const quadrasSug = () => [...new Set([QUADRA + " 1", QUADRA + " 2", ...jogos.map(j => (j.quadra || "").trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const dlQuadras = () => h("datalist", { id: "t-quadra-dl" }, quadrasSug().map(n => h("option", { value: n })));
  // aparelho deste mesário (para avisar quando a mesma súmula está aberta em outro aparelho)
  const DISP = (() => { try { let v = localStorage.getItem("t-disp"); if (!v) { v = Math.random().toString(36).slice(2, 10); localStorage.setItem("t-disp", v); } return v; } catch (e) { return "x"; } })();
  // capitão de cada equipe (equipe.capitao = id do atleta) aparece como "(C)" em todo lugar; técnico = equipe.tecnico
  const capTag = (e, a) => e && a && e.capitao === a.id ? " (C)" : "";
  const atletaDe = aid => { for (const e of (T ? T.equipes : [])) { const a = (e.atletas || []).find(x => x.id === aid); if (a) return { ...a, nome: a.nome + capTag(e, a), eid: e.id, enome: e.nome }; } return null; };
  const ref = () => doc(db, col, T.id);
  const jogoRef = jid => doc(db, col, T.id, "jogos", jid);
  const jogosEtapa = i => jogos.filter(j => j.etapa === i);
  const res = j => C.resultado(esporte, j);
  const MED = ["🥇", "🥈", "🥉"];
  // aba Mídias (fotos e vídeos + Instagram), se o app configurar ctx.midias = { app, perfis, hashtags }
  let MID = null;
  if (ctx.midias) setTimeout(() => {
    MID = montarMidias({ db, fs: ctx.fs, h, toast, app: ctx.midias.app, perfisPadrao: ctx.midias.perfis, hashtags: ctx.midias.hashtags, podeEditar: () => podeEditar(),
      perguntar: (m, f, r) => perguntar(m, f, r), torneio: () => T ? { id: T.id, nome: T.nome } : null, autor: ctx.autor, render: () => render() });
    render();
  }, 0);
  // aba Ao vivo (YouTube + placar da súmula + Instagram), se o app configurar ctx.aoVivo = { app, canal:{ id, handle }, instagram }
  let AV = null;
  PAT.iniciar((ctx.aoVivo && ctx.aoVivo.app) || (ctx.midias && ctx.midias.app) || col.replace(/_torneios$/, ""), db);
  if (ctx.aoVivo) setTimeout(() => {
    AV = montarAoVivo({ db, fs: ctx.fs, h, toast, esporte, col, app: ctx.aoVivo.app, canal: ctx.aoVivo.canal, canalDe: ctx.aoVivo.canalDe, instagram: ctx.aoVivo.instagram, marca: ctx.marca, autor: ctx.autor, midiasApp: ctx.midias ? ctx.midias.app : null,
      podeEditar: () => podeEditar(), perguntar: (m, f, r) => perguntar(m, f, r), torneio: () => T, jogos: () => jogos, torneioId: () => T && T.id,
      abrirSumula: jid => { if (jogos.find(j => j.id === jid)) abrirSumula(jid); }, mudouVivo: () => render() });
    render();
  }, 0);
  const SERIES_OK = !!ctx.formatoSeries;
  // aba "Estatísticas por Equipe" (ctx.statsEquipe): escolhe torneio (ou todos) e equipe
  let EQ = null, TQM = null;
  // ⏱ tempo de quadra (só basquete): médias, comparações e rankings pelos minutos em quadra
  if (esporte !== "biribol" && ctx.tempoQuadra !== false) setTimeout(() => { TQM = montarTempoQuadra({ db, fs: ctx.fs, fontes: [[col, "Este app"]], marca: ctx.marca, toast, render, X, torneioAtual: () => T && T.id }); render(); }, 0);
  if (ctx.statsEquipe !== false) setTimeout(() => { EQ = montarEstatEquipe({ db, fs: ctx.fs, esporte, fontes: [[col, "Este app"]], marca: ctx.marca, toast, render, X, torneioAtual: () => T && T.id, titulo: "Estatísticas por equipe", tituloAtleta: "Estatísticas do jogador" }); render(); }, 0);
  const ROD = !!ctx.rodizio && esporte === "biribol"; // rodízio dos jogadores na súmula (Liga)
  const MESA = !!ctx.mesaBasquete && esporte !== "biribol"; // mesa do basquete: quinteto, faltas, lances livres, tempos, posse (FIBA)
  C.definirRegra({ pontosSets: !!ctx.pontosSets });
  const LIGA_CART = !!ctx.cartoesLiga; // cartões pela regra da Liga (amarelo = ponto; vermelho = fora do set; amarelo+vermelho = fora da etapa)
  R.definirRegraCartoes(LIGA_CART ? "liga" : "cnbi");
  const PTS = () => C.REGRA.pontosSets;
  const TXT_CRIT = () => PTS() ? "Pontos: 2x0 = 3 pts; 2x1 = 2 pts para quem vence e 1 pt para quem perde. Desempate: pontos marcados." : "Desempate: vitórias, " + (BIR ? "" : "empates, ") + "saldo de pontos e pontos feitos.";
  // equipe da casa (app do time): nome e atletas vêm do elenco
  const casa = () => { const c = ctx.equipeCasa ? ctx.equipeCasa() : null; return c && c.nome ? { nome: c.nome, atletas: (c.atletas || []).slice(0, maxAtletas).map(a => ({ id: a.id, nome: a.nome, num: a.num ?? null })), capitao: c.capitao || null, tecnico: c.tecnico || "" } : null; }; // Liga: 3 primeiros de cada grupo formam as séries Ouro, Prata e Bronze

  /* ---------- dados ---------- */
  onSnapshot(collection(db, col), snap => {
    torneios = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.criado || 0) - (a.criado || 0));
    if (!torneios.find(t => t.id === tid)) tid = torneios[0] ? torneios[0].id : null;
    escolher(tid, true);
  }, e => { console.error(e); });

  function escolher(id, doSnapshot) {
    const mudou = !T || !id || T.id !== id;
    tid = id; ls.set("tid", id || "");
    T = torneios.find(t => t.id === id) || null;
    if (T) { T.equipes = T.equipes || []; T.etapas = T.etapas || []; }
    if (etapaSel >= (T ? T.etapas.length : 0)) etapaSel = 0;
    if (mudou) {
      if (unsubJogos) unsubJogos(); jogos = []; unsubJogos = null;
      if (T) unsubJogos = onSnapshot(collection(db, col, T.id, "jogos"), s => {
        jogos = s.docs.map(d => ({ id: d.id, ...d.data() }));
        if (sumulaJid) rebase(jogos.find(j => j.id === sumulaJid) || null);
        render();
      });
    }
    render();
  }

  // ⏱ tempo de quadra de cada atleta (mesa: quinteto + substituições com o relógio); o editor corrige à mão (j.minq, segundos)
  let tqEdit = null;
  function cardTempoQuadra(j, ed, TQ) {
    const ab = tqEdit === j.id;
    const det = h("details", { class: "t-card t-tq", open: ab || null });
    det.append(h("summary", null, h("b", { text: "⏱ Tempo de quadra" }), h("small", { class: "cap", text: TQ ? (TQ.aprox ? " · aproximado em parte" : " · pela mesa") : " · sem dados da mesa" })));
    det.append(h("p", { class: "cap", text: TQ
      ? "Conta feita pelo quinteto inicial e pelas substituições, com o relógio do jogo. " + (TQ.aprox ? "Algumas substituições não têm o tempo do relógio (jogo antigo ou relógio parado no período): elas foram espalhadas por igual no período. " : "") + (TQ.pm ? "+/- = saldo de pontos da equipe com o atleta em quadra." : "")
      : "Para contar sozinho, marque os titulares e as substituições na Mesa com o relógio rodando. Ou coloque os minutos à mão." }));
    const fmt = s => BQ.fmtMin(s);
    ["a", "b"].forEach(l => {
      const eq = eqDe(j[l]); if (!eq) return;
      const ats = [...C.numsJogo(eq.atletas || [], j)].sort((x, y) => ((TQ && TQ.seg[y.id]) || 0) - ((TQ && TQ.seg[x.id]) || 0) || (x.num ?? 999) - (y.num ?? 999));
      det.append(h("div", { class: "t-tq-eq" }, h("b", { text: eq.nome }),
        h("table", { class: "t-tab" }, h("thead", null, h("tr", null, h("th", { class: "l", text: "Atleta" }), h("th", { text: "Min" }), TQ && TQ.pm && h("th", { text: "+/-" }), h("th", { text: "Pts" }), h("th", { text: "Pts/10 min" }))),
          h("tbody", null, ats.map(a => { const sg = TQ ? TQ.seg[a.id] || 0 : 0, p = (j.stats[a.id] || {}).p || 0, pm = TQ && TQ.pm ? TQ.pm[a.id] : null;
            return h("tr", null, h("td", { class: "l", text: (a.num ?? "–") + " " + a.nome + (TQ && TQ.manual[a.id] ? " ✎" : "") }),
              h("td", null, ab ? h("input", { type: "text", inputmode: "numeric", class: "t-tq-in", "data-aid": a.id, value: TQ && TQ.seg[a.id] != null ? fmt(sg) : "", placeholder: "mm:ss", "aria-label": "Minutos de " + a.nome }) : fmt(sg)),
              TQ && TQ.pm && h("td", { text: pm == null ? "–" : (pm > 0 ? "+" : "") + pm }), h("td", { text: p }), h("td", { text: sg >= 60 ? (Math.round(p / (sg / 600) * 10) / 10).toFixed(1).replace(".", ",") : "–" })); }))) ));
    });
    if (ed) det.append(ab
      ? h("div", { class: "t-linha" },
        h("button", { type: "button", onclick: () => {
          const mq = { ...(j.minq || {}) }, auto = BQ.tempoDeQuadra({ ...j, minq: null });
          det.querySelectorAll(".t-tq-in").forEach(inp => { const aid = inp.dataset.aid, v = String(inp.value).trim(), mm = v.match(/^(\d{1,3})(?::(\d{1,2}))?$/);
            if (!v) { delete mq[aid]; return; } if (!mm) return; const sg = mm[2] != null ? (+mm[1]) * 60 + (+mm[2]) : (+mm[1]) * 60;
            if (auto && auto.seg[aid] != null && Math.abs(auto.seg[aid] - sg) < 1 && !(j.minq || {})[aid]) return; mq[aid] = sg; });
          j.minq = mq; tqEdit = null; salvarSumula(true); toast("Minutos salvos."); } }, "Salvar minutos"),
        h("button", { type: "button", class: "ghost", onclick: () => { tqEdit = null; render(); } }, "Cancelar"),
        j.minq && Object.keys(j.minq).length ? h("button", { type: "button", class: "ghost", onclick: () => { j.minq = {}; tqEdit = null; salvarSumula(true); toast("Voltou para a conta da mesa."); } }, "Voltar para a conta da mesa") : null,
        h("p", { class: "cap", text: "Campo vazio = conta da mesa. Formato mm:ss (ex.: 18:30) ou só os minutos." }))
      : h("button", { type: "button", class: "ghost t-mini", onclick: () => { tqEdit = j.id; render(); } }, "✎ Corrigir minutos à mão"));
    return det;
  }
  function salvarTorneio(campos) { return updateDoc(ref(), campos).catch(e => { console.error(e); toast("Não deu para salvar. Verifique se você está logado como editor."); }); }

  /* ---------- tela principal ---------- */
  function render() {
    const foco = document.activeElement && document.activeElement.id;
    // a súmula rola por dentro e é redesenhada a cada ponto: guarda a posição para não voltar ao topo
    const sumAntes = root.querySelector(".t-sumula"), rolSum = sumAntes ? sumAntes.scrollTop : 0, rolJan = window.scrollY;
    // a aba Ao vivo fica no lugar (o vídeo do YouTube não pode recarregar a cada ponto marcado)
    const fica = AV && aba === "aovivo" && T && !formNovo ? AV.elemento : null;
    [...root.childNodes].forEach(c => { if (c !== fica) c.remove(); });
    let antesDoFica = true;
    const pos = root.append.bind(root);
    root.append = (...ns) => ns.forEach(n => { if (n === fica) { antesDoFica = false; if (n.parentNode !== root) pos(n); } else if (antesDoFica && fica && fica.parentNode === root) root.insertBefore(n, fica); else pos(n); });
    try { renderCorpo(); } finally { delete root.append; }
    if (foco) { const f = document.getElementById(foco); if (f && f.tagName === "INPUT" && f !== document.activeElement) f.focus({ preventScroll: true }); }
    const sumDepois = root.querySelector(".t-sumula");
    if (sumAntes && sumDepois && rolSum) sumDepois.scrollTop = rolSum;
    if (!sumAntes && !sumDepois && Math.abs(window.scrollY - rolJan) > 1) window.scrollTo(0, rolJan);
  }
  function renderCorpo() {
    root.append(barraTopo());
    if (formNovo) { root.append(telaNovo()); return; }
    if (!T && confirmar) root.append(caixaConfirmar());
    if (!T) {
      root.append(h("div", { class: "t-card t-vazio" },
        h("h3", { text: "Nenhum torneio ainda" }),
        h("p", { class: "cap", text: podeEditar() ? "Crie o primeiro torneio: nome, equipes e etapas." : "Quando o organizador criar um torneio, ele aparece aqui." }),
        podeEditar() && h("div", { class: "t-linha" }, h("button", { type: "button", onclick: () => { formNovo = true; render(); } }, "Criar torneio"), botaoDemo())));
      return;
    }
    const vivo = AV && AV.estado() && AV.estado().aoVivo;
    const abas = [["geral", "Torneio"], ["equipes", "Equipes"], ["chaves", "Chaves e jogos"], ["stats", ctx.rotuloStats || "Estatísticas"], ...(ctx.highlights !== false ? [["highlights", "⭐ Highlights"]] : []), ...(EQ ? [["equipe", "Equipe / Jogador"]] : []), ...(TQM ? [["tempo", "⏱ Tempo de quadra"]] : []), ...(MID ? [["midias", "Mídias"]] : []), ...(AV ? [["aovivo", vivo ? "● Ao vivo" : "Ao vivo"]] : [])];
    root.append(h("div", { class: "t-abas" + (abas.length > 5 ? " t-abas6" : ""), role: "tablist" }, abas.map(([k, t]) =>
      h("button", { type: "button", role: "tab", class: k === "aovivo" && vivo ? "t-aba-vivo" : null, "aria-selected": String(aba === k), onclick: () => { aba = k; ls.set("aba", k); render(); } }, t))));
    const corpo = { geral: telaGeral, equipes: telaEquipes, chaves: telaChaves, stats: telaStats, highlights: telaHighlights, equipe: EQ ? EQ.tela : null, tempo: TQM ? TQM.tela : null, midias: MID ? MID.tela : null, aovivo: AV ? AV.tela : null }[aba] || telaGeral;
    if (aba !== "aovivo") root.append(PAT.faixaApp("torneio")); // patrocinadores da liga/app (espaço "app")
    // um erro numa aba não pode esconder a súmula aberta (antes a súmula sumia e os pontos marcados não iam para o servidor)
    try { root.append(corpo()); } catch (e) { console.error(e); root.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "⚠ Esta aba não abriu (" + (e && e.message || e) + "). Troque de aba ou recarregue o app." }))); }
    if (sumulaJid) root.append(telaSumula());
    document.body.style.overflow = sumulaJid ? "hidden" : "";
    if (confirmar) root.append(caixaConfirmar());
  }

  function barraTopo() {
    return h("div", { class: "t-topo" },
      torneios.length ? h("select", { "aria-label": "Torneio", onchange: e => { escolher(e.target.value); } },
        torneios.map(t => h("option", { value: t.id, selected: T && t.id === T.id }, t.nome))) : h("span", { class: "cap", text: "Modo Torneio" }),
      podeEditar() && !formNovo && h("button", { type: "button", class: "ghost", onclick: () => { formNovo = true; render(); } }, "+ Novo torneio"));
  }

  function caixaConfirmar() {
    return h("div", { class: "t-modal" }, h("div", { class: "t-card t-conf" },
      h("p", { text: confirmar.msg }),
      h("div", { class: "t-linha" },
        h("button", { type: "button", class: "danger", onclick: async () => { const f = confirmar.fn; confirmar = null; render(); await f(); } }, confirmar.ok || "Confirmar"),
        h("button", { type: "button", class: "ghost", onclick: () => { confirmar = null; render(); } }, "Cancelar"))));
  }
  const perguntar = (msg, fn, ok) => { confirmar = { msg, fn, ok }; render(); };

  /* ---------- novo torneio ---------- */
  function telaNovo() {
    const f = h("form", { class: "t-card t-form", onsubmit: async e => {
      e.preventDefault();
      const nome = f.querySelector("#tn-nome").value.trim();
      const nEq = Math.max(2, Math.min(32, +f.querySelector("#tn-eq").value || 0));
      const nEt = Math.max(1, Math.min(12, +f.querySelector("#tn-et").value || 1));
      if (!nome) { toast("Dê um nome ao torneio."); return; }
      const equipes = Array.from({ length: nEq }, (_, i) => ({ id: C.uid("e"), nome: (f.querySelector("#tn-e" + i) || {}).value?.trim() || "Equipe " + (i + 1), atletas: [] }));
      const cs = casa(); if (cs) { const e0 = equipes.find(e => e.nome === cs.nome); if (e0) Object.assign(e0, { atletas: cs.atletas, capitao: cs.capitao, tecnico: cs.tecnico }); }
      const etapas = Array.from({ length: nEt }, (_, i) => ({ id: C.uid("s"), nome: nEt > 1 ? (i + 1) + "ª etapa" : "Etapa única", local: f.querySelector("#tn-l" + i)?.value.trim() || "", data: f.querySelector("#tn-d" + i)?.value || "", hora: f.querySelector("#tn-h" + i)?.value || "" }));
      const id = C.uid("t");
      try {
        const mq = BIR ? null : Number((f.querySelector("#tn-mq") || {}).value) || 10;
        await setDoc(doc(db, col, id), { nome, equipes, etapas, criado: Date.now(), ...(BIR ? {} : { minQuarto: Math.max(1, Math.min(30, mq)), minProrrog: 5 }) });
        formNovo = false; tid = id; aba = "equipes"; ls.set("aba", aba); toast("Torneio criado. Agora cadastre os atletas.");
      } catch (err) { console.error(err); toast("Não deu para criar. Entre como organizador ou editor."); }
    } });
    const campoEq = h("div", { class: "t-grid2", id: "tn-eqs" });
    const campoEt = h("div", { class: "t-etapas", id: "tn-ets" });
    const desenharEq = () => { const n = Math.max(2, Math.min(32, +f.querySelector("#tn-eq").value || 0)); const ant = [...campoEq.querySelectorAll("input")].map(i => i.value);
      campoEq.textContent = ""; for (let i = 0; i < n; i++) campoEq.append(h("input", { id: "tn-e" + i, placeholder: "Equipe " + (i + 1), value: ant[i] || (i === 0 && casa() ? casa().nome : ""), "aria-label": "Nome da equipe " + (i + 1), maxlength: 30 }));
      dica.textContent = textoSugestao(n); };
    const desenharEt = () => { const n = Math.max(1, Math.min(12, +f.querySelector("#tn-et").value || 1)); campoEt.textContent = "";
      for (let i = 0; i < n; i++) campoEt.append(h("div", { class: "t-etapa-form" }, h("b", { text: n > 1 ? (i + 1) + "ª etapa" : "Etapa única" }),
        h("input", { id: "tn-l" + i, placeholder: "Local", value: "AEM", "aria-label": "Local da etapa " + (i + 1) }),
        h("div", { class: "t-linha" }, h("input", { id: "tn-d" + i, type: "date", "aria-label": "Data da etapa " + (i + 1) }), h("input", { id: "tn-h" + i, type: "time", value: BIR ? "19:00" : "10:00", "aria-label": "Horário da etapa " + (i + 1) })))); };
    const dica = h("p", { class: "cap" });
    f.append(...[
      h("h3", { text: "Novo torneio" }),
      h("label", { class: "t-lbl" }, "Nome do torneio", h("input", { id: "tn-nome", maxlength: 60, placeholder: BIR ? "Ex.: Copa Biribol Mococa 2026" : "Ex.: Copa Família Basquete 2026" })),
      h("div", { class: "t-linha" },
        h("label", { class: "t-lbl" }, "Nº de equipes", h("input", { id: "tn-eq", type: "number", min: 2, max: 32, value: 8, oninput: desenharEq })),
        h("label", { class: "t-lbl" }, "Nº de etapas", h("input", { id: "tn-et", type: "number", min: 1, max: 12, value: 1, oninput: desenharEt }))),
      !BIR && h("label", { class: "t-lbl" }, "Minutos de cada quarto", h("input", { id: "tn-mq", type: "number", min: 1, max: 30, step: 0.5, inputmode: "decimal", value: 10, oninput: e => marcarChipsMin(e.target) })),
      !BIR && chipsMin("tn-mq", 10),
      dica, h("p", { class: "t-sub", text: "Nomes das equipes" }), casa() ? h("p", { class: "cap", text: "A equipe \"" + casa().nome + "\" já entra com os atletas do elenco (nome e número)." }) : null, campoEq,
      h("p", { class: "t-sub", text: "Etapas: local, data e horário" }), campoEt,
      h("div", { class: "t-linha" }, h("button", { type: "submit" }, "Criar torneio"), h("button", { type: "button", class: "ghost", onclick: () => { formNovo = false; render(); } }, "Cancelar"))].filter(x => x != null && x !== false)); // append nativo escreveria "false"/"null"
    setTimeout(() => { desenharEq(); desenharEt(); }, 0);
    return f;
  }

  function textoSugestao(n) {
    const g = C.sugerirGrupos(n), tam = C.tamanhosGrupos(n, g), q = C.sugerirClassificados(n, g);
    if (!g) return "Com 2 equipes: jogo único (final).";
    const tot = q * g, K = C.proxPot2(tot), byes = K - tot;
    let t = "Sugestão: " + (g === 1 ? "1 grupo (todos contra todos)" : g + " grupos de " + [...new Set(tam)].join(" e ") + " equipes");
    t += " · passam " + q + (g > 1 ? " de cada grupo" : "") + " → " + C.nomeFase(K / 2).toLowerCase();
    if (n % 2) t += " · número ímpar: " + (g > 1 ? "grupos de tamanhos diferentes e " : "") + "uma equipe folga em cada rodada";
    if (byes) t += " · " + byes + " melhor(es) campanha(s) passa(m) direto (bye)";
    if (K >= 4) t += " · com disputa de 3º lugar";
    if (SERIES_OK && n >= 6) { const g2 = Math.max(2, g), t2 = C.tamanhosGrupos(n, g2); return "Sugestão da Liga: " + g2 + " grupos de " + [...new Set(t2)].join(" e ") + " equipes · os 3 primeiros de cada grupo vão para as séries Ouro (1ºs), Prata (2ºs) e Bronze (3ºs)."; }
    return t + ".";
  }

  function botaoDemo() {
    return h("button", { type: "button", class: "ghost", onclick: () => perguntar("Criar um torneio de demonstração com equipes e atletas fictícios e todos os jogos já jogados? Depois você pode apagá-lo em Editar → Apagar torneio.", criarDemo, "Gerar demonstração") }, "Gerar torneio de demonstração");
  }
  async function criarDemo() {
    const id = "demo-" + Date.now().toString(36);
    try {
      const { torneio, jogos: js } = gerarDemo(esporte, ctx.nomeDemo, { series: SERIES_OK, casa: casa(), cartoesLiga: LIGA_CART, mesa: MESA });
      const b = writeBatch(db);
      b.set(doc(db, col, id), torneio);
      js.forEach(({ id: jid, ...d }) => b.set(doc(db, col, id, "jogos", jid), d));
      await b.commit(); tid = id; ls.set("tid", id); aba = "chaves"; ls.set("aba", aba); etapaSel = 0; toast("Torneio de demonstração criado."); }
    catch (e) { console.error(e); toast("Não deu para criar a demonstração. Entre como organizador ou editor."); }
  }

  // logo do torneio (T.logo, WebP 320 px): aparece no topo da aba Torneio e substitui o logo do app nos PDFs/Excel deste torneio
  function blocoLogoTorneio() {
    const inp = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async e => { const fl = e.target.files && e.target.files[0]; if (!fl) return;
      try { await salvarTorneio({ logo: await reduzirEscudo(fl, 320) }); toast("Logo do torneio salvo."); render(); } catch (er) { console.error(er); toast("Não deu para usar essa imagem."); } } });
    return h("div", { class: "t-linha" }, T.logo ? h("img", { class: "t-logo-t", src: T.logo, alt: "" }) : h("span", { class: "cap", text: "Sem logo do torneio" }),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => inp.click() }, T.logo ? "Trocar logo" : "+ Logo do torneio"),
      T.logo && h("button", { type: "button", class: "ghost t-mini", onclick: () => salvarTorneio({ logo: null }) }, "Tirar"), inp);
  }
  // atalhos de minutos por quarto (4 a 10) que preenchem o campo; o campo continua livre para outro valor
  function chipsMin(id, atual) {
    return h("div", { class: "chips t-chipsmin", "data-para": id, role: "group", "aria-label": "Minutos de cada quarto" },
      h("span", { class: "cap", text: "Quartos de:" }),
      [4, 5, 6, 7, 8, 9, 10].map(m => h("button", { type: "button", "data-m": m, "aria-pressed": String(Number(atual) === m),
        onclick: e => { const inp = document.getElementById(id); if (inp) { inp.value = m; marcarChipsMin(inp); } } }, m + " min")));
  }
  function marcarChipsMin(inp) { const g = document.querySelector('.t-chipsmin[data-para="' + inp.id + '"]'); if (g) g.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.m) === Number(inp.value)))); }
  const marcaT = () => T && T.logo ? { ...(ctx.marca || {}), logo: T.logo, fundoLogo: null } : ctx.marca;

  /* ---------- aba Torneio (geral) ---------- */
  function telaGeral() {
    const w = h("div", { class: "t-col" });
    if (editandoGeral && podeEditar()) {
      const f = h("form", { class: "t-card t-form", onsubmit: async e => {
        e.preventDefault();
        const etapas = T.etapas.map((et, i) => ({ ...et, nome: f.querySelector("#ge-n" + i).value.trim() || et.nome, local: f.querySelector("#ge-l" + i).value.trim(), data: f.querySelector("#ge-d" + i).value, hora: f.querySelector("#ge-h" + i).value, localUnico: f.querySelector("#ge-lu" + i).checked }));
        const extra = {};
        if (!BIR) { const q = Number(f.querySelector("#ge-mq").value), p = Number(f.querySelector("#ge-mp").value);
          if (!(q >= 1 && q <= 30) || !(p >= 1 && p <= 15)) { toast("Quarto entre 1 e 30 minutos; prorrogação entre 1 e 15."); return; }
          extra.minQuarto = q; extra.minProrrog = p; extra.tipoSumula = f.querySelector("#ge-ts").value; }
        await salvarTorneio({ nome: f.querySelector("#ge-nome").value.trim() || T.nome, etapas, ...extra }); editandoGeral = false; toast("Torneio salvo."); render();
      } },
        h("label", { class: "t-lbl" }, "Nome do torneio", h("input", { id: "ge-nome", value: T.nome, maxlength: 60 })),
        blocoLogoTorneio(),
        !BIR && h("div", { class: "t-linha t-tempos" },
          h("label", { class: "t-lbl" }, "Minutos de cada quarto", h("input", { id: "ge-mq", type: "number", min: 1, max: 30, step: 0.5, inputmode: "decimal", value: minQ(), oninput: e => marcarChipsMin(e.target) })),
          h("label", { class: "t-lbl" }, "Minutos da prorrogação", h("input", { id: "ge-mp", type: "number", min: 1, max: 15, step: 0.5, inputmode: "decimal", value: minP() }))),
        !BIR && chipsMin("ge-mq", minQ()),
        !BIR && h("label", { class: "t-lbl" }, "Modelo de súmula dos jogos", h("select", { id: "ge-ts" }, h("option", { value: "app", selected: T.tipoSumula !== "fiba", text: "Súmula do app" }), h("option", { value: "fiba", selected: T.tipoSumula === "fiba", text: "Súmula Oficial FIBA" }))),
        !BIR && h("p", { class: "cap", text: "É o padrão de todos os jogos; cada jogo pode trocar na própria súmula. A súmula FIBA também pode ser gerada em PDF em qualquer jogo." }),
        !BIR && h("p", { class: "cap", text: "Regra FIBA: quartos de 10 e prorrogação de 5 minutos. Vale para o relógio da súmula, da mesa e da live de todos os jogos deste torneio." }),
        T.etapas.map((et, i) => h("div", { class: "t-etapa-form" },
          h("input", { id: "ge-n" + i, value: et.nome, "aria-label": "Nome da etapa" }),
          h("input", { id: "ge-l" + i, value: et.local || "", placeholder: "Local", "aria-label": "Local" }),
          h("div", { class: "t-linha" }, h("input", { id: "ge-d" + i, type: "date", value: et.data || "", "aria-label": "Data" }), h("input", { id: "ge-h" + i, type: "time", value: et.hora || "", "aria-label": "Horário" })),
          h("label", { class: "t-chk" }, h("input", { id: "ge-lu" + i, type: "checkbox", checked: et.localUnico !== false }), "Todos os jogos neste local (cada jogo muda só a data e o horário)"),
          h("p", { class: "cap", text: "A data e o horário acima valem para o 1º jogo. Os de cada jogo ficam em Chaves e jogos → Datas, horários e locais." }))),
        h("div", { class: "t-linha" },
          h("button", { type: "submit" }, "Salvar"),
          h("button", { type: "button", class: "ghost", onclick: () => salvarTorneio({ etapas: [...T.etapas, { id: C.uid("s"), nome: (T.etapas.length + 1) + "ª etapa", local: "AEM", data: "", hora: BIR ? "19:00" : "10:00" }] }) }, "+ Etapa"),
          h("button", { type: "button", class: "ghost", onclick: () => { editandoGeral = false; render(); } }, "Cancelar")),
        h("button", { type: "button", class: "danger", onclick: () => perguntar("Apagar o torneio \"" + T.nome + "\" com todas as equipes, jogos e estatísticas? Isso não pode ser desfeito.", async () => {
          const b = writeBatch(db); jogos.forEach(j => b.delete(jogoRef(j.id))); b.delete(ref()); await b.commit(); editandoGeral = false; toast("Torneio apagado.");
        }, "Apagar torneio") }, "Apagar torneio"));
      w.append(f); return w;
    }
    w.append(h("div", { class: "t-card" },
      h("div", { class: "t-linha t-entre" }, h("div", { class: "t-tlogo" }, T.logo && h("img", { class: "t-logo-t", src: T.logo, alt: "" }), h("h3", { class: "t-titulo", text: T.nome })), podeEditar() && h("button", { type: "button", class: "ghost", onclick: () => { editandoGeral = true; render(); } }, "Editar")),
      h("p", { class: "cap", text: T.equipes.length + " equipes · " + T.etapas.length + (T.etapas.length === 1 ? " etapa" : " etapas") + " · " + (BIR ? "melhor de 3 sets (21, 21, 15)" : "4 quartos de " + String(minQ()).replace(".", ",") + " min (prorrogação de " + String(minP()).replace(".", ",") + ")") })));
    const demoBtn = podeEditar() && !T.demo && !torneios.some(t => t.demo) ? botaoDemo() : null;
    T.etapas.forEach((et, i) => {
      const js = jogosEtapa(i), fin = js.filter(j => j.status === "encerrado" && !j.wo).length;
      const pods = podiosEtapa(i), camp = (pods[0] && pods[0].p[0]) || null;
      const acabou = pods.length && pods.every(x => x.p[0]) && js.every(j => j.status === "encerrado");
      w.append(h("button", { type: "button", class: "t-card t-etapa", onclick: () => { etapaSel = i; aba = "chaves"; ls.set("aba", aba); render(); } },
        h("div", { class: "t-linha t-entre" }, h("b", { text: et.nome }), h("span", { class: "t-pill" + (acabou ? " ok" : js.length ? " and" : ""), text: acabou ? "Encerrada" : js.length ? "Em andamento" : "Sem sorteio" })),
        h("span", { class: "cap", text: [et.local, fmtData(et.data), et.hora].filter(Boolean).join(" · ") || "Local, data e horário a definir" }),
        js.length ? h("span", { class: "cap", text: fin + " de " + js.filter(j => !j.wo).length + " jogos encerrados" }) : (podeEditar() ? h("span", { class: "cap", text: "Toque para montar os grupos, os jogos e as fases" }) : null),
        pods.filter(x => x.p.some(Boolean)).map(x => h("span", { class: "t-campeao" }, x.serie != null ? h("b", { text: x.titulo + ": " }) : null,
          x.p.map((id, k) => id ? (k ? " · " : "") + MED[k] + " " + eqNome(id) : null)))));
    });
    if (jogos.some(j => j.status === "encerrado" && !j.wo)) w.append(cartaoClassificacaoGeral());
    w.append(cartaoExportar());
    if (T.equipes.length >= 2) w.append(painelDivulgacao());
    if (T.demo) w.append(h("p", { class: "cap", text: "Este é um torneio de demonstração, com equipes e atletas fictícios. Para apagar: Editar → Apagar torneio." }));
    if (demoBtn) w.append(demoBtn);
    return w;
  }

  /* ---------- classificação geral e final da etapa ---------- */
  const posTxt = x => x ? x.pos + "º" + (x.medalha ? " " + MED[x.medalha - 1] : "") + (x.completa ? "" : "*") : "–";
  function cartaoClassificacaoGeral() {
    const G = C.classificacaoGeral(esporte, T, jogos, eqNome, ctx.pontuacao || null), nE = T.etapas.length, temSerie = T.etapas.some(e => (e.series || []).length);
    const sv = (a, b) => (a > 0 ? "+" : "") + a;
    return h("div", { class: "card" }, h("h3", { text: "Classificação geral" }),
      h("p", { class: "cap", text: (ctx.pontuacao ? "Pela pontuação do ranking em cada etapa; desempate: " : PTS() ? "Critério: pontos (2x0 = 3; 2x1 = 2 e 1 para quem perde); desempate: pontos marcados, depois " : "Critério: ") + "vitórias, " + (BIR ? "" : "empates, ") + "saldo de pontos e pontos feitos, somando todas as etapas." + (nE > 1 ? " As colunas de etapa mostram a colocação final de cada equipe (* = etapa em andamento)." : "") }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab t-tab-lg t-geral" },
        h("thead", null, h("tr", null, h("th", { text: "#" }), h("th", { class: "l", text: "Equipe" }), ctx.pontuacao && h("th", { text: "Pts" }), PTS() && !ctx.pontuacao && h("th", { text: "Pts" }),
          T.etapas.map((et, i) => h("th", { text: nE > 1 ? "Et. " + (i + 1) : "Etapa", title: et.nome })), h("th", { text: "J" }), h("th", { text: "V" }), !BIR && h("th", { text: "E" }), h("th", { text: "D" }),
          BIR && h("th", { text: "Sets" }), h("th", { text: "Saldo" }), h("th", { text: "PF" }), h("th", { text: temSerie ? "Medalhas" : "Pódios" }))),
        h("tbody", null, G.linhas.map((r, i) => h("tr", { class: i < 3 && r.j ? "podio p" + (i + 1) : "" },
          h("td", { text: (i + 1) + "º" }), h("td", { class: "l" }, eqTag(r.eid)), ctx.pontuacao && h("td", { text: r.pts }), PTS() && !ctx.pontuacao && h("td", { class: "t-pts", text: r.pg }),
          r.etapas.map(x => h("td", { text: posTxt(x), title: x && x.serie != null ? C.SERIES[x.serie] : null })), h("td", { text: r.j }), h("td", { text: r.v }), !BIR && h("td", { text: r.e }), h("td", { text: r.d }),
          BIR && h("td", { text: r.sv + "–" + r.sp }), h("td", { class: "saldo " + (r.saldo > 0 ? "pos" : r.saldo < 0 ? "neg" : ""), text: sv(r.saldo) }), h("td", { text: r.pf }),
          h("td", { text: r.medalhas.map((n, k) => n ? n + MED[k] : "").filter(Boolean).join(" ") || "–" })))))),
      SERIES_OK && !ctx.pontuacao ? h("p", { class: "cap", text: "Quando as regras de pontuação por ranking da Liga forem definidas, a classificação geral passa a somar esses pontos." }) : null);
  }
  function cartaoClassificacaoEtapa(ei) {
    const c = C.colocacaoEtapa(esporte, T.etapas[ei], jogosEtapa(ei), T.equipes.map(e => e.id), eqNome);
    if (!c.ordem.length) return null;
    return h("details", { class: "t-card t-jogos", open: c.completa },
      h("summary", null, "Classificação final da etapa" + (c.completa ? "" : " (parcial)")),
      !c.completa ? h("p", { class: "cap", text: "Parcial: a etapa ainda tem jogos em aberto." }) : null,
      h("div", { class: "tablebox" }, h("table", { class: "t-tab" },
        h("thead", null, h("tr", null, h("th", { text: "#" }), h("th", { class: "l", text: "Equipe" }), h("th", { class: "l", text: "Chegou até" }), h("th", { text: "V" }), h("th", { text: "D" }), h("th", { text: "Saldo" }))),
        h("tbody", null, c.ordem.map(x => h("tr", { class: x.pos <= 3 && c.completa ? "podio p" + x.pos : "" },
          h("td", { text: x.pos + "º" }), h("td", { class: "l" }, eqTag(x.eid)),
          h("td", { class: "l", text: (x.medalha && c.completa ? MED[x.medalha - 1] + " " : "") + (x.serie != null && !String(x.rot).startsWith("Série") ? C.SERIES[x.serie] + " · " : "") + (x.rot || "") }),
          h("td", { text: x.v }), h("td", { text: x.d }), h("td", { text: (x.saldo > 0 ? "+" : "") + x.saldo })))))));
  }

  let exportando = null;
  function cartaoExportar() {
    const btn = (rot, desc, chave, fn) => h("button", { type: "button", class: "t-exp", disabled: !!exportando, onclick: async () => {
      exportando = chave; render();
      try { await fn(T, jogos, esporte, marcaT()); toast("Arquivo gerado. Confira seus downloads."); }
      catch (e) { console.error(e); toast("Não deu para gerar o arquivo. Verifique a internet e tente de novo."); }
      exportando = null; render();
    } }, h("b", { text: exportando === chave ? "Gerando…" : rot }), h("small", { text: desc }));
    return h("div", { class: "t-card" },
      h("h3", { text: "Exportar e imprimir" }),
      h("p", { class: "cap", text: "Tabela de jogos: grupos, jogos e chave do mata-mata, com as fases seguintes em branco para preencher à mão. Relatório: resultados, classificação, estatísticas e gráficos." }),
      h("div", { class: "t-exps" },
        btn("Tabela de jogos · PDF", "Para imprimir", "tp", X.tabelaPDF),
        btn("Tabela de jogos · Excel", "Planilha para preencher", "tx", X.tabelaXLSX),
        btn("Relatório completo · PDF", "Estatísticas e gráficos", "rp", X.relatorioPDF),
        btn("Relatório completo · Excel", "Planilhas e gráficos", "rx", X.relatorioXLSX)));
  }

  /* ---------- aba Equipes ---------- */
  function telaEquipes() {
    const w = h("div", { class: "t-col" });
    if (podeEditar()) w.append(h("div", { class: "t-linha" },
      h("button", { type: "button", class: "ghost", onclick: () => salvarTorneio({ equipes: [...T.equipes, { id: C.uid("e"), nome: "Equipe " + (T.equipes.length + 1), atletas: [] }] }) }, "+ Equipe"),
      h("span", { class: "cap", text: "Até " + maxAtletas + " atletas por equipe" })));
    const cs = casa();
    if (podeEditar() && cs) {
      const eqCasa = T.equipes.find(e => e.nome.trim().toLowerCase() === cs.nome.trim().toLowerCase());
      w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: eqCasa ? "Atualize os atletas de " + eqCasa.nome + " com o elenco cadastrado (nome e número)." : "Coloque a equipe de " + cs.nome + " no torneio já com os atletas do elenco." }),
        h("button", { type: "button", onclick: () => {
          if (!cs.atletas.length) { toast("Cadastre o elenco na aba Atletas primeiro."); return; }
          if (eqCasa) { const tem = new Set((eqCasa.atletas || []).map(a => a.id)); const novos = [...(eqCasa.atletas || []), ...cs.atletas.filter(a => !tem.has(a.id))].slice(0, maxAtletas);
            salvarTorneio({ equipes: T.equipes.map(e => e.id === eqCasa.id ? { ...e, atletas: novos, capitao: cs.capitao && novos.some(a => a.id === cs.capitao) ? cs.capitao : e.capitao || null, tecnico: cs.tecnico || e.tecnico || "" } : e) }).then(() => toast("Elenco de " + eqCasa.nome + " atualizado.")); }
          else salvarTorneio({ equipes: [{ id: C.uid("e"), nome: cs.nome, atletas: cs.atletas, capitao: cs.capitao, tecnico: cs.tecnico }, ...T.equipes] }).then(() => toast(cs.nome + " entrou no torneio."));
        } }, eqCasa ? "Puxar elenco para " + eqCasa.nome : "+ " + cs.nome + " (com o elenco)")));
    }
    T.equipes.forEach((eq, ei) => {
      const card = h("div", { class: "t-card" });
      if (podeEditar()) {
        card.append(h("div", { class: "t-linha" },
          h("input", { id: "eq-n-" + eq.id, value: eq.nome, maxlength: 30, "aria-label": "Nome da equipe", class: "t-eqnome", onchange: e => { const eqs = T.equipes.map(x => x.id === eq.id ? { ...x, nome: e.target.value.trim() || x.nome } : x); salvarTorneio({ equipes: eqs }); } }),
          h("button", { type: "button", class: "danger t-mini", onclick: () => {
            if (jogos.some(j => j.a === eq.id || j.b === eq.id)) { toast("Essa equipe já tem jogos no chaveamento. Refaça o sorteio antes de remover."); return; }
            perguntar("Remover a equipe " + eq.nome + "?", () => salvarTorneio({ equipes: T.equipes.filter(x => x.id !== eq.id) }), "Remover"); } }, "Remover")));
        card.append(blocoEscudo(eq));
        card.append(h("label", { class: "t-lbl t-tec" }, "Técnico (opcional)",
          h("input", { id: "eq-t-" + eq.id, value: eq.tecnico || "", maxlength: 40, placeholder: "Nome do técnico", onchange: e => salvarTorneio({ equipes: T.equipes.map(x => x.id === eq.id ? { ...x, tecnico: e.target.value.trim() } : x) }) })));
        const lista = h("div", { class: "t-atletas" });
        (eq.atletas || []).forEach(a => lista.append(h("div", { class: "t-atleta" },
          h("input", { type: "number", min: 0, max: 99, value: a.num ?? "", "aria-label": "Número", class: "t-num", onchange: e => mudarAtleta(eq.id, a.id, { num: e.target.value === "" ? null : +e.target.value }) }),
          h("input", { value: a.nome, maxlength: 30, "aria-label": "Nome do atleta", onchange: e => mudarAtleta(eq.id, a.id, { nome: e.target.value.trim() || a.nome }) }),
          h("button", { type: "button", class: "t-capbtn", "aria-pressed": String(eq.capitao === a.id), title: eq.capitao === a.id ? "Capitão (toque para tirar)" : "Marcar como capitão", "aria-label": "Capitão: " + a.nome,
            onclick: () => salvarTorneio({ equipes: T.equipes.map(x => x.id === eq.id ? { ...x, capitao: x.capitao === a.id ? null : a.id } : x) }) }, "C"),
          botaoFotoAtl(a),
          h("button", { type: "button", class: "ghost t-mini", "aria-label": "Tirar " + a.nome, onclick: () => mudarAtleta(eq.id, a.id, null) }, "×"))));
        if ((eq.atletas || []).length && !eq.capitao) card.append(h("p", { class: "cap", text: "Toque no C ao lado de um atleta para marcar o capitão." }));
        if ((eq.atletas || []).length && ei === 0) card.append(h("p", { class: "cap", text: "📷 = foto do atleta para os cards da transmissão (de preferência só o atleta, do peito para cima; PNG sem fundo fica ainda melhor). Zoom e posição se ajustam no painel de cards, na aba Ao vivo." }));
        card.append(lista);
        if ((eq.atletas || []).length < maxAtletas) {
          const fa = h("form", { class: "t-atleta t-novo", onsubmit: e => {
            e.preventDefault(); const nm = fa.querySelector(".nn").value.trim(), nu = fa.querySelector(".nu").value;
            if (!nm) return; if (nu !== "" && (eq.atletas || []).some(x => x.num === +nu)) { toast("Número " + nu + " já está em uso nessa equipe."); return; }
            const eqs = T.equipes.map(x => x.id === eq.id ? { ...x, atletas: [...(x.atletas || []), { id: C.uid("a"), nome: nm, num: nu === "" ? null : +nu }] } : x);
            salvarTorneio({ equipes: eqs }).then(() => { const n = document.getElementById("na-" + eq.id); if (n) n.focus(); });
          } },
            h("input", { class: "nu t-num", type: "number", min: 0, max: 99, placeholder: "Nº", "aria-label": "Número do novo atleta" }),
            h("input", { class: "nn", id: "na-" + eq.id, placeholder: "Nome do atleta (" + ((eq.atletas || []).length + 1) + "/" + maxAtletas + ")", maxlength: 30, "aria-label": "Nome do novo atleta" }),
            h("button", { type: "submit", class: "t-mini" }, "+"));
          card.append(fa);
        } else card.append(h("p", { class: "cap", text: "Equipe completa (" + maxAtletas + " atletas)." }));
      } else {
        card.append(h("h3", { class: "t-eqtit" }, eqTag(eq.id)));
        if (eq.tecnico) card.append(h("p", { class: "cap t-tecro", text: "Técnico: " + eq.tecnico }));
        const at = [...(eq.atletas || [])].sort((x, y) => (x.num ?? 999) - (y.num ?? 999));
        card.append(at.length ? h("div", { class: "t-atletas ro" }, at.map(a => h("div", { class: "t-atleta" }, h("span", { class: "t-camisa", text: a.num ?? "–" }), h("span", { text: a.nome }), eq.capitao === a.id && h("span", { class: "t-capbadge", title: "Capitão", text: "C" })))) : h("p", { class: "cap", text: "Atletas ainda não cadastrados." }));
      }
      w.append(card);
    });
    w.append(cardArbitragem());
    return w;
  }
  // foto do atleta para os cards da live: ao_vivo/foto_{aid} (as mesmas do painel de cards; o app só lê os atletas que aparecem na tela)
  const fotosAtl = {}, fotoOuvindo = new Set();
  function fotoAtl(aid) {
    if (!fotoOuvindo.has(aid)) { fotoOuvindo.add(aid);
      onSnapshot(doc(db, "ao_vivo", "foto_" + aid), sn => { const f = sn.exists() ? sn.data().foto || null : null; const mudou = fotosAtl[aid] !== f; fotosAtl[aid] = f; if (mudou && (aba === "equipes" || aba === "highlights")) render(); }, () => { fotosAtl[aid] = null; }); }
    return fotosAtl[aid];
  }
  function botaoFotoAtl(a) {
    const f = fotoAtl(a.id);
    const inp = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async e => {
      const fl = e.target.files && e.target.files[0]; if (!fl) return;
      try { const K = await import("./cards.js"), url = await K.reduzirFoto(fl);
        await setDoc(doc(db, "ao_vivo", "foto_" + a.id), { foto: url, nome: a.nome, em: Date.now() }, { merge: true });
        fotosAtl[a.id] = url; render(); toast("Foto de " + a.nome + " salva para os cards."); }
      catch (err) { console.error(err); toast("Não deu para salvar a foto (só editores)."); } } });
    return h("span", { class: "t-fotoatl" }, inp,
      h("button", { type: "button", class: "t-fotobtn" + (f ? " tem" : ""), title: f ? "Trocar a foto de " + a.nome : "Foto de " + a.nome + " para os cards", "aria-label": "Foto de " + a.nome, onclick: () => inp.click() },
        f ? h("img", { src: f, alt: "" }) : "📷"));
  }
  // escudo da equipe: a imagem é reduzida para 160 px (WebP) e guardada no próprio torneio (equipe.escudo)
  function blocoEscudo(eq) {
    const salvarEsc = url => salvarTorneio({ equipes: T.equipes.map(x => x.id === eq.id ? { ...x, escudo: url } : x) });
    const inp = h("input", { type: "file", accept: "image/*", hidden: true, "aria-label": "Imagem do escudo de " + eq.nome, onchange: async e => {
      const fl = e.target.files && e.target.files[0]; if (!fl) return;
      try { await salvarEsc(await reduzirEscudo(fl)); toast("Escudo de " + eq.nome + " salvo."); } catch (err) { console.error(err); toast("Não deu para usar essa imagem."); } } });
    return h("div", { class: "t-escbloco" },
      eq.escudo ? h("img", { class: "t-esc t-esc-g", src: eq.escudo, alt: "Escudo de " + eq.nome }) : h("span", { class: "t-esc-vazio", "aria-hidden": "true", text: "escudo" }),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => inp.click() }, eq.escudo ? "Trocar escudo" : "+ Escudo"),
      eq.escudo && h("button", { type: "button", class: "ghost t-mini", onclick: () => salvarEsc(null) }, "Tirar"), inp,
      ctx.coresTime !== false && blocoCores(eq));
  }
  // cores do time (equipe.cor1 / equipe.cor2): usadas nos cards de jogadores da live; "Do escudo" pega as cores da imagem
  function blocoCores(eq) {
    const salvarCor = (k, v) => salvarTorneio({ equipes: T.equipes.map(x => x.id === eq.id ? { ...x, [k]: v } : x) });
    return h("span", { class: "t-cores", title: "Cores do time nos cards da transmissão" },
      h("input", { type: "color", value: eq.cor1 || "#1d4ed8", "aria-label": "Cor principal de " + eq.nome, onchange: e => salvarCor("cor1", e.target.value) }),
      h("input", { type: "color", value: eq.cor2 || "#f5b301", "aria-label": "Cor secundária de " + eq.nome, onchange: e => salvarCor("cor2", e.target.value) }),
      eq.escudo && h("button", { type: "button", class: "ghost t-mini", onclick: async () => {
        try { const K = await import("./cards.js"), c = await K.coresDaImagem(eq.escudo); if (!c) { toast("Não achei cores no escudo."); return; }
          await salvarTorneio({ equipes: T.equipes.map(x => x.id === eq.id ? { ...x, cor1: c[0], cor2: c[1] } : x) }); toast("Cores do escudo aplicadas."); }
        catch (err) { console.error(err); toast("Não deu para ler as cores do escudo."); } } }, "Cores do escudo"));
  }
  async function reduzirEscudo(file, S = 160) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
      const c = document.createElement("canvas"); c.width = c.height = S;
      const k = Math.min(S / img.naturalWidth, S / img.naturalHeight), w = img.naturalWidth * k, hh = img.naturalHeight * k, g = c.getContext("2d");
      g.imageSmoothingQuality = "high"; g.drawImage(img, (S - w) / 2, (S - hh) / 2, w, hh);
      const out = c.toDataURL("image/webp", 0.86);
      return out.startsWith("data:image/webp") ? out : c.toDataURL("image/png");
    } finally { URL.revokeObjectURL(url); }
  }
  // equipe de arbitragem do torneio (T.arbitros = ["nome", ...]); cada jogo escolhe a dupla na súmula (j.arbitros = {a1, a2})
  const arbitrosDoTorneio = () => [...new Set([...(T.arbitros || []), ...jogos.flatMap(j => j.arbitros ? [j.arbitros.a1, j.arbitros.a2] : [])].map(x => (x || "").trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt-BR"));
  function cardArbitragem() {
    const card = h("div", { class: "t-card t-arbcad" }, h("h3", { text: "Equipe de arbitragem" }));
    const lista = T.arbitros || [];
    if (!podeEditar()) { card.append(lista.length ? h("div", { class: "t-arbchips" }, lista.map(n => h("span", { class: "t-arbchip", text: n }))) : h("p", { class: "cap", text: "Árbitros ainda não cadastrados." })); return card; }
    card.append(h("p", { class: "cap", text: "Cadastre os árbitros do torneio. Na súmula de cada jogo você escolhe a dupla (1º e 2º árbitro), que sai na súmula em PDF/Excel com o espaço para assinatura." }));
    if (lista.length) card.append(h("div", { class: "t-arbchips" }, lista.map(n => h("span", { class: "t-arbchip" }, n,
      h("button", { type: "button", class: "t-arbx", "aria-label": "Tirar " + n, onclick: () => salvarTorneio({ arbitros: lista.filter(x => x !== n) }) }, "×")))));
    const f = h("form", { class: "t-atleta t-novo", onsubmit: e => {
      e.preventDefault(); const nm = f.querySelector("input").value.trim().replace(/\s+/g, " ");
      if (!nm) return; if (lista.some(x => x.toLowerCase() === nm.toLowerCase())) { toast(nm + " já está na lista."); return; }
      salvarTorneio({ arbitros: [...lista, nm.slice(0, 40)] }).then(() => { const n = document.getElementById("arb-novo"); if (n) n.focus(); });
    } }, h("input", { id: "arb-novo", placeholder: "Nome do árbitro", maxlength: 40, "aria-label": "Nome do novo árbitro" }), h("button", { type: "submit", class: "t-mini" }, "+"));
    card.append(f);
    return card;
  }
  // dupla de arbitragem do jogo, na súmula
  function blocoArbitragem(j, ed) {
    const A = j.arbitros || {}, nomes = arbitrosDoTorneio();
    if (!ed) return (A.a1 || A.a2 || j.mesario) ? h("p", { class: "cap t-arbro", text: "Arbitragem: " + [A.a1 && "1º árbitro " + A.a1, A.a2 && "2º árbitro " + A.a2, j.mesario && "mesário " + j.mesario].filter(Boolean).join(" · ") }) : null;
    const dl = h("datalist", { id: "t-arb-dl" }, nomes.map(n => h("option", { value: n })));
    const campo = (k, rot) => h("label", { class: "t-lbl" }, rot, h("input", { value: A[k] || "", maxlength: 40, list: "t-arb-dl", placeholder: nomes.length ? "Escolha ou digite" : "Nome do árbitro", autocomplete: "off",
      onchange: e => { const v = e.target.value.trim().replace(/\s+/g, " ").slice(0, 40); j.arbitros = { ...(j.arbitros || {}), [k]: v };
        if (v && !(T.arbitros || []).some(x => x.toLowerCase() === v.toLowerCase())) salvarTorneio({ arbitros: [...(T.arbitros || []), v] });
        salvarSumula(true); } }));
    const txt = (k, rot, ph, lista) => h("label", { class: "t-lbl" }, rot, h("input", { value: j[k] || "", maxlength: 40, placeholder: ph, list: lista || null, autocomplete: "off",
      onchange: e => { j[k] = e.target.value.trim().replace(/\s+/g, " ").slice(0, 40); salvarSumula(true); if (k === "quadra" && AV && AV.jogoComecou) AV.jogoComecou(T, j, false); } }));
    return h("div", { class: "t-arb" }, h("b", { text: "Mesa do jogo" }),
      h("div", { class: "t-arblin" }, txt("quadra", QUADRA, QUADRA + " 1", "t-quadra-dl"), txt("mesario", "Mesário / anotador", "Nome de quem marca")), dlQuadras(),
      h("div", { class: "t-arblin" }, campo("a1", "1º árbitro"), campo("a2", "2º árbitro")), dl,
      !(A.a1 && A.a2) && h("p", { class: "cap", text: "Os dois árbitros saem na súmula em PDF/Excel, com o espaço para assinatura." }));
  }
  function mudarAtleta(eid, aid, campos) {
    const eqs = T.equipes.map(x => x.id !== eid ? x : { ...x, ...(campos === null && x.capitao === aid ? { capitao: null } : {}), atletas: campos === null ? x.atletas.filter(a => a.id !== aid) : x.atletas.map(a => a.id === aid ? { ...a, ...campos } : a) });
    salvarTorneio({ equipes: eqs });
  }

  /* ---------- aba Chaves e jogos ---------- */
  function telaChaves() {
    const w = h("div", { class: "t-col" });
    if (T.etapas.length > 1) w.append(h("div", { class: "chips" }, T.etapas.map((et, i) => h("button", { type: "button", "aria-pressed": String(i === etapaSel), onclick: () => { etapaSel = i; sorteioRascunho = null; render(); } }, et.nome))));
    const et = T.etapas[etapaSel]; if (!et) return w;
    w.append(h("p", { class: "cap", text: [et.local, fmtData(et.data), et.hora].filter(Boolean).join(" · ") }));
    const js = jogosEtapa(etapaSel);
    if (montagem && montagem.ei === etapaSel && podeEditar()) { w.append(telaMontagem(et)); return w; }
    if (et.formato === "livre") {
      w.append(telaLivre(et, js));
      if (js.length && podeEditar()) w.append(cartaoAgenda(et, js));
      if (js.some(j => j.status === "encerrado" && !j.wo)) w.append(cartaoClassificacaoEtapa(etapaSel));
      return w;
    }
    const grp = C.gruposDe(et), temGrupos = grp.length > 0, temMata = js.some(j => j.fase === "mata" && j.serie == null), series = et.series || [], temSeries = series.length > 0;
    if (!temGrupos && !temMata && !temSeries) { w.append(telaSorteio(et)); return w; }
    const emSeries = et.formato === "series", soTodos = et.formato === "todos";
    // grupos
    if (temGrupos) {
      w.append(h("h3", { class: "t-h", text: soTodos ? "Todos contra todos" : "Fase de classificação" }));
      const grade = h("div", { class: "t-grupos" });
      grp.forEach((g, gi) => {
        const jg = js.filter(j => j.fase === "grupo" && j.grupo === gi);
        const cl = C.classificacao(esporte, g, jg, eqNome), q = soTodos ? 0 : et.classificam || 2, MEDS = ["🥇", "🥈", "🥉"], acabou = jg.length && jg.every(j => j.status === "encerrado");
        grade.append(h("div", { class: "t-card t-grupo" },
          h("div", { class: "t-gtit" }, soTodos ? "Classificação" : "Grupo " + C.letraGrupo(gi)),
          h("table", { class: "t-tab" },
            h("thead", null, h("tr", null, h("th", { text: "" }), h("th", { class: "l", text: "Equipe" }), PTS() && h("th", { text: "Pts" }), h("th", { text: "J" }), h("th", { text: "V" }), !BIR && h("th", { text: "E" }), h("th", { text: "D" }), h("th", { text: "Saldo" }))),
            h("tbody", null, cl.map((r, i) => h("tr", { class: i < q ? "passa" : "" },
              h("td", { text: soTodos && acabou && i < 3 ? MEDS[i] : (i + 1) + "º" }), h("td", { class: "l" }, eqTag(r.eid)), PTS() && h("td", { class: "t-pts", text: r.pg }), h("td", { text: r.j }), h("td", { text: r.v }), !BIR && h("td", { text: r.e }), h("td", { text: r.d }), h("td", { text: (r.saldo > 0 ? "+" : "") + r.saldo })))))));
      });
      w.append(grade);
      w.append(h("p", { class: "cap", text: soTodos ? "Classificação final pela tabela. " + TXT_CRIT() : (emSeries ? "Em destaque, quem vai para as séries: " + C.SERIES.slice(0, et.classificam || 3).map((s, k) => (k + 1) + "º → " + s).join(", ") + ". " : "Em destaque, quem passa de fase (" + (et.classificam || 2) + (grp.length > 1 ? " por grupo" : "") + "). ") + TXT_CRIT() }));
      grp.forEach((g, gi) => {
        const jg = js.filter(j => j.fase === "grupo" && j.grupo === gi).sort((a, b) => a.rodada - b.rodada || a.ordem - b.ordem);
        const editar = podeEditar();
        w.append(h("details", { class: "t-card t-jogos", open: grp.length <= 2 || !jg.length },
          h("summary", null, (soTodos ? "Jogos" : "Jogos do grupo " + C.letraGrupo(gi)) + " · " + jg.filter(j => j.status === "encerrado").length + "/" + jg.length),
          jg.map(j => editar && j.status === "agendado" ? h("div", { class: "t-jogo-ed" }, cartaoJogo(j), h("button", { type: "button", class: "ghost t-mini", "aria-label": "Apagar este jogo", title: "Apagar este jogo", onclick: () => perguntar("Apagar o jogo " + eqNome(j.a) + " x " + eqNome(j.b) + "?", () => deleteDoc(jogoRef(j.id)), "Apagar jogo") }, "×")) : cartaoJogo(j)),
          !jg.length ? h("p", { class: "cap", text: "Nenhum jogo ainda. Escolha os confrontos abaixo." }) : null,
          editar ? formNovoJogoGrupo(et, gi, g, jg) : null));
      });
      const faltam = js.filter(j => j.fase === "grupo" && j.status !== "encerrado").length;
      if (soTodos) { const pt = C.podioTodos(esporte, et, js, eqNome); if (pt) w.append(cartaoPodio("Pódio", pt)); }
      if (!temMata && !temSeries && !soTodos) w.append(previsaoFases(et, grp));
      if (!temMata && !temSeries && !soTodos && podeEditar()) {
        const oQue = emSeries ? "as séries" : "o mata-mata";
        w.append(h("div", { class: "t-card" },
          faltam ? h("p", { class: "cap", text: "Faltam " + faltam + (faltam === 1 ? " jogo" : " jogos") + " da classificação para gerar " + oQue + "." }) : h("p", { class: "cap", text: "Classificação encerrada. Gere " + oQue + " com os classificados." }),
          !emSeries && grp.length === 2 && [2, 4].includes(et.classificam || 2) && h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: !!et.cruzado, onchange: e => salvarTorneio({ etapas: T.etapas.map((x, i) => i === etapaSel ? { ...x, cruzado: e.target.checked } : x) }) }), " Cruzar os grupos (1º do A x 2º do B e 1º do B x 2º do A)"),
          h("div", { class: "t-linha" },
            h("button", { type: "button", disabled: !!faltam, onclick: () => emSeries ? gerarSeries(et, etapaSel) : gerarMataMata(et, etapaSel) }, emSeries ? "Gerar séries pela classificação" : "Gerar mata-mata pela classificação"),
            h("button", { type: "button", class: "ghost", onclick: () => emSeries ? abrirMontagemSeries(et, etapaSel) : abrirMontagemMata(et, etapaSel, false) }, emSeries ? "Montar séries à mão" : "Montar mata-mata à mão"),
            !js.some(j => j.status === "encerrado" && !j.wo) && h("button", { type: "button", class: "ghost", onclick: () => perguntar("Desfazer o sorteio desta etapa? Os jogos criados serão apagados.", () => desfazerSorteio(etapaSel), "Desfazer sorteio") }, "Desfazer sorteio"))));
      }
    }
    if (temMata) {
      w.append(h("h3", { class: "t-h", text: "Mata-mata" }));
      const mj = js.filter(j => j.fase === "mata" && j.serie == null);
      w.append(chaveMata(mj));
      w.append(cartaoPodio("Pódio", C.podioMata(esporte, mj)));
      if (podeEditar() && !mj.some(j => j.status === "encerrado" && !j.wo)) w.append(h("button", { type: "button", class: "ghost", onclick: () => perguntar("Desfazer o mata-mata desta etapa?", async () => {
        const b = writeBatch(db); mj.forEach(j => b.delete(jogoRef(j.id))); await b.commit(); toast("Mata-mata desfeito.");
        if (!temGrupos) await desfazerSorteio(etapaSel);
      }, "Desfazer") }, "Desfazer mata-mata"));
    }
    if (temSeries) {
      series.forEach((s, si) => {
        const sj = js.filter(j => j.serie === si);
        const card = h("section", { class: "t-serie s" + si },
          h("h3", { class: "t-h t-serie-tit" }, h("span", { class: "t-medalha m" + si, text: MED[si] }), C.SERIES[si],
            h("small", { text: s.equipes.length + " equipes · " + (s.tipo === "todos" ? "todos contra todos" : s.tipo === "final" ? "final" : s.equipes.length <= 4 ? "semifinal, final e 3º lugar" : s.equipes.length <= 8 ? "quartas, semifinal, final e 3º lugar" : "mata-mata com 3º lugar") })));
        if (s.tipo === "todos") {
          const cl = C.classificacao(esporte, s.equipes, sj, eqNome);
          card.append(h("div", { class: "t-card t-grupo" }, h("table", { class: "t-tab" },
            h("thead", null, h("tr", null, h("th", { text: "" }), h("th", { class: "l", text: "Equipe" }), PTS() && h("th", { text: "Pts" }), h("th", { text: "J" }), h("th", { text: "V" }), !BIR && h("th", { text: "E" }), h("th", { text: "D" }), h("th", { text: "Saldo" }))),
            h("tbody", null, cl.map((r, i) => h("tr", { class: i < 3 ? "passa" : "" },
              h("td", { text: (i + 1) + "º" }), h("td", { class: "l" }, eqTag(r.eid)), PTS() && h("td", { class: "t-pts", text: r.pg }), h("td", { text: r.j }), h("td", { text: r.v }), !BIR && h("td", { text: r.e }), h("td", { text: r.d }), h("td", { text: (r.saldo > 0 ? "+" : "") + r.saldo })))))));
          card.append(h("details", { class: "t-card t-jogos", open: true }, h("summary", null, "Jogos da " + C.SERIES[si] + " · " + sj.filter(j => j.status === "encerrado").length + "/" + sj.length),
            sj.sort((a, b) => a.rodada - b.rodada || a.ordem - b.ordem).map(j => cartaoJogo(j))));
        } else card.append(chaveMata(sj));
        card.append(cartaoPodio("Medalhas da " + C.SERIES[si], C.podioSerie(esporte, s, sj, eqNome)));
        w.append(card);
      });
      if (podeEditar() && !js.some(j => j.serie != null && j.status === "encerrado" && !j.wo)) w.append(h("button", { type: "button", class: "ghost", onclick: () => perguntar("Desfazer as séries desta etapa?", async () => {
        const b = writeBatch(db); js.filter(j => j.serie != null).forEach(j => b.delete(jogoRef(j.id)));
        b.update(ref(), { etapas: T.etapas.map((e, i) => i === etapaSel ? { ...e, series: [] } : e) }); await b.commit(); toast("Séries desfeitas.");
      }, "Desfazer") }, "Desfazer séries"));
    }
    if (js.length && podeEditar()) w.append(cartaoAgenda(et, js));
    if (js.some(j => j.status === "encerrado" && !j.wo)) w.append(cartaoClassificacaoEtapa(etapaSel));
    return w;
  }

  // data, horário (e local, se a etapa não tiver local único) de cada jogo
  function cartaoAgenda(et, js) {
    const lista = js.filter(j => !j.wo).sort((a, b) => (a.data || "9").localeCompare(b.data || "9") || (a.hora || "99").localeCompare(b.hora || "99") || (a.num || 0) - (b.num || 0) || a.rodada - b.rodada || a.ordem - b.ordem);
    const salvar = (j, k, v) => updateDoc(jogoRef(j.id), { [k]: v }).catch(e => { console.error(e); toast("Não deu para salvar."); });
    const um = et.localUnico !== false;
    return h("details", { class: "t-card t-jogos t-agenda" },
      h("summary", null, "Datas, horários e locais dos jogos"),
      h("p", { class: "cap", text: "Jogos ao mesmo tempo? Escolha a " + QUADRA.toLowerCase() + " de cada jogo (" + QUADRA + " 1, " + QUADRA + " 2…): aparece no cartão do jogo e na súmula, e a transmissão de cada " + QUADRA.toLowerCase() + " pode seguir os jogos dela sozinha (aba Ao vivo)." }),
      h("p", { class: "cap", text: um ? "Todos os jogos em " + (et.local || "local a definir") + ". Para cada jogo ter o seu local, desmarque \"Todos os jogos neste local\" em Torneio → Editar." : "Cada jogo tem data, horário e local próprios. Em branco, vale o da etapa (" + [et.local, fmtData(et.data), et.hora].filter(Boolean).join(" · ") + ")." }),
      lista.map(j => h("div", { class: "t-ag" },
        h("span", { class: "t-agtit", text: (j.faseNome || "") + ": " + (j.a ? eqNome(j.a) : j.rotA || "A definir") + " x " + (j.b ? eqNome(j.b) : j.rotB || "A definir") }),
        h("div", { class: "t-aglin" },
          h("input", { type: "date", value: j.data || "", "aria-label": "Data do jogo", onchange: e => salvar(j, "data", e.target.value) }),
          h("input", { type: "time", value: j.hora || "", "aria-label": "Horário do jogo", onchange: e => salvar(j, "hora", e.target.value) }),
          !um && h("input", { value: j.local || "", placeholder: et.local || "Local", maxlength: 40, "aria-label": "Local do jogo", onchange: e => salvar(j, "local", e.target.value.trim()) }),
          h("input", { class: "t-agq", value: j.quadra || "", placeholder: QUADRA, maxlength: 24, list: "t-quadra-dl", "aria-label": QUADRA + " do jogo", autocomplete: "off", onchange: e => salvar(j, "quadra", e.target.value.trim().replace(/\s+/g, " ")) })))),
      dlQuadras());
  }

  /* ---------- chave personalizada: jogos montados à mão (Jogo 1, Jogo 2, vencedor/perdedor de outro jogo) ---------- */
  const tituloLivre = j => "Jogo " + j.num + (j.rotulo ? " · " + j.rotulo : j.papel === "final" ? " · Final" : j.papel === "terceiro" ? " · Disputa de 3º lugar" : "");
  const faseLivre = (num, rotulo, papel) => rotulo || (papel === "final" ? "Final" : papel === "terceiro" ? C.TERCEIRO : "Jogo " + num);
  function rotOrig(cod, lj) { const o = C.origLivre(cod); if (!o) return null; const x = lj.find(y => y.id === o.id); return (o.t === "v" ? "Vencedor" : "Perdedor") + " do Jogo " + (x ? x.num : "?"); }
  function telaLivre(et, js) {
    const lj = js.filter(j => j.fase === "livre").sort((a, b) => (a.num || 0) - (b.num || 0)), ed = podeEditar(), w = h("div", { class: "t-col" });
    if (!lj.length) w.append(h("p", { class: "cap", text: ed ? "Crie os jogos em ordem. Em cada jogo escolha as equipes ou \"Vencedor/Perdedor do Jogo N\", e a data e o horário. Marque qual jogo é a final e qual é a disputa de 3º lugar." : "Os jogos desta etapa ainda não foram cadastrados." }));
    const ch = chaveLivre(lj); if (ch) w.append(ch);
    const lista = h("details", { class: "t-card t-jogos t-livre-lista", open: ed || !ch },
      h("summary", null, "Lista dos jogos" + (ed ? " (equipes, data e horário)" : "") + " · " + lj.filter(j => j.status === "encerrado").length + "/" + lj.length));
    if (lj.length) w.append(lista);
    lj.forEach(j => {
      const v = { ...j, rotA: rotOrig(j.orig && j.orig.a, lj), rotB: rotOrig(j.orig && j.orig.b, lj) };
      const card = h("div", { class: "t-livre" + (j.papel ? " " + j.papel : "") },
        h("div", { class: "t-livre-tit" }, h("b", { text: tituloLivre(j) }),
          ed && h("button", { type: "button", class: "ghost t-mini", "aria-expanded": String(livreEd === j.id), onclick: () => { livreEd = livreEd === j.id ? null : j.id; render(); } }, livreEd === j.id ? "Fechar" : "Editar")),
        cartaoJogo(v));
      if (ed && livreEd === j.id) card.append(editorLivre(et, j, lj));
      lista.append(card);
    });
    if (ed) w.append(h("div", { class: "t-linha" },
      h("button", { type: "button", onclick: () => novoJogoLivre(et, lj) }, "+ Jogo"),
      !lj.length && h("button", { type: "button", class: "ghost", onclick: () => salvarTorneio({ etapas: T.etapas.map((e, i) => i === etapaSel ? { ...e, formato: "mata" } : e) }) }, "Voltar para grupos / mata-mata")));
    const pod = C.podioLivre(esporte, lj);
    if (lj.some(j => j.papel)) w.append(cartaoPodio("Pódio", pod));
    return w;
  }
  // chave desenhada (colunas até a final, como no mata-mata) a partir de "vencedor/perdedor do jogo N"
  function chaveLivre(lj) {
    const { cols, terc, titulos } = C.rodadasLivre(lj);
    if (!cols.length || (cols.length < 2 && !terc)) return null;
    const v = j => ({ ...j, rotA: rotOrig(j.orig && j.orig.a, lj), rotB: rotOrig(j.orig && j.orig.b, lj) });
    const slot = j => h("div", { class: "t-slot" }, h("small", { class: "t-slotnum", text: "Jogo " + j.num }), cartaoJogo(v(j), true));
    const box = h("div", { class: "t-chave" });
    cols.forEach((c, i) => box.append(h("div", { class: "t-rod" }, h("div", { class: "t-rodtit", text: titulos[i] }), h("div", { class: "t-rodjogos" }, c.map(slot)))));
    const camp = C.podioLivre(esporte, lj)[0];
    if (camp) box.append(h("div", { class: "t-rod t-camp" }, h("div", { class: "t-rodtit", text: "Campeã" }), h("div", { class: "t-rodjogos" }, h("div", { class: "t-slot" },
      h("div", { class: "t-trofeu" }, "🏆", escudoDe(camp) && h("img", { class: "t-esc t-esc-g", src: escudoDe(camp), alt: "" }), h("b", { text: eqNome(camp) }))))));
    return h("div", { class: "t-col" }, h("h3", { class: "t-h", text: "Chave" }), h("div", { class: "t-chave-wrap" }, box),
      terc && h("div", { class: "t-terc" }, h("div", { class: "t-rodtit", text: "Jogo " + terc.num + " · " + (terc.rotulo || C.TERCEIRO) }), cartaoJogo(v(terc), true)));
  }
  async function novoJogoLivre(et, lj) {
    const ult = lj[lj.length - 1], num = (ult ? ult.num || lj.length : 0) + 1, id = C.uid("j");
    try {
      await setDoc(jogoRef(id), novoJogo({ etapa: etapaSel, fase: "livre", num, rodada: num, ordem: 0, faseNome: "Jogo " + num, a: null, b: null, orig: { a: null, b: null }, papel: "", rotulo: "",
        data: (ult && ult.data) || et.data || "", hora: (ult && ult.hora) || et.hora || "", local: "" }));
      livreEd = id; toast("Jogo " + num + " criado. Escolha as equipes.");
    } catch (e) { console.error(e); toast("Não deu para criar o jogo."); }
  }
  function editorLivre(et, j, lj) {
    const jogou = j.status !== "agendado";
    const valor = l => (j.orig && j.orig[l]) || (j[l] ? "e:" + j[l] : "");
    const sel = (l, rot) => h("label", { class: "t-lbl" }, rot, h("select", { class: "t-lv-" + l, disabled: jogou },
      h("option", { value: "" }, "A definir"),
      h("optgroup", { label: "Equipe" }, T.equipes.map(e => h("option", { value: "e:" + e.id, selected: valor(l) === "e:" + e.id }, e.nome))),
      h("optgroup", { label: "Resultado de outro jogo" }, lj.filter(x => x.id !== j.id).flatMap(x => [["v", "Vencedor"], ["p", "Perdedor"]].map(([t, n]) => h("option", { value: t + ":" + x.id, selected: valor(l) === t + ":" + x.id }, n + " do Jogo " + x.num))))));
    const um = et.localUnico !== false;
    const f = h("form", { class: "t-form t-livre-ed", onsubmit: async e => {
      e.preventDefault();
      const rotulo = f.querySelector(".t-lv-rot").value.trim().slice(0, 40), papel = f.querySelector(".t-lv-papel").value;
      const d = { rotulo, papel, faseNome: faseLivre(j.num, rotulo, papel), data: f.querySelector(".t-lv-data").value, hora: f.querySelector(".t-lv-hora").value };
      if (!um) d.local = f.querySelector(".t-lv-local").value.trim();
      if (!jogou) {
        const orig = { a: null, b: null };
        ["a", "b"].forEach(l => {
          const v = f.querySelector(".t-lv-" + l).value, o = C.origLivre(v);
          if (o) { orig[l] = v; const x = jogos.find(y => y.id === o.id), r = x ? res(x) : null, vc = r && r.fim && !r.empate ? r.venc : null; d[l] = vc ? (o.t === "v" ? vc : (vc === x.a ? x.b : x.a)) : null; }
          else d[l] = v.startsWith("e:") ? v.slice(2) : null;
        });
        if (d.a && d.a === d.b) { toast("Escolha equipes diferentes."); return; }
        if (orig.a && orig.a === orig.b) { toast("Os dois lados não podem ser a mesma vaga."); return; }
        d.orig = orig;
      }
      if (papel && lj.some(x => x.id !== j.id && x.papel === papel)) { toast(papel === "final" ? "Já existe um jogo marcado como final." : "Já existe um jogo marcado como disputa de 3º lugar."); return; }
      try { await updateDoc(jogoRef(j.id), d); livreEd = null; toast("Jogo " + j.num + " salvo."); } catch (err) { console.error(err); toast("Não deu para salvar o jogo."); }
    } },
      jogou && h("p", { class: "cap", text: "Este jogo já começou: dá para mudar data, horário e nome, mas não as equipes." }),
      h("div", { class: "t-livre-lados" }, sel("a", "Equipe A"), h("span", { class: "t-x", text: "x" }), sel("b", "Equipe B")),
      h("div", { class: "t-linha" },
        h("label", { class: "t-lbl" }, "Data", h("input", { class: "t-lv-data", type: "date", value: j.data || "" })),
        h("label", { class: "t-lbl" }, "Horário", h("input", { class: "t-lv-hora", type: "time", value: j.hora || "" })),
        !um && h("label", { class: "t-lbl" }, "Local", h("input", { class: "t-lv-local", value: j.local || "", placeholder: et.local || "Local", maxlength: 40 }))),
      um && h("p", { class: "cap", text: "Local: " + (et.local || "a definir") + " (o mesmo para todos os jogos; muda em Torneio → Editar)." }),
      h("div", { class: "t-linha" },
        h("label", { class: "t-lbl" }, "Este jogo é", h("select", { class: "t-lv-papel" },
          h("option", { value: "", selected: !j.papel }, "Um jogo da etapa"), h("option", { value: "final", selected: j.papel === "final" }, "A final (campeã e vice)"), h("option", { value: "terceiro", selected: j.papel === "terceiro" }, "A disputa de 3º lugar"))),
        h("label", { class: "t-lbl" }, "Nome (opcional)", h("input", { class: "t-lv-rot", value: j.rotulo || "", maxlength: 40, placeholder: "Ex.: Semifinal" }))),
      h("div", { class: "t-linha" }, h("button", { type: "submit" }, "Salvar jogo"),
        !jogou && h("button", { type: "button", class: "danger t-mini", onclick: () => {
          if (lj.some(x => x.orig && [x.orig.a, x.orig.b].some(c => (C.origLivre(c) || {}).id === j.id))) { toast("Outro jogo depende do resultado deste. Mude aquele jogo primeiro."); return; }
          perguntar("Apagar o Jogo " + j.num + "?", async () => { await deleteDoc(jogoRef(j.id)); livreEd = null; }, "Apagar jogo"); } }, "Apagar jogo")));
    return f;
  }

  function cartaoPodio(titulo, p) {
    if (!p || !p.length) return null;
    const rot = ["1º lugar", "2º lugar", "3º lugar"];
    return h("div", { class: "t-card t-podio" }, h("div", { class: "t-gtit", text: titulo }),
      h("ol", { class: "t-podio-l" }, [0, 1, 2].map(k => h("li", { class: "p" + k + (p[k] ? "" : " vazio") }, h("span", { class: "t-medalha m" + k, text: MED[k] }), h("span", { class: "cap", text: rot[k] }), h("b", null, p[k] ? eqTag(p[k]) : "A definir")))));
  }
  function podiosEtapa(ei) {
    const js = jogosEtapa(ei), et = T.etapas[ei] || {}, out = [];
    const mj = js.filter(j => j.fase === "mata" && j.serie == null);
    if (mj.length) out.push({ titulo: "Mata-mata", p: C.podioMata(esporte, mj) });
    const lj = js.filter(j => j.fase === "livre");
    if (lj.some(j => j.papel)) out.push({ titulo: "Pódio", p: C.podioLivre(esporte, lj) });
    (et.series || []).forEach((s, si) => out.push({ titulo: C.SERIES[si], serie: si, p: C.podioSerie(esporte, s, js.filter(j => j.serie === si), eqNome) }));
    const pt = C.podioTodos(esporte, et, js, eqNome); if (pt) out.push({ titulo: "Pódio (todos contra todos)", p: pt });
    return out;
  }

  function cartaoJogo(j, compacto) {
    const r = res(j), fim = j.status === "encerrado";
    const placar = BIR ? ((j.sets || []).some(s => s.a || s.b) ? r.sa + " x " + r.sb : "x") : ((j.periodos || []).some(p => p.a || p.b) ? r.pa + " x " + r.pb : "x");
    const det = BIR && j.sets && j.sets.length ? j.sets.filter(s => s.a || s.b).map(s => s.a + "-" + s.b).join(" · ") : "";
    const cls = n => (fim && r.venc === n ? "venc" : fim && r.venc && r.venc !== n ? "perd" : "");
    return h("button", { type: "button", class: "t-jogo" + (compacto ? " compacto" : "") + (j.status === "andamento" ? " vivo" : "") + (j.wo ? " bye" : "") + (j.previsto ? " previsto" : ""), disabled: j.previsto || !j.a || !j.b, onclick: () => abrirSumula(j.id) },
      h("span", { class: "t-eq " + cls(j.a) }, j.a ? eqTag(j.a) : (j.rotA || "A definir")),
      h("span", { class: "t-pl" }, h("b", { text: j.wo ? "bye" : placar }), det && h("small", { text: det }), j.status === "andamento" && h("small", { class: "vivo-txt", text: "ao vivo" }), r.empate && h("small", { text: "empate" })),
      h("span", { class: "t-eq dir " + cls(j.b) }, j.wo ? "—" : j.b ? eqTag(j.b) : (j.rotB || "A definir")),
      !j.previsto && T && quandoCurto(j) && h("small", { class: "t-quando", text: quandoCurto(j) }),
      j.previsto && j.quandoPrev && h("small", { class: "t-quando", text: j.quandoPrev }));
  }

  function chaveMata(todos) {
    const mj = todos.filter(j => !j.perd), terc = todos.find(j => j.perd);
    const rodadas = [...new Set(mj.map(j => j.rodada))].sort((a, b) => a - b);
    const box = h("div", { class: "t-chave" });
    rodadas.forEach(r => {
      const js = mj.filter(j => j.rodada === r).sort((a, b) => a.ordem - b.ordem);
      box.append(h("div", { class: "t-rod" }, h("div", { class: "t-rodtit", text: js[0].faseNome }), h("div", { class: "t-rodjogos" }, js.map(j => h("div", { class: "t-slot" }, cartaoJogo(j, true))))));
    });
    const campea = C.podioMata(esporte, todos)[0];
    if (campea) box.append(h("div", { class: "t-rod t-camp" }, h("div", { class: "t-rodtit", text: "Campeã" }), h("div", { class: "t-rodjogos" }, h("div", { class: "t-slot" }, h("div", { class: "t-trofeu" }, "🏆", escudoDe(campea) && h("img", { class: "t-esc t-esc-g", src: escudoDe(campea), alt: "" }), h("b", { text: eqNome(campea) }))))));
    return h("div", { class: "t-col" }, h("div", { class: "t-chave-wrap" }, box),
      terc && h("div", { class: "t-terc" }, h("div", { class: "t-rodtit", text: terc.faseNome }), cartaoJogo(terc, true)));
  }

  /* ---------- sorteio ---------- */
  function telaSorteio(et) {
    const n = T.equipes.length, w = h("div", { class: "t-col" });
    if (!podeEditar()) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "O sorteio desta etapa ainda não foi feito." }))); return w; }
    if (n < 2) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Cadastre pelo menos 2 equipes." }))); return w; }
    const sug = C.sugerirGrupos(n);
    const padrao = (ng, f) => f === "series" ? Math.min(3, ...C.tamanhosGrupos(n, ng)) : C.sugerirClassificados(n, ng);
    const sugG = SERIES_OK && sug < 2 && n >= 6 ? 2 : sug, fmt0 = SERIES_OK && sugG >= 2 ? "series" : "mata";
    const rs = sorteioRascunho || (sorteioRascunho = { nGrupos: sugG, formato: fmt0, disputaSeries: "auto", classificam: padrao(sugG, fmt0), modo: "auto", grupos: null });
    const series = rs.formato === "series" && rs.nGrupos >= 2;
    const maxG = Math.max(1, Math.floor(n / 2));
    w.append(h("div", { class: "t-card t-form" },
      h("h3", { text: "Montar o chaveamento" }),
      h("p", { class: "cap", text: textoSugestao(n) }),
      h("div", { class: "t-linha" },
        h("label", { class: "t-lbl" }, "Grupos", h("select", { onchange: e => { rs.nGrupos = +e.target.value; if (rs.nGrupos < 2) rs.formato = "mata"; else if (SERIES_OK && rs.formato !== "mata") rs.formato = "series"; rs.classificam = padrao(rs.nGrupos, rs.formato); rs.grupos = null; render(); } },
          h("option", { value: 0, selected: rs.nGrupos === 0 }, "Sem grupos (mata-mata direto)"),
          Array.from({ length: maxG }, (_, i) => h("option", { value: i + 1, selected: rs.nGrupos === i + 1 }, (i + 1) + (i ? " grupos (" + [...new Set(C.tamanhosGrupos(n, i + 1))].join(" e ") + " equipes)" : " grupo (todos contra todos)"))))),
        rs.nGrupos > 0 && h("label", { class: "t-lbl" }, series ? "Vão para as séries (por grupo)" : "Passam por grupo", h("select", { onchange: e => { rs.classificam = +e.target.value; render(); } },
          (series ? [1, 2, 3] : [1, 2, 3, 4]).filter(q => q <= Math.min(...C.tamanhosGrupos(n, rs.nGrupos))).map(q => h("option", { value: q, selected: rs.classificam === q }, q))))),
      SERIES_OK && rs.nGrupos >= 2 && h("div", { class: "t-lbl" }, "Depois dos grupos",
        h("div", { class: "chips" },
          h("button", { type: "button", "aria-pressed": String(series), onclick: () => { rs.formato = "series"; rs.classificam = padrao(rs.nGrupos, "series"); render(); } }, "Séries Ouro, Prata e Bronze"),
          h("button", { type: "button", "aria-pressed": String(!series), onclick: () => { rs.formato = "mata"; rs.classificam = padrao(rs.nGrupos, "mata"); render(); } }, "Mata-mata"))),
      series && h("p", { class: "cap", text: "Os 1ºs colocados de cada grupo formam a Série Ouro, os 2ºs a Série Prata e os 3ºs a Série Bronze. Cada série decide 1º, 2º e 3º lugar (medalhas de ouro, prata e bronze)." }),
      series && h("label", { class: "t-lbl" }, "Disputa dentro de cada série", h("select", { onchange: e => { rs.disputaSeries = e.target.value; render(); } },
        h("option", { value: "auto", selected: rs.disputaSeries !== "todos" }, "Automática: 2 equipes = final · 3 = todos contra todos · 4 ou mais = mata-mata (semifinal, final e 3º lugar)"),
        h("option", { value: "todos", selected: rs.disputaSeries === "todos" }, "Sempre todos contra todos (pontos corridos)"))),
      rs.nGrupos > 0 && h("div", { class: "t-lbl" }, "Quem fica em cada grupo", h("div", { class: "chips" },
        h("button", { type: "button", "aria-pressed": String(rs.modo === "auto"), onclick: () => { rs.modo = "auto"; rs.grupos = null; render(); } }, "Sorteio automático"),
        h("button", { type: "button", "aria-pressed": String(rs.modo === "manual"), onclick: () => { rs.modo = "manual"; rs.grupos = null; render(); } }, "Manual: eu escolho os grupos"))),
      rs.nGrupos > 0 && h("div", { class: "t-lbl" }, "Jogos dentro dos grupos", h("div", { class: "chips" },
        h("button", { type: "button", "aria-pressed": String(rs.confrontos !== "manual"), onclick: () => { rs.confrontos = "auto"; render(); } }, "Todos contra todos (automático)"),
        h("button", { type: "button", "aria-pressed": String(rs.confrontos === "manual"), onclick: () => { rs.confrontos = "manual"; render(); } }, "Eu escolho quem joga contra quem")))));
    if (rs.nGrupos === 0) {
      w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Mata-mata direto: no automático, a ordem de cadastro das equipes vira a ordem das cabeças de chave (1ª x última...) e quem sobra ganha bye. À mão, você escolhe cada confronto." }),
        h("div", { class: "t-linha" }, h("button", { type: "button", onclick: () => gerarMataDireto(etapaSel) }, "Gerar chave automática"), h("button", { type: "button", class: "ghost", onclick: () => abrirMontagemMata(et, etapaSel, true) }, "Montar chave à mão"),
          SERIES_OK && h("button", { type: "button", class: "ghost", onclick: () => abrirMontagemSeries(et, etapaSel) }, "Montar séries Ouro, Prata e Bronze à mão")),
        h("p", { class: "cap", text: "Ou monte jogo por jogo, como numa tabela de fase final: Jogo 1, Jogo 2, \"Vencedor do Jogo 1 x Perdedor do Jogo 2\"... com data e horário de cada jogo." }),
        h("button", { type: "button", class: "ghost", onclick: () => salvarTorneio({ etapas: T.etapas.map((e, i) => i === etapaSel ? { ...e, formato: "livre", grupos: [], series: [] } : e) }) }, "Montar jogos à mão (Jogo 1, Jogo 2, vencedor/perdedor)"),
        h("p", { class: "cap", text: "Ou pontos corridos: todas as equipes jogam entre si uma vez e a tabela dá a classificação final (sem mata-mata)." }),
        h("button", { type: "button", class: "ghost", onclick: () => gerarSoTodos(etapaSel) }, "Todos contra todos (sem mata-mata)")));
      return w;
    }
    if (rs.modo === "manual") {
      const atual = rs.manual || (rs.manual = {});
      const tam = C.tamanhosGrupos(n, rs.nGrupos);
      const cont = Array(rs.nGrupos).fill(0); Object.values(atual).forEach(g => { if (g != null && g !== "") cont[+g]++; });
      w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "Escolha o grupo de cada equipe conforme o sorteio feito fora do app." }),
        h("div", { class: "t-manual" }, T.equipes.map(eq => h("label", { class: "t-man" }, h("span", { text: eq.nome }),
          h("select", { onchange: e => { atual[eq.id] = e.target.value === "" ? null : +e.target.value; render(); } },
            h("option", { value: "" }, "—"), tam.map((_, gi) => h("option", { value: gi, selected: atual[eq.id] === gi }, "Grupo " + C.letraGrupo(gi) + " (" + cont[gi] + "/" + tam[gi] + ")")))))),
        h("p", { class: "cap", text: "Grupos: " + tam.map((t, gi) => C.letraGrupo(gi) + " " + cont[gi] + "/" + t).join(" · ") })));
      const ok = T.equipes.every(e => atual[e.id] != null) && cont.every(c => c >= 2);
      if (ok) rs.grupos = tam.map((_, gi) => T.equipes.filter(e => atual[e.id] === gi).map(e => e.id)); else rs.grupos = null;
      if (!ok) w.append(h("p", { class: "cap", text: "Coloque todas as equipes em um grupo (mínimo 2 por grupo)." }));
    } else if (!rs.grupos) {
      w.append(h("button", { type: "button", class: "t-sortear", onclick: () => { rs.grupos = C.distribuir(C.embaralhar(T.equipes.map(e => e.id)), rs.nGrupos); render(); } }, "🎲 Sortear grupos"));
    }
    if (rs.grupos) {
      w.append(h("h3", { class: "t-h", text: rs.modo === "auto" ? "Resultado do sorteio" : "Grupos montados" }));
      w.append(h("div", { class: "t-grupos" }, rs.grupos.map((g, gi) => h("div", { class: "t-card t-grupo sorteado" }, h("div", { class: "t-gtit" }, "Grupo " + C.letraGrupo(gi)), h("ol", { class: "t-gl" }, g.map(id => h("li", { text: eqNome(id) })))))));
      w.append(h("div", { class: "t-linha" },
        h("button", { type: "button", onclick: () => confirmarSorteio(etapaSel, rs) }, rs.confrontos === "manual" ? "Confirmar grupos (escolho os jogos depois)" : "Confirmar e criar os jogos"),
        rs.modo === "auto" && h("button", { type: "button", class: "ghost", onclick: () => { rs.grupos = C.distribuir(C.embaralhar(T.equipes.map(e => e.id)), rs.nGrupos); render(); } }, "Sortear de novo")));
    }
    return w;
  }

  async function gerarSoTodos(ei) {
    const ids = T.equipes.map(e => e.id); if (ids.length < 2) { toast("Cadastre pelo menos 2 equipes."); return; }
    const b = writeBatch(db);
    C.todosContraTodos(ids).forEach((par, r) => par.forEach(([a, bb], o) => b.set(jogoRef(C.uid("j")), novoJogo({ etapa: ei, fase: "grupo", grupo: 0, rodada: r + 1, ordem: o, a, b: bb, faseNome: "Todos contra todos" }))));
    b.update(ref(), { etapas: T.etapas.map((e, i) => i === ei ? { ...e, formato: "todos", grupos: C.gruposParaSalvar([ids]), classificam: 0, series: [] } : e) });
    try { await b.commit(); toast("Jogos de todos contra todos criados."); } catch (e) { console.error(e); toast("Não deu para criar os jogos."); }
  }
  async function confirmarSorteio(ei, rs) {
    const b = writeBatch(db);
    if (rs.confrontos !== "manual") rs.grupos.forEach((g, gi) => C.todosContraTodos(g).forEach((par, r) => par.forEach(([a, bb], o) => {
      const id = C.uid("j"); b.set(jogoRef(id), novoJogo({ etapa: ei, fase: "grupo", grupo: gi, rodada: r + 1, ordem: o, a, b: bb, faseNome: "Grupo " + C.letraGrupo(gi) }));
    })));
    const etapas = T.etapas.map((e, i) => i === ei ? { ...e, grupos: C.gruposParaSalvar(rs.grupos), classificam: rs.classificam, sorteio: rs.modo, formato: rs.formato === "series" && rs.grupos.length >= 2 ? "series" : "mata", disputaSeries: rs.disputaSeries || "auto", series: [] } : e);
    b.update(ref(), { etapas });
    try { await b.commit(); sorteioRascunho = null; toast(rs.confrontos === "manual" ? "Grupos criados. Agora escolha os jogos de cada grupo." : "Grupos e jogos criados."); } catch (e) { console.error(e); toast("Não deu para salvar o sorteio."); }
  }

  /* ---------- montagem manual: jogos de grupo, mata-mata e séries ---------- */
  function formNovoJogoGrupo(et, gi, g, jg) {
    let a = "", b = "";
    const sel = (v, set, rot) => h("select", { "aria-label": rot, onchange: e => set(e.target.value) }, h("option", { value: "" }, rot), g.map(id => h("option", { value: id }, eqNome(id))));
    return h("div", { class: "t-novo-jogo" }, h("span", { class: "cap", text: "Novo jogo no grupo " + C.letraGrupo(gi) + ":" }),
      h("div", { class: "t-linha" }, sel(a, v => a = v, "Equipe A"), h("span", { text: "x" }), sel(b, v => b = v, "Equipe B"),
        h("button", { type: "button", class: "t-mini", onclick: async () => {
          if (!a || !b || a === b) { toast("Escolha duas equipes diferentes."); return; }
          const rod = Math.max(0, ...jg.map(j => j.rodada || 0)) + 1;
          await setDoc(jogoRef(C.uid("j")), novoJogo({ etapa: etapaSel, fase: "grupo", grupo: gi, rodada: rod, ordem: 0, a, b, faseNome: "Grupo " + C.letraGrupo(gi) }));
          toast("Jogo criado: " + eqNome(a) + " x " + eqNome(b) + ".");
        } }, "+ Jogo")));
  }

  // fases seguintes já visíveis antes de existirem (vagas "1º do grupo A"...)
  function previsaoFases(et, grp) {
    const emSeries = et.formato === "series", w = h("div", { class: "t-col t-prev" }, h("h3", { class: "t-h", text: "Próximas fases (previstas)" }),
      h("p", { class: "cap", text: "Estrutura que será disputada depois dos grupos. Os nomes entram quando a fase for gerada (pela classificação ou à mão)." }));
    let n = 0; const id = () => "prev-" + (n++);
    const chavePrev = (qual, pre, pares) => {
      const est = pares ? C.estruturaDePares(pares, id) : C.estruturaChave(qual, id), js = [];
      est.rodadas.forEach((rod, ri) => rod.forEach(m => js.push({ id: m.id, previsto: true, rodada: m.rodada, ordem: m.ordem, faseNome: pre + C.nomeFase(rod.length), status: "agendado",
        rotA: ri === 0 ? (m.x || m.y || {}).rot : "Vencedor", rotB: ri === 0 ? (m.x && m.y ? m.y.rot : "passa direto") : "Vencedor" })));
      if (est.terceiro) js.push({ id: est.terceiro.id, previsto: true, perd: est.terceiro.perd, rodada: est.terceiro.rodada, ordem: 1, faseNome: pre ? pre + "3º lugar" : C.TERCEIRO, status: "agendado", rotA: "Perdedor semifinal", rotB: "Perdedor semifinal" });
      // mostra o dia/horário combinado (et.agendaMata) em cada jogo previsto
      const ag = et.agendaMata || [], porFase = {}; js.forEach(j => (porFase[j.faseNome] = porFase[j.faseNome] || []).push(j));
      js.forEach(j => { const i = porFase[j.faseNome].sort((a, b) => a.ordem - b.ordem).indexOf(j), a = ag.find(x => x.fase === j.faseNome && (x.i || 0) === i);
        if (a) j.quandoPrev = [fmtDia(a.data), a.hora].filter(Boolean).join(" · "); });
      return chaveMata(js);
    };
    if (emSeries) {
      const q = Math.min(3, et.classificam || 3);
      for (let p = 0; p < q; p++) {
        const qual = grp.map((_, gi) => ({ rot: (p + 1) + "º do grupo " + C.letraGrupo(gi), grupo: null }));
        const tipo = et.disputaSeries === "todos" && qual.length >= 3 ? "todos" : C.tipoSerie(qual.length);
        const card = h("section", { class: "t-serie s" + p }, h("h3", { class: "t-h t-serie-tit" }, h("span", { class: "t-medalha m" + p, text: MED[p] }), C.SERIES[p], h("small", { text: qual.length + " vagas · " + (tipo === "todos" ? "todos contra todos" : tipo === "final" ? "final" : "mata-mata com 3º lugar") })));
        if (tipo === "todos") card.append(h("div", { class: "t-card" }, h("ol", { class: "t-gl" }, qual.map(x => h("li", { text: x.rot })))));
        else card.append(chavePrev(qual, C.SERIES[p] + " · "));
        w.append(card);
      }
    } else {
      const q = et.classificam || 2, qual = [];
      for (let p = 1; p <= q; p++) grp.forEach((_, gi) => qual.push({ rot: p + "º do grupo " + C.letraGrupo(gi), grupo: gi, pos: p }));
      const rot = (gi, p) => ({ rot: p + "º do grupo " + C.letraGrupo(gi), grupo: gi, pos: p });
      const pc = paresCruzados(et, grp.map((_, gi) => Array.from({ length: q }, (_, p) => rot(gi, p + 1))));
      if (pc) w.append(chavePrev(null, "", pc));
      else if (qual.length >= 2) w.append(chavePrev(qual, ""));
    }
    return w;
  }

  const NJOGOS = [[1, "Final (2 equipes)"], [2, "Semifinal (até 4)"], [4, "Quartas de final (até 8)"], [8, "Oitavas de final (até 16)"], [16, "16 avos (até 32)"]];
  const paresDe = qual => C.primeiraRodada(qual).map(([x, y]) => [x ? x.eid : null, y ? y.eid : null]);
  function novaChave(eids) { const pares = eids.length >= 2 ? paresDe(eids.map(eid => ({ eid, grupo: null }))) : [[null, null]]; return { nJogos: pares.length, pares }; }
  function ajustarChave(ch, n) { while (ch.pares.length < n) ch.pares.push([null, null]); ch.pares = ch.pares.slice(0, n); ch.nJogos = n; }
  function errosChave(ch) {
    const usados = ch.pares.flat().filter(Boolean);
    if (usados.length < 2) return "Escolha pelo menos 2 equipes.";
    if (new Set(usados).size !== usados.length) return "Uma equipe aparece em mais de um jogo.";
    if (ch.pares.some(([a, b]) => !a && !b)) return "Todo jogo da 1ª rodada precisa ter pelo menos uma equipe (sem adversário = passa direto).";
    return "";
  }
  // todas as equipes ficam disponíveis em qualquer vaga; escolher uma equipe já usada a tira do lugar antigo
  // onde(id) -> texto de onde ela está agora (ex.: "Jogo 2", "Série Prata"); liberar(id) tira a equipe de todas as vagas
  function editorChave(ch, candidatos, onde, liberar) {
    const ondeAqui = id => { const i = ch.pares.findIndex(p => p.includes(id)); return i >= 0 ? "Jogo " + (i + 1) : ""; };
    const local = id => ondeAqui(id) || (onde ? onde(id) : "");
    const tirar = id => { ch.pares = ch.pares.map(p => p.map(x => x === id ? null : x)); if (liberar) liberar(id); };
    const sel = (pi, lado) => h("select", { "aria-label": "Jogo " + (pi + 1) + (lado ? " equipe B" : " equipe A"), onchange: e => { const id = e.target.value || null; if (id) tirar(id); ch.pares[pi][lado] = id; render(); } },
      h("option", { value: "" }, lado ? "— (passa direto)" : "—"), candidatos.map(id => { const l = ch.pares[pi][lado] === id ? "" : local(id); return h("option", { value: id, selected: ch.pares[pi][lado] === id }, eqNome(id) + (l ? " (" + l + ")" : "")); }));
    const err = errosChave(ch);
    return h("div", { class: "t-col" },
      h("label", { class: "t-lbl" }, "1ª rodada", h("select", { onchange: e => { ajustarChave(ch, +e.target.value); render(); } }, NJOGOS.map(([n, t]) => h("option", { value: n, selected: ch.nJogos === n }, t)))),
      ch.pares.map((p, pi) => h("div", { class: "t-par" }, h("span", { class: "cap", text: "Jogo " + (pi + 1) }), sel(pi, 0), h("span", { text: "x" }), sel(pi, 1))),
      h("p", { class: "cap" + (err ? " t-erro" : ""), text: err || "Todas as equipes aparecem em todas as vagas. Se escolher uma que já está em outro lugar (mostrado entre parênteses), ela sai de lá e vem para cá. As fases seguintes, a final e a disputa de 3º lugar são criadas sozinhas." }));
  }

  function classifAtual(et, ei, q) {
    const js = jogosEtapa(ei);
    return C.gruposDe(et).map((g, gi) => C.classificacao(esporte, g, js.filter(j => j.fase === "grupo" && j.grupo === gi), eqNome).slice(0, q));
  }
  function abrirMontagemMata(et, ei, direto) {
    const qual = direto ? T.equipes.map((e, i) => ({ eid: e.id, grupo: null, pos: i + 1 })) : C.ordenarQualificados(classifAtual(et, ei, et.classificam || 2));
    const pares = paresDe(qual);
    montagem = { ei, tipo: "mata", direto, chave: { nJogos: pares.length, pares } }; render();
  }
  function abrirMontagemSeries(et, ei) {
    const q = Math.min(3, et.classificam || 3), temG = C.gruposDe(et).length > 0;
    const base = temG ? C.montarSeries(classifAtual(et, ei, q), q, et.disputaSeries === "todos") : [];
    const nS = temG ? Math.max(1, base.length) : 3;
    montagem = { ei, tipo: "series", series: Array.from({ length: nS }, (_, si) => { const s = base[si] || { equipes: [], tipo: "mata" };
      return { tipo: s.tipo === "todos" ? "todos" : "mata", equipes: [...s.equipes], chave: novaChave(s.equipes) }; }) };
    render();
  }
  function telaMontagem(et) {
    const m = montagem, todos = T.equipes.map(e => e.id), w = h("div", { class: "t-col" });
    const cancelar = h("button", { type: "button", class: "ghost", onclick: () => { montagem = null; render(); } }, "Cancelar");
    if (m.tipo === "mata") {
      w.append(h("div", { class: "t-card t-form" }, h("h3", { text: "Montar o mata-mata à mão" }),
        h("p", { class: "cap", text: "Escolha quantos jogos tem a 1ª rodada e quem joga contra quem. Veio preenchido com a sugestão pela classificação; troque o que quiser." }),
        editorChave(m.chave, todos),
        h("div", { class: "t-linha" }, h("button", { type: "button", disabled: !!errosChave(m.chave), onclick: salvarMontagemMata }, "Criar mata-mata"), cancelar)));
      return w;
    }
    w.append(h("div", { class: "t-card t-form" }, h("h3", { text: "Montar as séries à mão" }),
      h("p", { class: "cap", text: "Escolha as equipes de cada série e como ela é disputada. Veio preenchido com a sugestão pela classificação dos grupos (1ºs na Ouro, 2ºs na Prata, 3ºs na Bronze)." }),
      h("label", { class: "t-lbl" }, "Quantas séries", h("select", { onchange: e => { const n = +e.target.value; while (m.series.length < n) m.series.push({ tipo: "mata", equipes: [], chave: novaChave([]) }); m.series = m.series.slice(0, n); render(); } },
        [1, 2, 3].map(n => h("option", { value: n, selected: m.series.length === n }, n + (n === 1 ? " série (Ouro)" : n === 2 ? " séries (Ouro e Prata)" : " séries (Ouro, Prata e Bronze)")))))));
    const membros = s => s.tipo === "todos" ? s.equipes : s.chave.pares.flat();
    const ondeSerie = (si, id) => { const k = m.series.findIndex((s, k2) => k2 !== si && membros(s).includes(id)); return k >= 0 ? C.SERIES[k] : ""; };
    const liberarOutras = (si, id) => m.series.forEach((s, k) => { if (k === si) return; s.equipes = s.equipes.filter(x => x !== id); s.chave.pares = s.chave.pares.map(p => p.map(x => x === id ? null : x)); });
    m.series.forEach((s, si) => {
      const card = h("section", { class: "t-serie s" + si }, h("h3", { class: "t-h t-serie-tit" }, h("span", { class: "t-medalha m" + si, text: MED[si] }), C.SERIES[si]));
      const corpo = h("div", { class: "t-card t-form" },
        h("div", { class: "chips" }, [["mata", "Mata-mata (com 3º lugar)"], ["todos", "Todos contra todos"]].map(([k, t]) => h("button", { type: "button", "aria-pressed": String(s.tipo === k), onclick: () => {
          if (k === s.tipo) return; if (k === "todos") s.equipes = s.chave.pares.flat().filter(Boolean); else s.chave = novaChave(s.equipes); s.tipo = k; render(); } }, t))));
      if (s.tipo === "todos") corpo.append(h("div", { class: "t-escolha" }, todos.map(id => { const l = s.equipes.includes(id) ? "" : ondeSerie(si, id);
        return h("button", { type: "button", "aria-pressed": String(s.equipes.includes(id)), title: l ? "Está na " + l + "; tocar move para cá" : null,
          onclick: () => { if (s.equipes.includes(id)) s.equipes = s.equipes.filter(x => x !== id); else { liberarOutras(si, id); s.equipes = [...s.equipes, id]; } render(); } }, eqNome(id) + (l ? " (" + l.replace("Série ", "") + ")" : "")); })),
        h("p", { class: "cap", text: s.equipes.length + " equipes" + (s.equipes.length < 2 ? " · escolha pelo menos 2" : "") + ". Todas as equipes aparecem; tocar numa que está em outra série a move para cá." }));
      else corpo.append(editorChave(s.chave, todos, id => ondeSerie(si, id), id => liberarOutras(si, id)));
      card.append(corpo); w.append(card);
    });
    const ok = m.series.every(s => s.tipo === "todos" ? s.equipes.length >= 2 : !errosChave(s.chave));
    w.append(h("div", { class: "t-linha" }, h("button", { type: "button", disabled: !ok, onclick: salvarMontagemSeries }, "Criar séries"), cancelar));
    return w;
  }
  async function salvarMontagemMata() {
    const m = montagem, b = writeBatch(db);
    jogosChave(m.ei, null, { pares: m.chave.pares }).forEach(j => { const { id, ...d } = j; b.set(jogoRef(id), d); });
    if (m.direto) b.update(ref(), { etapas: T.etapas.map((e, i) => i === m.ei ? { ...e, sorteio: "manual" } : e) });
    try { await b.commit(); montagem = null; toast("Mata-mata criado."); render(); } catch (e) { console.error(e); toast("Não deu para criar o mata-mata."); }
  }
  async function salvarMontagemSeries() {
    const m = montagem, b = writeBatch(db), series = [];
    m.series.forEach((s, si) => {
      if (s.tipo === "todos") {
        series.push({ equipes: s.equipes, tipo: "todos" });
        C.todosContraTodos(s.equipes).forEach((par, r) => par.forEach(([a, bb], o) => b.set(jogoRef(C.uid("j")), novoJogo({ etapa: m.ei, fase: "serie", serie: si, rodada: r + 1, ordem: o, a, b: bb, faseNome: C.SERIES[si] }))));
      } else {
        series.push({ equipes: s.chave.pares.flat().filter(Boolean), tipo: s.chave.nJogos === 1 ? "final" : "mata" });
        jogosChave(m.ei, null, { pares: s.chave.pares, serie: si, prefixo: C.SERIES[si] + " · " }).forEach(j => { const { id, ...d } = j; b.set(jogoRef(id), d); });
      }
    });
    b.update(ref(), { etapas: T.etapas.map((e, i) => i === m.ei ? { ...e, series, formato: "series" } : e) });
    try { await b.commit(); montagem = null; toast("Séries criadas."); render(); } catch (e) { console.error(e); toast("Não deu para criar as séries."); }
  }

  async function desfazerSorteio(ei) {
    const b = writeBatch(db); jogosEtapa(ei).forEach(j => b.delete(jogoRef(j.id)));
    b.update(ref(), { etapas: T.etapas.map((e, i) => i === ei ? { ...e, grupos: [], classificam: null, series: [] } : e) });
    await b.commit(); sorteioRascunho = null; toast("Sorteio desfeito.");
  }

  function novoJogo(o) {
    return { status: "agendado", stats: {}, ...(BIR ? { sets: [{ a: 0, b: 0 }] } : { periodos: [1, 2, 3, 4].map(n => ({ n: n + "Q", a: 0, b: 0 })) }), criado: Date.now(), ...o };
  }

  function gerarMataMata(et, ei) {
    const js = jogosEtapa(ei);
    const porGrupo = C.gruposDe(et).map((g, gi) => C.classificacao(esporte, g, js.filter(j => j.fase === "grupo" && j.grupo === gi), eqNome).slice(0, et.classificam || 2));
    const pc = paresCruzados(et, porGrupo.map(g => g.map(r => r.eid)));
    return pc ? criarMata(ei, null, { pares: pc }) : criarMata(ei, C.ordenarQualificados(porGrupo));
  }
  // 2 grupos com cruzamento (et.cruzado): 1º A x 2º B e 1º B x 2º A (com 4 por grupo: 1A x 4B, 2B x 3A | 1B x 4A, 2A x 3B)
  function paresCruzados(et, porGrupo) {
    if (!et.cruzado || porGrupo.length !== 2) return null;
    const [A, B] = porGrupo, k = Math.min(A.length, B.length);
    if (k === 2) return [[A[0], B[1]], [B[0], A[1]]];
    if (k === 4) return [[A[0], B[3]], [B[1], A[2]], [B[0], A[3]], [A[1], B[2]]];
    return null;
  }
  // datas e horários combinados para as fases finais: et.agendaMata = [{fase:"Semifinal", i:0, data, hora}, ...] (i = ordem dentro da fase)
  function aplicarAgendaMata(ei, lista) {
    const ag = (T.etapas[ei] || {}).agendaMata || []; if (!ag.length) return lista;
    const porFase = {}; [...lista].sort((a, b) => a.ordem - b.ordem).forEach(j => (porFase[j.faseNome] = porFase[j.faseNome] || []).push(j));
    lista.forEach(j => { const i = porFase[j.faseNome].indexOf(j), a = ag.find(x => x.fase === j.faseNome && (x.i || 0) === i); if (a) { if (a.data) j.data = a.data; if (a.hora) j.hora = a.hora; } });
    return lista;
  }
  function gerarMataDireto(ei) {
    return criarMata(ei, T.equipes.map((e, i) => ({ eid: e.id, grupo: null, pos: i + 1 })));
  }
  // jogos de uma chave (com bye e disputa de 3º lugar). extra: { serie, prefixo }
  function jogosChave(ei, qual, extra = {}) {
    const novoId = () => C.uid("j");
    const est = extra.pares ? C.estruturaDePares(extra.pares.map(([a, b]) => [a ? { eid: a } : null, b ? { eid: b } : null]), novoId) : C.estruturaChave(qual, novoId);
    const pre = extra.prefixo || "", base = extra.serie != null ? { serie: extra.serie } : {};
    const lista = [];
    est.rodadas.forEach((rod, ri) => rod.forEach(m => {
      const fase = pre + C.nomeFase(rod.length);
      if (ri === 0) {
        const a = m.x ? m.x.eid : null, bb = m.y ? m.y.eid : null;
        const j = novoJogo({ id: m.id, etapa: ei, fase: "mata", ...base, rodada: 1, ordem: m.ordem, a: a || bb, b: a && bb ? bb : null, faseNome: fase });
        if (!a || !bb) { j.wo = a || bb; j.status = "encerrado"; }
        lista.push(j);
      } else lista.push(novoJogo({ id: m.id, etapa: ei, fase: "mata", ...base, rodada: m.rodada, ordem: m.ordem, a: null, b: null, de: m.de, faseNome: fase }));
    }));
    if (est.terceiro) { const t = est.terceiro; lista.push(novoJogo({ id: t.id, etapa: ei, fase: "mata", ...base, rodada: t.rodada, ordem: t.ordem, a: null, b: null, perd: t.perd, faseNome: pre ? pre + "3º lugar" : C.TERCEIRO })); }
    // byes já avançam
    lista.forEach(j => { if (!j.de) return; const [s1, s2] = j.de.map(id => lista.find(x => x.id === id)); if (s1.wo) j.a = s1.wo; if (s2.wo) j.b = s2.wo; });
    return lista;
  }
  async function criarMata(ei, qual, extra) {
    const b = writeBatch(db);
    aplicarAgendaMata(ei, jogosChave(ei, qual, extra)).forEach(j => { const { id, ...d } = j; b.set(jogoRef(id), d); });
    try { await b.commit(); toast("Mata-mata gerado."); } catch (e) { console.error(e); toast("Não deu para gerar o mata-mata."); }
  }

  // Séries (Liga): 1ºs de cada grupo na Série Ouro, 2ºs na Prata, 3ºs na Bronze
  async function gerarSeries(et, ei) {
    const js = jogosEtapa(ei), q = Math.min(3, et.classificam || 3);
    const porGrupo = C.gruposDe(et).map((g, gi) => C.classificacao(esporte, g, js.filter(j => j.fase === "grupo" && j.grupo === gi), eqNome).slice(0, q));
    const series = C.montarSeries(porGrupo, q, et.disputaSeries === "todos");
    const b = writeBatch(db);
    series.forEach((s, si) => {
      if (s.tipo === "todos") C.todosContraTodos(s.equipes).forEach((par, r) => par.forEach(([a, bb], o) => {
        const id = C.uid("j"); b.set(jogoRef(id), novoJogo({ etapa: ei, fase: "serie", serie: si, rodada: r + 1, ordem: o, a, b: bb, faseNome: C.SERIES[si] }));
      }));
      else jogosChave(ei, s.equipes.map(eid => ({ eid, grupo: null })), { serie: si, prefixo: C.SERIES[si] + " · " }).forEach(j => { const { id, ...d } = j; b.set(jogoRef(id), d); });
    });
    b.update(ref(), { etapas: T.etapas.map((e, i) => i === ei ? { ...e, series } : e) });
    try { await b.commit(); toast("Séries geradas."); } catch (e) { console.error(e); toast("Não deu para gerar as séries."); }
  }

  // após encerrar/alterar um jogo do mata-mata, leva o vencedor para o próximo jogo e o perdedor da semifinal para o 3º lugar
  function propagar(j) {
    const r = res(j), venc = r.fim && !r.empate ? r.venc : null, perd = venc ? (venc === j.a ? j.b : j.a) : null;
    // chave personalizada: "Vencedor/Perdedor do Jogo N" (só mexe em jogo que ainda não começou)
    jogos.forEach(x => { if (!x.orig || x.status !== "agendado") return; ["a", "b"].forEach(l => {
      const o = C.origLivre(x.orig[l]); if (!o || o.id !== j.id) return;
      const quem = (o.t === "v" ? venc : perd) || null; if ((x[l] || null) !== quem) updateDoc(jogoRef(x.id), { [l]: quem }).catch(console.error); }); });
    if (j.fase !== "mata") return;
    jogos.forEach(x => {
      [["de", venc], ["perd", perd]].forEach(([campo, quem]) => {
        if (!(x[campo] || []).includes(j.id)) return;
        const lado = x[campo][0] === j.id ? "a" : "b";
        if (x[lado] !== quem) updateDoc(jogoRef(x.id), { [lado]: quem }).catch(console.error);
      });
    });
  }

  /* ---------- súmula ---------- */
  function abrirSumula(jid) { sumulaJid = jid; const sv = jogos.find(j => j.id === jid); sumulaLocal = sv ? JSON.parse(JSON.stringify(sv)) : null; sumulaBase = sv ? JSON.parse(JSON.stringify(sv)) : null; modoCorrigir = false;
    presenca(jid); if (sv && sv.uso && podeEditar()) updateDoc(jogoRef(jid), { uso: deleteField() }).catch(() => {}); // aviso antigo (ficava preso por horas)
    if (podeEditar() && sumulaLocal && sumulaLocal.status !== "encerrado" && AV && AV.jogoComecou) AV.jogoComecou(T, sumulaLocal, false); periodoSel = (sumulaLocal && sumulaLocal.mesa && sumulaLocal.mesa.q) || null;
    if (!BIR) aplicarTempos();
    render(); }
  /* ---------- controle compartilhado: várias pessoas na mesma súmula ----------
     sumulaBase = último estado do servidor que este aparelho conhece; sumulaLocal = o que está na tela (com as marcações daqui).
     Chegou mudança de outro aparelho: junta (mesclar3) sem perder o que foi marcado aqui. Gravar = transação: lê o jogo no
     servidor, junta de novo e grava; assim duas pessoas marcando ao mesmo tempo não apagam uma a outra. */
  let sumulaBase = null, gravando = false, gravarDeNovo = false, svUlt = null, filaFechar = null;
  const copia = o => o ? JSON.parse(JSON.stringify(o)) : o;
  function rebase(sv) {
    if (!sv) { sumulaLocal = null; sumulaBase = null; return; }
    if (sumulaBase && (sv.rev || 0) < (sumulaBase.rev || 0)) return; // retrato antigo
    const s = copia(sv);
    sumulaLocal = sumulaLocal && sumulaBase && sumulaLocal.id === s.id ? { ...copia(C.mesclar3(sumulaBase, sumulaLocal, s)), id: s.id } : copia(s);
    sumulaBase = s; svUlt = s;
  }
  async function gravarSumula(fixo) {
    if (gravando) { if (fixo) filaFechar = fixo; else gravarDeNovo = true; return; }
    const j = fixo ? fixo.loc : sumulaLocal; if (!j) return;
    gravando = true; gravarDeNovo = false;
    const id = j.id, base = copia((fixo ? fixo.base : sumulaBase) || {}), env = copia(j); delete base.id; delete env.id;
    let final = null;
    try {
      final = await Promise.race([
        runTransaction(db, async tx => { const sn = await tx.get(jogoRef(id)); const cur = sn.exists() ? sn.data() : {};
          const m = C.mesclar3(base, env, cur); m.rev = Math.max(cur.rev || 0, env.rev || 0) + 1; tx.set(jogoRef(id), m); return m; }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("tempo")), 9000))]);
    } catch (e) {
      // sem internet (ou demorou): grava o que temos juntado com o último retrato; a fila do aparelho reenvia
      console.warn("transação da súmula:", e && e.message);
      const sv = jogos.find(x => x.id === id), cur = sv ? copia(sv) : {}; delete cur.id;
      final = C.mesclar3(base, env, cur); final.rev = Math.max(cur.rev || 0, env.rev || 0) + 1;
      try { await setDoc(jogoRef(id), final); } catch (e2) { console.error(e2); toast("Não deu para salvar o placar."); final = null; }
    }
    gravando = false;
    if (final && sumulaLocal && sumulaLocal.id === id) {
      sumulaLocal = { ...copia(C.mesclar3(env, (() => { const x = copia(sumulaLocal); delete x.id; return x; })(), final)), id };
      sumulaBase = { ...copia(final), id };
      if (svUlt && svUlt.id === id && (svUlt.rev || 0) > (final.rev || 0)) rebase(svUlt);
      propagar(sumulaLocal); render();
    } else if (final) propagar({ ...final, id });
    if (filaFechar) { const f = filaFechar; filaFechar = null; gravarSumula(f); }
    else if (gravarDeNovo) gravarSumula();
  }
  // quem está com a súmula aberta agora: j.pres = { aba: { por, em } }, renovado a cada minuto
  const ABA = (() => { try { let v = sessionStorage.getItem("t-aba"); if (!v) { v = DISP + "-" + Math.random().toString(36).slice(2, 6); sessionStorage.setItem("t-aba", v); } return v; } catch (e) { return DISP; } })();
  let presJid = null, presTimer = null;
  function presenca(jid) {
    if (!podeEditar() || !T) return;
    if (presJid && presJid !== jid) updateDoc(jogoRef(presJid), { ["pres." + ABA]: deleteField() }).catch(() => {});
    clearInterval(presTimer); presJid = jid; if (!jid) return;
    const marca = () => { if (presJid !== jid) return; const a = ctx.autor ? ctx.autor() || "" : ""; updateDoc(jogoRef(jid), { ["pres." + ABA]: { por: a.split("@")[0] || "editor", em: Date.now() } }).catch(() => {}); };
    marca(); presTimer = setInterval(() => { if (!document.hidden) marca(); }, 60000);
  }
  window.addEventListener("pagehide", () => { if (presJid && T) updateDoc(jogoRef(presJid), { ["pres." + ABA]: deleteField() }).catch(() => {}); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && presJid) presenca(presJid); });
  const avisoUso = j => { const ag = Date.now(), outros = Object.entries(j.pres || {}).filter(([k, v]) => k !== ABA && v && ag - (v.em || 0) < 150000);
    if (!outros.length) return null;
    return h("p", { class: "t-uso info", text: "👥 Marcando junto nesta súmula agora: " + outros.map(([, v]) => v.por || "editor").join(", ") + ". Tudo o que cada um marca entra para todos, sem apagar o do outro." }); };
  let modoCorrigir = false, ladoSel = "a", somaPlacar = true, periodoSel = null, ordemQuadra = true;
  // atletas das duas equipes lado a lado na súmula (padrão no basquete; preferência guardada no aparelho)
  const ladoALado = () => { try { const v = localStorage.getItem("t-lado-a-lado"); return v == null ? !BIR : v === "1"; } catch (e) { return !BIR; } };
  const definirLadoALado = v => { try { localStorage.setItem("t-lado-a-lado", v ? "1" : "0"); } catch (e) {} };
  /* ---------- cronômetro compartilhado ----------
     O tempo NÃO conta neste aparelho: fica no jogo (j.mesa.rel = { rest, rod, p, em }). Parado = guarda o valor; rodando = guarda
     o valor e a hora em que começou, e cada tela (súmula em qualquer aparelho, Ao vivo, placar da live) calcula pelo relógio.
     Fechar a súmula, trocar de aba, celular bloqueado ou outro aparelho marcando não param nem atrasam o tempo. */
  const garantirMesaJ = j => { if (!j.mesa) j.mesa = { q: periodoSel || ultimoPeriodo(j), ini: { a: [], b: [] }, salto: null, ev: [], pend: null }; return j.mesa; };
  const cron = {
    get rest() { return sumulaLocal && !BIR ? BQ.relDe(sumulaLocal).rest : 0; },
    get rodando() { return !!(sumulaLocal && !BIR && BQ.relDe(sumulaLocal).rod); },
    iniciar: () => iniciarCron(), parar: () => pararCron(),
    definir: seg => { if (!sumulaLocal) return; garantirMesaJ(sumulaLocal); BQ.relPor(sumulaLocal, { rest: seg, rod: false, p: 24 }); },
    posse: n => { if (!sumulaLocal) return; garantirMesaJ(sumulaLocal); BQ.relPor(sumulaLocal, { p: n }); }
  };
  // tempo dos quartos e da prorrogação deste torneio (minutos; padrão 10 e 5)
  const minQ = () => (T && Number(T.minQuarto) > 0 ? Number(T.minQuarto) : 10), minP = () => (T && Number(T.minProrrog) > 0 ? Number(T.minProrrog) : 5);
  const aplicarTempos = () => BQ.definirTempos(minQ(), minP());

  function salvarSumula(imediato) {
    const j = sumulaLocal; clearTimeout(salvarTimer);
    const antes = jogos.find(x => x.id === j.id), comecou = j.status === "andamento" && (!antes || antes.status !== "andamento");
    const acabou = j.status === "encerrado" && (!antes || antes.status !== "encerrado");
    if (acabou) { const cp = JSON.parse(JSON.stringify(j)); setTimeout(async () => { await artesAutomaticas(cp); await highlightsAutomaticos(cp); }, 2500); }
    C.carimbar(sumulaBase, j);
    const enviar = () => { salvarTimer = null; gravarSumula(); };
    if (comecou && AV && AV.jogoComecou) AV.jogoComecou(T, j, true);
    if (imediato) enviar(); else salvarTimer = setTimeout(enviar, 500);
    render();
  }

  // ---------- súmula FIBA e relato de ocorrências ----------
  const verModelo = {}; let scoutAberto = false, assAberto = false; let detMesa = false, detAtl = true;
  const tipoSum = j => verModelo[j.id] || j.tipoSumula || T.tipoSumula || "app";
  const eqObj = (id, j) => { const e = eqDe(id) || {}; return { nome: eqNome(id), atletas: C.numsJogo(e.atletas || [], j), tecnico: e.tecnico || "", capitao: e.capitao || null }; };
  const eqsOc = j => ({ a: { ...eqObj(j.a), atec: ((j.fiba || {}).atec || {}).a || "" }, b: { ...eqObj(j.b), atec: ((j.fiba || {}).atec || {}).b || "" } });
  const garantirMesa = j => { if (!j.mesa) j.mesa = { q: periodoSel || ultimoPeriodo(j), ini: { a: [], b: [] }, salto: null, ev: [], pend: null }; return j.mesa; };
  function dadosFiba(j, ed, fim) {
    const jj = j;
    const et = T.etapas[j.etapa] || {};
    const salvarF = () => { if (j.status === "agendado") j.status = "andamento"; salvarSumula(true); };
    const qAt = () => (periodoSel && j.periodos.some(p => p.n === periodoSel)) ? periodoSel : ultimoPeriodo(j);
    return { h, j, T, render, toast, eqA: eqObj(j.a, j), eqB: eqObj(j.b, j), marca: marcaT() || ctx.marca, ed, fim, periodo: qAt(),
      data: (j.data || et.data || "").split("-").reverse().join("/"), hora: j.hora || et.hora || "", local: [(et.localUnico === false && j.local) || et.local || j.local, j.quadra].filter(Boolean).join(" · "),
      arquivo: ("sumula-fiba-" + eqNome(j.a) + "-x-" + eqNome(j.b)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase() + ".pdf",
      acoes: {
        cesta: (l, aid, v) => { periodoSel = qAt(); if (aid) pontoAtleta(aid, v); else pontoEquipe(l, v); },
        desfazer: () => { const x = (j.marc || []).slice(-1)[0]; if (!x) return; periodoSel = x.q; if (x.a) pontoAtleta(x.a, -x.v); else pontoEquipe(x.l, -x.v); toast("Última cesta desfeita."); },
        falta: (l, quem, tipo, ll) => { const m = garantirMesa(j); m.ev.push({ t: "f", l, quem, tipo, arr: 0, conv: false, q: m.q || qAt(), ll: ll || 0 }); toast(BQ.TIPOS[tipo].rot + " registrada" + (ll ? " · " + ll + " lance(s) livre(s)" : "") + "."); salvarF(); },
        tempo: l => { const m = garantirMesa(j), q = m.q || qAt(), dur = BQ.duracaoQ(q), min = Math.max(1, Math.min(Math.ceil(dur / 60), Math.floor((dur - cron.rest) / 60) + 1));
          m.ev.push({ t: "to", l, q, min, u2: q === "4Q" && cron.rest <= 120 }); pararCron(); toast("Pedido de tempo de " + eqNome(j[l]) + " (minuto " + min + ")."); salvarF(); },
        entrou: (l, aid, antes) => { const m = garantirMesa(j);
          if (antes) { const ini = m.ini[l] || (m.ini[l] = []), i = ini.indexOf(aid); if (i >= 0) ini.splice(i, 1); else if (ini.length < 5) ini.push(aid); else { toast("Já são 5 titulares: desmarque um antes."); return; } }
          else { if ((m.ini[l] || []).includes(aid)) { toast("Titular: já está marcado."); return; } const en = { ...((j.fiba || {}).entrou || {}) }; if (en[aid]) delete en[aid]; else en[aid] = m.q || qAt(); j.fiba = { ...(j.fiba || {}), entrou: en }; }
          salvarSumula(true); },
        campo: (path, v) => { const ps = path.split("."); let o = j; ps.slice(0, -1).forEach(p => { if (!o[p] || typeof o[p] !== "object") o[p] = {}; o = o[p]; }); o[ps[ps.length - 1]] = v || null; salvarSumula(true); },
        assinar: (campo, val) => assinarSumula(jj, campo, val),
        periodo: q => { if (!j.periodos.some(p => p.n === q)) { j.periodos.push({ n: q, a: 0, b: 0 }); cron.definir(BQ.duracaoQ(q)); }
          periodoSel = q; if (j.mesa) j.mesa.q = q; salvarSumula(true); }
      } };
  }
  // assinatura digital da súmula (os dois modelos e o biribol): j.fiba.ass[campo] = {img, nome, em, por}
  // campos: crew (1º árbitro), u1 (2º árbitro), u2, scorer (mesário), aux, crono, c24, tec_a/b, atec_a/b, cap_a/b, prot_a/b (capitão em protesto)
  function assinarSumula(jj, campo, val) { const j = (sumulaLocal && sumulaLocal.id === jj.id) ? sumulaLocal : jj;  // a tela de assinatura pode ficar aberta enquanto chega outra versão do jogo
    const a = { ...((j.fiba || {}).ass || {}) };
    if (val) a[campo] = { ...val, por: (ctx.autor && ctx.autor()) || null }; else delete a[campo];
    j.fiba = { ...(j.fiba || {}), ass: a };
    const m = /^prot_([ab])$/.exec(campo);
    if (val && m) { const r = res(j), l = m[1];
      j.ocorr = [...(j.ocorr || []), { id: "prot" + Date.now().toString(36), tipo: "equipe", l, quem: null, nome: "", cat: "Reclamação / protesto",
        txt: "O capitão de " + eqNome(j[l]) + (val.nome ? " (" + val.nome + ")" : "") + " assinou a súmula em protesto.", q: BIR ? "" : ultimoPeriodo(j), rel: "", placar: BIR ? r.sa + " x " + r.sb : r.pa + " x " + r.pb, em: Date.now(), por: (ctx.autor && ctx.autor()) || null }]; }
    toast(val ? "Assinatura registrada." : "Assinatura apagada."); salvarSumula(true); }
  // quem assina a súmula do app (mesma ordem do PDF)
  function camposAssinatura(j) { const A = j.arbitros || {}, eqs = ["a", "b"].map(l => ({ l, e: T.equipes.find(x => x.id === j[l]) || {} }));
    const cap = e => ((e.atletas || []).find(a => a.id === e.capitao) || {}).nome || "";
    return [["crew", "1º árbitro", A.a1 || ""], ["u1", "2º árbitro", A.a2 || ""], ["scorer", "Mesário / anotador", j.mesario || ""],
      ...eqs.map(({ l, e }) => ["cap_" + l, "Capitão – " + (e.nome || l.toUpperCase()), cap(e)]),
      ...eqs.filter(({ e }) => e.tecnico).map(({ l, e }) => ["tec_" + l, "Técnico – " + e.nome, e.tecnico]),
      ...eqs.map(({ l, e }) => ["prot_" + l, "Capitão em protesto – " + (e.nome || l.toUpperCase()), cap(e), true])]; }
  function cardAssinaturas(j, ed, fim) {
    const ass = ((j.fiba || {}).ass) || {}, o = { h, j, toast, acoes: { assinar: (c, v) => assinarSumula(j, c, v) } };
    const linhas = camposAssinatura(j).filter(([c, , , prot]) => !prot || ass[c] || ed).map(([c, rot, nome, prot]) => { const a = ass[c];
      return h("div", { class: "t-ass-l" + (prot ? " prot" : "") }, h("div", { class: "t-ass-q" }, h("b", { text: rot }), nome ? h("small", { text: nome }) : null),
        a && a.img ? h("button", { type: "button", class: "t-ass-img", disabled: !ed, title: ed ? "Toque para refazer ou apagar" : rot, onclick: () => ed && FB.abrirAssinatura(o, c, rot, nome) }, h("img", { src: a.img, alt: "Assinatura: " + rot }))
          : ed ? h("button", { type: "button", class: "ghost t-mini", onclick: () => FB.abrirAssinatura(o, c, rot, nome) }, "✍ Assinar")
          : h("span", { class: "cap", text: fim ? "não assinou" : "—" })); });
    const n = camposAssinatura(j).filter(([c, , , p]) => !p && ass[c]).length, tot = camposAssinatura(j).filter(([, , , p]) => !p).length;
    return h("details", { class: "card t-ass", open: assAberto, ontoggle: e => { assAberto = e.target.open; } },
      h("summary", { text: "✍ Assinaturas da súmula · " + n + " de " + tot }),
      h("p", { class: "cap", text: "Cada um assina com o dedo. As assinaturas saem no PDF e no Excel da súmula." + (ed ? " Capitão em protesto: assine só se a equipe for protestar (vira ocorrência)." : "") }), ...linhas);
  }
  async function gerarFiba(j) {
    toast("Gerando a súmula FIBA…");
    try { const o = dadosFiba(j, false, true), eqs = eqsOc(j);
      await FB.pdf(o, { titulo: eqNome(j.a) + " x " + eqNome(j.b) + " · " + T.nome, linhas: OC.linhas(j.ocorr, eqs, BQ.nomeQ) }); toast("Súmula FIBA pronta."); }
    catch (e) { console.error(e); toast("Não deu para gerar a súmula FIBA. Confira a internet."); }
  }
  async function gerarScout(j) {
    toast("Gerando o scout…");
    try { await FB.scoutPDF(dadosFiba(j, false, true)); toast("Scout pronto."); }
    catch (e) { console.error(e); toast("Não deu para gerar o scout. Confira a internet."); }
  }
  async function gerarSumula(j, tipo) {
    toast("Gerando a súmula…");
    try { await (tipo === "pdf" ? X.sumulaPDF : X.sumulaXLSX)({ ...T }, j, esporte, marcaT() || { titulo: "Torneio", logo: "logo.png", escura: "#1f1f23", cor: "#555", destaque: "#999" }); toast("Súmula pronta."); }
    catch (e) { console.error(e); toast("Não deu para gerar a súmula. Confira a internet."); }
  }
  function telaSumula() {
    const j = sumulaLocal; if (!j) { sumulaJid = null; return null; }
    const ed = podeEditar() && j.a && j.b, r = res(j), fim = j.status === "encerrado";
    const et = T.etapas[j.etapa] || {};
    const fechar = () => { if (salvarTimer || gravarDeNovo) { clearTimeout(salvarTimer); salvarTimer = null; gravarDeNovo = false; gravarSumula({ loc: copia(sumulaLocal), base: copia(sumulaBase) }); } presenca(null); sumulaJid = null; sumulaLocal = null; sumulaBase = null; render(); };
    const painel = h("div", { class: "t-sumula", role: "dialog", "aria-label": "Súmula do jogo" });
    painel.append(h("div", { class: "t-sum-topo" },
      h("button", { type: "button", class: "ghost t-mini", onclick: fechar }, "← Voltar"),
      h("span", { class: "cap", text: [j.faseNome, et.nome, quandoCompleto(j)].filter(Boolean).join(" · ") }),
      h("span", { class: "t-pill" + (fim ? " ok" : j.status === "andamento" ? " and" : ""), text: fim ? "Encerrado" : j.status === "andamento" ? "Em andamento" : "Agendado" })));
    if (ed && !fim) { const u = avisoUso(j); if (u) painel.append(u); }
    // placar no topo: no biribol com rodízio, cada equipe aparece do lado em que está na piscina
    const ladoTopo = BIR && ROD ? R.ordemLados(j.rodizio, Math.max(0, (j.sets || []).length - 1)) : ["a", "b"];
    const peTopo = l => h("div", { class: "t-pe" + (fim && r.venc === j[l] ? " venc" : "") }, escudoDe(j[l]) && h("img", { class: "t-esc t-esc-g", src: escudoDe(j[l]), alt: "" }), h("span", { text: eqNome(j[l]) }), h("b", { text: BIR ? (l === "a" ? r.sa : r.sb) : (l === "a" ? r.pa : r.pb) }));
    painel.append(h("div", { class: "t-placar" }, peTopo(ladoTopo[0]), h("div", { class: "t-x", text: "x" }), peTopo(ladoTopo[1])));
    if (!BIR && j.a && j.b && !j.wo && (ed || (j.mesa && j.mesa.rel))) painel.append(barraRelogio(j, ed, fim));
    if (fim) painel.append(h("p", { class: "t-res", text: r.empate ? "Empate" : "Vitória de " + eqNome(r.venc) + (j.periodos && j.periodos.some(p => p.n === "BO") ? " na bola de ouro" : j.periodos && j.periodos.some(p => /^P/.test(p.n)) ? " na prorrogação" : "") }));
    if (j.a && j.b && !j.wo) { const ba = blocoArbitragem(j, ed); if (ba) painel.append(ba); }
    // atletas com amarelo + vermelho em outros jogos deste torneio (etapa) ficam fora deste jogo
    R.definirDesqualificados(LIGA_CART ? R.desqualificadosDe(jogos.filter(x => x.id !== j.id)) : []);
    // rodízio (formação, saque, substituições e a piscina com os jogadores) logo abaixo do placar
    if (ROD && j.a && j.b && !j.wo) painel.append(R.painel({ h, j, nomeA: eqNome(j.a), nomeB: eqNome(j.b), ed, fim, toast, render,
      atletas: { a: C.numsJogo((eqDe(j.a) || {}).atletas || [], j), b: C.numsJogo((eqDe(j.b) || {}).atletas || [], j) }, capitaes: { a: (eqDe(j.a) || {}).capitao || null, b: (eqDe(j.b) || {}).capitao || null }, tecnicos: { a: (eqDe(j.a) || {}).tecnico || "", b: (eqDe(j.b) || {}).tecnico || "" },
      salvar: () => { if (j.status === "agendado") j.status = "andamento"; salvarSumula(true); }, ponto: (l, d) => pontoEquipe(l, d) }));
    // disciplina (advertência, amarelo, vermelho, demora) pelas regras oficiais
    if (ROD && j.a && j.b && !j.wo && (ed || (j.sancoes || []).length)) painel.append(R.painelDisciplina({ h, j, nomeA: eqNome(j.a), nomeB: eqNome(j.b), ed, fim, toast, render,
      atletas: { a: C.numsJogo((eqDe(j.a) || {}).atletas || [], j), b: C.numsJogo((eqDe(j.b) || {}).atletas || [], j) }, capitaes: { a: (eqDe(j.a) || {}).capitao || null, b: (eqDe(j.b) || {}).capitao || null }, tecnicos: { a: (eqDe(j.a) || {}).tecnico || "", b: (eqDe(j.b) || {}).tecnico || "" },
      salvar: () => { if (j.status === "agendado") j.status = "andamento"; salvarSumula(true); }, ponto: (l, d) => pontoEquipe(l, d) }));
    // mesa do basquete (quinteto, faltas, lances livres, tempos, posse alternada, relógios) logo abaixo do placar
    const oMesa = (MESA && j.a && j.b && !j.wo) ? { h, j, ed, fim, nomeA: eqNome(j.a), nomeB: eqNome(j.b), toast, render,
      atletas: { a: C.numsJogo((eqDe(j.a) || {}).atletas || [], j), b: C.numsJogo((eqDe(j.b) || {}).atletas || [], j) }, capitaes: { a: (eqDe(j.a) || {}).capitao || null, b: (eqDe(j.b) || {}).capitao || null }, tecnicos: { a: (eqDe(j.a) || {}).tecnico || "", b: (eqDe(j.b) || {}).tecnico || "" },
      salvar: () => { if (j.status === "agendado") j.status = "andamento"; salvarSumula(true); }, pontoAtleta: (aid, d) => pontoAtleta(aid, d),
      cron,
      irPeriodo: (n, criar) => { if (criar && !j.periodos.some(p => p.n === n)) j.periodos.push({ n, a: 0, b: 0 }); periodoSel = n; },
      periodo: () => (periodoSel && j.periodos.some(p => p.n === periodoSel)) ? periodoSel : ultimoPeriodo(j) } : null;
    const mesaEl = oMesa && (ed || j.mesa) ? BQ.painel(oMesa) : null;
    // modelo da súmula do basquete: app ou oficial FIBA (padrão do torneio, cada jogo pode trocar)
    const FIBA = !BIR && j.a && j.b && !j.wo && tipoSum(j) === "fiba";
    if (!BIR && j.a && j.b && !j.wo) painel.append(h("div", { class: "chips t-modelo" }, h("span", { class: "cap", text: "Modelo da súmula:" }),
      [["app", "Súmula do app"], ["fiba", "Oficial FIBA"]].map(([k, t]) => h("button", { type: "button", class: "ghost t-mini", "aria-pressed": String(tipoSum(j) === k), onclick: () => { if (ed) { j.tipoSumula = k; salvarSumula(true); } else { verModelo[j.id] = k; render(); } } }, t))));
    if (ed && !fim && !j.wo && j.a && j.b && AV && AV.transmitirJogo) painel.append(cardLive(j, fechar));
    if (FIBA) {
      painel.append(FB.folha(dadosFiba(j, ed, fim)));
      if (mesaEl) painel.append(h("details", { class: "t-det-mesa", open: detMesa, ontoggle: e => { detMesa = e.target.open; } }, h("summary", { text: "Mesa completa (relógio, quinteto, faltas com lances livres, substituições, posse alternada)" }), mesaEl));
    } else if (mesaEl) painel.append(mesaEl);
    // na súmula FIBA a marcação pelos atletas (as duas equipes lado a lado) fica logo abaixo da folha
    const detAtletas = FIBA && ed && !fim ? h("details", { class: "card t-det-atl", open: detAtl, ontoggle: e => { detAtl = e.target.open; } }, h("summary", { text: "⛹ Marcar pelos atletas (pontos, tocos, assistências, faltas, substituições)" })) : null;
    if (detAtletas) painel.append(detAtletas);
    if (!BIR && j.a && j.b && !j.wo) painel.append(OC.painel({ h, lista: () => j.ocorr || [], gravar: l => { j.ocorr = l; salvarSumula(true); }, eqs: eqsOc(j), ed: podeEditar(), toast, render,
      contexto: () => { const r = res(j); return { q: periodoSel || ultimoPeriodo(j), rel: pad(Math.floor(cron.rest / 60)) + ":" + pad(cron.rest % 60), placar: r.pa + " x " + r.pb }; },
      por: ctx.autor ? ctx.autor() || null : null, nomeQ: BQ.nomeQ, titulo: eqNome(j.a) + " x " + eqNome(j.b) + " · " + T.nome }));
    // scout de pontos (modelo da ARB): pontos de cada atleta por quarto + assinatura dos técnicos
    if (!BIR && j.a && j.b && !j.wo) painel.append(h("details", { class: "card t-scout", open: scoutAberto, ontoggle: e => { if (scoutAberto !== e.target.open) { scoutAberto = e.target.open; render(); } } },
      h("summary", { text: "📋 Scout de pontos (ARB) · assinatura dos técnicos" }),
      scoutAberto ? h("div", { class: "sc-rolo" }, FB.scout(dadosFiba(j, ed, fim))) : null,
      h("div", { class: "t-linha" }, h("button", { type: "button", class: "ghost t-mini", onclick: () => gerarScout(j) }, "📄 Scout (PDF)"))));
    if (!FIBA && j.a && j.b && !j.wo && (fim || j.status === "andamento")) painel.append(cardAssinaturas(j, ed, fim));
    if ((fim || FIBA) && !j.wo) painel.append(h("div", { class: "t-linha t-sum-exp" }, h("span", { class: "cap", text: "Gerar súmula:" }),
      fim && h("button", { type: "button", class: "ghost t-mini", onclick: () => gerarSumula(j, "pdf") }, "PDF"), fim && h("button", { type: "button", class: "ghost t-mini", onclick: () => gerarSumula(j, "xlsx") }, "Excel"),
      !BIR && j.a && j.b && h("button", { type: "button", class: "ghost t-mini", onclick: () => gerarFiba(j) }, "PDF Oficial FIBA"),
      !BIR && j.a && j.b && h("button", { type: "button", class: "ghost t-mini", onclick: () => gerarScout(j) }, "Scout (PDF)")));
    // ⭐ lance bom (melhores momentos da live) e artes para as redes no fim do jogo
    if (ed && !fim && j.status === "andamento") painel.append(h("div", { class: "t-linha t-lance" },
      h("button", { type: "button", class: "lance-bom", onclick: () => marcarLanceBom(j) }, "⭐ Lance bom"),
      h("small", { class: "cap", text: (j.lances || []).length ? (j.lances || []).length + " marcado(s) · vão para os melhores momentos da live" : "Toque logo depois de uma jogada bonita: ela vai para os melhores momentos da live." })));
    if (fim && !j.wo && j.a && j.b) painel.append(painelArtesJogo(j, ed));
    else if (!fim && !j.wo) painel.append(painelDivulgacaoJogo(j));
    const painelSum = FIBA ? h("div") : painel, painelApp = detAtletas || painelSum;
    BIR ? sumulaBiribol(painelSum, j, ed, fim) : sumulaBasquete(painelSum, j, ed, fim);
    // atletas: as duas equipes lado a lado (basquete, padrão) ou uma por vez
    const LADO = ladoALado(), cartoes = aid => (j.sancoes || []).filter(x => x.quem === aid && (x.tipo === "amarelo" || x.tipo === "vermelho" || x.tipo === "desq")).flatMap(x => x.tipo === "desq" ? ["amarelo", "vermelho"] : [x.tipo]);
    const TIT_C = { amarelo: "Cartão amarelo", vermelho: LIGA_CART ? "Cartão vermelho (fora do set)" : "Cartão vermelho (expulso)" };
    const st = aid => j.stats[aid] || { p: 0, b: 0, as: 0 };
    const temQuadra = oMesa && ["a", "b"].some(l => BQ.emQuadra(j, l));
    painelApp.append(h("div", { class: "chips t-lados" },
      h("button", { type: "button", "aria-pressed": String(LADO), title: "As duas equipes ao mesmo tempo", onclick: () => { definirLadoALado(true); render(); } }, "◫ Lado a lado"),
      ["a", "b"].map(l => h("button", { type: "button", "aria-pressed": String(!LADO && ladoSel === l), onclick: () => { definirLadoALado(false); ladoSel = l; render(); } }, eqTag(j[l])))));
    const top = maiorPontuador(j);
    if (top) painelApp.append(h("p", { class: "t-cest", text: (BIR ? "Maior pontuador" : "Cestinha") + ": " + top.nome + " (" + top.p + " pts)" }));
    if (ed && !fim) painelApp.append(h("div", { class: "t-linha t-opts" },
      h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: modoCorrigir, onchange: e => { modoCorrigir = e.target.checked; render(); } }), "Modo corrigir (−)"),
      BIR && h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: somaPlacar, onchange: e => { somaPlacar = e.target.checked; render(); } }), "Ponto do atleta soma no placar"),
      temQuadra && h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: ordemQuadra, onchange: e => { ordemQuadra = e.target.checked; render(); } }), "Em quadra primeiro")));
    const TQ = MESA && j.a && j.b && !j.wo ? BQ.tempoDeQuadra(j) : null;
    const listaDe = l => {
      const eq0 = eqDe(j[l]), eq = eq0 ? { ...eq0, atletas: C.numsJogo(eq0.atletas, j) } : eq0, quadraL = oMesa ? BQ.emQuadra(j, l) : null, r0 = res(j);
      const ats = [...((eq && eq.atletas) || [])].sort((x, y) => (quadraL && ordemQuadra ? (quadraL.includes(y.id) - quadraL.includes(x.id)) : 0) || (x.num ?? 999) - (y.num ?? 999));
      const lista = h("div", { class: "t-satl" + (LADO ? " t-satl-col" : ""), style: LADO ? "--c:" + BQ.CORES[l].c : null });
      if (LADO) lista.append(h("div", { class: "t-satl-cab" }, eqTag(j[l]), h("b", { text: BIR ? (l === "a" ? r0.sa : r0.sb) : (l === "a" ? r0.pa : r0.pb) })));
      if (eq && (eq.tecnico || eq.capitao)) { const cp = (eq.atletas || []).find(a => a.id === eq.capitao);
        lista.append(h("p", { class: "cap t-comissao", text: [eq.tecnico && "Técnico: " + eq.tecnico, cp && "Capitão: nº " + (cp.num ?? "–") + " " + cp.nome].filter(Boolean).join(" · ") })); }
      if (!ats.length) lista.append(h("p", { class: "cap", text: "Cadastre os atletas na aba Equipes para marcar pontos, " + (BIR ? "bloqueios e assistências." : "tocos, assistências, rebotes e roubadas de bola.") }));
      ats.forEach(a => {
        const s = st(a.id);
        const btn = (rot, fn, cls, curto) => h("button", { type: "button", class: "t-sb " + (cls || ""), disabled: !ed || fim, title: rot.replace("+", ""), onclick: fn }, (modoCorrigir ? (LADO && curto ? "−" + curto : rot.replace("+", "−")) : (LADO && curto ? curto : rot)));
        lista.append(h("div", { class: "t-sa" + (quadraL && quadraL.includes(a.id) ? " em-quadra" : "") },
          h("div", { class: "t-sanome" }, h("span", { class: "t-camisa", text: a.num ?? "–" }), h("span", { class: "t-sanm", text: a.nome }), eq.capitao === a.id && h("span", { class: "t-capbadge", title: "Capitão", text: "C" }),
            cartoes(a.id).map(t => h("span", { class: "t-cartao " + t, title: TIT_C[t] })), MESA && j.mesa && BQ.marcadorFaltas(h, j, a.id),
            LIGA_CART && (R.desqualificadoFora(a.id) || (j.sancoes || []).some(x => x.tipo === "desq" && x.quem === a.id)) && h("span", { class: "t-fora", title: "Amarelo + vermelho juntos: só volta na próxima etapa", text: "fora da etapa" })),
          h("div", { class: "t-sanum" }, h("span", null, h("b", { text: s.p }), " pts"), h("span", null, h("b", { text: s.b }), BIR ? " blq" : " toco"), h("span", null, h("b", { text: s.as }), " ast"), TQ && h("span", { class: "t-minq", title: "Tempo em quadra" + (TQ.manual[a.id] ? " (corrigido à mão)" : TQ.aprox ? " (aproximado)" : "") }, "⏱ ", h("b", { "data-aid": a.id, text: BQ.fmtMin(TQ.seg[a.id] || 0) }), TQ.pm && TQ.pm[a.id] != null ? h("small", { text: " " + (TQ.pm[a.id] > 0 ? "+" : "") + TQ.pm[a.id] }) : null)),
          !BIR && h("div", { class: "t-cestas", title: "Cestas de 3, cestas de 2 e lances livres convertidos" },
            h("span", { class: "c3" }, h("b", { text: s.c3 || 0 }), " de 3"), h("span", { class: "c2" }, h("b", { text: s.c2 || 0 }), " de 2"),
            h("span", { class: "c1" }, h("b", { text: s.c1 || 0 }), " LL" + (MESA && j.mesa ? (() => { const e = BQ.estado(j), x = e && e.ll[a.id]; return x ? " (" + x.c + "/" + x.t + ")" : ""; })() : ""))),
          !BIR && h("div", { class: "t-cestas t-reb", title: "Rebotes ofensivos, rebotes defensivos e roubadas de bola" },
            h("span", { class: "rb-o" }, h("b", { text: s.ro || 0 }), " reb. of."), h("span", { class: "rb-d" }, h("b", { text: s.rd || 0 }), " reb. def."), h("span", { class: "rb-r" }, h("b", { text: s.rb || 0 }), " roubo" + ((s.rb || 0) === 1 ? "" : "s"))),
          ed && !fim && h("div", { class: "t-sabtns" },
            BIR ? btn("+Ponto", () => marcarPonto(a.id, 1), "", "+Pto") : [btn("+1", () => marcarPonto(a.id, 1)), btn("+2", () => marcarPonto(a.id, 2)), btn("+3", () => marcarPonto(a.id, 3))],
            btn(BIR ? "+Bloq" : "+Toco", () => marcarStat(a.id, "b"), "sec", BIR ? "Blq" : "Toco"), btn("+Assist", () => marcarStat(a.id, "as"), "sec", "Ast"),
            !BIR && [btn("+Reb. Of.", () => marcarStat(a.id, "ro"), "sec reb", "RO"), btn("+Reb. Def.", () => marcarStat(a.id, "rd"), "sec reb", "RD"), btn("+Roubo", () => marcarStat(a.id, "rb"), "sec reb", "Rou")],
            oMesa && btn("+Falta", () => { if (modoCorrigir) BQ.tirarFalta(oMesa, a.id); else { BQ.abrirFaltaRapida(j.id, l, a.id); render(); } }, "falta" + (BQ.faltaRapidaAberta(j.id, a.id) ? " aberta" : ""), "Falta"),
            oMesa && BQ.botaoSub(oMesa, a.id, l)),
          ed && !fim && oMesa && BQ.faltaRapidaAberta(j.id, a.id) && BQ.faltaRapida(oMesa, a.id, l),
          ed && !fim && oMesa && BQ.painelSub(oMesa, a.id, l)));
      });
      return lista;
    };
    const llp = ed && !fim && oMesa ? BQ.llPendente(oMesa) : null;
    if (llp) painelApp.append(llp);
    painelApp.append(LADO ? h("div", { class: "t-duas" }, listaDe("a"), listaDe("b")) : listaDe(ladoSel));
    if (MESA && j.a && j.b && !j.wo) painel.append(cardTempoQuadra(j, ed, TQ));
    if (ed) painel.append(h("div", { class: "t-linha t-sum-fim" },
      fim ? h("button", { type: "button", class: "ghost", onclick: () => { j.status = "andamento"; j.venc = null; salvarSumula(true); } }, "Reabrir jogo")
        : !BIR && h("button", { type: "button", onclick: () => encerrarBasquete(j) }, "Encerrar jogo")));
    return h("div", { class: "t-modal t-modal-sum" }, painel);
  }

  /* ---------- 📡 transmitir este jogo (antes da bola ao alto também) ---------- */
  function cardLive(j, fechar) {
    const txs = AV.transmissoes(), no = txs.filter(t => t.vivo && t.jogoId === j.id);
    const irAoVivo = () => { fechar(); aba = "aovivo"; ls.set("aba", aba); render(); };
    const vai = async t => {
      try { await AV.transmitirJogo(T, j, t.n); toast((txs.length > 1 ? t.nome : "Transmissão") + " no ar com " + eqNome(j.a) + " x " + eqNome(j.b) + "."); render(); }
      catch (e) { console.error(e); toast("Não deu para começar a transmissão. Verifique se você está logado como editor."); } };
    const botao = t => { const outro = t.vivo && t.jogoId && t.jogoId !== j.id, rot = (outro ? "⇄ Trocar " : "▶ Começar ") + (txs.length > 1 ? t.nome : "a live") + (outro ? " para este jogo" : " com este jogo");
      return h("button", { type: "button", class: outro || t.sim ? "ghost" : null, onclick: () => outro || t.sim ? perguntar((t.sim ? t.nome + " está com uma simulação no ar." : t.nome + " está no ar com outro jogo.") + " Passar para " + eqNome(j.a) + " x " + eqNome(j.b) + "?", () => vai(t), "Passar") : vai(t) }, rot); };
    return h("div", { class: "card t-live" },
      h("h3", { text: no.length ? "📡 Este jogo está no ar" : "📡 Transmissão ao vivo" }),
      no.length ? h("p", { class: "cap", text: no.map(t => t.nome).join(", ") + ": placar, quadra e cards já seguem esta súmula. Pode mandar os cards antes da bola ao alto." })
        : h("p", { class: "cap", text: "Comece a live agora, antes da bola ao alto: o placar fica 0 x 0 e você já manda os cards (VS das equipes, capitães, jogadores) pela aba Ao vivo." }),
      h("div", { class: "t-linha" }, txs.filter(t => !(t.vivo && t.jogoId === j.id)).map(botao),
        h("button", { type: "button", class: "ghost", onclick: irAoVivo }, "Abrir Ao vivo (cards e link do placar)")),
      txs.map(t => cartaoLinksObs(t.app, t.n, esporte, toast, { h, aberto: !no.length && t.n === 1, nome: txs.length > 1 ? t.nome : "" })));
  }

  /* ---------- ⭐ lance bom e artes para as redes ---------- */
  async function marcarLanceBom(j) {
    const r = res(j), pl = BIR ? r.sa + " x " + r.sb + " (" + ((j.sets || []).slice(-1)[0] || { a: 0, b: 0 }).a + "-" + ((j.sets || []).slice(-1)[0] || { a: 0, b: 0 }).b + ")" : r.pa + " x " + r.pb;
    const l = { em: Date.now(), por: ctx.autor ? ctx.autor() || null : null, txt: eqNome(j.a) + " " + pl + " " + eqNome(j.b), jogo: j.id };
    j.lances = [...(j.lances || []), l]; salvarSumula(true);
    const n = AV && AV.marcarLance ? await AV.marcarLance(j, l) : 0;
    const quando = "às " + new Date(l.em).toLocaleTimeString("pt-BR"), ts = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 3600) + ":" + String(Math.floor(s % 3600 / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
    toast("⭐ Lance marcado " + quando + (l.vt != null ? " · vídeo " + ts(l.vt) + " (trecho " + ts(l.vt - 20) + " → " + ts(l.vt + 10) + ")" : "") + (n ? "." : ". (Nenhuma transmissão no ar com este jogo: fica guardado na súmula.)"));
  }
  const fotoArte = async aid => { try { const K = await import("./cards.js"), s = await getDoc(doc(db, "ao_vivo", K.fotoDoc(aid))); return s.exists() ? s.data().foto || null : null; } catch (e) { return null; } };
  const dadosArtes = j => ({ T: { ...T }, jogos: jogos.map(x => x.id === j.id ? j : x), j, esporte, marca: marcaT() || ctx.marca || {}, fotoDe: fotoArte, pats: PAT.paraArtes(), hashtags: ctx.midias ? ctx.midias.hashtags || "" : "" });
  async function guardarArtes(j, artes) {
    if (!ctx.midias) throw new Error("sem Mídias");
    for (const a of artes) await guardarArquivo({ db, fs: ctx.fs, app: ctx.midias.app, file: new File([a.blob], a.tipo + ".jpg", { type: "image/jpeg" }), titulo: a.titulo, torneio: { id: T.id, nome: T.nome }, autor: ctx.autor ? ctx.autor() : null, extra: { auto: "artes", jogo: j.id, arte: a.tipo, legenda: a.legenda || "" } });
  }

  /* ---------- divulgação: capas do YouTube e posts antes dos jogos (social.js → gerarPromo) ---------- */
  // jogos para a divulgação: os que existem (vagas do mata-mata com "Vencedor/Perdedor ...") + as fases finais ainda não geradas (et.agendaMata)
  function jogosDivulgacao() {
    const out = [];
    T.etapas.forEach((et, ei) => {
      const js = jogosEtapa(ei).filter(j => !j.wo).sort((a, b) => ((a.data || et.data || "9") + (a.hora || et.hora || "")).localeCompare((b.data || et.data || "9") + (b.hora || et.hora || "")) || (a.rodada || 0) - (b.rodada || 0) || (a.ordem || 0) - (b.ordem || 0));
      const rot = (j, l) => { if (j[l]) return null; const de = j.de || [], pe = j.perd || [], k = l === "a" ? 0 : 1;
        const o = jogos.find(z => z.id === (pe.length ? pe[k] : de[k])); if (o) return (pe.length ? "Perdedor " : "Vencedor ") + (o.faseNome || "jogo") + (js.filter(z => z.faseNome === o.faseNome).length > 1 ? " " + ((o.ordem || 0) + 1) : "");
        if (j.orig && j.orig[l]) { const [t, n] = String(j.orig[l]).split(":"); return (t === "p" ? "Perdedor" : "Vencedor") + " do jogo " + n; } return "A definir"; };
      js.forEach(j => out.push({ ...j, etapa: ei, data: j.data || et.data || "", hora: j.hora || et.hora || "", local: j.local || et.local || "", rotA: rot(j, "a"), rotB: rot(j, "b") }));
      // fases finais combinadas antes (ainda sem jogos)
      const temMata = js.some(j => j.fase === "mata"), ag = et.agendaMata || [];
      if (!temMata && ag.length) {
        const gs = C.gruposDe(et), cruz = et.cruzado && gs.length === 2 && (et.classificam || 2) === 2, L = C.letraGrupo;
        ag.forEach(a => { let rA = "A definir", rB = "A definir";
          if (/semi/i.test(a.fase) && cruz) { rA = a.i ? "1º Grupo " + L(1) : "1º Grupo " + L(0); rB = a.i ? "2º Grupo " + L(0) : "2º Grupo " + L(1); }
          else if (/3º|terceiro/i.test(a.fase)) { rA = "Perdedor Semifinal 1"; rB = "Perdedor Semifinal 2"; }
          else if (/final/i.test(a.fase)) { rA = "Vencedor Semifinal 1"; rB = "Vencedor Semifinal 2"; }
          out.push({ id: "prev-" + ei + "-" + a.fase + "-" + (a.i || 0), previsto: true, etapa: ei, faseNome: a.fase + (ag.filter(z => z.fase === a.fase).length > 1 ? " " + ((a.i || 0) + 1) : ""), data: a.data || "", hora: a.hora || "", local: et.local || "", rotA: rA, rotB: rB, status: "agendado" }); });
      }
    });
    out.forEach((j, i) => { if (!j.num) j.num = i + 1; });
    return out;
  }
  const dadosPromo = () => ({ T: { ...T }, jogos: jogosDivulgacao(), esporte, marca: marcaT() || ctx.marca || {}, fotoDe: fotoArte, pats: PAT.paraArtes(), hashtags: ctx.midias ? ctx.midias.hashtags || "" : "",
    canal: ctx.aoVivo && ctx.aoVivo.canal && ctx.aoVivo.canal.handle ? "@" + String(ctx.aoVivo.canal.handle).replace(/^@/, "") : "", local: "" });
  async function guardarPromo(artes) {
    if (!ctx.midias) throw new Error("sem Mídias");
    for (const a of artes) await guardarArquivo({ db, fs: ctx.fs, app: ctx.midias.app, file: new File([a.blob], a.arq, { type: "image/jpeg" }), titulo: a.titulo, torneio: { id: T.id, nome: T.nome }, autor: ctx.autor ? ctx.autor() : null,
      extra: { auto: "divulgacao", jogo: a.jogo || null, arte: a.tipo, legenda: [a.ytTitulo && "Título do YouTube: " + a.ytTitulo, a.legenda].filter(Boolean).join("\n\n") } });
  }
  function painelDivulgacao() { return SOC.painelPromo({ chave: "torneio:" + T.id, nome: T.nome, toast, dados: dadosPromo, guardar: podeEditar() && ctx.midias ? guardarPromo : null }); }
  function painelDivulgacaoJogo(j) { return SOC.painelPromo({ chave: "jogo:" + j.id, so: j.id, nome: T.nome, titulo: "📣 Capa da live no YouTube e posts deste jogo", toast, dados: dadosPromo, guardar: podeEditar() && ctx.midias ? guardarPromo : null }); }
  function painelArtesJogo(j, ed) {
    const r = res(j), chave = j.id + ":" + (BIR ? r.sa + "-" + r.sb : r.pa + "-" + r.pb);
    const el = SOC.painelArtes({ chave, toast, dados: () => dadosArtes(j), guardar: ed && ctx.midias ? artes => guardarArtes(j, artes) : null });
    if (ed && ctx.midias) el.append(h("label", { class: "t-chk soc-auto" }, h("input", { type: "checkbox", checked: T.artesAuto !== false, onchange: e => setDoc(ref(), { artesAuto: e.target.checked }, { merge: true }).catch(er => { console.error(er); toast("Não deu para salvar."); }) }),
      " Ao fim de cada jogo, gerar as artes sozinho e guardar na aba Mídias"));
    return el;
  }
  // fim de jogo: o aparelho de quem encerrou gera as artes e guarda em Mídias (uma vez por placar final)
  async function artesAutomaticas(j) {
    if (!ctx.midias || T.artesAuto === false || !podeEditar() || j.wo) return;
    const r = res(j), pl = BIR ? r.sa + "-" + r.sb : r.pa + "-" + r.pb;
    if (j.artes && j.artes.placar === pl) return;
    try {
      const artes = await SOC.gerarArtes(dadosArtes(j)); if (!artes.length) return;
      await setDoc(jogoRef(j.id), { artes: { em: Date.now(), placar: pl, n: artes.length } }, { merge: true });
      if (sumulaLocal && sumulaLocal.id === j.id) sumulaLocal.artes = { em: Date.now(), placar: pl, n: artes.length };
      await guardarArtes(j, artes); toast("📸 Artes do jogo prontas na aba Mídias (resultado, craque, classificação e chave).");
    } catch (e) { console.error(e); }
  }

  function maiorPontuador(j) {
    let best = null;
    Object.entries(j.stats || {}).forEach(([aid, s]) => { if ((s.p || 0) > 0 && (!best || s.p > best.p)) { const a = atletaDe(aid); if (a && (a.eid === j.a || a.eid === j.b)) best = { nome: a.nome + " (" + a.enome + ")", p: s.p }; } });
    return best;
  }

  function marcarStat(aid, k) {
    const j = sumulaLocal, s = j.stats[aid] || (j.stats[aid] = { p: 0, b: 0, as: 0 });
    s[k] = Math.max(0, (s[k] || 0) + (modoCorrigir ? -1 : 1));
    if (j.status === "agendado") j.status = "andamento";
    salvarSumula();
  }
  function marcarPonto(aid, v) {
    const j = sumulaLocal, a = atletaDe(aid), lado = a.eid === j.a ? "a" : "b";
    const s = j.stats[aid] || (j.stats[aid] = { p: 0, b: 0, as: 0 });
    const d = modoCorrigir ? -v : v;
    if (s.p + d < 0) return;
    if (BIR) { const kS = "S" + Math.max(1, (j.sets || []).length); if (somaPlacar && !pontoEquipe(lado, d, true)) return; pontoQuarto(s, d, kS); }
    else { if (!pontoEquipe(lado, d, true, aid)) return; contarCesta(s, d); pontoQuarto(s, d); }
    s.p += d;
    if (j.status === "agendado") j.status = "andamento";
    salvarSumula();
  }

  // basquete: conta as cestas por valor (c3 = de 3, c2 = de 2, c1 = lance livre convertido)
  // basquete: pontos do atleta em cada período (pq = {"1Q": n, ...}), para o destaque do quarto nos cards da live
  // biribol: pontos por set (pq = {"S1": n, ...}), para o destaque do set nos cards da live
  function pontoQuarto(s, d, kSet) { const j = sumulaLocal, k = kSet || ((j.periodos && j.periodos.length) ? (periodoSel || ultimoPeriodo(j)) : null); if (!k) return; const pq = s.pq || (s.pq = {}); pq[k] = Math.max(0, (pq[k] || 0) + d); }
  function contarCesta(s, d) { const k = "c" + Math.abs(d); if (Math.abs(d) >= 1 && Math.abs(d) <= 3) s[k] = Math.max(0, (s[k] || 0) + Math.sign(d)); }
  // ponto de atleta com valor explícito (mesa do basquete: cesta + 1, lance livre, desfazer)
  function pontoAtleta(aid, d) {
    const j = sumulaLocal, a = atletaDe(aid); if (!a) { salvarSumula(true); return; }
    const lado = a.eid === j.a ? "a" : "b", s = j.stats[aid] || (j.stats[aid] = { p: 0, b: 0, as: 0 });
    if (s.p + d < 0 || !pontoEquipe(lado, d, true, aid)) { salvarSumula(true); return; }
    if (!BIR) { contarCesta(s, d); pontoQuarto(s, d); }
    s.p += d; if (j.status === "agendado") j.status = "andamento";
    salvarSumula(true);
  }
  // soma/subtrai pontos da equipe no set/período atual; retorna false se não pode
  // placar corrido (súmula FIBA): j.marc = [{ l, a, v, q }] na ordem das cestas
  function logCesta(j, lado, d, aid, q) {
    if (BIR) return; const mc = j.marc || (j.marc = []);
    if (d > 0) { mc.push({ l: lado, a: aid || null, v: d, q, em: Date.now() }); return; } // em = hora (saldo em quadra +/-)
    for (let k = mc.length - 1; k >= 0; k--) if (mc[k].l === lado && (!aid || mc[k].a === aid)) { if (mc[k].v + d > 0) mc[k].v += d; else mc.splice(k, 1); return; }
  }
  function pontoEquipe(lado, d, semSalvar, aid) {
    const j = sumulaLocal;
    if (BIR) {
      let i = j.sets.length - 1, s = j.sets[i];
      if (d < 0 && !(s.a || s.b) && i > 0) { j.sets.pop(); i--; s = j.sets[i]; j.status = "andamento"; j.venc = null; } // corrige o set anterior
      if (d > 0 && setFechado(s, i)) { toast("Set encerrado."); return false; }
      if (d < 0 && (s[lado] || 0) + d < 0) { toast("O placar do set já está zerado para essa equipe."); return false; }
      s[lado] = (s[lado] || 0) + d;
      if (ROD) R.registrarPonto(j, i, lado, d);
      if (i === 2 && d > 0 && s[lado] === 8 && s[lado === "a" ? "b" : "a"] < 8) toast("Tiebreak: 8 pontos! As equipes trocam de lado.");
      if (setFechado(s, i)) {
        const r = C.resultadoBiribol(j);
        if (r.fim) { j.status = "encerrado"; j.venc = r.venc; toast("Fim de jogo: vitória de " + eqNome(r.venc) + "!"); }
        else { toast("Set " + (i + 1) + " para " + eqNome(s.a > s.b ? j.a : j.b) + "."); j.sets.push({ a: 0, b: 0 }); }
      }
    } else {
      const p = j.periodos.find(x => x.n === (periodoSel || ultimoPeriodo(j)));
      if (d < 0 && (p[lado] || 0) + d < 0) { toast("O placar do período já está zerado."); return false; }
      p[lado] = (p[lado] || 0) + d;
      logCesta(j, lado, d, aid, p.n);
      if (p.n === "BO" && d > 0) { j.status = "encerrado"; j.venc = j[lado]; toast("Bola de ouro: vitória de " + eqNome(j[lado]) + "!"); }
    }
    if (j.status === "agendado") j.status = "andamento";
    if (!semSalvar) salvarSumula();
    return true;
  }
  const setFechado = (s, i) => C.setFechado(s.a || 0, s.b || 0, i);
  // período atual quando a mesa ainda não diz: prorrogação/bola de ouro criada = ela; senão o último com pontos; jogo sem pontos = 1º quarto
const ultimoPeriodo = j => { const ps = j.periodos || []; if (!ps.length) return "1Q"; const u = ps[ps.length - 1]; if (/^(P|BO)/.test(u.n)) return u.n;
    let k = 0; ps.forEach((p, i) => { if ((p.a || 0) + (p.b || 0) > 0) k = i; }); return ps[k].n; };

  function sumulaBiribol(painel, j, ed, fim) {
    const ia = j.sets.length - 1;
    painel.append(h("div", { class: "t-sets" }, j.sets.map((s, i) => h("div", { class: "t-set" + (i === ia && !fim ? " atual" : "") },
      h("small", { text: i < 2 ? "Set " + (i + 1) + " · 21" : "Tiebreak · 15" }), h("b", { text: (ROD && R.ordemLados(j.rodizio, ia)[0] === "b") ? s.b + " - " + s.a : s.a + " - " + s.b })))));
    if (ed && !fim) {
      const s = j.sets[ia];
      // a marcação acompanha o lado da piscina de cada equipe (rodízio)
      const ordem = ROD ? R.ordemLados(j.rodizio, ia) : ["a", "b"];
      painel.append(h("div", { class: "t-pontos" }, ordem.map(l => h("div", { class: "t-pcol" },
        h("span", { class: "cap", text: eqNome(j[l]) }),
        h("b", { class: "t-pnum", text: s[l] }),
        h("div", { class: "t-linha" }, h("button", { type: "button", class: "t-pbtn", onclick: () => pontoEquipe(l, 1) }, "+1"), h("button", { type: "button", class: "ghost t-pbtn", onclick: () => pontoEquipe(l, -1) }, "−1"))))));
      painel.append(h("p", { class: "cap t-centro", text: (ia < 2 ? "Set até 21" : "Tiebreak até 15") + ", com 2 pontos de vantagem. O placar de equipe (+1) serve para pontos sem atleta, como erro do adversário." }));
    }
  }

  function sumulaBasquete(painel, j, ed, fim) {
    const sel = periodoSel && j.periodos.some(p => p.n === periodoSel) ? periodoSel : ultimoPeriodo(j);
    const nomeP = n => n === "BO" ? "Bola de ouro" : /^P/.test(n) ? "Prorr. " + n.slice(1) : n.replace("Q", "º quarto");
    painel.append(h("div", { class: "t-sets" }, j.periodos.map(p => h("button", { type: "button", class: "t-set" + (p.n === sel ? " atual" : ""), onclick: () => { periodoSel = p.n; render(); } },
      h("small", { text: nomeP(p.n) }), h("b", { text: p.a + " - " + p.b })))));
    if (ed && !fim) {
      const p = j.periodos.find(x => x.n === sel);
      painel.append(h("div", { class: "t-pontos" }, ["a", "b"].map(l => h("div", { class: "t-pcol" },
        h("span", { class: "cap", text: eqNome(j[l]) + " · " + nomeP(sel) }),
        h("b", { class: "t-pnum", text: p[l] }),
        h("div", { class: "t-linha t-pbtns" }, [1, 2, 3].map(v => h("button", { type: "button", class: "t-pbtn", onclick: () => { periodoSel = sel; pontoEquipe(l, v); } }, "+" + v)),
          h("button", { type: "button", class: "ghost t-pbtn", onclick: () => { periodoSel = sel; pontoEquipe(l, -1); } }, "−1"))))));
      const r = res(j), mata = j.fase === "mata", empatado = r.pa === r.pb;
      const temQ4 = j.periodos.length >= 4;
      painel.append(h("div", { class: "t-linha" },
        h("button", { type: "button", class: "ghost t-mini", disabled: !(temQ4 && empatado) || j.periodos.some(x => x.n === "BO"), onclick: () => { const n = "P" + (j.periodos.filter(x => /^P/.test(x.n)).length + 1); j.periodos.push({ n, a: 0, b: 0 }); periodoSel = n; if (j.mesa) j.mesa.q = n; cron.definir(BQ.duracaoQ(n)); salvarSumula(); } }, "+ Prorrogação"),
        mata && h("button", { type: "button", class: "ghost t-mini", disabled: !(temQ4 && empatado) || j.periodos.some(x => x.n === "BO"), onclick: () => { j.periodos.push({ n: "BO", a: 0, b: 0 }); periodoSel = "BO"; salvarSumula(); toast("Bola de ouro: um ataque para cada; quem pontuar primeiro vence."); } }, "Bola de ouro")));
      painel.append(h("p", { class: "cap", text: "Os pontos (+1, +2, +3) entram no placar do período selecionado. Com os atletas cadastrados, marque pelo atleta para ter as estatísticas; os botões da equipe servem para jogo sem atletas ou para corrigir." }));
    }
  }
  function iniciarCron() { const j = sumulaLocal; if (!j || BIR) return; garantirMesaJ(j); const r = BQ.relDe(j); if (r.rod) return;
    if (r.rest <= 0) { toast("O tempo do período acabou. Use “Reiniciar o período” ou ajuste o tempo."); return; }
    BQ.relPor(j, { rod: true, p: r.p > 0 ? r.p : 24 }); if (j.status === "agendado") j.status = "andamento"; }
  function pararCron() { const j = sumulaLocal; if (!j || BIR || !j.mesa) return; if (BQ.relDe(j).rod) BQ.relPor(j, { rod: false }); }
  // atualiza os números do relógio em todas as telas da súmula (4x por segundo) e para sozinho no 00:00 e na violação de 24 s
  setInterval(() => {
    const j = sumulaLocal; if (!j || BIR || !j.mesa || !j.mesa.rel) return;
    const r = BQ.relDe(j), txt = BQ.fmtRel(r.rest);
    document.querySelectorAll(".t-cron-v").forEach(v => { if (v.textContent !== txt) v.textContent = txt; });
    document.querySelectorAll(".bq-24-v").forEach(v => { const t = String(r.p); if (v.textContent !== t) v.textContent = t; v.classList.toggle("alerta", r.p <= 5); });
    if (j.mesa.rel.rod && j.status !== "encerrado") { const mq = document.querySelectorAll(".t-minq b[data-aid]"); if (mq.length) { const tq = BQ.tempoDeQuadra(j); if (tq) mq.forEach(b => { const t = BQ.fmtMin(tq.seg[b.dataset.aid] || 0); if (b.textContent !== t) b.textContent = t; }); } }
    if (!j.mesa.rel.rod || !podeEditar() || j.status === "encerrado") return;
    const ex = BQ.relExato(j);
    if (ex.rest <= 0) { BQ.relPor(j, { rod: false, rest: 0 }); toast("Fim do tempo do " + BQ.nomeQ(j.mesa.q || periodoSel || "") + "."); salvarSumula(true); }
    else if (ex.p <= 0) { BQ.relPor(j, { rod: false, p: 0 }); toast("Violação de 24 segundos: posse para o adversário."); salvarSumula(true); }
  }, 250);
  // barra do relógio: fica presa no topo da súmula (não precisa rolar para iniciar/parar)
  let relAjuste = false;
  function barraRelogio(j, ed, fim) {
    const r = BQ.relDe(j), q = (j.mesa && j.mesa.q) || periodoSel || ultimoPeriodo(j), dur = BQ.duracaoQ(q);
    const acao = (fn, msg) => () => { garantirMesaJ(j); fn(); if (msg) toast(msg); salvarSumula(true); };
    const w = h("div", { class: "t-relbar" + (r.rod ? " rod" : "") },
      h("div", { class: "t-relq" }, h("small", { text: BQ.nomeQ(q) }), h("b", { class: "t-cron-v", text: BQ.fmtRel(r.rest) })),
      h("div", { class: "t-rel24" }, h("small", { text: "Posse" }), h("b", { class: "bq-24-v" + (r.p <= 5 ? " alerta" : ""), text: String(r.p) })),
      ed && !fim && h("div", { class: "t-relb" },
        h("button", { type: "button", class: "t-relgo" + (r.rod ? " parar" : ""), onclick: acao(() => r.rod ? pararCron() : iniciarCron()) }, r.rod ? "⏸ Parar" : "▶ Iniciar"),
        h("button", { type: "button", class: "ghost t-mini", onclick: acao(() => cron.posse(24)) }, "24"),
        h("button", { type: "button", class: "ghost t-mini", onclick: acao(() => cron.posse(14)) }, "14"),
        h("button", { type: "button", class: "ghost t-mini", "aria-pressed": String(relAjuste), title: "Zerar, reiniciar ou ajustar o tempo", onclick: () => { relAjuste = !relAjuste; render(); } }, "⚙")));
    if (ed && !fim && relAjuste) {
      const aj = d => acao(() => BQ.relPor(j, { rest: Math.min(dur, Math.max(0, BQ.relExato(j).rest + d)) }));
      w.append(h("div", { class: "t-relaj" },
        h("button", { type: "button", class: "ghost t-mini", onclick: () => perguntar("Reiniciar o " + BQ.nomeQ(q) + " do começo (" + BQ.fmtRel(dur) + ")? O relógio fica parado.", acao(() => BQ.relPor(j, { rest: dur, rod: false, p: 24 }), "Relógio voltou para " + BQ.fmtRel(dur) + "."), "Reiniciar") }, "⏮ Reiniciar o período (" + BQ.fmtRel(dur) + ")"),
        h("button", { type: "button", class: "ghost t-mini", onclick: () => perguntar("Levar o relógio a 00:00? Ele fica parado.", acao(() => BQ.relPor(j, { rest: 0, rod: false }), "Relógio zerado (00:00)."), "Zerar") }, "⏹ Zerar (00:00)"),
        h("div", { class: "t-linha" }, h("span", { class: "cap", text: "Ajustar:" }), [-60, -10, -1, 1, 10, 60].map(d => h("button", { type: "button", class: "ghost t-mini", onclick: aj(d) }, (d > 0 ? "+" : "−") + (Math.abs(d) >= 60 ? "1 min" : Math.abs(d) + " s")))),
        h("label", { class: "t-lbl" }, "Colocar o tempo (mm:ss)", h("input", { type: "text", inputmode: "numeric", placeholder: BQ.fmtRel(r.rest), onchange: e => { const m = String(e.target.value).trim().match(/^(\d{1,2})(?::(\d{1,2}))?$/); if (!m) { toast("Use o formato mm:ss, por exemplo 04:35."); return; } const seg = m[2] != null ? (+m[1]) * 60 + (+m[2]) : (+m[1]) * 60; acao(() => BQ.relPor(j, { rest: Math.min(dur, seg) }), "Relógio em " + BQ.fmtRel(Math.min(dur, seg)) + ".")(); } })),
        h("p", { class: "cap", text: "O tempo fica guardado no jogo: todos os aparelhos, o Ao vivo e o placar da live mostram o mesmo relógio, mesmo com a súmula fechada." })));
    }
    return w;
  }

  function encerrarBasquete(j) {
    const r = C.resultadoBasquete({ ...j, status: "encerrado" });
    if (r.empate && j.fase === "mata") { toast("Empate no mata-mata: use prorrogação ou bola de ouro."); return; }
    perguntar(r.empate ? "Encerrar com empate (" + r.pa + " x " + r.pb + ")?" : "Encerrar o jogo com vitória de " + eqNome(r.venc) + " (" + r.pa + " x " + r.pb + ")?", () => {
      // a súmula pode ter sido trocada por um retrato novo do servidor enquanto a pergunta estava aberta: usa a atual
      if (sumulaLocal && sumulaLocal.id === j.id) j = sumulaLocal;
      j.status = "encerrado"; j.venc = r.venc; pararCron();
      if (!(j.fiba && j.fiba.fim)) { const d = new Date(); j.fiba = { ...(j.fiba || {}), fim: String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") }; }
      salvarSumula(true);
    }, "Encerrar");
  }

  /* ---------- estatísticas ---------- */
  /* ---------- ⭐ Highlights (automáticos, das súmulas) ---------- */
  let hlFiltro = "tudo";
  const dadosHL = (hl, rot) => ({ T: { ...T }, esporte, marca: marcaT() || ctx.marca || {}, fotoDe: fotoArte, pats: PAT.paraArtes(), hashtags: ctx.midias ? ctx.midias.hashtags || "" : "",
    rot, sub: HL.rotuloFiltro(T, jogos, hl.filtro) === "Todo o torneio" ? (hl.js.length + (hl.js.length === 1 ? " jogo" : " jogos")) : HL.rotuloFiltro(T, jogos, hl.filtro) });
  const rotHL = f => !f || f === "tudo" ? "do torneio" : f === "ultimo" || f.startsWith("d:") ? "do dia" : "da etapa";
  async function guardarHL(artes, chave) {
    for (const a of artes) await guardarArquivo({ db, fs: ctx.fs, app: ctx.midias.app, file: new File([a.blob], (a.titulo || "highlights").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase().slice(0, 70) + ".jpg", { type: "image/jpeg" }), titulo: a.titulo, torneio: { id: T.id, nome: T.nome }, autor: ctx.autor ? ctx.autor() : null,
      extra: { auto: "highlights", chave: chave || null, arte: a.tipo, legenda: a.legenda } });
  }
  // fim de jogo: se o dia (ou a etapa, ou o torneio) acabou, o aparelho de quem encerrou monta os highlights e guarda em Mídias (uma vez cada)
  async function highlightsAutomaticos(j) {
    if (!ctx.midias || ctx.highlights === false || T.artesAuto === false || T.hlAuto === false || !podeEditar() || j.wo) return;
    const js = jogos.map(z => z.id === j.id ? j : z); if (!js.find(z => z.id === j.id)) js.push(j);
    for (const mk of HL.marcosCompletos(T, js, j)) {
      if ((T.hlArtes || {})[mk.chave]) continue;
      try {
        const hl = HL.calcular({ T, jogos: js, esporte, filtro: mk.filtro }); if (!hl.js.length) continue;
        const artes = await SOC.gerarHighlights({ ...dadosHL(hl, mk.rot), sub: HL.rotuloFiltro(T, js, mk.filtro) === "Todo o torneio" ? hl.js.length + " jogos" : HL.rotuloFiltro(T, js, mk.filtro) }, hl); if (!artes.length) continue;
        await setDoc(ref(), { hlArtes: { [mk.chave]: Date.now() } }, { merge: true });
        await guardarHL(artes, mk.chave); toast("⭐ Highlights " + mk.rot + " prontos na aba Mídias (MVP, seleção, prêmios e equipes).");
      } catch (e) { console.error(e); }
    }
  }
  function telaHighlights() {
    const w = h("div", { class: "t-col hl" }), ops = HL.filtros(T, jogos);
    if (!ops.find(o => o.v === hlFiltro)) hlFiltro = "tudo";
    const hl = HL.calcular({ T, jogos, esporte, filtro: hlFiltro });
    w.append(h("div", { class: "t-linha" }, h("select", { "aria-label": "Período dos highlights", onchange: e => { hlFiltro = e.target.value; render(); } }, ops.map(o => h("option", { value: o.v, selected: o.v === hlFiltro }, o.t))),
      h("span", { class: "cap", text: hl.js.length ? hl.js.length + (hl.js.length === 1 ? " jogo encerrado" : " jogos encerrados") + " · tudo calculado sozinho pelas súmulas" : "" })));
    if (!hl.js.length) { w.append(h("div", { class: "t-card" }, h("h3", { text: "⭐ Highlights" }), h("p", { class: "cap", text: "Os destaques das equipes e dos jogadores aparecem sozinhos assim que houver jogos encerrados." }))); return w; }
    const fotoMini = (a, cls) => { const f = fotoAtl(a.id); return f ? h("img", { class: cls || "hl-foto", src: f, alt: "" }) : h("span", { class: (cls || "hl-foto") + " hl-ini", text: (a.nome || "?").trim().slice(0, 1).toUpperCase() }); };
    const escMini = e => e && e.escudo ? h("img", { class: "t-esc", src: e.escudo, alt: "" }) : null;
    const rot = rotHL(hlFiltro);
    // PDF: os cartões desta tela como imagem (igual ao app) + as artes para as redes
    const btPdf = h("button", { type: "button", class: "t-mini", onclick: async () => {
      if (btPdf.disabled) return; btPdf.disabled = true; const txt0 = btPdf.textContent;
      try {
        btPdf.textContent = "Montando as artes…";
        let artes = []; try { artes = await SOC.gerarHighlights({ ...dadosHL(hl, rot), sub: HL.rotuloFiltro(T, jogos, hlFiltro) }, hl); } catch (e) { console.error(e); }
        const m = marcaT() || {}, filt = HL.rotuloFiltro(T, jogos, hlFiltro);
        await HL.pdfTela(w, { titulo: T.nome, sub: filt + " · " + hl.js.length + (hl.js.length === 1 ? " jogo encerrado" : " jogos encerrados"), logo: m.logo || null, artes,
          arquivo: ("highlights-" + T.nome + "-" + filt).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase(),
          onProg: p => { btPdf.textContent = "Gerando PDF… " + Math.round(p * 100) + "%"; } });
        toast("PDF dos highlights pronto.");
      } catch (e) { console.error(e); toast("Não deu para gerar o PDF."); }
      btPdf.disabled = false; btPdf.textContent = txt0;
    } }, "📄 PDF dos Highlights");
    w.append(h("div", { class: "t-linha" }, btPdf, h("span", { class: "cap", text: "O PDF sai com os cartões desta tela, iguais ao app, e as artes para as redes." })));
    // MVP em destaque
    const mvp = hl.premios.find(p => p.chave === "mvp");
    if (mvp) { const a = mvp.a;
      w.append(h("div", { class: "t-card hl-mvp", style: "--hc:" + (a.e.cor1 || "var(--accent,#1597dc)") },
        h("div", { class: "hl-mvp-foto" }, fotoMini(a, "hl-fotog")),
        h("div", { class: "hl-mvp-txt" }, h("span", { class: "hl-tag", text: "👑 " + (BIR ? "Craque " : "MVP ") + rot }), h("h3", { text: a.nome + (a.cap ? " (C)" : "") }), h("p", { class: "hl-eq" }, escMini(a.e), a.e.nome),
          h("div", { class: "hl-nums" }, [[(a.p / a.jogos).toFixed(1).replace(".", ","), "pts/jogo"], ...(BIR ? [[a.b, "bloqueios"]] : a.reb ? [[(a.reb / a.jogos).toFixed(1).replace(".", ","), "reb/jogo"]] : [[a.c3, "bolas de 3"]]), [a.as, "assist."], [a.jogos, a.jogos === 1 ? "jogo" : "jogos"]].map(([v, t]) => h("div", null, h("b", { text: v }), h("small", { text: t })))),
          mvp.seg.length ? h("p", { class: "cap", text: "Na sequência: " + mvp.seg.map(z => z.a.nome + " (" + z.val + ")").join(" · ") }) : null)));
    }
    // seleção
    if (hl.selecao.length > 1) w.append(h("div", { class: "t-card" }, h("h3", { text: "⭐ Seleção " + rot }), h("p", { class: "cap", text: "Os " + hl.selecao.length + " melhores índices por jogo (quem jogou pelo menos " + hl.minJ + (hl.minJ === 1 ? " jogo" : " jogos") + "). " + HL.FORMULA[BIR ? "biribol" : "basquete"] + "." }),
      h("div", { class: "hl-sel" }, hl.selecao.map((a, i) => h("div", { class: "hl-selc" + (i === 0 ? " mvp" : ""), style: "--hc:" + (a.e.cor1 || "var(--accent,#1597dc)") }, fotoMini(a, "hl-fotom"), h("b", { text: a.nome }), h("span", { class: "hl-eq" }, escMini(a.e), a.e.nome),
        h("small", { text: (a.p / a.jogos).toFixed(1).replace(".", ",") + " pts/j · índice " + a.idxpj.toFixed(1).replace(".", ",") }))))));
    // prêmios dos jogadores
    const outros = hl.premios.filter(p => p.chave !== "mvp");
    if (outros.length) w.append(h("div", { class: "t-card" }, h("h3", { text: "🏅 Prêmios dos jogadores" }),
      h("div", { class: "hl-prem" }, outros.map(p => h("div", { class: "hl-premc" }, h("span", { class: "hl-ic", text: p.ic }), h("div", { class: "hl-premt" }, h("small", { text: p.titulo }), h("b", { text: p.a.nome }), h("span", { class: "hl-eq" }, escMini(p.a.e), p.a.e.nome + " · " + p.sub),
        p.seg.length ? h("span", { class: "cap", text: "depois: " + p.seg.map(z => z.a.nome + " (" + z.val + ")").join(", ") }) : null), h("strong", { class: "hl-val", text: p.val }))))));
    // equipes
    if (hl.premEq.length) w.append(h("div", { class: "t-card" }, h("h3", { text: "🛡 Prêmios das equipes" }),
      h("div", { class: "hl-prem" }, hl.premEq.map(p => h("div", { class: "hl-premc" }, h("span", { class: "hl-ic", text: p.ic }), h("div", { class: "hl-premt" }, h("small", { text: p.titulo }), h("b", null, eqTag(p.E.e.id)), h("span", { class: "cap", text: p.sub })), h("strong", { class: "hl-val", text: p.val }))))));
    w.append(h("div", { class: "t-card" }, h("h3", { text: "📋 Highlights de cada equipe" }),
      h("div", { class: "hl-eqs" }, hl.equipes.map(E => h("div", { class: "hl-eqc", style: "--hc:" + (E.e.cor1 || "var(--accent,#1597dc)") },
        h("div", { class: "hl-eqtop" }, h("span", { class: "hl-pos", text: E.pos + "º" }), eqTag(E.e.id), h("span", { class: "hl-forma" }, E.forma.map(r => h("i", { class: "f" + r, text: r })))),
        h("p", { class: "cap", text: E.v + " vitória(s), " + E.d + " derrota(s)" + (E.emp ? ", " + E.emp + " empate(s)" : "") + " · " + E.ppj.toFixed(1).replace(".", ",") + " feitos e " + E.cpj.toFixed(1).replace(".", ",") + " sofridos por jogo" }),
        E.destaque && h("div", { class: "hl-dest" }, fotoMini(E.destaque), h("div", null, h("small", { text: "Destaque da equipe" }), h("b", { text: E.destaque.nome }), h("span", { class: "cap", text: E.destaque.p + " pts em " + E.destaque.jogos + (E.destaque.jogos === 1 ? " jogo" : " jogos") + (E.outros.length ? " · depois: " + E.outros.map(a => a.nome).join(", ") : "") }))),
        E.maiorVit && h("p", { class: "cap", text: "Melhor vitória: " + E.maiorVit.pf + " x " + E.maiorVit.pc + " (" + HL.nomeJogo(T, E.maiorVit.j) + ")" }),
        E.fortes.length ? h("ul", { class: "hl-fortes" }, E.fortes.map(t => h("li", { text: t }))) : null)))));
    // momentos
    if (hl.momentos.length) w.append(h("div", { class: "t-card" }, h("h3", { text: "🎬 Momentos dos jogos" }),
      h("div", { class: "hl-mom" }, hl.momentos.map(m => { const r = m.r, pl = BIR ? r.sa + " x " + r.sb + " (sets)" : r.pa + " x " + r.pb;
        return h("button", { type: "button", class: "hl-momc", onclick: () => abrirSumula(m.j.id) }, h("span", { class: "hl-ic", text: m.ic }), h("div", null, h("small", { text: m.titulo }), h("b", { text: HL.nomeJogo(T, m.j) + " · " + pl }), m.txt ? h("span", { class: "cap", text: m.txt }) : null, h("span", { class: "cap", text: [m.j.faseNome, quandoCurto(m.j)].filter(Boolean).join(" · ") })));
      }))));
    // artes
    const chave = "hl:" + T.id + ":" + HL.assinatura(hl);
    w.append(SOC.painelArtes({ chave, toast, titulo: "📸 Artes dos highlights para as redes (MVP, seleção, prêmios e equipes)", gerar: x => SOC.gerarHighlights(x, hl), dados: () => dadosHL(hl, rot), guardar: podeEditar() && ctx.midias ? artes => guardarHL(artes, null) : null }));
    if (podeEditar() && ctx.midias) w.append(h("label", { class: "t-chk" }, h("input", { type: "checkbox", checked: T.hlAuto !== false && T.artesAuto !== false, onchange: e => setDoc(ref(), { hlAuto: e.target.checked, ...(e.target.checked ? { artesAuto: true } : {}) }, { merge: true }).catch(er => { console.error(er); toast("Não deu para salvar."); }) }),
      " Ao fim de cada dia de jogos (e do torneio), montar os highlights sozinho e guardar na aba Mídias"));
    return w;
  }

  function telaStats() {
    const w = h("div", { class: "t-col" });
    // relatório (PDF/Excel) com os mesmos números desta tela
    const rel = { titulo: (ctx.rotuloStats || "Estatísticas") + " · " + T.nome, sub: "", blocos: [] };
    const relBar = (titulo, cap, itens, extra) => rel.blocos.push({ t: "barras", titulo, cap, itens: itens.map(i => ({ nome: i.nome, sub: i.sub, v: i.v, txt: i.fmt != null ? i.fmt : i.v, extra: i.extra, hi: i.hi })), ...(extra || {}) });
    const fases = [...new Set(jogos.map(C.faseEstat))];
    const ordemF = C.ORDEM_FASES;
    fases.sort((a, b) => ordemF.indexOf(a) - ordemF.indexOf(b));
    w.append(h("div", { class: "t-linha" },
      h("select", { "aria-label": "Etapa", onchange: e => { filtroEtapa = e.target.value; render(); } }, h("option", { value: "todas" }, "Todas as etapas"), T.etapas.map((et, i) => h("option", { value: i, selected: String(i) === String(filtroEtapa) }, et.nome))),
      h("select", { "aria-label": "Fase", onchange: e => { filtroFase = e.target.value; render(); } }, h("option", { value: "todas" }, "Todas as fases"), fases.map(f => h("option", { value: f, selected: f === filtroFase }, f)))));
    const faseDe = C.faseEstat;
    const js = jogos.filter(j => !j.wo && j.status === "encerrado" && (filtroEtapa === "todas" || j.etapa === +filtroEtapa) && (filtroFase === "todas" || faseDe(j) === filtroFase));
    rel.sub = (filtroEtapa === "todas" ? "Todas as etapas" : (T.etapas[+filtroEtapa] || {}).nome) + " · " + (filtroFase === "todas" ? "todas as fases" : filtroFase);
    if (EQ) w.append(h("div", { class: "t-linha eqx-atalho" }, h("span", { class: "cap", text: "Estatísticas individuais:" }),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => { EQ.abrir({ modo: "equipe", torneio: T.id }); aba = "equipe"; ls.set("aba", aba); render(); } }, "🛡 De uma equipe"),
      h("button", { type: "button", class: "ghost t-mini", onclick: () => { EQ.abrir({ modo: "atleta", torneio: T.id }); aba = "equipe"; ls.set("aba", aba); render(); } }, "👤 De um jogador"),
      TQM && h("button", { type: "button", class: "ghost t-mini", onclick: () => { TQM.abrir({ torneio: T.id, vis: "rank" }); aba = "tempo"; ls.set("aba", aba); render(); } }, "⏱ Por tempo de quadra")));
    w.append(botoesRelatorio(rel, { toast, marca: marcaT(), X }));
    if (!js.length) { w.append(h("div", { class: "t-card" }, h("p", { class: "cap", text: "As estatísticas aparecem quando houver jogos encerrados." }))); }
    const sa = C.statsAtletas(js);
    const todosAtl = T.equipes.flatMap(e => (e.atletas || []).map(a => ({ ...a, nome: a.nome + capTag(e, a), eid: e.id, enome: e.nome, ...(sa[a.id] || { p: 0, b: 0, as: 0, jogos: 0 }) })));
    const jogaram = new Set(js.flatMap(j => [j.a, j.b]));
    // ===== estatísticas gerais =====
    if (js.length) {
      const fmt1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
      let totPts = 0, maiorEq = { v: -1 }, maiorVit = { v: -1 }, maiorInd = { v: -1 }, extras = 0, decididos = 0;
      js.forEach(j => {
        const r = res(j); totPts += r.pa + r.pb;
        [[j.a, r.pa], [j.b, r.pb]].forEach(([e, v]) => { if (v > maiorEq.v) maiorEq = { v, e, j }; });
        const dif = Math.abs(r.pa - r.pb); if (!r.empate && dif > maiorVit.v) maiorVit = { v: dif, j, r };
        Object.entries(j.stats || {}).forEach(([aid, st]) => { if ((st.p || 0) > maiorInd.v) maiorInd = { v: st.p || 0, aid, j }; });
        if (BIR) { if ((j.sets || []).length >= 3) extras++; }
        else if ((j.periodos || []).some(p => /^P|BO/.test(p.n))) extras++;
        if (!r.empate) decididos++;
      });
      const totB = Object.values(sa).reduce((t, x) => t + x.b, 0), totA = Object.values(sa).reduce((t, x) => t + x.as, 0);
      const descJ = j => eqNome(j.a) + " x " + eqNome(j.b);
      const ind = maiorInd.aid ? atletaDe(maiorInd.aid) : null;
      const tiles = [
        ["Jogos", js.length, "encerrados no filtro"],
        ["Pontos", totPts, "somando as duas equipes"],
        ["Média por jogo", fmt1(totPts / js.length), "pontos (as duas equipes)"],
        ["Média por equipe", fmt1(totPts / js.length / 2), "pontos por jogo"],
        ["Maior pontuação", maiorEq.v, maiorEq.e ? eqNome(maiorEq.e) + " · " + descJ(maiorEq.j) : "—"],
        ["Maior vitória", maiorVit.v >= 0 ? "+" + maiorVit.v : "—", maiorVit.j ? eqNome(maiorVit.r.venc) + " · " + maiorVit.r.pa + " x " + maiorVit.r.pb : "—"],
        [BIR ? "Maior pontuador num jogo" : "Cestinha de um jogo", maiorInd.v > 0 ? maiorInd.v : "—", ind ? ind.nome + " (" + ind.enome + ")" : "—"],
        [BIR ? "Jogos no tiebreak" : "Jogos com prorrogação", extras, Math.round(extras / js.length * 100) + "% dos jogos"],
        [BIR ? "Bloqueios" : "Tocos", totB, "média " + fmt1(totB / js.length) + " por jogo"],
        ["Assistências", totA, "média " + fmt1(totA / js.length) + " por jogo"]];
      if (!BIR) { const sm = k => Object.values(sa).reduce((t, x) => t + (x[k] || 0), 0), tro = sm("ro"), trd = sm("rd"), trb = sm("rb");
        if (tro + trd + trb > 0) tiles.push(["Rebotes", tro + trd, tro + " ofensivos · " + trd + " defensivos"], ["Roubadas de bola", trb, "média " + fmt1(trb / js.length) + " por jogo"]); }
      if (!BIR) tiles.push(["Empates", js.length - decididos, "na fase de classificação"]);
      rel.blocos.push({ t: "quadros", titulo: "Estatísticas gerais", itens: tiles.map(([a, b, c]) => [a, b, c]) });
      w.append(h("div", { class: "card" }, h("h3", { text: "Estatísticas gerais" }), h("p", { class: "cap", text: "Números do filtro escolhido acima" }),
        h("div", { class: "tiles" }, tiles.map(([a, b, c]) => h("div", { class: "tile" }, h("span", { text: a }), h("b", { text: b }), h("small", { text: c }))))));
      // média de pontos por fase
      const porFase = {};
      js.forEach(j => { const f = faseDe(j), r = res(j); const x = porFase[f] || (porFase[f] = { n: 0, p: 0 }); x.n++; x.p += r.pa + r.pb; });
      const fasesOrd = Object.keys(porFase).sort((a, b) => ordemF.indexOf(a) - ordemF.indexOf(b));
      if (fasesOrd.length > 1) {
        const mf = Math.max(...fasesOrd.map(f => porFase[f].p / porFase[f].n));
        relBar("Média de pontos por jogo, por fase", "Soma das duas equipes", fasesOrd.map(f => ({ nome: f, v: porFase[f].p / porFase[f].n, fmt: fmt1(porFase[f].p / porFase[f].n), extra: porFase[f].n + " jogos" })), { pos: false });
        w.append(h("div", { class: "card" }, h("h3", { text: "Média de pontos por jogo, por fase" }), h("p", { class: "cap", text: "Soma das duas equipes" }),
          barrasH(fasesOrd.map(f => ({ nome: f, v: Number(fmt1(porFase[f].p / porFase[f].n).replace(",", ".")), fmt: fmt1(porFase[f].p / porFase[f].n), extra: porFase[f].n + (porFase[f].n === 1 ? " jogo" : " jogos"), hi: porFase[f].p / porFase[f].n === mf })), "", false, true, true)));
      }
      // média de pontos de cada equipe (feitos e sofridos por jogo)
      const eqm = {};
      js.forEach(j => { const r = res(j); [[j.a, r.pa, r.pb], [j.b, r.pb, r.pa]].forEach(([e, pf, pc]) => { const x = eqm[e] || (eqm[e] = { n: 0, pf: 0, pc: 0 }); x.n++; x.pf += pf; x.pc += pc; }); });
      const eqOrd = Object.keys(eqm).sort((a, b) => eqm[b].pf / eqm[b].n - eqm[a].pf / eqm[a].n);
      relBar("Média de pontos de cada equipe", "Pontos feitos por jogo · ao lado, quantos sofre por jogo", eqOrd.map((e, i) => ({ nome: eqNome(e), v: eqm[e].pf / eqm[e].n, fmt: fmt1(eqm[e].pf / eqm[e].n), extra: "sofre " + fmt1(eqm[e].pc / eqm[e].n) + " · " + eqm[e].n + " jogos", hi: i === 0 })));
      w.append(h("div", { class: "card" }, h("h3", { text: "Média de pontos de cada equipe" }), h("p", { class: "cap", text: "Pontos feitos por jogo · ao lado, quantos sofre por jogo" }),
        barrasH(eqOrd.map((e, i) => ({ nome: eqNome(e), v: eqm[e].pf / eqm[e].n, fmt: fmt1(eqm[e].pf / eqm[e].n), extra: "sofre " + fmt1(eqm[e].pc / eqm[e].n) + " · " + eqm[e].n + (eqm[e].n === 1 ? " jogo" : " jogos"), hi: i === 0 })), "Sem dados ainda.", false, true)));
      // média de pontos de cada atleta (pontos ÷ jogos da equipe)
      const jogosEq = {}; js.forEach(j => { jogosEq[j.a] = (jogosEq[j.a] || 0) + 1; jogosEq[j.b] = (jogosEq[j.b] || 0) + 1; });
      const medAt = todosAtl.filter(a => jogosEq[a.eid]).map(a => ({ ...a, med: a.p / jogosEq[a.eid], nj: jogosEq[a.eid] })).sort((x, y) => y.med - x.med || x.nome.localeCompare(y.nome, "pt-BR"));
      relBar("Média de pontos de cada atleta", "Pontos por jogo da equipe", medAt.map((a, i) => ({ nome: a.nome, sub: a.enome, v: a.med, fmt: fmt1(a.med), extra: a.p + " pts em " + a.nj + " jogos", hi: i === 0 && a.med > 0 })), { limitePDF: 30 });
      const verTodos = ls.get("medias-todos") === "1";
      const lista = verTodos ? medAt : medAt.slice(0, 10);
      w.append(h("div", { class: "card" }, h("h3", { text: "Média de pontos de cada atleta" }),
        h("p", { class: "cap", text: "Pontos por jogo da equipe · " + (verTodos ? "todos os " + medAt.length + " atletas" : "os 10 melhores de " + medAt.length) }),
        barrasH(lista.map((a, i) => ({ nome: a.nome, sub: a.enome, v: a.med, fmt: fmt1(a.med), extra: a.p + " pts em " + a.nj + (a.nj === 1 ? " jogo" : " jogos"), hi: i === 0 && a.med > 0 })), "Sem atletas cadastrados.", false, true),
        medAt.length > 10 && h("button", { type: "button", class: "ghost t-mini", onclick: () => { ls.set("medias-todos", verTodos ? "0" : "1"); render(); } }, verTodos ? "Mostrar só os 10 melhores" : "Ver todos os atletas")));
    }
    // por equipe
    if (!equipeSel || !eqDe(equipeSel)) equipeSel = T.equipes[0] && T.equipes[0].id;
    const daEq = todosAtl.filter(a => a.eid === equipeSel).sort((x, y) => y.p - x.p || x.nome.localeCompare(y.nome, "pt-BR"));
    w.append(h("div", { class: "card" },
      h("h3", { text: "Pontuação por equipe" }),
      h("select", { "aria-label": "Equipe", class: "t-sel-eq", onchange: e => { equipeSel = e.target.value; render(); } }, T.equipes.map(e => h("option", { value: e.id, selected: e.id === equipeSel }, e.nome))),
      h("p", { class: "cap", text: "Do maior para o menor pontuador · " + (BIR ? "blq = bloqueios" : "toco") + ", ast = assistências" }),
      barrasH(daEq.map((a, i) => ({ nome: (a.num != null ? "#" + a.num + " " : "") + a.nome, v: a.p, extra: (BIR ? "" : (a.c3 || 0) + "×3 · " + (a.c2 || 0) + "×2 · " + (a.c1 || 0) + " LL · ") + a.b + (BIR ? " blq · " : " toco · ") + a.as + " ast" + (BIR ? "" : " · " + ((a.ro || 0) + (a.rd || 0)) + " reb · " + (a.rb || 0) + " rou"), hi: i === 0 && a.p > 0 })), "Sem atletas cadastrados.")));
    const comJogo = todosAtl.filter(a => jogaram.has(a.eid));
    const top10 = [...comJogo].sort((x, y) => y.p - x.p || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10);
    const bot10 = [...comJogo].sort((x, y) => x.p - y.p || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10);
    const lin = a => ({ nome: a.nome, sub: a.enome, v: a.p, extra: a.b + (BIR ? " blq · " : " toco · ") + a.as + " ast" });
    relBar("10 maiores pontuadores", "Geral do filtro escolhido", top10.map(lin)); relBar("10 menores pontuadores", "Entre atletas de equipes que jogaram", bot10.map(lin));
    w.append(h("div", { class: "card" }, h("h3", { text: "10 maiores pontuadores" }), h("p", { class: "cap", text: "Geral do filtro escolhido" }), barrasH(top10.map((a, i) => ({ ...lin(a), hi: i === 0 && a.p > 0 })), "Sem dados ainda.")));
    w.append(h("div", { class: "card" }, h("h3", { text: "10 menores pontuadores" }), h("p", { class: "cap", text: "Entre atletas de equipes que jogaram" }), barrasH(bot10.map(lin), "Sem dados ainda.", true)));
    if (!BIR) statsCestas(w, rel, js, todosAtl, relBar);
    if (!BIR) statsRebotes(w, rel, js, todosAtl, relBar);
    if (!BIR) statsMesa(w, rel, js, todosAtl, relBar);
    // pontos das equipes por fase
    const fasesTab = [...new Set(js.map(faseDe))].sort((a, b) => ordemF.indexOf(a) - ordemF.indexOf(b));
    const pts = {}; T.equipes.forEach(e => pts[e.id] = { geral: { pf: 0, pc: 0 } });
    js.forEach(j => { const r = res(j), f = faseDe(j);
      [[j.a, r.pa, r.pb], [j.b, r.pb, r.pa]].forEach(([e, pf, pc]) => { if (!pts[e]) return; const x = pts[e][f] || (pts[e][f] = { pf: 0, pc: 0 }); x.pf += pf; x.pc += pc; pts[e].geral.pf += pf; pts[e].geral.pc += pc; }); });
    const ord = T.equipes.filter(e => jogaram.has(e.id)).sort((a, b) => (pts[b.id].geral.pf - pts[b.id].geral.pc) - (pts[a.id].geral.pf - pts[a.id].geral.pc));
    const sal = x => x ? x.pf - x.pc : null, fmtS = v => v == null ? "–" : (v > 0 ? "+" : "") + v;
    relBar("Saldo de pontos das equipes", "Pontos feitos menos pontos tomados · geral", ord.map(e => ({ nome: e.nome, v: sal(pts[e.id].geral), fmt: fmtS(sal(pts[e.id].geral)) })), { saldo: true });
    rel.blocos.push({ t: "tabela", titulo: "Pontos feitos, tomados e saldo", cap: "PF = feitos · PT = tomados · por fase e geral",
      cab: ["Equipe", ...[...fasesTab, "Geral"].flatMap(f => [f + " PF", f + " PT", f + " Saldo"])], linhas: ord.map(e => [e.nome, ...[...fasesTab, "geral"].flatMap(f => { const x = pts[e.id][f]; return [x ? x.pf : "–", x ? x.pc : "–", fmtS(sal(x))]; })]) });
    w.append(h("div", { class: "card" }, h("h3", { text: "Saldo de pontos das equipes" }), h("p", { class: "cap", text: "Pontos feitos menos pontos tomados · geral" }), barrasSaldo(ord.map(e => ({ nome: e.nome, v: sal(pts[e.id].geral) })))));
    w.append(h("div", { class: "card" }, h("h3", { text: "Pontos feitos, tomados e saldo" }), h("p", { class: "cap", text: "PF = feitos · PT = tomados · por fase e geral" }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab t-tab-lg" },
        h("thead", null, h("tr", null, h("th", { class: "l", text: "Equipe" }), fasesTab.map(f => h("th", { colspan: 3, text: f })), h("th", { colspan: 3, text: "Geral" })),
          h("tr", { class: "t-subrow" }, h("th", null), [...fasesTab, "geral"].map(() => [h("th", { text: "PF" }), h("th", { text: "PT" }), h("th", { text: "Saldo" })]))),
        h("tbody", null, ord.map(e => h("tr", null, h("td", { class: "l", text: e.nome }), [...fasesTab, "geral"].map(f => { const x = pts[e.id][f]; return [h("td", { text: x ? x.pf : "–" }), h("td", { text: x ? x.pc : "–" }), h("td", { class: "saldo " + (sal(x) > 0 ? "pos" : sal(x) < 0 ? "neg" : ""), text: fmtS(sal(x)) })]; }))))))));
    // painel V/D por etapa
    const todosJ = jogos.filter(j => !j.wo && j.status === "encerrado" && (filtroFase === "todas" || faseDe(j) === filtroFase));
    const vd = {}; T.equipes.forEach(e => vd[e.id] = {});
    todosJ.forEach(j => { const r = res(j); [j.a, j.b].forEach(e => { if (!vd[e]) return; const x = vd[e][j.etapa] || (vd[e][j.etapa] = { v: 0, d: 0, e: 0 }); if (r.empate) x.e++; else if (r.venc === e) x.v++; else x.d++; }); });
    const tot = e => Object.values(vd[e]).reduce((s, x) => ({ v: s.v + x.v, d: s.d + x.d, e: s.e + x.e }), { v: 0, d: 0, e: 0 });
    const ordVD = [...T.equipes].sort((a, b) => tot(b.id).v - tot(a.id).v || tot(a.id).d - tot(b.id).d);
    const txVD = x => x ? x.v + "V " + x.d + "D" + (x.e ? " " + x.e + "E" : "") : "–";
    rel.blocos.push({ t: "tabela", titulo: "Painel de vitórias e derrotas", cap: "Por etapa e no total", cab: ["Equipe", ...T.etapas.map(et => et.nome), "Total"], linhas: ordVD.map(e => [e.nome, ...T.etapas.map((_, i) => txVD(vd[e.id][i])), txVD(tot(e.id))]) });
    // pontuação por atleta de cada equipe (todas as equipes no relatório)
    rel.blocos.push({ t: "tabela", titulo: "Pontuação dos atletas por equipe", cab: ["Atleta", "Equipe", "Nº", "Pontos", BIR ? "Bloqueios" : "Tocos", "Assist."], esq: [0, 1],
      linhas: [...todosAtl].sort((x, y) => x.enome.localeCompare(y.enome, "pt-BR") || y.p - x.p).map(a => [a.nome, a.enome, a.num ?? "", a.p, a.b, a.as]) });
    const cel = x => x ? h("td", { class: "vd" }, h("span", { class: "v", text: x.v + "V" }), " ", h("span", { class: "d", text: x.d + "D" }), x.e ? h("span", { class: "e", text: " " + x.e + "E" }) : null) : h("td", { text: "–" });
    w.append(h("div", { class: "card" }, h("h3", { text: "Painel de vitórias e derrotas" }), h("p", { class: "cap", text: "Por etapa e no total" + (filtroFase !== "todas" ? " · fase: " + filtroFase : "") }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab t-tab-lg" },
        h("thead", null, h("tr", null, h("th", { class: "l", text: "Equipe" }), T.etapas.map(et => h("th", { text: et.nome })), h("th", { text: "Total" }))),
        h("tbody", null, ordVD.map(e => h("tr", null, h("td", { class: "l", text: e.nome }), T.etapas.map((_, i) => cel(vd[e.id][i])), cel(tot(e.id)))))))));
    // comissão: técnico e capitão de cada equipe
    const comissao = T.equipes.map(e => { const cp = (e.atletas || []).find(a => a.id === e.capitao); return [e.nome, e.tecnico || "–", cp ? "nº " + (cp.num ?? "–") + " " + cp.nome : "–"]; });
    if (comissao.some(l => l[1] !== "–" || l[2] !== "–")) {
      w.append(h("div", { class: "card" }, h("h3", { text: "Técnicos e capitães" }),
        h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, h("th", { class: "l", text: "Equipe" }), h("th", { class: "l", text: "Técnico" }), h("th", { class: "l", text: "Capitão" }))),
          h("tbody", null, comissao.map(l => h("tr", null, l.map(v => h("td", { class: "l", text: v })))))))));
      rel.blocos.push({ t: "tabela", titulo: "Técnicos e capitães", cab: ["Equipe", "Técnico", "Capitão"], esq: [0, 1, 2], linhas: comissao });
    }
    // arbitragem: jogos apitados por árbitro (1º e 2º)
    { const porArb = {};
      jogos.filter(j => (filtroEtapa === "todas" || j.etapa === +filtroEtapa) && (filtroFase === "todas" || faseDe(j) === filtroFase) && j.arbitros && !j.wo)
        .forEach(j => [["a1", 0], ["a2", 1]].forEach(([k, i]) => { const n = (j.arbitros[k] || "").trim(); if (!n) return; const P = porArb[n.toLowerCase()] || (porArb[n.toLowerCase()] = { nome: n, c: [0, 0] }); P.c[i]++; }));
      const la = Object.values(porArb).sort((x, y) => (y.c[0] + y.c[1]) - (x.c[0] + x.c[1]) || x.nome.localeCompare(y.nome, "pt-BR")).map(P => [P.nome, P.c[0], P.c[1], P.c[0] + P.c[1]]);
      if (la.length) {
        w.append(h("div", { class: "card" }, h("h3", { text: "Arbitragem" }), h("p", { class: "cap", text: "Jogos de cada árbitro como 1º e 2º árbitro" }),
          h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, h("th", { class: "l", text: "Árbitro" }), h("th", { text: "1º árbitro" }), h("th", { text: "2º árbitro" }), h("th", { text: "Jogos" }))),
            h("tbody", null, la.map(l => h("tr", null, h("td", { class: "l", text: l[0] }), h("td", { text: l[1] }), h("td", { text: l[2] }), h("td", { text: l[3] }))))))));
        rel.blocos.push({ t: "tabela", titulo: "Arbitragem", cap: "Jogos de cada árbitro como 1º e 2º árbitro", cab: ["Árbitro", "1º árbitro", "2º árbitro", "Jogos"], esq: [0], linhas: la });
      } }
    // disciplina: cartões e sanções do filtro escolhido (biribol)
    if (BIR) {
      const jsF = jogos.filter(j => (filtroEtapa === "todas" || j.etapa === +filtroEtapa) && (filtroFase === "todas" || faseDe(j) === filtroFase));
      const porEq = {}, lista = [];
      jsF.forEach(j => (j.sancoes || []).forEach(x => {
        const eid = j[x.l], e = eqDe(eid); if (!e) return;
        const P = porEq[eid] || (porEq[eid] = { nome: e.nome, adv: 0, amarelo: 0, vermelho: 0, desq: 0, advDemora: 0, penDemora: 0 }); P[x.tipo] = (P[x.tipo] || 0) + 1;
        if (x.tipo === "amarelo" || x.tipo === "vermelho" || x.tipo === "desq") { const a = (e.atletas || []).find(y => y.id === x.quem);
          lista.push([x.tipo === "amarelo" ? "Amarelo" : x.tipo === "desq" ? "Amarelo + Vermelho" : "Vermelho", x.quem === "tec" ? "Técnico" + (e.tecnico ? " " + e.tecnico : "") : x.quem === "com" ? "Comissão técnica" : a ? "nº " + (a.num ?? "–") + " " + a.nome + capTag(e, a) : "?", e.nome, eqNome(j[x.l === "a" ? "b" : "a"]), j.faseNome || "", (x.set < 2 ? (x.set + 1) + "º set" : "Tiebreak") + " · " + (x.placar || "")]); }
      }));
      const ordD = Object.values(porEq).sort((x, y) => y.desq - x.desq || y.vermelho - x.vermelho || y.amarelo - x.amarelo || x.nome.localeCompare(y.nome, "pt-BR"));
      const DQ = LIGA_CART || ordD.some(x => x.desq); // coluna "amarelo + vermelho" (fora da etapa)
      w.append(h("div", { class: "card" }, h("h3", { text: "Cartões e disciplina" }), h("p", { class: "cap", text: "Advertências, cartões e sanções por demora do filtro escolhido" }),
        ordD.length ? [h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, h("th", { class: "l", text: "Equipe" }), h("th", { text: "Advert." }), h("th", { text: "🟨" }), h("th", { text: "🟥" }), DQ && h("th", { title: "Amarelo + vermelho juntos", text: "🟨🟥" }), h("th", { text: "Demora" }))),
          h("tbody", null, ordD.map(x => h("tr", null, h("td", { class: "l", text: x.nome }), h("td", { text: x.adv }), h("td", { text: x.amarelo }), h("td", { text: x.vermelho }), DQ && h("td", { text: x.desq }), h("td", { text: x.advDemora + x.penDemora })))))),
          lista.length && h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, ["Cartão", "Quem", "Equipe", "Adversário", "Fase", "Momento"].map((c, i) => h("th", { class: i < 4 ? "l" : null, text: c })))),
            h("tbody", null, lista.map(l => h("tr", null, l.map((v, i) => h("td", { class: (i < 4 ? "l" : "") + (i === 0 ? (v === "Amarelo" ? " t-am" : " t-vm") : "") || null, text: v }))))))) ]
          : h("p", { class: "cap", text: "Nenhuma sanção registrada." })));
      rel.blocos.push({ t: "tabela", titulo: "Cartões por equipe", cab: ["Equipe", "Advertências", "Amarelos", "Vermelhos", ...(DQ ? ["Amarelo + Vermelho"] : []), "Demora"], linhas: ordD.map(x => [x.nome, x.adv, x.amarelo, x.vermelho, ...(DQ ? [x.desq] : []), x.advDemora + x.penDemora]) });
      rel.blocos.push({ t: "tabela", titulo: "Cartões aplicados", cab: ["Cartão", "Quem", "Equipe", "Adversário", "Fase", "Momento"], esq: [0, 1, 2, 3, 4], linhas: lista });
    }
    return w;
  }

  // basquete: cestas de 3, de 2 e lances livres (por atleta e por equipe)
  function statsCestas(w, rel, js, todosAtl, relBar) {
    const comC = todosAtl.filter(a => (a.c1 || 0) + (a.c2 || 0) + (a.c3 || 0) > 0);
    if (!comC.length) return;
    const E = {};
    comC.forEach(a => { const y = E[a.eid] || (E[a.eid] = { nome: a.enome, c3: 0, c2: 0, c1: 0 }); y.c3 += a.c3 || 0; y.c2 += a.c2 || 0; y.c1 += a.c1 || 0; });
    const jogosEq = id => js.filter(j => j.a === id || j.b === id).length || 1, f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
    const cab = ["Equipe", "Cestas de 3", "Pontos de 3", "Cestas de 2", "Pontos de 2", "Lances livres", "3 por jogo"];
    const linhas = Object.entries(E).sort((x, y) => y[1].c3 - x[1].c3 || x[1].nome.localeCompare(y[1].nome, "pt-BR")).map(([id, y]) => [y.nome, y.c3, y.c3 * 3, y.c2, y.c2 * 2, y.c1, f1(y.c3 / jogosEq(id))]);
    const top = (k, rot) => [...comC].filter(a => a[k]).sort((x, y) => y[k] - x[k] || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10)
      .map((a, i) => ({ nome: a.nome, sub: a.enome, v: a[k], fmt: a[k], extra: rot(a), hi: i === 0 }));
    const t3 = top("c3", a => (a.c3 * 3) + " pts de 3 · " + a.p + " pts no total"), t2 = top("c2", a => (a.c2 * 2) + " pts de 2"), t1 = top("c1", a => a.c1 + " pts de lance livre");
    w.append(h("div", { class: "card" }, h("h3", { text: "Cestas de 3, de 2 e lances livres" }), h("p", { class: "cap", text: "Por equipe, no filtro escolhido · lances livres = convertidos" }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, cab.map((c, i) => h("th", { class: i ? null : "l", text: c })))),
        h("tbody", null, linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: i ? null : "l", text: v })))))))));
    rel.blocos.push({ t: "tabela", titulo: "Cestas de 3, de 2 e lances livres por equipe", cab, linhas });
    [["Mais cestas de 3", t3], ["Mais cestas de 2", t2], ["Mais lances livres convertidos", t1]].forEach(([tit, it]) => {
      w.append(h("div", { class: "card" }, h("h3", { text: tit }), h("p", { class: "cap", text: "10 primeiros do filtro escolhido" }), barrasH(it, "Sem dados ainda.", false, false)));
      relBar(tit, "10 primeiros do filtro escolhido", it);
    });
  }
  // basquete: rebotes ofensivos (ro), defensivos (rd) e roubadas de bola (rb) marcados por atleta na súmula
  function statsRebotes(w, rel, js, todosAtl, relBar) {
    const com = todosAtl.filter(a => (a.ro || 0) + (a.rd || 0) + (a.rb || 0) > 0);
    if (!com.length) return;
    const E = {}, f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ",");
    com.forEach(a => { const y = E[a.eid] || (E[a.eid] = { nome: a.enome, ro: 0, rd: 0, rb: 0 }); y.ro += a.ro || 0; y.rd += a.rd || 0; y.rb += a.rb || 0; });
    const jogosEq = id => js.filter(j => j.a === id || j.b === id).length || 1;
    const cab = ["Equipe", "Reb. ofensivos", "Reb. defensivos", "Rebotes", "Rebotes por jogo", "Roubadas", "Roubadas por jogo"];
    const linhas = Object.entries(E).sort((x, y) => (y[1].ro + y[1].rd) - (x[1].ro + x[1].rd) || x[1].nome.localeCompare(y[1].nome, "pt-BR")).map(([id, y]) => [y.nome, y.ro, y.rd, y.ro + y.rd, f1((y.ro + y.rd) / jogosEq(id)), y.rb, f1(y.rb / jogosEq(id))]);
    const top = (fv, rot) => [...com].filter(a => fv(a) > 0).sort((x, y) => fv(y) - fv(x) || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10)
      .map((a, i) => ({ nome: a.nome, sub: a.enome, v: fv(a), fmt: fv(a), extra: rot(a), hi: i === 0 }));
    const tR = top(a => (a.ro || 0) + (a.rd || 0), a => (a.ro || 0) + " of. · " + (a.rd || 0) + " def."), tO = top(a => a.ro || 0, a => (a.rd || 0) + " defensivos"), tD = top(a => a.rd || 0, a => (a.ro || 0) + " ofensivos"), tB = top(a => a.rb || 0, a => a.p + " pts · " + (a.as || 0) + " ast");
    w.append(h("div", { class: "card" }, h("h3", { text: "Rebotes e roubadas de bola" }), h("p", { class: "cap", text: "Por equipe, no filtro escolhido" }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, cab.map((c, i) => h("th", { class: i ? null : "l", text: c })))),
        h("tbody", null, linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: i ? null : "l", text: v })))))))));
    rel.blocos.push({ t: "tabela", titulo: "Rebotes e roubadas de bola por equipe", cab, linhas });
    [["Mais rebotes", tR], ["Mais rebotes ofensivos", tO], ["Mais rebotes defensivos", tD], ["Mais roubadas de bola", tB]].forEach(([tit, it]) => { if (!it.length) return;
      w.append(h("div", { class: "card" }, h("h3", { text: tit }), h("p", { class: "cap", text: "10 primeiros do filtro escolhido" }), barrasH(it, "Sem dados ainda.", false, false)));
      relBar(tit, "10 primeiros do filtro escolhido", it);
    });
  }
  // basquete: faltas, lances livres, tempos, exclusões e desqualificações (vem da mesa de cada jogo)
  function statsMesa(w, rel, js, todosAtl, relBar) {
    const rs = js.map(j => [j, BQ.resumo(j)]).filter(x => x[1]);
    if (!rs.length) return;
    const A = {}, E = {}, ocorr = [], f1 = v => (Math.round(v * 10) / 10).toFixed(1).replace(".", ","), pct = (c, t) => t ? Math.round(100 * c / t) + "%" : "–";
    rs.forEach(([j, r]) => {
      Object.entries(r.atl).forEach(([aid, x]) => { const y = A[aid] || (A[aid] = { f: 0, T: 0, U: 0, D: 0, llc: 0, llt: 0, exc: 0, desq: 0, jm: 0 }); y.jm++;
        y.f += x.f || 0; y.T += x.T || 0; y.U += x.U || 0; y.D += x.D || 0; y.llc += x.llc || 0; y.llt += x.llt || 0;
        if (x.fora) { x.fora === "5 faltas" ? y.exc++ : y.desq++; const a = todosAtl.find(t => t.id === aid); ocorr.push([x.fora === "5 faltas" ? "5 faltas" : "Desqualificado", a ? (a.num != null ? "nº " + a.num + " " : "") + a.nome : "?", a ? a.enome : "", j.faseNome || ""]); } });
      ["a", "b"].forEach(l => { const e = r.eq[l], y = E[j[l]] || (E[j[l]] = { jogos: 0, f: 0, T: 0, U: 0, D: 0, llc: 0, llt: 0, tempos: 0, tec: 0 });
        y.jogos++; y.f += e.f; y.T += e.T; y.U += e.U; y.D += e.D; y.llc += e.llc; y.llt += e.llt; y.tempos += e.tempos; y.tec += e.tecC + e.tecB + e.tecD;
        if (e.tecFora) ocorr.push(["Técnico desqualificado", (eqDe(j[l]) || {}).tecnico || "Técnico", eqNome(j[l]), j.faseNome || ""]); });
    });
    const linE = Object.entries(E).map(([eid, y]) => ({ nome: eqNome(eid), ...y })).sort((x, y) => y.f / y.jogos - x.f / x.jogos || x.nome.localeCompare(y.nome, "pt-BR"));
    const cab = ["Equipe", "Jogos", "Faltas", "Por jogo", "Técn.", "Antidesp.", "Desq.", "Técnico/banco", "Lances livres", "Aprov.", "Tempos"];
    const linhas = linE.map(y => [y.nome, y.jogos, y.f, f1(y.f / y.jogos), y.T, y.U, y.D, y.tec, y.llc + "/" + y.llt, pct(y.llc, y.llt), y.tempos]);
    w.append(h("div", { class: "card" }, h("h3", { text: "Faltas, lances livres e tempos por equipe" }), h("p", { class: "cap", text: "Da mesa de " + rs.length + " jogo(s) · técnicas do técnico e do banco ficam à parte (não são faltas de equipe)" }),
      h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, cab.map((c, i) => h("th", { class: i ? null : "l", text: c })))),
        h("tbody", null, linhas.map(l => h("tr", null, l.map((v, i) => h("td", { class: i ? null : "l", text: v })))))))));
    rel.blocos.push({ t: "tabela", titulo: "Faltas, lances livres e tempos por equipe", cab, linhas });
    const at = id => todosAtl.find(t => t.id === id) || { nome: "?", enome: "" };
    const faltosos = Object.entries(A).filter(([, y]) => y.f).map(([id, y]) => ({ nome: at(id).nome, sub: at(id).enome, v: y.f, extra: [y.T && y.T + " técn.", y.U && y.U + " antid.", y.D && y.D + " desq.", y.exc && y.exc + "× 5 faltas"].filter(Boolean).join(" · ") }))
      .sort((x, y) => y.v - x.v || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10);
    const llOrd = Object.entries(A).filter(([, y]) => y.llt >= 4).map(([id, y]) => ({ nome: at(id).nome, sub: at(id).enome, v: Math.round(100 * y.llc / y.llt), fmt: pct(y.llc, y.llt), extra: y.llc + "/" + y.llt + " lances livres" }))
      .sort((x, y) => y.v - x.v || x.nome.localeCompare(y.nome, "pt-BR")).slice(0, 10);
    w.append(h("div", { class: "card" }, h("h3", { text: "Atletas com mais faltas" }), h("p", { class: "cap", text: "Total de faltas (pessoais, ofensivas, técnicas, antidesportivas e desqualificantes)" }), barrasH(faltosos.map((x, i) => ({ ...x, hi: i === 0 })), "Nenhuma falta registrada.", false, false)));
    w.append(h("div", { class: "card" }, h("h3", { text: "Aproveitamento nos lances livres" }), h("p", { class: "cap", text: "Atletas com pelo menos 4 tentativas" }), barrasH(llOrd.map((x, i) => ({ ...x, hi: i === 0 })), "Ainda não há atletas com 4 lances livres.")));
    relBar("Atletas com mais faltas", "Total de faltas", faltosos); relBar("Aproveitamento nos lances livres", "Pelo menos 4 tentativas", llOrd);
    if (ocorr.length) {
      w.append(h("div", { class: "card" }, h("h3", { text: "Exclusões e desqualificações" }),
        h("div", { class: "tablebox" }, h("table", { class: "t-tab" }, h("thead", null, h("tr", null, ["Ocorrência", "Quem", "Equipe", "Fase"].map(c => h("th", { class: "l", text: c })))),
          h("tbody", null, ocorr.map(l => h("tr", null, l.map((v, i) => h("td", { class: "l" + (i === 0 && v !== "5 faltas" ? " t-vm" : ""), text: v })))))))));
      rel.blocos.push({ t: "tabela", titulo: "Exclusões e desqualificações", cab: ["Ocorrência", "Quem", "Equipe", "Fase"], esq: [0, 1, 2, 3], linhas: ocorr });
    }
  }
  function barrasH(itens, vazio, inverso, decimal, semPos) {
    const box = h("div", { class: "hbars" });
    if (!itens.length) { box.append(h("p", { class: "cap", text: vazio })); return box; }
    const max = Math.max(1, ...itens.map(i => i.v));
    itens.forEach((it, i) => box.append(h("div", { class: "hb" + (it.hi ? " p1" : ""), title: it.nome + ": " + (it.fmt != null ? it.fmt : it.v) + (decimal ? " de média" : " pontos") },
      h("span", { class: "pos", style: "grid-row:1/3", text: semPos ? "" : (i + 1) + "º" }),
      h("span", { class: "nm" }, it.nome, it.sub && h("small", { class: "t-subnm", text: " · " + it.sub })),
      h("div", { class: "q" }, h("b", { text: it.fmt != null ? it.fmt : it.v }), h("small", { text: it.extra || "" })),
      h("div", { class: "trk" }, h("i", { style: "width:" + (it.v / max * 100) + "%" + (inverso ? ";opacity:.55" : "") })))));
    return box;
  }
  function barrasSaldo(itens) {
    const box = h("div", { class: "t-saldos" });
    if (!itens.length) { box.append(h("p", { class: "cap", text: "Sem jogos encerrados ainda." })); return box; }
    const max = Math.max(1, ...itens.map(i => Math.abs(i.v || 0)));
    itens.forEach(it => box.append(h("div", { class: "t-sl", title: it.nome + ": saldo " + (it.v > 0 ? "+" : "") + it.v },
      h("span", { class: "nm", text: it.nome }),
      h("div", { class: "t-sltrk" }, h("div", { class: "neg" }, it.v < 0 && h("i", { style: "width:" + (-it.v / max * 100) + "%" })), h("div", { class: "pos" }, it.v > 0 && h("i", { style: "width:" + (it.v / max * 100) + "%" }))),
      h("b", { class: it.v > 0 ? "pos" : it.v < 0 ? "neg" : "", text: (it.v > 0 ? "+" : "") + it.v }))));
    return box;
  }

  return { render, atualizarPermissao: () => render() };
}
