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
    if (["cancelado", "cancelada", "recusado", "faltou"].includes(s)) return "cancelado";
    return "pendente";
  }

  function rotuloStatus(st) {
    const n = normalizarStatus(st);
    if (n === "finalizado") return { classe: "badge-finalizado", texto: "Finalizado" };
    if (n === "cancelado") return { classe: "badge-cancelado", texto: "Cancelado" };
    return { classe: "badge-pendente", texto: "Pendente" };
  }

  function badgeStatusHtml(st) {
    const r = rotuloStatus(st);
    return `<span class="badge-status ${r.classe}">${r.texto}</span>`;
  }

  /* ---------- Assinatura / liberação da barbearia (regra ÚNICA) ---------- */
  const MENSALIDADE_BLOQUEADA = ["atrasado", "atrasada", "bloqueado", "bloqueada", "pendente"];

  function assinaturaLiberada(loja) {
    if (!loja) return false;
    if (loja.aprovado_master !== true) return false;
    if (loja.agendamento_ativo === false) return false;
    if (loja.cancelado_em) return false;
    const assinatura = String(loja.status_assinatura || "").toLowerCase().trim();
    const mensalidade = String(loja.status_mensalidade || "").toLowerCase().trim();
    const stLoja = String(loja.status || "").toLowerCase().trim();
    if (["cancelada", "cancelado", "bloqueada", "suspensa"].includes(stLoja)) return false;
    return assinatura === "ativo" && !MENSALIDADE_BLOQUEADA.includes(mensalidade);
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

  function diaSeguinte(isoDate) {
    const [a, m, d] = String(isoDate).split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
  }

  function diasEntre(isoA, isoB) {
    const [a1, m1, d1] = String(isoA).slice(0, 10).split("-").map(Number);
    const [a2, m2, d2] = String(isoB).slice(0, 10).split("-").map(Number);
    return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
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
        navigator.serviceWorker.register("./sw.js").catch(() => {});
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
      document.querySelector(".page-cadastro .card");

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
    MENSALIDADE_BLOQUEADA,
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
    diaSeguinte,
    diasEntre,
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
