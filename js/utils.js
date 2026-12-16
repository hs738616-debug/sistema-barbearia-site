/* ==========================================================================
   utils.js — funções puras e helpers compartilhados (sem acesso ao banco)
   ========================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  /* ---------- Formatação ---------- */
  const limparTelefone = (tel) => String(tel || "").replace(/\D/g, "");
  const formatarMoeda = (num) => Number(num || 0).toFixed(2).replace(".", ",");

  const escaparHtml = (texto) => String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const escaparAttr = (texto) => escaparHtml(texto).replace(/'/g, "&#39;");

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
    const querySlug = (params.get("loja") || params.get("barbearia") || params.get("slug") || "").trim();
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
    return {
      limpar() {
        if ($(idOk)) $(idOk).textContent = "";
        if ($(idErro)) $(idErro).textContent = "";
      },
      ok(msg) {
        if ($(idOk)) $(idOk).textContent = msg;
      },
      erro(msg) {
        if ($(idErro)) $(idErro).textContent = msg;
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

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker
          .register("./sw.js")
          .then((reg) => {
            if (reg && typeof reg.update === "function") {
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
    normalizarWhatsappBr,
    formatarMoeda,
    escaparHtml,
    escaparAttr,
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
