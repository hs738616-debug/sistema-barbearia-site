/* ==========================================================================
   admin-pix.js — Modal de Assinatura / Renovação via PIX e polling automático
   ========================================================================== */
(function () {
  "use strict";

  let modalPixAberto = false;
  let timerPollingPixAdmin = null;
  let tentativasPixAdmin = 0;
  let pixBaselineVencimento = "";
  let pixBaselineAssinaturaAte = "";
  let pixBaselinePlano = "basico";
  let pixEstavaLiberado = false;
  let pixPlanoSelecionado = "premium";
  let pixGeracaoToken = 0;
  let contextoAtual = {
    obterLoja: () => null,
    obterEmail: () => "",
    obterPrecoPlano: (cod) => (cod === "basico" ? 59.9 : 89.9),
    carregarPlanos: async () => null,
    recarregarDados: async () => {}
  };

  function configurar(ctx) {
    contextoAtual = { ...contextoAtual, ...(ctx || {}) };
  }

  function estaAberto() {
    return modalPixAberto;
  }

  function pararPolling() {
    if (timerPollingPixAdmin) {
      clearInterval(timerPollingPixAdmin);
      timerPollingPixAdmin = null;
    }
    tentativasPixAdmin = 0;
  }

  function fecharModalPix() {
    modalPixAberto = false;
    pararPolling();
    $("modal-pix-renovacao")?.classList.remove("aberto");
  }

  function atualizarBotoesPlanosPixModal() {
    const precoBasico = contextoAtual.obterPrecoPlano("basico");
    const precoPremium = contextoAtual.obterPrecoPlano("premium");
    if ($("pix-preco-basico")) $("pix-preco-basico").textContent = `R$ ${formatarMoeda(precoBasico)}/mês`;
    if ($("pix-preco-premium")) $("pix-preco-premium").textContent = `R$ ${formatarMoeda(precoPremium)}/mês`;

    $("btn-pix-plano-basico")?.classList.toggle("ativo", pixPlanoSelecionado === "basico");
    $("btn-pix-plano-premium")?.classList.toggle("ativo", pixPlanoSelecionado === "premium");
  }

  async function verificarStatus(exibirPendente = false) {
    const loja = contextoAtual.obterLoja();
    if (!loja?.id || typeof window.consultarStatusAprovacaoCadastro !== "function") return;
    const st = await window.consultarStatusAprovacaoCadastro(loja.id);
    if (!st?.ok) return;

    const vencNovo = String(st.data_vencimento || st.vencimento_mensalidade || "").slice(0, 10);
    const ateNovo = String(st.assinatura_ate || "");
    const statusAss = String(st.status_assinatura || "").toLowerCase();
    const statusLoja = String(st.status || "").toLowerCase();
    const planoNovo = planoDaLoja(st);

    const agoraLiberado = (statusAss === "ativo" || statusLoja === "ativo" || statusLoja === "ativa") &&
      !MENSALIDADE_BLOQUEADA.includes(String(st.status_mensalidade || "").toLowerCase());

    const mudouPlano = Boolean(pixEstavaLiberado && agoraLiberado && planoNovo !== pixBaselinePlano);
    const renovou = (!pixEstavaLiberado && agoraLiberado) ||
      (vencNovo && vencNovo > pixBaselineVencimento) ||
      (ateNovo && pixBaselineAssinaturaAte && ateNovo > pixBaselineAssinaturaAte) ||
      mudouPlano;

    if (renovou) {
      pararPolling();
      const dtExibir = ateNovo || vencNovo;
      if ($("status-pix-admin")) {
        $("status-pix-admin").textContent =
          `Pagamento confirmado! ${rotuloPlano(planoNovo)} liberado${dtExibir ? ` até ${formatarDataBr(dtExibir)}` : ""}.`;
      }
      if ($("erro-pix-admin")) $("erro-pix-admin").textContent = "";
      await contextoAtual.recarregarDados();
      setTimeout(() => {
        if (modalPixAberto) fecharModalPix();
      }, 2200);
      return;
    }

    if (exibirPendente && $("erro-pix-admin")) {
      $("erro-pix-admin").textContent = "Pagamento ainda não compensado. Assim que o PIX for confirmado, o acesso e o plano serão atualizados automaticamente.";
    }
  }

  async function gerarParaPlano(planoCodigo) {
    const loja = contextoAtual.obterLoja();
    if (!loja?.id) return;
    pixPlanoSelecionado = String(planoCodigo || "").toLowerCase() === "basico" ? "basico" : "premium";
    atualizarBotoesPlanosPixModal();

    const valor = contextoAtual.obterPrecoPlano(pixPlanoSelecionado);
    const email = contextoAtual.obterEmail() || loja.dono_email || loja.email || "";
    const tokenAtual = ++pixGeracaoToken;

    if ($("admin-pix-plano-info")) {
      $("admin-pix-plano-info").textContent =
        `Barbearia: ${loja.nome} · ${rotuloPlano(pixPlanoSelecionado)}: R$ ${formatarMoeda(valor)} (+30 dias). Liberação automática via PIX.`;
    }
    if ($("admin-pix-chave")) $("admin-pix-chave").textContent = PLANO?.pixChave || "-";
    if ($("admin-pix-recebedor")) $("admin-pix-recebedor").textContent = PLANO?.pixRecebedor || "-";
    if ($("status-pix-admin")) $("status-pix-admin").textContent = "";
    if ($("erro-pix-admin")) $("erro-pix-admin").textContent = "";

    $("admin-pix-loading")?.classList.remove("hidden");
    $("admin-pix-qr-box")?.classList.add("hidden");
    $("admin-pix-qr")?.classList.add("hidden");
    $("admin-pix-copia-cola")?.classList.add("hidden");

    try {
      const resPix = typeof window.gerarPixAutomaticoAssinatura === "function"
        ? await window.gerarPixAutomaticoAssinatura(loja.id, email, valor, pixPlanoSelecionado)
        : { ok: false };

      if (tokenAtual !== pixGeracaoToken || !modalPixAberto) return;

      $("admin-pix-loading")?.classList.add("hidden");

      if (resPix?.ok && (resPix.qr_code_base64 || resPix.copia_e_cola)) {
        if (resPix.qr_code_base64 && $("admin-pix-qr")) {
          $("admin-pix-qr").src = resPix.qr_code_base64.startsWith("data:")
            ? resPix.qr_code_base64
            : `data:image/png;base64,${resPix.qr_code_base64}`;
          $("admin-pix-qr").classList.remove("hidden");
        }
        if (resPix.copia_e_cola && $("admin-pix-copia-cola")) {
          $("admin-pix-copia-cola").textContent = resPix.copia_e_cola;
          $("admin-pix-copia-cola").classList.remove("hidden");
        }
        $("admin-pix-qr-box")?.classList.remove("hidden");
      } else if ($("erro-pix-admin")) {
        $("erro-pix-admin").textContent =
          "QR Code automático indisponível no momento — utilize a Chave PIX alternativa abaixo e avise o administrador se precisar.";
      }
    } catch (_) {
      if (tokenAtual !== pixGeracaoToken || !modalPixAberto) return;
      $("admin-pix-loading")?.classList.add("hidden");
      if ($("erro-pix-admin")) {
        $("erro-pix-admin").textContent = "Não foi possível gerar o QR Code agora. Utilize a Chave PIX abaixo.";
      }
    }
  }

  async function abrirModalPix(planoPreferido = null) {
    const loja = contextoAtual.obterLoja();
    if (!loja?.id) return;
    modalPixAberto = true;
    pararPolling();

    await contextoAtual.carregarPlanos();

    pixEstavaLiberado = assinaturaLiberada(loja) && !lojaEmTrial(loja);
    pixBaselineVencimento = String(loja.data_vencimento || loja.vencimento_mensalidade || "").slice(0, 10);
    pixBaselineAssinaturaAte = String(loja.assinatura_ate || "");
    pixBaselinePlano = planoDaLoja(loja);

    const planoInicial = planoPreferido === "basico" || planoPreferido === "premium"
      ? planoPreferido
      : (pixBaselinePlano === "basico" ? "basico" : "premium");

    $("modal-pix-renovacao")?.classList.add("aberto");
    await gerarParaPlano(planoInicial);

    timerPollingPixAdmin = setInterval(() => {
      tentativasPixAdmin += 1;
      if (!modalPixAberto || tentativasPixAdmin > 150) {
        pararPolling();
        return;
      }
      verificarStatus(false);
    }, 6000);
  }

  window.AdminPix = {
    configurar,
    estaAberto,
    pararPolling,
    fecharModalPix,
    verificarStatus,
    gerarParaPlano,
    abrirModalPix
  };
})();
