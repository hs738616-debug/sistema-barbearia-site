/* ==========================================================================
   utils.js — funções puras e helpers compartilhados (sem acesso ao banco)
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /* ---------- Formatação ---------- */
  const limparTelefone = (tel) => String(tel || "").replace(/\D/g, "");
  const formatarMoeda = (num) => Number(num || 0).toFixed(2).replace(".", ",");
  const normalizarEmail = (email) => String(email || "").trim().toLowerCase();
  const emailValido = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
  const limparDocumento = (doc) => String(doc || "").replace(/\D/g, "").slice(0, 14);

  function normalizarTelefoneChave(tel) {
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length >= 12) digitos = digitos.slice(2);
    return digitos;
  }

  function normalizarTelefoneBr(tel) {
    const digitos = limparTelefone(tel);
    if (!digitos) return "";
    return digitos.startsWith("55") && digitos.length >= 12 ? digitos : "55" + digitos;
  }

  function formatarTelefoneBr(tel) {
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length > 11) digitos = digitos.slice(2);
    digitos = digitos.slice(0, 11);
    if (digitos.length <= 2) return digitos;
    if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
    if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7, 11)}`;
  }

  function telefoneValido(tel) {
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length >= 12) digitos = digitos.slice(2);
    if (digitos.length < 10 || digitos.length > 11) return false;
    const ddd = Number(digitos.slice(0, 2));
    if (ddd < 11 || ddd > 99) return false;
    if (/^(\d)\1+$/.test(digitos)) return false;
    if (digitos.length === 11 && digitos[2] !== "9") return false;
    return true;
  }

  function telefoneE164(tel) {
    const normalizado = normalizarTelefoneBr(tel);
    return normalizado ? `+${normalizado}` : "";
  }

  function formatarCpfOuCnpj(doc) {
    const digitos = limparDocumento(doc);
    if (digitos.length <= 11) {
      if (digitos.length <= 3) return digitos;
      if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
      if (digitos.length <= 9) return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
      return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9, 11)}`;
    }
    if (digitos.length <= 12) return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8)}`;
    return `${digitos.slice(0, 2)}.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8, 12)}-${digitos.slice(12, 14)}`;
  }

  function mascararDocumento(doc) {
    const digitos = limparDocumento(doc);
    if (digitos.length === 11) return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(-2)}`;
    if (digitos.length === 14) return `**.${digitos.slice(2, 5)}.${digitos.slice(5, 8)}/${digitos.slice(8, 12)}-${digitos.slice(-2)}`;
    return digitos ? "***" : "-";
  }

  function mascararTelefone(tel) {
    const digitos = limparTelefone(tel);
    if (!digitos) return "-";
    const local = digitos.startsWith("55") && digitos.length >= 12 ? digitos.slice(2) : digitos;
    const ddd = local.length >= 10 ? local.slice(0, 2) : "";
    if (local.length > 4) {
      const primeiro = local.length >= 11 ? "9" : "";
      return `(${ddd}) ${primeiro}****-${local.slice(-4)}`;
    }
    return `*****-${local.slice(-4)}`;
  }

  function mascararEmail(email) {
    const normalizado = normalizarEmail(email);
    if (!normalizado.includes("@")) return normalizado ? "***" : "-";
    const [usuario, dominio = ""] = normalizado.split("@");
    const prefixo = usuario.slice(0, Math.min(2, usuario.length));
    const partesDominio = dominio.split(".");
    const dominioVisivel = partesDominio.shift() || "";
    const sufixo = partesDominio.length ? `.${partesDominio.join(".")}` : "";
    return `${prefixo}${usuario.length > 2 ? "***" : "**"}@${dominioVisivel ? `${dominioVisivel.slice(0, 1)}***` : "***"}${sufixo}`;
  }

  function cpfValido(doc) {
    const d = limparDocumento(doc);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    let soma = 0;
    for (let i = 0; i < 9; i++) soma += Number(d[i]) * (10 - i);
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== Number(d[9])) return false;
    soma = 0;
    for (let i = 0; i < 10; i++) soma += Number(d[i]) * (11 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === Number(d[10]);
  }

  function cnpjValido(doc) {
    const d = limparDocumento(doc);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < 12; i++) soma += Number(d[i]) * pesos1[i];
    let resto = soma % 11;
    const dv1 = resto < 2 ? 0 : 11 - resto;
    if (dv1 !== Number(d[12])) return false;
    soma = 0;
    for (let i = 0; i < 13; i++) soma += Number(d[i]) * pesos2[i];
    resto = soma % 11;
    const dv2 = resto < 2 ? 0 : 11 - resto;
    return dv2 === Number(d[13]);
  }

  function cpfOuCnpjValido(doc) {
    const d = limparDocumento(doc);
    if (d.length === 11) return cpfValido(d);
    if (d.length === 14) return cnpjValido(d);
    return false;
  }

  const escaparHtml = (texto) => String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const escaparAttr = (texto) => escaparHtml(texto).replace(/'/g, "&#39;");

  function sanitizarUrlHttps(raw, { permitirDataImagem = false } = {}) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^https:\/\//i.test(s)) return s;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(s)) return s;
    if (permitirDataImagem && /^data:image\/(png|jpeg|jpg|webp);base64,[a-z0-9+/=]+$/i.test(s)) {
      return s;
    }
    return "";
  }

  function iconeSvg(nome, classeExtra = "") {
    const cls = ["ui-svg-icon", classeExtra].filter(Boolean).join(" ");
    const base = `class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
    const caminhos = {
      bell: `<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>`,
      store: `<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`,
      "credit-card": `<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>`,
      bolt: `<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`,
      calendar: `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`,
      scissors: `<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>`,
      users: `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
      search: `<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>`,
      wallet: `<path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 14h.01"/><path d="M4 7V5a2 2 0 0 1 2-2h12"/>`,
      check: `<polyline points="20 6 9 17 4 12"/>`
    };
    return `<svg ${base}>${caminhos[nome] || caminhos.bolt}</svg>`;
  }

  function skeletonTabelaHtml(colunas = 4, linhas = 3) {
    const cols = Math.max(1, Number(colunas || 4));
    const rows = Math.max(1, Number(linhas || 3));
    return Array.from({ length: rows }, () => {
      const celulas = Array.from({ length: cols }, (_, idx) =>
        `<td><span class="skeleton-line ${idx === 0 ? "w-lg" : "w-md"}"></span></td>`
      ).join("");
      return `<tr class="skeleton-row" aria-hidden="true">${celulas}</tr>`;
    }).join("");
  }

  function skeletonCardsHtml(qtd = 3) {
    return Array.from({ length: Math.max(1, Number(qtd || 3)) }, () => `
      <div class="diretorio-card skeleton-card" aria-hidden="true">
        <div class="diretorio-card-top">
          <div class="skeleton-avatar"></div>
          <div style="flex:1;">
            <span class="skeleton-line w-lg"></span>
            <span class="skeleton-line w-md" style="margin-top:8px;"></span>
          </div>
        </div>
        <span class="skeleton-line w-sm" style="margin-top:12px;"></span>
        <span class="skeleton-line w-full" style="height:40px; margin-top:12px; border-radius:10px;"></span>
      </div>`
    ).join("");
  }

  function estadoVazioHtml({ titulo = "Nenhum registro", descricao = "", icone = "calendar", acaoId = "", acaoTexto = "", colspan = 0 } = {}) {
    const corpo = `
      <div class="empty-state-box">
        <div class="empty-state-icon">${iconeSvg(icone, "ui-svg-icon-lg")}</div>
        <strong class="empty-state-title">${escaparHtml(titulo)}</strong>
        ${descricao ? `<p class="empty-state-desc">${escaparHtml(descricao)}</p>` : ""}
        ${acaoId && acaoTexto ? `<button type="button" class="btn btn-sec btn-sm" id="${escaparAttr(acaoId)}">${escaparHtml(acaoTexto)}</button>` : ""}
      </div>`;
    return colspan > 0 ? `<tr><td colspan="${Number(colspan)}">${corpo}</td></tr>` : corpo;
  }

  function formatarDataBr(dataStr) {
    if (!dataStr) return "Não definido";
    const partes = String(dataStr).slice(0, 10).split("-");
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : dataStr;
  }

  function gerarSlugBase(texto) {
    const limpo = String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return limpo || "barbearia";
  }

  /* ---------- Status de agendamento ---------- */
  function normalizarStatus(st) {
    const s = String(st || "pendente").toLowerCase().trim();
    if (["finalizado", "concluido", "concluído", "realizado", "pago"].includes(s)) return "finalizado";
    if (s === "faltou") return "faltou";
    if (["cancelado", "cancelada", "recusado"].includes(s)) return "cancelado";
    return "pendente";
  }

  function rotuloStatus(st) {
    const n = normalizarStatus(st);
    if (n === "finalizado") return { classe: "badge-finalizado", texto: "Finalizado" };
    if (n === "faltou") return { classe: "badge-faltou", texto: "Faltou" };
    if (n === "cancelado") return { classe: "badge-cancelado", texto: "Cancelado" };
    return { classe: "badge-pendente", texto: "Pendente" };
  }

  function badgeStatusHtml(st) {
    const r = rotuloStatus(st);
    return `<span class="badge-status ${r.classe}">${r.texto}</span>`;
  }

  function rotuloFormaPagamento(fp) {
    const k = String(fp || "").toLowerCase().trim();
    if (!k) return "";
    if (k === "pix") return "PIX";
    if (k === "dinheiro") return "Dinheiro";
    if (k === "cartao_credito" || k === "credito") return "Cartão de Crédito";
    if (k === "cartao_debito" || k === "debito") return "Cartão de Débito";
    if (k === "cartao") return "Cartão";
    return String(fp);
  }

  /* ---------- Assinatura / Trial / Plano da barbearia (regra ÚNICA) ---------- */
  const MENSALIDADE_BLOQUEADA = ["atrasado", "atrasada", "bloqueado", "bloqueada", "pendente"];

  function planoDaLoja(loja) {
    const p = String(loja?.plano || "").toLowerCase().trim();
    if (p === "premium") return "premium";
    if (p === "basico" || p === "básico") return "basico";
    const nome = String(loja?.plano_nome || "").toLowerCase();
    if (nome.includes("premium")) return "premium";
    return "basico";
  }

  function rotuloPlano(plano) {
    return String(plano || "").toLowerCase().trim() === "premium" ? "Plano Premium" : "Plano Básico";
  }

  function lojaEmTrial(loja) {
    if (!loja || loja.cancelado_em) return false;
    const st = String(loja.status || "").toLowerCase().trim();
    const ass = String(loja.status_assinatura || "").toLowerCase().trim();
    if (ass === "ativo" || st === "ativo" || st === "ativa") return false;
    return st === "trial" || ass === "trial";
  }

  function diasRestantesTrial(loja) {
    if (!loja?.trial_fim) return 0;
    const fimMs = new Date(loja.trial_fim).getTime();
    if (!Number.isFinite(fimMs)) return 0;
    const diffMs = fimMs - Date.now();
    if (diffMs <= 0) return 0;
    return Math.max(1, Math.ceil(diffMs / 86400000));
  }

  function trialExpirado(loja) {
    if (!loja) return false;
    const st = String(loja.status || "").toLowerCase().trim();
    if (st === "expirado" || st === "expirada") return true;
    if (!lojaEmTrial(loja)) return false;
    if (!loja.trial_fim) return true;
    const fimMs = new Date(loja.trial_fim).getTime();
    return !Number.isFinite(fimMs) || fimMs <= Date.now();
  }

  function assinaturaLiberada(loja) {
    if (!loja) return false;
    if (loja.agendamento_ativo === false) return false;
    if (loja.cancelado_em) return false;
    const assinatura = String(loja.status_assinatura || "").toLowerCase().trim();
    const mensalidade = String(loja.status_mensalidade || "").toLowerCase().trim();
    const stLoja = String(loja.status || "").toLowerCase().trim();
    if (["cancelada", "cancelado", "bloqueada", "bloqueado", "suspensa", "suspenso", "inativo", "inativa", "expirado", "expirada"].includes(stLoja)) {
      return false;
    }
    if (["cancelado", "cancelada", "suspenso", "bloqueado", "expirado"].includes(assinatura)) {
      return false;
    }

    // 1) Assinatura paga ativa
    if (assinatura === "ativo" || stLoja === "ativo" || stLoja === "ativa") {
      if (["atrasado", "atrasada", "bloqueado", "bloqueada"].includes(mensalidade)) return false;
      if (loja.assinatura_ate) {
        const ateMs = new Date(loja.assinatura_ate).getTime();
        if (Number.isFinite(ateMs)) return ateMs > Date.now();
      }
      const venc = String(loja.data_vencimento || loja.vencimento_mensalidade || "").slice(0, 10);
      if (venc) {
        return venc >= obterTempoBrasilia().isoDate;
      }
      return loja.aprovado_master === true;
    }

    // 2) Teste grátis de 7 dias
    if (stLoja === "trial" || assinatura === "trial") {
      if (!loja.trial_fim) return false;
      const fimMs = new Date(loja.trial_fim).getTime();
      return Number.isFinite(fimMs) && fimMs > Date.now();
    }

    return false;
  }

  function lojaEhPremium(loja) {
    return planoDaLoja(loja) === "premium" && assinaturaLiberada(loja);
  }

  /* ---------- Leitura tolerante das colunas de agendamentos ---------- */
  const agData = (ag) => String(ag?.data || ag?.data_agendamento || "").slice(0, 10);
  const agHora = (ag) => String(ag?.hora || ag?.hora_inicio || "").slice(0, 5);
  const agServico = (ag) => ag?.servico_nome || ag?.servico || "Serviço";
  const agNome = (ag) => ag?.cliente_nome || ag?.nome_cliente || "Cliente";
  const agTelefone = (ag) => ag?.cliente_telefone || ag?.telefone || "";
  const agValorBase = (ag) => Number(ag?.valor_servico ?? ag?.valor_final ?? ag?.valor ?? 0);
  const agValorFinal = (ag) => Number(ag?.valor_final ?? ag?.valor_servico ?? ag?.valor ?? 0);

  /* ---------- Horário de Brasília ---------- */
  function obterTempoBrasilia(agora = new Date()) {
    const tz = window.TIME_ZONE_BRASILIA || "America/Sao_Paulo";
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
      hour12: false
    }).formatToParts(agora);

    const mapa = {};
    for (const p of partes) {
      if (p.type !== "literal") mapa[p.type] = p.value;
    }

    const hora24 = mapa.hour === "24" ? "00" : mapa.hour;
    return {
      isoDate: `${mapa.year}-${mapa.month}-${mapa.day}`,
      horaFormatada: `${hora24}:${mapa.minute}:${mapa.second}`,
      minutosDesdeMeiaNoite: Number(hora24) * 60 + Number(mapa.minute)
    };
  }

  function horaParaMinutos(horaHHMM) {
    const [h, m] = String(horaHHMM || "").split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return -1;
    return h * 60 + m;
  }

  function somarDiasIso(isoDate, dias) {
    const [a, m, d] = String(isoDate).split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d + Number(dias || 0))).toISOString().slice(0, 10);
  }

  function diaSeguinte(isoDate) {
    return somarDiasIso(isoDate, 1);
  }

  function diasEntre(isoA, isoB) {
    const [a1, m1, d1] = String(isoA).slice(0, 10).split("-").map(Number);
    const [a2, m2, d2] = String(isoB).slice(0, 10).split("-").map(Number);
    return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
  }

  function barbeiroDisponivelNoHorario(horariosConfig, dataIso, slotMin, duracaoMin = 30) {
    if (!horariosConfig || typeof horariosConfig !== "object") return true;
    if (dataIso && /^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
      if (Array.isArray(horariosConfig.folgas_datas) && horariosConfig.folgas_datas.includes(dataIso)) {
        return false;
      }
      if (Array.isArray(horariosConfig.dias_semana) && horariosConfig.dias_semana.length > 0) {
        const [a, m, d] = dataIso.split("-").map(Number);
        const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
        if (!horariosConfig.dias_semana.map(Number).includes(dow)) return false;
      }
    }
    const pausaIni = horaParaMinutos(horariosConfig.pausa_inicio);
    const pausaFim = horaParaMinutos(horariosConfig.pausa_fim);
    if (pausaIni >= 0 && pausaFim > pausaIni && slotMin >= 0) {
      const slotEnd = slotMin + Math.max(15, Number(duracaoMin || 30));
      if (slotMin < pausaFim && slotEnd > pausaIni) return false;
    }
    return true;
  }

  function baixarArquivoIcsAgendamento({ titulo, descricao = "", local = "", dataIso, horaHHMM, duracaoMinutos = 30 }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dataIso || "")) || !/^\d{2}:\d{2}$/.test(String(horaHHMM || ""))) return;
    const [a, m, d] = dataIso.split("-").map(Number);
    const [hh, mm] = horaHHMM.split(":").map(Number);
    const dtInicio = new Date(Date.UTC(a, m - 1, d, hh + 3, mm, 0));
    const dtFim = new Date(dtInicio.getTime() + Math.max(15, Number(duracaoMinutos || 30)) * 60000);
    const fmt = (dt) => dt.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const escIcs = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

    const conteudo = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//BarberFlow//Agendamento//PT-BR",
      "BEGIN:VEVENT",
      `UID:ag-${Date.now()}@barberflow`,
      `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(dtInicio)}`,
      `DTEND:${fmt(dtFim)}`,
      `SUMMARY:${escIcs(titulo)}`,
      `DESCRIPTION:${escIcs(descricao)}`,
      `LOCATION:${escIcs(local)}`,
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");

    const blob = new Blob([conteudo], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `agendamento-${dataIso}-${horaHHMM.replace(":", "")}.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function tocarAlertaNovoAgendamento() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const agora = ctx.currentTime;
      [660, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, agora + idx * 0.14);
        gain.gain.setValueAtTime(0.08, agora + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, agora + idx * 0.14 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(agora + idx * 0.14);
        osc.stop(agora + idx * 0.14 + 0.2);
      });
    } catch (_) {}
  }

  /* ---------- URLs ---------- */
  function lerSlugDaUrl() {
    const params = new URLSearchParams(window.location.search);
    const querySlug = (params.get("loja") || params.get("barbearia") || params.get("slug") || params.get("b") || "").trim();
    if (querySlug) return querySlug;
    const partes = window.location.pathname.split("/").filter(Boolean);
    const idx = partes.indexOf("b");
    return (idx !== -1 && partes[idx + 1]) ? decodeURIComponent(partes[idx + 1]).trim() : "";
  }

  function linkPagina(pagina, slug, absoluto = false) {
    const base = absoluto ? new URL("./", window.location.href).href : "./";
    return slug ? `${base}${pagina}?loja=${encodeURIComponent(slug)}` : `${base}${pagina}`;
  }

  /* ---------- Mensagens padrão de painel ---------- */
  function criarFeedback(idOk, idErro) {
    function obterDestino(id) {
      const container = $(id);
      return container?.querySelector("[data-feedback-message]") || container;
    }
    return {
      limpar() {
        if ($(idOk)) obterDestino(idOk).textContent = "";
        if ($(idErro)) obterDestino(idErro).textContent = "";
        if ($(idOk)?.querySelector("[data-feedback-message]")) $(idOk).classList.add("hidden");
        if ($(idErro)?.querySelector("[data-feedback-message]")) $(idErro).classList.add("hidden");
      },
      ok(msg) {
        if ($(idOk)) obterDestino(idOk).textContent = msg;
        if ($(idOk)?.querySelector("[data-feedback-message]")) $(idOk).classList.toggle("hidden", !msg);
      },
      erro(msg) {
        if ($(idErro)) obterDestino(idErro).textContent = msg;
        if ($(idErro)?.querySelector("[data-feedback-message]")) $(idErro).classList.toggle("hidden", !msg);
      }
    };
  }

  function normalizarWhatsappBr(tel) {
    const d = limparTelefone(tel);
    if (!d) return "";
    return d.startsWith("55") && d.length >= 12 ? d : "55" + d;
  }

  /* ---------- PWA: Service Worker, Indicador Offline e Instalação ---------- */
  function iniciarPwaSuporte() {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    let avisoAtualizacaoExibido = false;
    function exibirAvisoAtualizacaoPwa(reg) {
      if (avisoAtualizacaoExibido || document.getElementById("pwa-update-banner")) return;
      avisoAtualizacaoExibido = true;
      const toast = document.createElement("div");
      toast.id = "pwa-update-banner";
      toast.className = "pwa-update-toast";
      toast.setAttribute("role", "status");
      toast.innerHTML = `
        <span>Nova versão do sistema disponível.</span>
        <button type="button" class="btn btn-sm" id="btn-pwa-atualizar-agora">Atualizar agora</button>
      `;
      document.body.appendChild(toast);
      document.getElementById("btn-pwa-atualizar-agora")?.addEventListener("click", () => {
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        } else {
          window.location.reload();
        }
      });
    }

    if ("serviceWorker" in navigator) {
      let recarregandoSw = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (recarregandoSw) return;
        recarregandoSw = true;
        window.location.reload();
      });

      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js")
          .then((reg) => {
            if (!reg) return;
            if (reg.waiting && navigator.serviceWorker.controller) {
              exibirAvisoAtualizacaoPwa(reg);
            }
            reg.addEventListener("updatefound", () => {
              const novoWorker = reg.installing;
              if (!novoWorker) return;
              novoWorker.addEventListener("statechange", () => {
                if (novoWorker.state === "installed" && navigator.serviceWorker.controller) {
                  exibirAvisoAtualizacaoPwa(reg);
                }
              });
            });
            if (typeof reg.update === "function") {
              reg.update().catch(() => {});
            }
          })
          .catch(() => {});
      });
    }

    const bannerOffline = document.createElement("div");
    bannerOffline.id = "pwa-offline-banner";
    bannerOffline.className = "offline-banner hidden";
    bannerOffline.setAttribute("role", "status");
    bannerOffline.innerHTML = `<span class="offline-dot"></span><span>Sem conexão com a internet — dados em cache</span>`;
    document.body.appendChild(bannerOffline);

    const atualizarStatusRede = () => {
      bannerOffline.classList.toggle("hidden", navigator.onLine !== false);
    };
    window.addEventListener("online", atualizarStatusRede);
    window.addEventListener("offline", atualizarStatusRede);
    atualizarStatusRede();

    const emStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    if (emStandalone) return;

    const ehIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
    let eventoInstalacao = null;

    const containerNav =
      document.querySelector(".topbar .nav-group") ||
      document.querySelector(".topbar .actions") ||
      document.getElementById("nav-barbearia") ||
      document.querySelector(".page-cadastro .card") ||
      document.querySelector(".lp-header-actions");

    if (!containerNav) return;

    const btnInstalar = document.createElement("button");
    btnInstalar.type = "button";
    btnInstalar.id = "btn-pwa-instalar";
    btnInstalar.className = "btn-pwa-install hidden";
    btnInstalar.textContent = ehIos ? "Instalar no iPhone" : "Instalar App";
    containerNav.appendChild(btnInstalar);

    let modalIos = null;
    function abrirGuiaIos() {
      if (!modalIos) {
        modalIos = document.createElement("div");
        modalIos.className = "modal-backdrop aberto";
        modalIos.innerHTML = `
          <div class="modal-card">
            <h2>Instalar aplicativo no iPhone / iPad</h2>
            <p class="muted" style="margin-bottom:12px;">
              1. Toque no botão <strong>Compartilhar</strong> na barra do Safari.<br />
              2. Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.<br />
              3. Confirme em <strong>Adicionar</strong> para abrir direto como app.
            </p>
            <div class="modal-actions">
              <button type="button" class="btn btn-sm" id="btn-fechar-guia-ios">Entendi</button>
            </div>
          </div>`;
        document.body.appendChild(modalIos);
        modalIos.addEventListener("click", (ev) => {
          if (ev.target === modalIos || ev.target.id === "btn-fechar-guia-ios") {
            modalIos.classList.remove("aberto");
          }
        });
      } else {
        modalIos.classList.add("aberto");
      }
    }

    if (ehIos) {
      btnInstalar.classList.remove("hidden");
    }

    window.addEventListener("beforeinstallprompt", (ev) => {
      ev.preventDefault();
      eventoInstalacao = ev;
      btnInstalar.textContent = "Instalar App";
      btnInstalar.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      eventoInstalacao = null;
      btnInstalar.classList.add("hidden");
    });

    btnInstalar.addEventListener("click", async () => {
      if (eventoInstalacao) {
        await eventoInstalacao.prompt();
        const choice = await eventoInstalacao.userChoice.catch(() => ({ outcome: "dismissed" }));
        if (choice?.outcome === "accepted") {
          eventoInstalacao = null;
          btnInstalar.classList.add("hidden");
        }
        return;
      }
      if (ehIos) abrirGuiaIos();
    });
  }

  Object.assign(window, {
    $,
    limparTelefone,
    normalizarTelefoneChave,
    normalizarTelefoneBr,
    formatarTelefoneBr,
    telefoneValido,
    telefoneE164,
    normalizarEmail,
    emailValido,
    limparDocumento,
    formatarCpfOuCnpj,
    mascararDocumento,
    mascararTelefone,
    mascararEmail,
    cpfValido,
    cnpjValido,
    cpfOuCnpjValido,
    normalizarWhatsappBr,
    formatarMoeda,
    escaparHtml,
    escaparAttr,
    sanitizarUrlHttps,
    iconeSvg,
    skeletonTabelaHtml,
    skeletonCardsHtml,
    estadoVazioHtml,
    formatarDataBr,
    gerarSlugBase,
    normalizarStatus,
    rotuloStatus,
    badgeStatusHtml,
    rotuloFormaPagamento,
    MENSALIDADE_BLOQUEADA,
    planoDaLoja,
    rotuloPlano,
    lojaEmTrial,
    diasRestantesTrial,
    trialExpirado,
    lojaEhPremium,
    assinaturaLiberada,
    agData,
    agHora,
    agServico,
    agNome,
    agTelefone,
    agValorBase,
    agValorFinal,
    obterTempoBrasilia,
    horaParaMinutos,
    somarDiasIso,
    diaSeguinte,
    diasEntre,
    barbeiroDisponivelNoHorario,
    baixarArquivoIcsAgendamento,
    tocarAlertaNovoAgendamento,
    lerSlugDaUrl,
    linkPagina,
    criarFeedback
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarPwaSuporte);
  } else {
    iniciarPwaSuporte();
  }
})();
