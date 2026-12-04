"use strict";

/* =====================================================
   Minhas Contas
   ===================================================== */

/* ===== Configuração ===== */
const STORAGE_KEY = "minhas-contas-v1"; // mesma chave de antes: os dados que você já tem continuam valendo
const SCHEMA_VERSION = 2;
const MAX_LOG = 200;
const DIAS_AVISO_BACKUP = 30;
const MS_POR_DIA = 864e5;
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/* ===== Helpers ===== */
const $ = (sel) => document.querySelector(sel);

const brl = (valor) =>
  valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const rotulo = (n, singular, plural) => `${n} ${n === 1 ? singular : plural}`;

const arredondar = (valor) => Math.round(valor * 100) / 100;

// Soma em centavos para evitar erros de ponto flutuante (0.1 + 0.2 !== 0.3)
const somar = (contas) =>
  contas.reduce((total, c) => total + Math.round(c.valor * 100), 0) / 100;

const hoje = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const toDate = (s) => {
  const [ano, mes, dia] = s.split("-").map(Number);
  return new Date(ano, mes - 1, dia);
};
const fmt = (s) => toDate(s).toLocaleDateString("pt-BR");
const iso = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// Aceita só datas reais no formato AAAA-MM-DD (rejeita, por ex., 2026-02-31)
const dataValida = (s) =>
  typeof s === "string" && DATA_ISO.test(s) && iso(toDate(s)) === s;

const ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const esc = (texto) => String(texto).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/* ===== Dados: criação, validação e carregamento ===== */
function dadosVazios() {
  return {
    versao: SCHEMA_VERSION,
    bills: [],
    log: [],
    next: 1,
    meta: { ultimoBackup: null },
  };
}

function dadosExemplo() {
  const dados = dadosVazios();
  dados.bills = [
    {
      id: 1,
      nome: "Nubank (cartão)",
      valor: 44,
      venc: "2026-12-11",
      obs: "Exemplo",
      pago: false,
    },
    {
      id: 2,
      nome: "Riachuelo (fatura)",
      valor: 59.9,
      venc: "2026-12-10",
      obs: "Exemplo - ajuste a data",
      pago: false,
    },
  ];
  dados.next = 3;
  return dados;
}

// Valida e "limpa" uma conta vinda do localStorage ou de um backup.
// Devolve null se a conta não tiver conserto.
function normalizarConta(c) {
  if (!c || typeof c !== "object") return null;
  const id = Number(c.id);
  const valor = Number(c.valor);
  if (!Number.isInteger(id) || id < 1) return null;
  if (!Number.isFinite(valor) || valor < 0) return null;
  if (!dataValida(c.venc)) return null;

  const conta = {
    id,
    nome:
      String(c.nome ?? "")
        .trim()
        .slice(0, 80) || "Sem nome",
    valor: arredondar(valor),
    venc: c.venc,
    obs: String(c.obs ?? "")
      .trim()
      .slice(0, 200),
    pago: Boolean(c.pago),
  };
  if (conta.pago) conta.pagoEm = dataValida(c.pagoEm) ? c.pagoEm : c.venc;
  return conta;
}

function normalizarDados(bruto) {
  if (!bruto || !Array.isArray(bruto.bills)) return null;

  const bills = bruto.bills.map(normalizarConta).filter(Boolean);

  // Garante ids únicos (um id repetido faria o botão agir na conta errada)
  let maiorId = bills.reduce((m, c) => Math.max(m, c.id), 0);
  const usados = new Set();
  for (const conta of bills) {
    if (usados.has(conta.id)) conta.id = ++maiorId;
    usados.add(conta.id);
  }

  const log = (Array.isArray(bruto.log) ? bruto.log : [])
    .filter(
      (l) => l && typeof l.txt === "string" && !Number.isNaN(Date.parse(l.em)),
    )
    .slice(0, MAX_LOG)
    .map((l) => ({ txt: l.txt.slice(0, 300), em: l.em }));

  return {
    versao: SCHEMA_VERSION,
    bills,
    log,
    next: Math.max(Number(bruto.next) || 0, maiorId + 1),
    meta: {
      ultimoBackup: dataValida(bruto.meta?.ultimoBackup)
        ? bruto.meta.ultimoBackup
        : null,
    },
  };
}

function carregar() {
  let bruto;
  try {
    bruto = localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    avisoInicial =
      "⚠️ Este navegador bloqueou o armazenamento. Seus dados não serão salvos.";
    return dadosVazios();
  }

  if (bruto === null) return dadosExemplo(); // primeiro acesso

  try {
    const dados = normalizarDados(JSON.parse(bruto));
    if (dados) return dados;
  } catch (e) {
    /* cai para o tratamento de dados corrompidos abaixo */
  }

  // Dados ilegíveis: guarda uma cópia antes de qualquer novo save sobrescrever tudo
  try {
    localStorage.setItem(`${STORAGE_KEY}-corrompido-${Date.now()}`, bruto);
  } catch (e) {
    /* sem espaço: não há o que fazer */
  }
  avisoInicial =
    "⚠️ Não consegui ler seus dados salvos. Guardei uma cópia de segurança e comecei do zero.";
  return dadosVazios();
}

/* ===== Estado ===== */
let avisoInicial = "";
let db = carregar();
let abaAtual = "abertas";
let editandoId = null;
let toastTimer = null;

function salvar() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    avisar("⚠️ Não consegui salvar neste aparelho. Exporte um backup agora.");
  }
  render();
}

function registrar(txt) {
  const entrada = { txt, em: new Date().toISOString() };
  db.log.unshift(entrada);
  if (db.log.length > MAX_LOG) db.log.length = MAX_LOG;
  return entrada;
}

const buscarConta = (id) => db.bills.find((c) => c.id === id);

/* ===== Avisos (toast) ===== */
function esconderToast() {
  clearTimeout(toastTimer);
  $("#toast").hidden = true;
}

function avisar(texto, acao) {
  const el = $("#toast");
  el.textContent = texto;
  if (acao) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.textContent = acao.texto;
    botao.addEventListener("click", () => {
      esconderToast();
      acao.fn();
    });
    el.append(botao);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(esconderToast, acao ? 7000 : 4000);
}

/* ===== Status de vencimento ===== */
function statusDaConta(conta, base) {
  const dias = Math.round((toDate(conta.venc) - base) / MS_POR_DIA);
  if (dias < 0)
    return {
      classe: "atrasada",
      texto: `Atrasada há ${rotulo(-dias, "dia", "dias")}`,
    };
  if (dias === 0) return { classe: "hoje", texto: "Vence hoje!" };
  if (dias <= 3)
    return {
      classe: "breve",
      texto: `Vence em ${rotulo(dias, "dia", "dias")}`,
    };
  return { classe: "", texto: `Vence em ${dias} dias` };
}

/* ===== Renderização ===== */
const htmlObs = (c) => (c.obs ? `<br>${esc(c.obs)}` : "");

function htmlContaAberta(c, base) {
  const s = statusDaConta(c, base);
  return `<div class="item ${s.classe}">
    <div class="topo"><span class="nome">${esc(c.nome)}</span><span class="valor">${brl(c.valor)}</span></div>
    <div class="info">📅 ${fmt(c.venc)} · <span class="tag">${s.texto}</span>${htmlObs(c)}</div>
    <div class="btns">
      <button class="pagar" data-acao="pagar" data-id="${c.id}">✓ Marcar como paga</button>
      <button data-acao="editar" data-id="${c.id}">Editar</button>
      <button class="del" data-acao="excluir" data-id="${c.id}" aria-label="Excluir ${esc(c.nome)}">🗑</button>
    </div>
  </div>`;
}

function htmlContaPaga(c) {
  return `<div class="item paga">
    <div class="topo"><span class="nome">${esc(c.nome)}</span><span class="valor">${brl(c.valor)}</span></div>
    <div class="info">Venc.: ${fmt(c.venc)} · <span class="tag">✓ Paga em ${fmt(c.pagoEm)}</span>${htmlObs(c)}</div>
    <div class="btns">
      <button data-acao="reabrir" data-id="${c.id}">↩ Voltar p/ aberto</button>
      <button class="del" data-acao="excluir" data-id="${c.id}">🗑 Excluir</button>
    </div>
  </div>`;
}

function htmlAbertas(base) {
  const abertas = db.bills
    .filter((c) => !c.pago)
    .sort((a, b) => a.venc.localeCompare(b.venc) || a.id - b.id);
  if (!abertas.length) {
    return '<div class="vazio">🎉 Nenhuma conta em aberto!<br>Toque em + para adicionar.</div>';
  }
  return abertas.map((c) => htmlContaAberta(c, base)).join("");
}

function htmlPagas() {
  const pagas = db.bills
    .filter((c) => c.pago)
    .sort((a, b) => b.pagoEm.localeCompare(a.pagoEm) || b.id - a.id);
  if (!pagas.length)
    return '<div class="vazio">Nenhuma conta paga ainda.</div>';
  return pagas.map(htmlContaPaga).join("");
}

function htmlHistorico() {
  if (!db.log.length)
    return '<div class="vazio">O histórico aparecerá aqui.</div>';
  return db.log
    .map(
      (l) =>
        `<div class="log">${esc(l.txt)}<small>${new Date(l.em).toLocaleString("pt-BR")}</small></div>`,
    )
    .join("");
}

// Mostra o aviso só para quem já usa o app (o histórico não está vazio)
function textoAvisoBackup() {
  if (!db.bills.length || !db.log.length) return "";
  const ultimo = db.meta.ultimoBackup;
  if (!ultimo)
    return "💾 Você ainda não fez backup. Toque em “Exportar backup”.";
  const dias = Math.round((hoje() - toDate(ultimo)) / MS_POR_DIA);
  return dias >= DIAS_AVISO_BACKUP
    ? `💾 Seu último backup foi há ${dias} dias.`
    : "";
}

function renderResumo() {
  const abertas = db.bills.filter((c) => !c.pago);
  const pagas = db.bills.filter((c) => c.pago);
  const total = db.bills.length;
  const pct = total ? Math.round((pagas.length / total) * 100) : 0;

  $("#totalAberto").textContent = brl(somar(abertas));
  $("#totalPago").textContent = brl(somar(pagas));
  $("#qtdAberto").textContent = rotulo(abertas.length, "conta", "contas");
  $("#qtdPago").textContent = rotulo(pagas.length, "conta", "contas");
  $("#progresso").style.width = `${pct}%`;
  $("#barra").setAttribute("aria-valuenow", pct);
  $("#progTxt").textContent = total
    ? `${pagas.length} de ${total} contas pagas (${pct}%)`
    : "Nenhuma conta cadastrada";

  const aviso = textoAvisoBackup();
  $("#avisoBackup").textContent = aviso;
  $("#avisoBackup").hidden = !aviso;
}

function render() {
  renderResumo();
  const lista = $("#lista");
  if (abaAtual === "abertas") lista.innerHTML = htmlAbertas(hoje());
  else if (abaAtual === "pagas") lista.innerHTML = htmlPagas();
  else lista.innerHTML = htmlHistorico();
}

/* ===== Ações sobre as contas ===== */
function pagarConta(id) {
  const conta = buscarConta(id);
  if (!conta) return;
  conta.pago = true;
  conta.pagoEm = iso(new Date());
  registrar(`✓ Paga: ${conta.nome} (${brl(conta.valor)})`);
  salvar();
}

function reabrirConta(id) {
  const conta = buscarConta(id);
  if (!conta) return;
  conta.pago = false;
  delete conta.pagoEm;
  registrar(`↩ Reaberta: ${conta.nome}`);
  salvar();
}

function excluirConta(id) {
  const indice = db.bills.findIndex((c) => c.id === id);
  if (indice === -1) return;
  const [conta] = db.bills.splice(indice, 1);
  const entrada = registrar(`🗑 Excluída: ${conta.nome} (${brl(conta.valor)})`);
  salvar();
  avisar(`“${conta.nome}” excluída.`, {
    texto: "Desfazer",
    fn: () => {
      db.bills.splice(Math.min(indice, db.bills.length), 0, conta);
      const i = db.log.indexOf(entrada);
      if (i !== -1) db.log.splice(i, 1);
      salvar();
    },
  });
}

/* ===== Modal (nova conta / editar) ===== */
const modal = $("#modal");

function abrirModal(id) {
  const conta = id == null ? null : buscarConta(id);
  if (id != null && !conta) return;
  editandoId = conta ? conta.id : null;
  $("#modalTitulo").textContent = conta ? "Editar conta" : "Nova conta";
  $("#fNome").value = conta ? conta.nome : "";
  $("#fValor").value = conta ? conta.valor : "";
  $("#fData").value = conta ? conta.venc : iso(new Date());
  $("#fObs").value = conta ? conta.obs || "" : "";
  modal.showModal();
}

$("#fab").addEventListener("click", () => abrirModal());
$("#cancelar").addEventListener("click", () => modal.close());

// Clicar fora da caixa (no fundo escuro) fecha o modal
modal.addEventListener("click", (e) => {
  if (e.target !== modal) return;
  const r = modal.getBoundingClientRect();
  const dentro =
    e.clientX >= r.left &&
    e.clientX <= r.right &&
    e.clientY >= r.top &&
    e.clientY <= r.bottom;
  if (!dentro) modal.close();
});

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const dados = {
    nome: $("#fNome").value.trim(),
    valor: arredondar(parseFloat($("#fValor").value)),
    venc: $("#fData").value,
    obs: $("#fObs").value.trim(),
  };
  if (!dados.nome || !Number.isFinite(dados.valor) || !dataValida(dados.venc))
    return;

  const existente = editandoId == null ? null : buscarConta(editandoId);
  if (existente) {
    Object.assign(existente, dados);
    registrar(`✏️ Editada: ${dados.nome}`);
  } else {
    db.bills.push({ id: db.next++, ...dados, pago: false });
    registrar(
      `➕ Adicionada: ${dados.nome} (${brl(dados.valor)}) - vence ${fmt(dados.venc)}`,
    );
  }
  modal.close();
  salvar();
});

/* ===== Eventos da lista e das abas ===== */
const ACOES = {
  pagar: pagarConta,
  reabrir: reabrirConta,
  editar: abrirModal,
  excluir: excluirConta,
};

// Um único listener na lista serve para todos os botões (nada de onclick no HTML)
$("#lista").addEventListener("click", (e) => {
  const botao = e.target.closest("button[data-acao]");
  if (!botao) return;
  ACOES[botao.dataset.acao]?.(Number(botao.dataset.id));
});

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    abaAtual = tab.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => {
      const ativa = t === tab;
      t.classList.toggle("ativa", ativa);
      t.setAttribute("aria-current", String(ativa));
    });
    render();
  }),
);

/* ===== Backup ===== */
$("#exportar").addEventListener("click", () => {
  db.meta.ultimoBackup = iso(new Date());
  const blob = new Blob([JSON.stringify(db, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `contas-backup-${iso(new Date())}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  salvar(); // grava a data do backup e some com o aviso
  avisar("Backup exportado.");
});

$("#btnImportar").addEventListener("click", () => $("#importar").click());

$("#importar").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = ""; // permite escolher o mesmo arquivo de novo depois
  if (!arquivo) return; // fechou o seletor sem escolher nada

  try {
    const bruto = JSON.parse(await arquivo.text());
    const dados = normalizarDados(bruto);
    if (!dados) throw new Error("formato inválido");

    const ignoradas = bruto.bills.length - dados.bills.length;
    const pergunta = `Substituir seus dados atuais pelo backup (${rotulo(dados.bills.length, "conta", "contas")})?`;
    if (!confirm(pergunta)) return;

    db = dados;
    registrar("📥 Backup importado");
    salvar();
    avisar(
      ignoradas
        ? `Backup importado. ${rotulo(ignoradas, "conta inválida ignorada", "contas inválidas ignoradas")}.`
        : "Backup importado.",
    );
  } catch (_) {
    avisar("Arquivo inválido.");
  }
});

/* ===== Sincronização e inicialização ===== */
// Se o app estiver aberto em outra aba e os dados mudarem lá, atualiza aqui
window.addEventListener("storage", (e) => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  db = carregar();
  render();
});

// Voltou para o app depois de horas/dias? Recalcula "vence hoje", "atrasada" etc.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) render();
});

render();
if (avisoInicial) avisar(avisoInicial);
