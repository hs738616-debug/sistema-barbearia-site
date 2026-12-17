/* ==========================================================================
   planos.js — Landing Page comercial: preços de public.planos_config,
   expansão mobile dos planos, rolagem suave e acordeão FAQ
   ========================================================================== */
(function () {
  "use strict";

  if (new URLSearchParams(window.location.search).get("master_timeout") === "1") {
    const aviso = document.getElementById("aviso-master-timeout");
    if (aviso) aviso.classList.remove("hidden");
  }

  function formatarValor(valor) {
    if (typeof window.formatarMoeda === "function") {
      return window.formatarMoeda(valor);
    }
    const num = Number(valor || 0);
    return Number.isFinite(num)
      ? num.toFixed(2).replace(".", ",")
      : "0,00";
  }

  async function carregarValoresPlanos() {
    const padrao = window.PLANOS_CONFIG_PADRAO || {
      basico: { nome: "Plano Básico", preco_mensal: 59.9 },
      premium: { nome: "Plano Premium", preco_mensal: 89.9 }
    };

    let mapa = {
      basico: { ...padrao.basico },
      premium: { ...padrao.premium }
    };

    if (typeof window.listarPlanosConfig === "function") {
      try {
        const res = await window.listarPlanosConfig();
        if (res?.basico) mapa.basico = { ...mapa.basico, ...res.basico };
        if (res?.premium) mapa.premium = { ...mapa.premium, ...res.premium };
      } catch (_) {}
    }

    const elNomeBasico = document.getElementById("nome-card-basico");
    const elNomePremium = document.getElementById("nome-card-premium");
    const elPrecoBasico = document.getElementById("preco-card-basico");
    const elPrecoPremium = document.getElementById("preco-card-premium");

    if (elNomeBasico && mapa.basico?.nome) {
      elNomeBasico.textContent = String(mapa.basico.nome);
    }
    if (elNomePremium && mapa.premium?.nome) {
      elNomePremium.textContent = String(mapa.premium.nome);
    }
    if (elPrecoBasico && mapa.basico?.preco_mensal != null) {
      elPrecoBasico.textContent = "R$ " + formatarValor(mapa.basico.preco_mensal);
    }
    if (elPrecoPremium && mapa.premium?.preco_mensal != null) {
      elPrecoPremium.textContent = "R$ " + formatarValor(mapa.premium.preco_mensal);
    }
  }

  function configurarRolagemSuave() {
    document.querySelectorAll("[data-scroll-target]").forEach((el) => {
      el.addEventListener("click", (e) => {
        const targetId = el.getAttribute("data-scroll-target");
        const alvo = targetId ? document.getElementById(targetId) : null;
        if (!alvo) return;
        e.preventDefault();
        alvo.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function configurarTogglePlanos() {
    document.querySelectorAll(".btn-toggle-recursos[data-target-card]").forEach((btn) => {
      const cardId = btn.getAttribute("data-target-card");
      const card = cardId ? document.getElementById(cardId) : null;
      if (!card) return;
      const isBasico = cardId === "card-plano-basico";
      const textoAbrir = isBasico
        ? "Ver todos os recursos do Básico"
        : "Ver todos os recursos do Premium";
      const textoFechar = isBasico
        ? "Ocultar detalhes do Básico"
        : "Ocultar detalhes do Premium";

      btn.addEventListener("click", () => {
        const aberto = card.classList.toggle("expandido");
        btn.setAttribute("aria-expanded", aberto ? "true" : "false");
        btn.textContent = aberto ? textoFechar : textoAbrir;
      });
    });
  }

  function configurarFaq() {
    const lista = document.getElementById("faq-lista");
    if (!lista) return;
    const itens = Array.from(lista.querySelectorAll(".lp-faq-item"));

    itens.forEach((item) => {
      const trigger = item.querySelector(".lp-faq-trigger");
      const panel = item.querySelector(".lp-faq-panel");
      if (!trigger || !panel) return;

      trigger.addEventListener("click", () => {
        const estavaAberto = item.classList.contains("aberto");
        itens.forEach((outro) => {
          outro.classList.remove("aberto");
          const outroBtn = outro.querySelector(".lp-faq-trigger");
          const outroPanel = outro.querySelector(".lp-faq-panel");
          if (outroBtn) outroBtn.setAttribute("aria-expanded", "false");
          if (outroPanel) outroPanel.hidden = true;
        });

        if (!estavaAberto) {
          item.classList.add("aberto");
          trigger.setAttribute("aria-expanded", "true");
          panel.hidden = false;
        }
      });
    });
  }

  configurarRolagemSuave();
  configurarTogglePlanos();
  configurarFaq();
  carregarValoresPlanos();
})();
