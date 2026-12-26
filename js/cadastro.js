/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia com CPF/CNPJ,
   validação de telefone e e-mail, link de confirmação e
   encaminhamento para etapa de pagamento/aprovação
   ========================================================================== */
(function () {
  "use strict";

  let emailAutenticado = false;
  let emailAutenticadoValor = "";
  let telefoneVerificado = false;
  let telefoneVerificadoValor = "";
  let ownerIdAutenticado = null;
  let cadastrando = false;
  let timerMonitoramentoPix = null;
  let cadastroEmMonitoramento = null;
  let tentativasMonitoramentoPix = 0;
  let autenticandoAcesso = false;
  const CHAVE_SESSAO_BARBEIRO = "barbearia_admin_sessao_v1";
  const urlParamsAtual = new URLSearchParams(window.location.search);
  const planoUrlParam = String(urlParamsAtual.get("plano") || "").toLowerCase().trim();
  const temParametroPlanoUrl = planoUrlParam === "basico" || planoUrlParam === "premium";
  let planoSelecionado = planoUrlParam === "basico" ? "basico" : "premium";
  let planosConfigMapa = {
    basico: { codigo: "basico", nome: "Plano Básico", preco_mensal: 59.90 },
    premium: { codigo: "premium", nome: "Plano Premium", preco_mensal: 89.90 }
  };

  function salvarSessaoBarbearia(dados, persistirLocal = false) {
    const serializado = JSON.stringify({
      email: dados.email,
      lojaId: dados.lojaId,
      slug: dados.slug,
      token: dados.token || null,
      authSupabase: Boolean(dados.authSupabase)
    });
    try {
      sessionStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
    } catch (_) {}
    try {
      if (persistirLocal) {
        localStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
      } else {
        localStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
      }
    } catch (_) {}
  }

  function obterClienteSupabase() {
    return window.db || window.sb || null;
  }

  function atualizarUiSelecaoPlano(fazerScroll = false) {
    const cod = planoSelecionado === "basico" ? "basico" : "premium";
    const cfg = planosConfigMapa[cod] || planosConfigMapa.premium;
    const precoFmt = formatarMoeda(cfg.preco_mensal);

    if ($("plano-escolhido")) $("plano-escolhido").value = cod;
    $("card-plano-basico")?.classList.toggle("selecionado", cod === "basico");
    $("card-plano-premium")?.classList.toggle("selecionado", cod === "premium");

    const btnFormBas = $("btn-form-trocar-basico");
    const btnFormPrem = $("btn-form-trocar-premium");
    if (btnFormBas) {
      btnFormBas.className = cod === "basico" ? "btn btn-sm" : "btn btn-sec btn-sm";
    }
    if (btnFormPrem) {
      btnFormPrem.className = cod === "premium" ? "btn btn-sm" : "btn btn-sec btn-sm";
    }

    if ($("preco-card-basico")) $("preco-card-basico").textContent = `R$ ${formatarMoeda(planosConfigMapa.basico.preco_mensal)}`;
    if ($("preco-card-premium")) $("preco-card-premium").textContent = `R$ ${formatarMoeda(planosConfigMapa.premium.preco_mensal)}`;

    if ($("texto-plano-selecionado-form")) {
      $("texto-plano-selecionado-form").textContent = `${cfg.nome} — R$ ${precoFmt}/mês após 7 dias grátis`;
    }
    const avisoPlanoUrl = $("aviso-plano-url");
    if (avisoPlanoUrl) {
      if (temParametroPlanoUrl) {
        const nomeCurto = cod === "basico" ? "Básico" : "Premium";
        avisoPlanoUrl.textContent = `Plano selecionado: ${nomeCurto} — 7 dias grátis ativados`;
        avisoPlanoUrl.classList.remove("hidden");
      } else {
        avisoPlanoUrl.classList.add("hidden");
      }
    }
    if ($("btn-cadastrar-barbearia") && !cadastrando) {
      $("btn-cadastrar-barbearia").textContent = "Finalizar Cadastro e Acessar Painel";
    }

    if (fazerScroll) {
      ($("card-formulario-cadastro") || $("form-filiacao"))?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => $("nome-barbearia")?.focus(), 250);
    }
  }

  async function carregarPrecosPlanosCadastro() {
    if (typeof window.listarPlanosConfig !== "function") {
      atualizarUiSelecaoPlano(false);
      return;
    }
    try {
      const res = await window.listarPlanosConfig();
      if (res?.basico && res?.premium) {
        planosConfigMapa = { basico: res.basico, premium: res.premium };
      }
    } catch (_) {}
    atualizarUiSelecaoPlano(false);
  }

  function atualizarPrevia() {
    const base = gerarSlugBase($("slug-barbearia").value || $("nome-barbearia").value);
    $("previa-slug").textContent = linkPagina("index.html", base, true);
  }

  function mostrarErro(msg) {
    const box = $("box-erro-filiacao");
    box.textContent = msg;
    box.classList.remove("hidden");
  }

  function limparErro() {
    const box = $("box-erro-filiacao");
    box.textContent = "";
    box.classList.add("hidden");
  }

  function sincronizarEstadoVerificacao() {
    const emailAtual = normalizarEmail($("email-barbearia").value);
    if (emailAutenticado && emailAtual !== emailAutenticadoValor) {
      emailAutenticado = false;
      emailAutenticadoValor = "";
    }

    const telAtual = limparTelefone($("telefone-barbearia").value);
    if (telefoneVerificado && telAtual !== telefoneVerificadoValor) {
      telefoneVerificado = false;
      telefoneVerificadoValor = "";
    }
  }

  async function sincronizarSessaoAuthEmail() {
    const sbClient = obterClienteSupabase();
    if (!sbClient?.auth || typeof sbClient.auth.getSession !== "function") return;
    try {
      const { data } = await sbClient.auth.getSession();
      const user = data?.session?.user;
      const emailSessao = normalizarEmail(user?.email);
      if (!emailSessao) return;

      const inputEmail = $("email-barbearia");
      const emailCampo = normalizarEmail(inputEmail?.value);
      if (inputEmail && !emailCampo) {
        inputEmail.value = emailSessao;
      }

      if (!emailCampo || emailCampo === emailSessao) {
        emailAutenticado = true;
        emailAutenticadoValor = emailSessao;
        ownerIdAutenticado = user.id || ownerIdAutenticado;
      }
    } catch (_) {}
  }

  async function verificarDuplicidadeCpfEmail(doc, email, telefone = "") {
    if (typeof window.verificarCadastroExistente === "function") {
      return await window.verificarCadastroExistente(doc, email, telefone);
    }
    return { duplicado: false };
  }

  const DDD_VALIDOS_BRASIL = new Set([
    "11", "12", "13", "14", "15", "16", "17", "18", "19",
    "21", "22", "24", "27", "28",
    "31", "32", "33", "34", "35", "37", "38",
    "41", "42", "43", "44", "45", "46", "47", "48", "49",
    "51", "53", "54", "55",
    "61", "62", "64", "65", "66", "67", "68", "69",
    "71", "73", "74", "75", "77", "79",
    "81", "82", "83", "84", "85", "86", "87", "88", "89",
    "91", "92", "93", "94", "95", "96", "97", "98", "99"
  ]);

  function telefoneComDddValido(tel) {
    if (!telefoneValido(tel)) return false;
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length >= 12) digitos = digitos.slice(2);
    return DDD_VALIDOS_BRASIL.has(digitos.slice(0, 2));
  }

  async function verificarWhatsappNaTabelaBarbearias(telefone) {
    const sbClient = obterClienteSupabase();
    if (!sbClient) return { duplicado: false };
    const chave = normalizarTelefoneChaveLocal(telefone);
    if (!chave) return { duplicado: false };
    try {
      const { data, error } = await sbClient
        .from("barbearias")
        .select("telefone, whatsapp");
      if (error) return { duplicado: false };
      const duplicado = (data || []).some((loja) => {
        return [loja.telefone, loja.whatsapp].some((valor) => normalizarTelefoneChaveLocal(valor) === chave);
      });
      return {
        duplicado,
        mensagem: duplicado
          ? "Este telefone / WhatsApp já está cadastrado na tabela de barbearias. Informe outro número."
          : ""
      };
    } catch (_) {
      return { duplicado: false };
    }
  }

  function normalizarTelefoneChaveLocal(tel) {
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length >= 12) digitos = digitos.slice(2);
    return digitos;
  }

  function traduzirErroCadastro(mensagem) {
    const texto = String(mensagem || "");
    const lower = texto.toLowerCase();
    if (lower.includes("23505") || lower.includes("duplicate key") || lower.includes("unique constraint") || lower.includes("já cadastrado")) {
      if (lower.includes("cpf")) {
        return "Este CPF/CNPJ já está vinculado a uma barbearia cadastrada. Exclua a barbearia anterior para reutilizar o documento.";
      }
      if (lower.includes("telefone") || lower.includes("whatsapp")) {
        return "Este telefone / WhatsApp já está vinculado a uma barbearia cadastrada. Informe outro número ou exclua o cadastro anterior.";
      }
      if (lower.includes("email") || lower.includes("e-mail")) {
        return "Este e-mail já está vinculado a uma barbearia cadastrada. Exclua a barbearia anterior para reutilizar o e-mail.";
      }
      if (lower.includes("slug")) {
        return "Este identificador (slug) já está em uso. Tente outro nome ou slug.";
      }
      return "Já existe um cadastro com estes dados. Exclua a barbearia anterior para liberar um novo registro.";
    }
    return texto;
  }

  async function carregarPixAutomaticoPosCadastro(registro, emailPadrao) {
    const boxAuto = $("box-pix-automatico");
    const imgQr = $("cadastro-pix-qr");
    const boxCopia = $("cadastro-pix-copia-cola");
    if (!boxAuto || !registro?.id || typeof window.gerarPixAutomaticoAssinatura !== "function") return;

    boxAuto.classList.add("hidden");
    imgQr?.classList.add("hidden");
    boxCopia?.classList.add("hidden");

    try {
      const planoCod = String(registro?.plano || planoSelecionado || "premium").toLowerCase() === "basico" ? "basico" : "premium";
      const valorPlano = Number(registro?.valor_mensalidade ?? planosConfigMapa[planoCod]?.preco_mensal ?? 89.90);
      const resPix = await window.gerarPixAutomaticoAssinatura(registro.id, emailPadrao, valorPlano, planoCod);
      if (!resPix?.ok) return;

      let temConteudo = false;
      if (resPix.qr_code_base64 && imgQr) {
        imgQr.src = resPix.qr_code_base64.startsWith("data:")
          ? resPix.qr_code_base64
          : `data:image/png;base64,${resPix.qr_code_base64}`;
        imgQr.classList.remove("hidden");
        temConteudo = true;
      }
      if (resPix.copia_e_cola && boxCopia) {
        boxCopia.textContent = resPix.copia_e_cola;
        boxCopia.classList.remove("hidden");
        temConteudo = true;
      }
      if (temConteudo) {
        boxAuto.classList.remove("hidden");
      }
    } catch (_) {
      boxAuto.classList.add("hidden");
    }
  }

  function atualizarExibicaoPosCadastro(registro, nomePadrao, slugPadrao, emailPadrao) {
    const nomeCriado = registro?.nome || nomePadrao;
    const slugCriado = registro?.slug || slugPadrao;
    const planoCod = String(registro?.plano || planoSelecionado || "premium").toLowerCase() === "basico" ? "basico" : "premium";
    const planoNome = registro?.plano_nome || planosConfigMapa[planoCod]?.nome || (planoCod === "premium" ? "Plano Premium" : "Plano Básico");
    const emTrial = String(registro?.status || "").toLowerCase() === "trial" || String(registro?.status_assinatura || "").toLowerCase() === "trial";
    const aprovado = Boolean(registro?.aprovado_master) || String(registro?.status_assinatura || "").toLowerCase() === "ativo" || emTrial;
    const blocoLinks = $("bloco-links-aprovados");
    const blocoPagamento = $("bloco-pagamento-aprovacao");

    $("resumo-barbearia-criada").textContent =
      `Unidade "${nomeCriado}" (${slugCriado}) ativada no ${planoNome} com o e-mail "${emailPadrao}".`;

    const avisoMaster = $("aviso-autorizacao-master");
    if (aprovado) {
      const linkCliente = linkPagina("index.html", slugCriado, true);
      const linkAdmin = linkPagina("admin.html", slugCriado, true);
      const trialFimTxt = registro?.trial_fim ? formatarDataBr(String(registro.trial_fim).slice(0, 10)) : "";

      if (avisoMaster) {
        avisoMaster.textContent = emTrial
          ? `Seu período de 7 dias grátis no ${planoNome} está ativo${trialFimTxt ? ` até ${trialFimTxt}` : ""}! Seus links e o painel já estão liberados.`
          : `Assinatura ativa no ${planoNome}! Seus links individuais e o acesso ao painel já estão disponíveis.`;
      }
      $("url-cliente-gerada").textContent = linkCliente;
      $("url-cliente-gerada").href = linkCliente;
      $("url-admin-gerada").textContent = linkAdmin;
      $("url-admin-gerada").href = linkAdmin;
      $("btn-ir-agendamento").href = linkCliente;
      $("btn-ir-admin").href = linkAdmin;
      blocoPagamento?.classList.add("hidden");
      blocoLinks?.classList.remove("hidden");
    } else {
      const precoPlano = Number(registro?.valor_mensalidade ?? planosConfigMapa[planoCod]?.preco_mensal ?? 89.90);
      if (avisoMaster) {
        avisoMaster.textContent =
          "Cadastro pendente de pagamento e liberação da plataforma. Após a confirmação, seus links individuais serão liberados.";
      }
      if ($("cadastro-plano-valor")) $("cadastro-plano-valor").textContent = `${planoNome} — R$ ${formatarMoeda(precoPlano)}`;
      if ($("cadastro-pix-chave")) $("cadastro-pix-chave").textContent = PLANO?.pixChave || "-";
      if ($("cadastro-pix-recebedor")) $("cadastro-pix-recebedor").textContent = PLANO?.pixRecebedor || "-";
      blocoPagamento?.classList.remove("hidden");
      blocoLinks?.classList.add("hidden");
      carregarPixAutomaticoPosCadastro(registro, emailPadrao);
    }
  }

  function pararMonitoramentoAprovacao() {
    if (timerMonitoramentoPix) {
      clearInterval(timerMonitoramentoPix);
      timerMonitoramentoPix = null;
    }
    tentativasMonitoramentoPix = 0;
  }

  async function verificarAprovacaoCadastroAtual(exibirAvisoSePendente = false) {
    const ctx = cadastroEmMonitoramento;
    if (!ctx?.id || typeof window.consultarStatusAprovacaoCadastro !== "function") return;

    const status = await window.consultarStatusAprovacaoCadastro(ctx.id);
    if (!status?.ok) return;

    const aprovado = Boolean(status.aprovado_master) || String(status.status_assinatura || "").toLowerCase() === "ativo";
    if (aprovado) {
      pararMonitoramentoAprovacao();
      cadastroEmMonitoramento = null;
      atualizarExibicaoPosCadastro(status, ctx.nome, ctx.slug, ctx.email);
      return;
    }

    if (exibirAvisoSePendente && $("aviso-verificacao-pix-auto")) {
      $("aviso-verificacao-pix-auto").textContent =
        "Pagamento ainda não confirmado pelo sistema. Assim que o PIX compensar, seus links serão liberados automaticamente aqui.";
    }
  }

  function iniciarMonitoramentoAprovacao(registro, nomePadrao, slugPadrao, emailPadrao) {
    pararMonitoramentoAprovacao();
    if (!registro?.id) return;

    const jaAprovado = Boolean(registro.aprovado_master) || String(registro.status_assinatura || "").toLowerCase() === "ativo";
    if (jaAprovado) return;

    cadastroEmMonitoramento = {
      id: registro.id,
      nome: registro.nome || nomePadrao,
      slug: registro.slug || slugPadrao,
      email: emailPadrao
    };

    timerMonitoramentoPix = setInterval(() => {
      tentativasMonitoramentoPix += 1;
      if (tentativasMonitoramentoPix > 150) {
        pararMonitoramentoAprovacao();
        return;
      }
      verificarAprovacaoCadastroAtual(false);
    }, 6000);
  }

  async function cadastrarBarbearia(e) {
    e.preventDefault();
    if (cadastrando) return;

    const boxErro = $("box-erro-filiacao");
    const boxOk = $("box-resultado-filiacao");
    boxErro.classList.add("hidden");
    boxOk.classList.add("hidden");

    await sincronizarSessaoAuthEmail();
    sincronizarEstadoVerificacao();

    const nome = $("nome-barbearia").value.trim();
    const nomeResponsavel = $("nome-responsavel").value.trim();
    const slugEntrada = $("slug-barbearia").value.trim();
    const doc = limparDocumento($("cpf-responsavel").value);
    const telefone = $("telefone-barbearia").value.trim();
    const email = normalizarEmail($("email-barbearia").value);
    const planoFinal = ($("plano-escolhido")?.value || planoSelecionado) === "basico" ? "basico" : "premium";

    if (!nome || nome.length < 2) return mostrarErro("Informe o nome completo da barbearia.");
    if (!nomeResponsavel || nomeResponsavel.length < 2) return mostrarErro("Informe o nome completo do barbeiro / responsável.");
    if (doc && !cpfOuCnpjValido(doc)) return mostrarErro("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido ou deixe o campo vazio no trial.");
    if (!telefoneValido(telefone)) return mostrarErro("Informe um telefone / WhatsApp válido com DDD (10 ou 11 dígitos).");
    if (!email || !emailValido(email)) return mostrarErro("Informe um e-mail válido para autenticação e acesso ao painel.");
    if (!$("lgpd-consentimento-cadastro")?.checked) return mostrarErro("É necessário aceitar a Política de Privacidade (LGPD) para concluir o cadastro.");
    if (!emailAutenticado || emailAutenticadoValor !== email) {
      return mostrarErro("Confirme seu e-mail pelo link enviado antes de concluir o cadastro.");
    }
    const btn = $("btn-cadastrar-barbearia");
    const textoOriginalBtn = btn.textContent || "Começar 7 dias grátis";
    cadastrando = true;
    btn.disabled = true;
    btn.textContent = "Ativando seus 7 dias grátis...";

    try {
      const checagem = await verificarDuplicidadeCpfEmail(doc, email, telefone);
      if (checagem?.duplicado) {
        return mostrarErro(checagem.mensagem);
      }

      const slugBase = gerarSlugBase(slugEntrada || nome);
      const slugFinal = await gerarSlugUnico(slugBase);
      const telefoneLimpo = limparTelefone(telefone);
      const whatsappNormalizado = normalizarTelefoneBr(telefone);
      const estadoInicial = typeof CADASTRO_ESTADO_INICIAL !== "undefined" ? CADASTRO_ESTADO_INICIAL : {};
      const servicosIniciais = Array.isArray(window.SERVICOS_INICIAIS) ? window.SERVICOS_INICIAIS : [];

      const payloadBarbearia = {
        nome,
        nome_responsavel: nomeResponsavel,
        responsavel_nome: nomeResponsavel,
        slug: slugFinal,
        cpf: doc,
        cpf_responsavel: doc,
        cpf_cnpj: doc,
        telefone: telefoneLimpo,
        whatsapp: whatsappNormalizado,
        telefone_verificado: telefoneVerificado,
        email,
        email_responsavel: email,
        dono_email: email,
        email_autenticado: emailAutenticado,
        lgpd_aceite: true,
        lgpd_aceite_em: new Date().toISOString(),
        lgpd_versao: "2026-12",
        ...(ownerIdAutenticado ? { owner_id: ownerIdAutenticado } : {}),
        plano: planoFinal,
        aprovado_master: true,
        precisa_trocar_senha: true,
        servicos: servicosIniciais,
        ...estadoInicial
      };

      const resCadastro = await cadastrarBarbeariaPublica(payloadBarbearia);
      if (!resCadastro?.ok) {
        throw new Error(traduzirErroCadastro(resCadastro?.erro || "Falha ao registrar cadastro."));
      }

      const criada = resCadastro.barbearia || null;
      atualizarExibicaoPosCadastro(criada, nome, slugFinal, email);
      const emTrial = String(criada?.status || "").toLowerCase() === "trial" || String(criada?.status_assinatura || "").toLowerCase() === "trial";
      if (!emTrial) {
        iniciarMonitoramentoAprovacao(criada, nome, slugFinal, email);
      }

      const avisoServicos = $("aviso-servicos-iniciais");
      avisoServicos.classList.add("hidden");

      emailAutenticado = false;
      emailAutenticadoValor = "";
      telefoneVerificado = false;
      telefoneVerificadoValor = "";
      ownerIdAutenticado = null;
      window.location.href = `./admin.html?b=${encodeURIComponent(slugFinal)}`;
    } catch (err) {
      mostrarErro("Erro ao cadastrar barbearia: " + traduzirErroCadastro(err?.message || String(err)));
    } finally {
      cadastrando = false;
      btn.disabled = false;
      atualizarUiSelecaoPlano(false);
      if (!btn.textContent) btn.textContent = textoOriginalBtn;
    }
  }

  $("btn-escolher-plano-basico")?.addEventListener("click", () => {
    planoSelecionado = "basico";
    atualizarUiSelecaoPlano(true);
  });
  $("btn-escolher-plano-premium")?.addEventListener("click", () => {
    planoSelecionado = "premium";
    atualizarUiSelecaoPlano(true);
  });
  $("btn-form-trocar-basico")?.addEventListener("click", () => {
    planoSelecionado = "basico";
    atualizarUiSelecaoPlano(false);
  });
  $("btn-form-trocar-premium")?.addEventListener("click", () => {
    planoSelecionado = "premium";
    atualizarUiSelecaoPlano(false);
  });

  $("cpf-responsavel").addEventListener("input", (e) => {
    e.target.value = formatarCpfOuCnpj(e.target.value);
  });
  $("telefone-barbearia")?.addEventListener("input", (e) => {
    e.target.value = formatarTelefoneBr(e.target.value);
    sincronizarEstadoVerificacao();
    atualizarContinuarContato();
  });
  $("email-barbearia")?.addEventListener("input", () => {
    sincronizarEstadoVerificacao();
    atualizarEstadoFinalCadastro();
  });
  $("nome-barbearia").addEventListener("input", atualizarPrevia);
  $("slug-barbearia").addEventListener("input", atualizarPrevia);

  let etapaWizardCadastro = 1;

  function mostrarEtapaWizard(etapa) {
    etapaWizardCadastro = Math.max(1, Math.min(3, etapa));
    document.querySelectorAll("[data-wizard-step]").forEach((secao) => {
      secao.classList.toggle("hidden", Number(secao.dataset.wizardStep) !== etapaWizardCadastro);
    });
    document.querySelectorAll("[data-wizard-progress]").forEach((item) => {
      const itemEtapa = Number(item.dataset.wizardProgress);
      item.classList.toggle("ativo", itemEtapa === etapaWizardCadastro);
      item.classList.toggle("concluido", itemEtapa < etapaWizardCadastro);
    });

    $("btn-wizard-voltar")?.classList.toggle("hidden", etapaWizardCadastro === 1);
    $("btn-wizard-continuar")?.classList.toggle("hidden", etapaWizardCadastro === 3);
    $("btn-cadastrar-barbearia")?.classList.toggle("hidden", etapaWizardCadastro !== 3);
    atualizarContinuarContato();
    atualizarEstadoFinalCadastro();
    ($("card-formulario-cadastro") || $("form-filiacao"))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function validarEtapaWizard(etapa) {
    if (etapa === 1) {
      const nome = $("nome-barbearia")?.value.trim() || "";
      const responsavel = $("nome-responsavel")?.value.trim() || "";
      if (nome.length < 2) return mostrarErro("Informe o nome da barbearia."), false;
      if (responsavel.length < 2) return mostrarErro("Informe o nome do responsável."), false;
      return true;
    }

    if (etapa === 2) {
      const telefone = $("telefone-barbearia")?.value.trim() || "";
      const doc = limparDocumento($("cpf-responsavel")?.value || "");
      if (!telefoneComDddValido(telefone)) return mostrarErro("Informe um WhatsApp válido com DDD brasileiro válido."), false;
      if (doc && !cpfOuCnpjValido(doc)) return mostrarErro("Informe um CPF/CNPJ válido ou deixe o campo vazio."), false;
      return true;
    }

    if (etapa === 3) {
      const email = normalizarEmail($("email-barbearia")?.value || "");
      const senha = $("senha-barbearia")?.value || "";
      const confirmarSenha = $("confirmar-senha-barbearia")?.value || "";
      if (!email || !emailValido(email)) return mostrarErro("Informe um e-mail válido."), false;
      if (senha.length < 6) return mostrarErro("A senha deve ter pelo menos 6 caracteres."), false;
      if (senha !== confirmarSenha) return mostrarErro("A confirmação da senha não corresponde."), false;
      if (!$("lgpd-consentimento-cadastro")?.checked) return mostrarErro("É necessário aceitar a Política de Privacidade (LGPD)."), false;
      return true;
    }

    return true;
  }

  function atualizarContinuarContato() {
    const botao = $("btn-wizard-continuar");
    if (!botao) return;
    botao.disabled = etapaWizardCadastro === 2
      ? !telefoneComDddValido($("telefone-barbearia")?.value || "")
      : etapaWizardCadastro === 3;
  }

  function atualizarEstadoFinalCadastro() {
    const email = normalizarEmail($("email-barbearia")?.value || "");
    const senha = $("senha-barbearia")?.value || "";
    const confirmarSenha = $("confirmar-senha-barbearia")?.value || "";
    const botao = $("btn-cadastrar-barbearia");
    if (botao) {
      botao.disabled = !(email && emailValido(email) && senha.length >= 6 && senha === confirmarSenha && $("lgpd-consentimento-cadastro")?.checked);
    }
  }

  $("lgpd-consentimento-cadastro")?.addEventListener("change", atualizarEstadoFinalCadastro);
  $("senha-barbearia")?.addEventListener("input", atualizarEstadoFinalCadastro);
  $("confirmar-senha-barbearia")?.addEventListener("input", atualizarEstadoFinalCadastro);

  $("btn-wizard-continuar")?.addEventListener("click", () => {
    if (!validarEtapaWizard(etapaWizardCadastro)) return;
    mostrarEtapaWizard(etapaWizardCadastro + 1);
  });

  $("btn-wizard-voltar")?.addEventListener("click", () => {
    mostrarEtapaWizard(etapaWizardCadastro - 1);
  });

  async function finalizarCadastroDireto(event) {
    event.preventDefault();
    if (etapaWizardCadastro !== 3 || !validarEtapaWizard(3)) return;

    limparErro();
    const email = normalizarEmail($("email-barbearia")?.value || "");
    const senha = $("senha-barbearia")?.value || "";
    const confirmarSenha = $("confirmar-senha-barbearia")?.value || "";
    const nome = $("nome-barbearia")?.value.trim() || "";
    const nomeResponsavel = $("nome-responsavel")?.value.trim() || "";
    const telefone = $("telefone-barbearia")?.value.trim() || "";
    const slugEntrada = $("slug-barbearia")?.value.trim() || "";
    const plano = ($("plano-escolhido")?.value || planoSelecionado) === "basico" ? "basico" : "premium";
    const doc = limparDocumento($("cpf-responsavel")?.value || "");

    if (!telefoneComDddValido(telefone)) {
      return mostrarErro("Informe um WhatsApp válido com DDD brasileiro válido.");
    }
    if (doc && !cpfOuCnpjValido(doc)) {
      return mostrarErro("Informe um CPF/CNPJ válido ou deixe o campo vazio.");
    }
    if (senha.length < 6) return mostrarErro("A senha deve ter pelo menos 6 caracteres.");
    if (senha !== confirmarSenha) return mostrarErro("A confirmação da senha não corresponde.");

    const checagem = await verificarDuplicidadeCpfEmail(doc, email, telefone);
    if (checagem?.duplicado) return mostrarErro(checagem.mensagem);
    const checagemWhatsapp = await verificarWhatsappNaTabelaBarbearias(telefone);
    if (checagemWhatsapp?.duplicado) return mostrarErro(checagemWhatsapp.mensagem);

    const slugBase = gerarSlugBase(slugEntrada || nome);
    const slug = await gerarSlugUnico(slugBase);
    const pendente = {
      nomeBarbearia: nome,
      nomeResponsavel,
      slug,
      whatsapp: normalizarTelefoneBr(telefone),
      telefone: limparTelefone(telefone),
      plano,
      email,
      cpf: doc,
      lgpdAceite: true,
      lgpdAceiteEm: new Date().toISOString(),
      lgpdVersao: "2026-12"
    };

    const sbClient = obterClienteSupabase();
    if (!sbClient?.auth?.signUp) {
      return mostrarErro("Cliente de autenticação do Supabase indisponível.");
    }

    const botao = $("btn-cadastrar-barbearia");
    botao.disabled = true;
    botao.textContent = "Criando conta e barbearia...";
    let contaCriadaNestaTentativa = false;
    let authData = null;
    let userId = null;
    try {
      const sessaoAtual = await sbClient.auth.getSession();
      const usuarioAtual = sessaoAtual?.data?.session?.user;
      const emailAtual = normalizarEmail(usuarioAtual?.email || "");

      if (sessaoAtual?.data?.session && emailAtual === email) {
        authData = sessaoAtual.data;
      } else {
        const resultadoSignUp = await sbClient.auth.signUp({
          email,
          password: senha,
          options: {
            data: {
              barbearia_nome: nome,
              responsavel: nomeResponsavel,
              slug,
              whatsapp: pendente.whatsapp,
              plano,
              lgpd_aceito: true
            }
          }
        });
        const signUpError = resultadoSignUp.error;
        authData = resultadoSignUp.data;

        if (signUpError) {
          const resultadoLogin = await sbClient.auth.signInWithPassword({ email, password: senha });
          if (resultadoLogin.error || !resultadoLogin.data?.session) {
            throw new Error("Não foi possível criar ou reutilizar a conta: " + signUpError.message);
          }
          authData = resultadoLogin.data;
        } else {
          contaCriadaNestaTentativa = true;
        }
      }

      userId = authData?.session?.user?.id || authData?.user?.id;
      if (!authData?.session) {
        return mostrarErro("A conta foi criada, mas o Supabase exige confirmação de e-mail. Desative a confirmação de e-mail no Supabase para permitir o acesso imediato.");
      }
      if (!userId) return mostrarErro("A conta foi criada, mas o usuário autenticado não foi identificado.");

      const trialInicio = new Date();
      const trialFim = new Date(trialInicio);
      trialFim.setDate(trialFim.getDate() + 7);
      const payloadBarbearia = {
        nome,
        nome_responsavel: nomeResponsavel,
        responsavel_nome: nomeResponsavel,
        slug,
        cpf: doc,
        cpf_responsavel: doc,
        cpf_cnpj: doc,
        telefone: pendente.telefone,
        whatsapp: pendente.whatsapp,
        telefone_verificado: true,
        email,
        email_responsavel: email,
        dono_email: email,
        email_autenticado: true,
        owner_id: userId,
        plano,
        aprovado_master: true,
        precisa_trocar_senha: false,
        status: "trial",
        status_assinatura: "trial",
        status_mensalidade: "trial",
        trial_inicio: trialInicio.toISOString(),
        trial_fim: trialFim.toISOString(),
        agendamento_ativo: true,
        lgpd_aceite: true,
        lgpd_aceite_em: pendente.lgpdAceiteEm,
        lgpd_versao: pendente.lgpdVersao,
        servicos: Array.isArray(window.SERVICOS_INICIAIS) ? window.SERVICOS_INICIAIS : []
      };

      const resultado = await cadastrarBarbeariaPublica(payloadBarbearia);
      if (!resultado?.ok) {
        throw new Error(traduzirErroCadastro(resultado?.erro || "Falha ao criar o registro da barbearia."));
      }

      const criada = resultado.barbearia || null;
      const slugFinal = criada?.slug || slug;
      if (criada?.id) {
        const { error: erroVinculoTrial } = await sbClient
          .from("barbearias")
          .update({
            owner_id: userId,
            status: "trial",
            status_assinatura: "trial",
            status_mensalidade: "trial",
            trial_inicio: trialInicio.toISOString(),
            trial_fim: trialFim.toISOString(),
            precisa_trocar_senha: false,
            agendamento_ativo: true
          })
          .eq("id", criada.id);
        if (erroVinculoTrial) {
          throw new Error("Barbearia criada, mas não foi possível vincular o usuário e ativar o trial: " + erroVinculoTrial.message);
        }
      }
      salvarSessaoBarbearia({
        email,
        lojaId: criada?.id || null,
        slug: slugFinal,
        token: authData.session.access_token,
        authSupabase: true
      });
      window.location.href = `./admin.html?b=${encodeURIComponent(slugFinal)}`;
    } catch (err) {
      if (contaCriadaNestaTentativa) {
        await sbClient.rpc("remover_conta_auth_orfa").catch(() => {});
      }
      mostrarErro("Falha ao finalizar o cadastro: " + traduzirErroCadastro(err?.message || "tente novamente."));
    } finally {
      botao.disabled = false;
      botao.textContent = "Finalizar Cadastro e Acessar Painel";
    }
  }

  $("form-filiacao")?.addEventListener("submit", finalizarCadastroDireto);

  mostrarEtapaWizard(1);

  $("btn-copiar-pix-cadastro")?.addEventListener("click", async () => {
    const chave = PLANO?.pixChave || $("cadastro-pix-chave")?.textContent || "";
    if (!chave || chave === "-") return;
    const btn = $("btn-copiar-pix-cadastro");
    try {
      await navigator.clipboard.writeText(chave);
      btn.textContent = "Chave PIX copiada!";
      setTimeout(() => { btn.textContent = "Copiar chave PIX"; }, 2000);
    } catch (_) {
      window.prompt("Copie a chave PIX:", chave);
    }
  });

  $("btn-copiar-pix-copia-cola")?.addEventListener("click", async () => {
    const codigo = $("cadastro-pix-copia-cola")?.textContent?.trim() || "";
    if (!codigo) return;
    const btn = $("btn-copiar-pix-copia-cola");
    try {
      await navigator.clipboard.writeText(codigo);
      btn.textContent = "PIX Copia e Cola copiado!";
      setTimeout(() => { btn.textContent = "Copiar PIX Copia e Cola"; }, 2000);
    } catch (_) {
      window.prompt("Copie o código PIX:", codigo);
    }
  });

  $("btn-verificar-liberacao-cadastro")?.addEventListener("click", async () => {
    const btn = $("btn-verificar-liberacao-cadastro");
    if (btn) btn.disabled = true;
    try {
      await verificarAprovacaoCadastroAtual(true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && cadastroEmMonitoramento) {
      verificarAprovacaoCadastroAtual(false);
    }
  });


  function alternarModoCadastroAcesso(modo) {
    const ehAcesso = modo === "acesso";
    const tabCad = $("tab-cadastro-barbearia");
    const tabAcesso = $("tab-acesso-painel");
    const painelCad = $("painel-cadastro-barbearia");
    const painelAcesso = $("painel-acesso-unificado");

    tabCad?.classList.toggle("ativo", !ehAcesso);
    tabCad?.setAttribute("aria-selected", !ehAcesso ? "true" : "false");
    tabAcesso?.classList.toggle("ativo", ehAcesso);
    tabAcesso?.setAttribute("aria-selected", ehAcesso ? "true" : "false");

    painelCad?.classList.toggle("hidden", ehAcesso);
    painelAcesso?.classList.toggle("hidden", !ehAcesso);

    if (ehAcesso) {
      setTimeout(() => $("acesso-email")?.focus(), 40);
    }
  }

  function mostrarErroAcesso(msg) {
    const errBox = $("erro-acesso-unificado");
    const okBox = $("ok-acesso-unificado");
    if (okBox) {
      okBox.textContent = "";
      okBox.classList.add("hidden");
    }
    if (errBox) {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
    }
  }

  function mostrarOkAcesso(msg) {
    const errBox = $("erro-acesso-unificado");
    const okBox = $("ok-acesso-unificado");
    if (errBox) {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    }
    if (okBox) {
      okBox.textContent = msg;
      okBox.classList.remove("hidden");
    }
  }

  function limparMensagensAcesso() {
    $("erro-acesso-unificado")?.classList.add("hidden");
    $("ok-acesso-unificado")?.classList.add("hidden");
  }

  async function realizarAcessoUnificado(e) {
    e.preventDefault();
    if (autenticandoAcesso) return;
    limparMensagensAcesso();

    const email = normalizarEmail($("acesso-email")?.value);
    const senha = String($("acesso-senha")?.value || "");

    if (!email || !emailValido(email)) {
      return mostrarErroAcesso("Informe um e-mail válido.");
    }
    if (!senha) {
      return mostrarErroAcesso("Informe sua senha.");
    }

    const btn = $("btn-entrar-acesso");
    const textoOriginal = btn?.textContent || "Entrar no Painel";
    autenticandoAcesso = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Autenticando...";
    }

    try {
      // 1) Reconhecimento exclusivo do acesso Master
      if (window.AppSistema?.ehMasterEmail(email)) {
        const resMaster = await window.AppSistema.autenticarMaster(email, senha);
        if (!resMaster?.ok) {
          return mostrarErroAcesso(resMaster?.erro || "E-mail ou senha inválidos.");
        }
        mostrarOkAcesso("Acesso confirmado. Redirecionando...");
        window.location.replace("./master.html");
        return;
      }

      // 2) Acesso padrão de barbearia (RPC + fallback Supabase Auth)
      const sbClient = obterClienteSupabase();
      const resRpc = typeof window.autenticarBarbeariaRpc === "function"
        ? await window.autenticarBarbeariaRpc("", email, senha)
        : null;

      if (resRpc?.ok && resRpc?.barbearia) {
        if (sbClient?.auth && typeof sbClient.auth.signInWithPassword === "function") {
          await sbClient.auth.signInWithPassword({ email, password: senha }).catch(() => {});
        }
        const manterConectado = Boolean($("manter-conectado-acesso")?.checked);
        salvarSessaoBarbearia({
          email,
          lojaId: resRpc.barbearia.id,
          slug: resRpc.barbearia.slug,
          token: resRpc.token || null,
          authSupabase: false
        }, manterConectado);
        mostrarOkAcesso(`Bem-vindo! Abrindo o painel de ${resRpc.barbearia.nome}...`);
        window.location.replace(linkPagina("admin.html", resRpc.barbearia.slug));
        return;
      }

      if (sbClient?.auth && typeof sbClient.auth.signInWithPassword === "function") {
        const { data: authData, error: authErr } = await sbClient.auth.signInWithPassword({
          email,
          password: senha
        });
        if (!authErr && authData?.user) {
          const lojaProp = typeof window.buscarBarbeariaPropriaSupabase === "function"
            ? await window.buscarBarbeariaPropriaSupabase(email, "")
            : null;
          if (lojaProp) {
            const stLoja = String(lojaProp.status || "").toLowerCase().trim();
            const stAss = String(lojaProp.status_assinatura || "").toLowerCase().trim();
            const bloqueada =
              ["cancelada", "cancelado", "bloqueada", "bloqueado", "suspensa", "suspenso"].includes(stLoja) ||
              ["cancelado", "cancelada", "suspenso", "bloqueado"].includes(stAss);
            if (bloqueada) {
              await sbClient.auth.signOut().catch(() => {});
              return mostrarErroAcesso("Esta barbearia encontra-se bloqueada ou cancelada. Contate o suporte da plataforma.");
            }
            const manterConectado = Boolean($("manter-conectado-acesso")?.checked);
            salvarSessaoBarbearia({
              email,
              lojaId: lojaProp.id,
              slug: lojaProp.slug,
              token: null,
              authSupabase: true
            }, manterConectado);
            mostrarOkAcesso(`Bem-vindo! Abrindo o painel de ${lojaProp.nome}...`);
            window.location.replace(linkPagina("admin.html", lojaProp.slug));
            return;
          }
          await sbClient.auth.signOut().catch(() => {});
        }
      }

      mostrarErroAcesso(resRpc?.erro || "E-mail ou senha inválidos.");
    } catch (_) {
      mostrarErroAcesso("Falha de conexão ao autenticar. Tente novamente.");
    } finally {
      autenticandoAcesso = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = textoOriginal;
      }
    }
  }

  $("tab-cadastro-barbearia")?.addEventListener("click", () => alternarModoCadastroAcesso("cadastro"));
  $("tab-acesso-painel")?.addEventListener("click", () => alternarModoCadastroAcesso("acesso"));
  $("form-acesso-unificado")?.addEventListener("submit", realizarAcessoUnificado);

  function sincronizarModoPelaUrl() {
    const modoParam = String(new URLSearchParams(window.location.search).get("modo") || "").toLowerCase().trim();
    const hash = String(window.location.hash || "").toLowerCase();
    if (!temParametroPlanoUrl && (hash === "#acesso" || modoParam === "acesso")) {
      alternarModoCadastroAcesso("acesso");
    } else if (temParametroPlanoUrl || hash === "#cadastro") {
      alternarModoCadastroAcesso("cadastro");
    }
  }

  window.addEventListener("hashchange", sincronizarModoPelaUrl);

  const sbAuth = obterClienteSupabase();
  if (sbAuth?.auth?.onAuthStateChange) {
    sbAuth.auth.onAuthStateChange(() => {
      sincronizarSessaoAuthEmail();
    });
  }

  carregarPrecosPlanosCadastro();
  sincronizarSessaoAuthEmail();
  atualizarPrevia();
  sincronizarModoPelaUrl();

  if (temParametroPlanoUrl) {
    setTimeout(() => {
      ($("card-formulario-cadastro") || $("form-filiacao"))?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }, 180);
  }
})();
