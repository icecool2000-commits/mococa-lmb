// ocorrencias.js – relato de ocorrências do jogo (mesmo arquivo nos 5 apps; no Mococa LMB em js/).
// Súmula do torneio: j.ocorr · placar à mão do treino/rachão (Ao vivo): E.manual.ocorr.
// Cada ocorrência: { id, tipo: "atleta"|"tecnico"|"equipe"|"geral", l: "a"|"b"|null, quem: aid|"tec"|"atec"|nome|null,
//   cat, txt, q (período), rel ("mm:ss" no relógio), placar ("12 x 10"), em (ms), por }
export const TIPOS = { atleta: "Atleta", tecnico: "Técnico / comissão", equipe: "Equipe", geral: "Geral" };
export const CATS = ["Lesão / atendimento", "Conduta antidesportiva", "Desrespeito à arbitragem", "Briga / agressão", "Reclamação / protesto", "Atraso / ausência",
  "Uniforme / equipamento", "Torcida", "Instalações / quadra", "Mesa / cronometragem", "Arbitragem", "Interrupção do jogo", "Outros"];
const COMISSAO = [["tec", "Técnico"], ["atec", "Assistente técnico"], ["fis", "Preparador físico"], ["med", "Médico / fisioterapeuta"], ["dir", "Dirigente"], ["outro", "Outro membro"]];
const hh = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

// texto de quem: equipes = { a: { nome, atletas:[{id,nome,num}], tecnico, atec }, b }
export function quemTxt(o, eqs) {
  const e = o.l ? eqs[o.l] || {} : null;
  if (o.tipo === "atleta") { const a = ((e && e.atletas) || []).find(x => x.id === o.quem); return a ? "nº " + (a.num ?? "–") + " " + a.nome : (o.quem || "Atleta"); }
  if (o.tipo === "tecnico") { const c = COMISSAO.find(x => x[0] === o.quem); return (c ? c[1] : "Comissão") + (o.quem === "tec" && e && e.tecnico ? " " + e.tecnico : o.quem === "atec" && e && e.atec ? " " + e.atec : o.nome ? " " + o.nome : ""); }
  if (o.tipo === "equipe") return "Equipe";
  return "—";
}
// linhas para PDF/Excel: [quando, tipo, equipe, quem, categoria, relato]
export function linhas(lista, eqs, nomeQ = q => q || "") {
  return (lista || []).slice().sort((x, y) => (x.em || 0) - (y.em || 0)).map(o => [
    [nomeQ(o.q), o.rel, o.placar && "placar " + o.placar, o.em && hh(o.em)].filter(Boolean).join(" · "),
    TIPOS[o.tipo] || o.tipo, o.l ? (eqs[o.l] || {}).nome || "" : "", quemTxt(o, eqs), o.cat || "", o.txt || ""]);
}
export function textoCompartilhar(lista, eqs, titulo, nomeQ) {
  const ls = linhas(lista, eqs, nomeQ);
  return "RELATO DE OCORRÊNCIAS" + (titulo ? "\n" + titulo : "") + "\n\n" + (ls.length ? ls.map((l, i) => (i + 1) + ". [" + l[0] + "] " + l[1] + (l[2] ? " · " + l[2] : "") + (l[3] && l[3] !== "—" ? " · " + l[3] : "") + (l[4] ? " · " + l[4] : "") + "\n   " + l[5]).join("\n") : "Nenhuma ocorrência registrada.");
}

let form = null;
// card na súmula / no Ao vivo do treino.
// o = { h, lista: () => array, gravar: novaLista => void, eqs, ed, toast, render, contexto: () => ({ q, rel, placar }), por, nomeQ, titulo }
export function painel(o) {
  const { h } = o, lista = o.lista() || [], eqs = o.eqs;
  if (!document.getElementById("oc-css")) { const st = document.createElement("style"); st.id = "oc-css"; st.textContent = CSS; document.head.append(st); }
  const w = h("section", { class: "oc", "aria-label": "Relato de ocorrências" });
  w.append(h("h3", { class: "oc-tit", text: "📝 Relato de ocorrências" + (lista.length ? " (" + lista.length + ")" : "") }),
    h("p", { class: "cap", text: "Registre o que aconteceu de fora do comum: por atleta, por técnico/comissão, por equipe ou geral (torcida, quadra, mesa). Sai no PDF e no Excel da súmula." }));
  if (o.ed) {
    if (!form) w.append(h("div", { class: "oc-tipos" }, Object.entries(TIPOS).map(([k, t]) => h("button", { type: "button", class: "ghost t-mini", onclick: () => { form = { tipo: k, l: k === "geral" ? null : "a", quem: k === "tecnico" ? "tec" : "", cat: "", txt: "", nome: "" }; o.render(); } }, "+ " + t))));
    else w.append(formulario(o));
  }
  if (!lista.length) { if (!o.ed) w.append(h("p", { class: "cap", text: "Nenhuma ocorrência registrada." })); return w; }
  const ul = h("ol", { class: "oc-lista" });
  lista.slice().sort((x, y) => (x.em || 0) - (y.em || 0)).forEach(oc => {
    const del = o.ed && h("button", { type: "button", class: "ghost t-mini", onclick: () => { if (!del.dataset.ok) { del.dataset.ok = 1; del.textContent = "Confirmar"; return; } o.gravar(lista.filter(x => x.id !== oc.id)); o.toast("Ocorrência apagada."); } }, "Apagar");
    const edt = o.ed && h("button", { type: "button", class: "ghost t-mini", onclick: () => { form = { ...oc }; o.render(); } }, "Editar");
    ul.append(h("li", { class: "oc-item oc-" + oc.tipo },
      h("div", { class: "oc-cab" }, h("b", { text: TIPOS[oc.tipo] + (oc.l ? " · " + ((eqs[oc.l] || {}).nome || "") : "") + (oc.tipo === "atleta" || oc.tipo === "tecnico" ? " · " + quemTxt(oc, eqs) : "") }),
        h("span", { class: "cap", text: [o.nomeQ ? o.nomeQ(oc.q) : oc.q, oc.rel, oc.placar && "placar " + oc.placar, oc.em && hh(oc.em)].filter(Boolean).join(" · ") })),
      oc.cat && h("span", { class: "oc-cat", text: oc.cat }), h("p", { class: "oc-txt", text: oc.txt }), o.ed && h("div", { class: "t-linha" }, edt, del)));
  });
  w.append(ul);
  if (navigator.clipboard) w.append(h("button", { type: "button", class: "ghost t-mini", onclick: () => { navigator.clipboard.writeText(textoCompartilhar(lista, eqs, o.titulo, o.nomeQ)).then(() => o.toast("Relato copiado."), () => o.toast("Não deu para copiar.")); } }, "📋 Copiar relato"));
  return w;
}
function formulario(o) {
  const { h } = o, f = form, eqs = o.eqs;
  const box = h("div", { class: "oc-form" }, h("b", { text: (f.id ? "Editar ocorrência · " : "Nova ocorrência · ") + TIPOS[f.tipo] }));
  if (f.tipo !== "geral") box.append(h("div", { class: "chips" }, ["a", "b"].map(l => h("button", { type: "button", "aria-pressed": String(f.l === l), onclick: () => { f.l = l; if (f.tipo === "atleta") f.quem = ""; o.render(); } }, (eqs[l] || {}).nome || l.toUpperCase()))));
  if (f.tipo === "atleta") {
    const ats = [...((eqs[f.l] || {}).atletas || [])].sort((x, y) => (x.num ?? 999) - (y.num ?? 999));
    box.append(ats.length ? h("select", { "aria-label": "Atleta", onchange: e => { f.quem = e.target.value; } }, h("option", { value: "", text: "Atleta…" }), ats.map(a => h("option", { value: a.id, selected: f.quem === a.id, text: "nº " + (a.num ?? "–") + " " + a.nome })))
      : h("input", { placeholder: "Nome do atleta", value: f.quem || "", oninput: e => { f.quem = e.target.value; } }));
  }
  if (f.tipo === "tecnico") {
    box.append(h("select", { "aria-label": "Quem", onchange: e => { f.quem = e.target.value; o.render(); } }, COMISSAO.map(([k, t]) => h("option", { value: k, selected: f.quem === k, text: t }))));
    if (f.quem !== "tec" && f.quem !== "atec") box.append(h("input", { placeholder: "Nome (opcional)", value: f.nome || "", oninput: e => { f.nome = e.target.value; } }));
  }
  box.append(h("select", { "aria-label": "Categoria", onchange: e => { f.cat = e.target.value; } }, h("option", { value: "", text: "Categoria (opcional)…" }), CATS.map(c => h("option", { value: c, selected: f.cat === c, text: c }))),
    h("textarea", { rows: 3, placeholder: "Relato: o que aconteceu, quem estava envolvido, decisão da arbitragem…", oninput: e => { f.txt = e.target.value; } }, f.txt || ""));
  box.append(h("div", { class: "t-linha" },
    h("button", { type: "button", onclick: () => {
      if (!(f.txt || "").trim()) { o.toast("Escreva o relato."); return; }
      if (f.tipo === "atleta" && !f.quem) { o.toast("Escolha o atleta."); return; }
      const lista = o.lista() || [], cx = f.id ? {} : (o.contexto ? o.contexto() || {} : {});
      const item = { ...f, txt: f.txt.trim(), ...(f.id ? {} : { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), em: Date.now(), por: o.por || null, q: cx.q || null, rel: cx.rel || null, placar: cx.placar || null }) };
      Object.keys(item).forEach(k => { if (item[k] === undefined || item[k] === "") item[k] = null; });
      form = null; o.gravar(f.id ? lista.map(x => x.id === f.id ? item : x) : [...lista, item]); o.toast("Ocorrência registrada.");
    } }, f.id ? "Salvar" : "Registrar"),
    h("button", { type: "button", class: "ghost", onclick: () => { form = null; o.render(); } }, "Cancelar")));
  return box;
}
export const CSS = `.oc{border:1px solid var(--line,#ccc);border-radius:12px;padding:10px 12px;margin:10px 0;display:flex;flex-direction:column;gap:8px}.oc-tit{margin:0;font-size:1.02em}
.oc-tipos{display:flex;flex-wrap:wrap;gap:6px}.oc-form{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:rgba(127,127,127,.08)}
.oc-form textarea{width:100%;box-sizing:border-box;font:inherit}.oc-lista{margin:0;padding-left:22px;display:flex;flex-direction:column;gap:8px}
.oc-item{padding:6px 0;border-bottom:1px dashed rgba(127,127,127,.3)}.oc-cab{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}
.oc-cat{display:inline-block;font-size:.78em;font-weight:700;padding:1px 8px;border-radius:999px;background:rgba(127,127,127,.15);margin:3px 0}.oc-txt{margin:2px 0 4px;white-space:pre-wrap}
.oc-atleta{--k:#2b6fd6}.oc-tecnico{--k:#9b3d0f}.oc-equipe{--k:#6b4bd6}.oc-geral{--k:#555}.oc-item .oc-cab b{color:var(--k)}`;
