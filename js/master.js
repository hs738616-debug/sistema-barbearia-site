/* ==========================================================================
   master.js — Painel Master Completo + Visualização Individual Somente Leitura
   + Histórico de Atividades + Central de Notificações em Tempo Real
   ========================================================================== */
(function () {
  "use strict";

  const ROTULOS_OPERACAO = {
    login_acesso: "Login e acesso",
    criacao_agendamento: "Criação de agendamento",
    conclusao_agendamento: "Conclusão de agendamento",
    cancelamento_agendamento: "Cancelamento de agendamento",
    alteracao_horarios: "Alteração de horários",
    cadastro_barbeiro: "Cadastro de barbeiro",
    exclusao_barbeiro: "Exclusão de barbeiro",
    cadastro_servico: "Cadastro de serviço",
    alteracao_servico: "Alteração de serviço",
    alteracao_preco: "Alteração de preço",
    cadastro_cliente: "Cadastro de cliente",
    alteracao_configuracoes: "Alteração de configurações"
  };

  let barbeariasCache = [];
  let pagamentosCache = [];
  let auditoriaCache = [];
  let historicoAtividadesCache = [];
  let notificacoesCache = [];
  let planosConfigMaster = null;
  let canalNotificacoesRealtime = null;

  let masterAutorizado = false;
  let usuarioMasterAtual = null;
  let verificacaoEmAndamento = null;
  let lojaEditandoId = null;
  let emModoRecuperacaoMaster = false;

  let modoVisualizacaoIndividual = false;
  let lojaInspecionada = null;
  let inspBarbeiros = [];
  let inspServicos = [];
  let inspAgendamentos = [];
  let inspClientes = [];
  let inspHistoricoAtividades = [];

  const aviso = criarFeedback("feedback-master", "erro-master");

  function precoPlanoConfigMaster(codigo) {
    const cod = String(codigo || "").toLowerCase() === "premium" ? "premium" : "basico";
    if (planosConfigMaster?.[cod]?.preco_mensal) {
      return Number(planosConfigMaster[cod].preco_mensal);
    }
    return cod === "premium" ? Number(PLANO?.valorPremium ?? 89.90) : Number(PLANO?.valorBasico ?? 59.90);
  }

  function preencherCamposPlanosMaster() {
    const b = planosConfigMaster?.basico || { nome: "Plano Básico", preco_mensal: 59.90, descricao: "" };
    const p = planosConfigMaster?.premium || { nome: "Plano Premium", preco_mensal: 89.90, descricao: "" };

    if ($("cfg-plano-basico-nome")) $("cfg-plano-basico-nome").value = b.nome || "Plano Básico";
    if ($("cfg-plano-basico-preco")) $("cfg-plano-basico-preco").value = Number(b.preco_mensal || 59.90).toFixed(2);
    if ($("cfg-plano-basico-desc") && b.descricao) $("cfg-plano-basico-desc").value = b.descricao;

    if ($("cfg-plano-premium-nome")) $("cfg-plano-premium-nome").value = p.nome || "Plano Premium";
    if ($("cfg-plano-premium-preco")) $("cfg-plano-premium-preco").value = Number(p.preco_mensal || 89.90).toFixed(2);
    if ($("cfg-plano-premium-desc") && p.descricao) $("cfg-plano-premium-desc").value = p.descricao;

    if ($("plano-valor")) {
      $("plano-valor").textContent =
        `Básico R$ ${formatarMoeda(precoPlanoConfigMaster("basico"))} • Premium R$ ${formatarMoeda(precoPlanoConfigMaster("premium"))}`;
    }
  }

  async function salvarConfigPlanoMaster(codigo) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const cod = codigo === "premium" ? "premium" : "basico";
    const nome = $(`cfg-plano-${cod}-nome`)?.value.trim() || rotuloPlano(cod);
    const preco = Number(String($(`cfg-plano-${cod}-preco`)?.value || "0").replace(",", "."));
    const descricao = $(`cfg-plano-${cod}-desc`)?.value.trim() || "";
    const btn = $(`btn-salvar-plano-${cod}`);

    if (!Number.isFinite(preco) || preco <= 0) {
      return aviso.erro(`Informe um preço mensal válido para o ${rotuloPlano(cod)}.`);
    }

    if (btn) btn.disabled = true;
    try {
      const res = typeof window.salvarPlanoConfigMaster === "function"
        ? await window.salvarPlanoConfigMaster(cod, { nome, preco_mensal: preco, descricao })
        : { ok: false, erro: "Função de configuração de planos indisponível." };

      if (!res?.ok) {
        return aviso.erro(res?.erro || `Não foi possível atualizar o ${rotuloPlano(cod)}.`);
      }

      if (typeof window.listarPlanosConfig === "function") {
        planosConfigMaster = await window.listarPlanosConfig();
      }
      preencherCamposPlanosMaster();
      aviso.ok(`${nome} atualizado para R$ ${formatarMoeda(preco)}/mês.`);
    } catch (err) {
      aviso.erro("Falha de rede ao salvar plano: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function normalizarTelefone(tel) {
    const digitos = limparTelefone(tel);
    if (!digitos) return "";
    return (digitos.startsWith("55") && digitos.length >= 12) ? digitos : "55" + digitos;
  }

  function normalizarTelefoneChave(tel) {
    let digitos = limparTelefone(tel);
    if (digitos.startsWith("55") && digitos.length >= 12) digitos = digitos.slice(2);
    return digitos;
  }

  function emailDaLoja(loja) {
    return (loja?.dono_email || loja?.email_responsavel || loja?.email || "").trim();
  }

  function normalizarEmailChave(email) {
    return String(email || "").trim().toLowerCase();
  }

  function normalizarDocChave(doc) {
    return String(doc || "").replace(/\D/g, "").slice(0, 14);
  }

  function calcularMapaDuplicidades(lojas) {
    const contEmail = new Map();
    const contTel = new Map();
    const contDoc = new Map();

    for (const loja of lojas || []) {
      const em = normalizarEmailChave(emailDaLoja(loja));
      const tel = normalizarTelefoneChave(loja?.telefone || loja?.whatsapp || "");
      const doc = normalizarDocChave(loja?.cpf || loja?.cpf_responsavel || "");
      if (em) contEmail.set(em, (contEmail.get(em) || 0) + 1);
      if (tel) contTel.set(tel, (contTel.get(tel) || 0) + 1);
      if (doc) contDoc.set(doc, (contDoc.get(doc) || 0) + 1);
    }

    const porLojaId = new Map();
    for (const loja of lojas || []) {
      const motivos = [];
      const em = normalizarEmailChave(emailDaLoja(loja));
      const tel = normalizarTelefoneChave(loja?.telefone || loja?.whatsapp || "");
      const doc = normalizarDocChave(loja?.cpf || loja?.cpf_responsavel || "");
      if (em && (contEmail.get(em) || 0) > 1) motivos.push("E-mail");
      if (tel && (contTel.get(tel) || 0) > 1) motivos.push("Telefone");
      if (doc && (contDoc.get(doc) || 0) > 1) motivos.push("CPF/CNPJ");
      if (motivos.length > 0) porLojaId.set(String(loja.id), motivos);
    }
    return porLojaId;
  }

  function vencimentoDaLoja(loja) {
    return loja?.assinatura_ate || loja?.data_vencimento || loja?.vencimento_mensalidade || null;
  }

  function diasAteVencimento(dataStr) {
    if (!dataStr) return null;
    const dias = diasEntre(obterTempoBrasilia().isoDate, String(dataStr).slice(0, 10));
    return Number.isNaN(dias) ? null : dias;
  }

  function situacaoAssinatura(loja) {
    const stAssinatura = String(loja?.status_assinatura || "").toLowerCase().trim();
    const stMensalidade = String(loja?.status_mensalidade || "").toLowerCase().trim();
    const stLoja = String(loja?.status || "").toLowerCase().trim();
    const dias = diasAteVencimento(vencimentoDaLoja(loja));

    if (loja?.cancelado_em || stAssinatura === "cancelado" || stAssinatura === "cancelada" || stLoja === "cancelada" || stLoja === "cancelado") {
      return "cancelada";
    }

    if (
      stAssinatura === "suspenso" ||
      stAssinatura === "bloqueado" ||
      stAssinatura === "bloqueada" ||
      stLoja === "bloqueada" ||
      stLoja === "suspensa"
    ) {
      return "bloqueada";
    }

    if (trialExpirado(loja)) {
      return "expirada";
    }

    if (lojaEmTrial(loja) && assinaturaLiberada(loja)) {
      return "trial";
    }

    if (stMensalidade === "atrasado" || stMensalidade === "atrasada" || (dias !== null && dias < 0)) {
      return "atrasada";
    }

    if (assinaturaLiberada(loja)) {
      return "ativa";
    }

    return "pendente";
  }

  function gerarSenhaProvisoria(tamanho = 10) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#";
    let senha = "";
    if (window.crypto && window.crypto.getRandomValues) {
      const bytes = new Uint32Array(tamanho);
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < tamanho; i++) {
        senha += chars[bytes[i] % chars.length];
      }
    } else {
      for (let i = 0; i < tamanho; i++) {
        senha += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    return senha;
  }

  function montarMensagemAcesso(loja, senhaProvisoria) {
    const emailResp = emailDaLoja(loja) || "seu e-mail cadastrado";
    const linkAdmin = linkPagina("admin.html", loja.slug, true);
    const linkCliente = linkPagina("index.html", loja.slug, true);
    const nomeResp = loja.responsavel_nome || loja.nome;

    return `Olá ${nomeResp}, a assinatura da barbearia *${loja.nome}* foi ativada!\n\n` +
      `• E-mail de acesso: *${emailResp}*\n` +
      `• Senha provisória: *${senhaProvisoria}*\n` +
      `• Link do Painel do Barbeiro: ${linkAdmin}\n` +
      `• Link de Agendamento dos Clientes: ${linkCliente}`;
  }

  function montarMensagemCobranca(loja, tipo) {
    const valorFmt = formatarMoeda(loja.valor_mensalidade || PLANO.valor);
    const vencFmt = formatarDataBr(vencimentoDaLoja(loja));
    const nomeResp = loja.responsavel_nome || loja.nome;
    const pix = `Pagamento via PIX:\n• Chave (Telefone): *${PLANO.pixChave}*\n• Recebedor: *${PLANO.pixRecebedor}*`;

    if (tipo === "5_dias") {
      return {
        assunto: `Lembrete de mensalidade (5 dias) — ${loja.nome}`,
        texto: `Olá ${nomeResp}, tudo bem? Passando para lembrar que a assinatura da barbearia *${loja.nome}* no valor de *R$ ${valorFmt}* vence em *${vencFmt}* (em até 5 dias).\n\n${pix}\n\nApós o pagamento, envie o comprovante por aqui.`
      };
    }

    return {
      assunto: `Aviso de mensalidade em atraso — ${loja.nome}`,
      texto: `Olá ${nomeResp}, identificamos que a assinatura da barbearia *${loja.nome}* no valor de *R$ ${valorFmt}* (vencimento em *${vencFmt}*) encontra-se em atraso.\n\nPara regularizar e manter ou reativar o sistema:\n${pix.replace("Pagamento via PIX:\n", "")}\n\nEnvie o comprovante assim que realizar o PIX.`
    };
  }

  let ultimoAcessoTextoCopiar = "";

  function exibirBoxAcessoGerado(loja, senhaProvisoria, titulo = "Dados de acesso liberados") {
    const box = $("box-acesso-gerado-master");
    const msg = montarMensagemAcesso(loja, senhaProvisoria);
    ultimoAcessoTextoCopiar = msg;

    if (!box) return;
    const emailResp = emailDaLoja(loja) || "-";
    const fone = normalizarTelefone(loja?.whatsapp || loja?.telefone);

    if ($("titulo-acesso-gerado-master")) {
      $("titulo-acesso-gerado-master").textContent = `${titulo} — ${loja.nome || "Barbearia"}`;
    }
    if ($("resumo-acesso-gerado-master")) {
      $("resumo-acesso-gerado-master").textContent =
        `E-mail: ${emailResp}\nSenha provisória: ${senhaProvisoria}\nPainel: ${linkPagina("admin.html", loja.slug, true)}`;
    }
    const btnWhats = $("btn-whats-acesso-gerado");
    if (btnWhats) {
      if (fone) {
        btnWhats.href = `https://wa.me/${fone}?text=${encodeURIComponent(msg)}`;
        btnWhats.classList.remove("hidden");
      } else {
        btnWhats.href = "#";
        btnWhats.classList.add("hidden");
      }
    }
    if ($("btn-copiar-acesso-gerado")) {
      $("btn-copiar-acesso-gerado").textContent = "Copiar Dados de Acesso";
    }
    box.classList.remove("hidden");
  }

  function lojaPorId(id) {
    return barbeariasCache.find((item) => String(item.id) === String(id));
  }

  async function salvarBarbeariaDireto(id, payload) {
    if (modoVisualizacaoIndividual) {
      return { data: null, error: new Error("Operação bloqueada em modo somente leitura.") };
    }
    if (typeof window.atualizarBarbearia === "function") {
      return await window.atualizarBarbearia(id, payload);
    }
    return await db.from("barbearias").update(payload).eq("id", id).select().maybeSingle();
  }

  async function usuarioEhSuperAdmin(user) {
    if (!user?.id || !window.db || typeof db.from !== "function") return false;

    try {
      const { data, error } = await db
        .from("super_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .limit(1);

      return !error && Array.isArray(data) && data.length > 0;
    } catch (_) {
      return false;
    }
  }

  function urlIndicaRecuperacaoSenha() {
    const hash = String(window.location.hash || "").toLowerCase();
    const search = String(window.location.search || "").toLowerCase();
    return hash.includes("type=recovery") || search.includes("type=recovery");
  }

  function alternarModoRecuperarSenhaMaster(ativo) {
    const mostrar = Boolean(ativo);
    $("form-login-master")?.classList.toggle("hidden", mostrar);
    $("box-recuperar-senha-master")?.classList.toggle("hidden", !mostrar);

    const desc = $("descricao-login-master");
    if (desc) {
      desc.textContent = mostrar
        ? "Informe o e-mail da sua conta Master para receber o link de redefinição de senha."
        : "Entre com sua conta Master autorizada para gerenciar barbearias, planos, assinaturas e pagamentos.";
    }

    if (mostrar) {
      const emailAtual = String($("email-login-master")?.value || "").trim();
      if ($("email-recuperar-master") && emailAtual) {
        $("email-recuperar-master").value = emailAtual;
      }
      $("email-recuperar-master")?.focus();
    }
  }

  function abrirSecaoNovaSenhaMaster() {
    emModoRecuperacaoMaster = true;
    alternarVisibilidadeMaster(false);
    aviso.ok("Link de recuperação validado. Defina abaixo sua nova senha Master.");
    $("nova-senha-master")?.focus();
  }

  function alternarVisibilidadeMaster(autenticado) {
    masterAutorizado = Boolean(autenticado);
    const painelConteudo = document.getElementById("painel-master-conteudo") || document.querySelector("main");
    const loginBox = document.getElementById("login-master-box");
    const novaSenhaBox = document.getElementById("secao-nova-senha-master");

    if (painelConteudo) painelConteudo.style.display = masterAutorizado ? "" : "none";
    if (loginBox) loginBox.style.display = (masterAutorizado || emModoRecuperacaoMaster) ? "none" : "";
    if (novaSenhaBox) novaSenhaBox.classList.toggle("hidden", !emModoRecuperacaoMaster || masterAutorizado);
    if (!masterAutorizado) {
      modoVisualizacaoIndividual = false;
      lojaInspecionada = null;
    }
  }

  function alternarModoVisualizacaoIndividual(ativo) {
    modoVisualizacaoIndividual = Boolean(ativo && masterAutorizado && lojaInspecionada);
    $("visao-geral-master")?.classList.toggle("hidden", modoVisualizacaoIndividual);
    $("visao-individual-barbearia")?.classList.toggle("hidden", !modoVisualizacaoIndividual);
    $("btn-voltar-master-topo")?.classList.toggle("hidden", !modoVisualizacaoIndividual);
  }

  async function verificarSessaoMaster() {
    if (verificacaoEmAndamento) return verificacaoEmAndamento;

    verificacaoEmAndamento = (async () => {
      try {
        if (!window.db || !db.auth) {
          usuarioMasterAtual = null;
          alternarVisibilidadeMaster(false);
          aviso.erro("Cliente de autenticação do Supabase não encontrado.");
          return false;
        }

        if (emModoRecuperacaoMaster || urlIndicaRecuperacaoSenha()) {
          abrirSecaoNovaSenhaMaster();
          return false;
        }

        const { data: { session }, error } = await db.auth.getSession();
        if (error) {
          usuarioMasterAtual = null;
          alternarVisibilidadeMaster(false);
          aviso.erro("Erro ao verificar sessão Master: " + error.message);
          return false;
        }

        const valido = Boolean(session?.user && (await usuarioEhSuperAdmin(session.user)));
        usuarioMasterAtual = valido ? session.user : null;
        alternarVisibilidadeMaster(valido);
        if (!valido) {
          barbeariasCache = [];
          pagamentosCache = [];
          auditoriaCache = [];
          historicoAtividadesCache = [];
          notificacoesCache = [];
          aviso.erro("Acesso restrito ao administrador Master. Faça login para gerenciar a plataforma.");
        }
        return valido;
      } finally {
        verificacaoEmAndamento = null;
      }
    })();

    return verificacaoEmAndamento;
  }

  async function processarLoginMaster(e) {
    e.preventDefault();
    aviso.limpar();

    const email = String($("email-login-master")?.value || "").trim().toLowerCase();
    const senha = String($("senha-login-master")?.value || "");

    if (!email || !senha) {
      return aviso.erro("Informe o e-mail e a senha do administrador Master.");
    }

    const btnSubmit = e.target.querySelector('button[type="submit"]');
    if (btnSubmit) btnSubmit.disabled = true;

    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password: senha });
      if (error) {
        return aviso.erro("Falha no login Master: " + error.message);
      }

      const autorizado = await usuarioEhSuperAdmin(data?.user);
      if (!autorizado) {
        await db.auth.signOut();
        usuarioMasterAtual = null;
        alternarVisibilidadeMaster(false);
        return aviso.erro("Este e-mail não possui permissão de administrador Master.");
      }

      usuarioMasterAtual = data.user;
      alternarVisibilidadeMaster(true);
      aviso.ok("Login Master autenticado com sucesso.");
      await carregarDadosMaster();
    } catch (err) {
      aviso.erro("Falha de conexão no login Master: " + (err?.message || "tente novamente."));
    } finally {
      if (btnSubmit) btnSubmit.disabled = false;
    }
  }

  async function solicitarRecuperacaoSenhaMaster(e) {
    e.preventDefault();
    aviso.limpar();

    const email = String($("email-recuperar-master")?.value || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return aviso.erro("Informe um e-mail Master válido para receber o link de recuperação.");
    }

    const btn = $("btn-enviar-recuperacao-master");
    if (btn) btn.disabled = true;

    try {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) {
        return aviso.erro("Não foi possível enviar o e-mail de recuperação: " + error.message);
      }

      if ($("email-login-master")) $("email-login-master").value = email;
      alternarModoRecuperarSenhaMaster(false);
      aviso.ok("Se este e-mail estiver cadastrado como Master, enviamos um link de redefinição para sua caixa de entrada (verifique também o Spam).");
    } catch (err) {
      aviso.erro("Falha de conexão ao solicitar recuperação: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function salvarNovaSenhaMaster(e) {
    e.preventDefault();
    aviso.limpar();

    const novaSenha = String($("nova-senha-master")?.value || "");
    const confirmarSenha = String($("confirmar-nova-senha-master")?.value || "");

    if (novaSenha.length < 6) {
      return aviso.erro("A nova senha deve ter pelo menos 6 caracteres.");
    }
    if (novaSenha !== confirmarSenha) {
      return aviso.erro("A confirmação da nova senha não confere.");
    }

    const btn = $("btn-salvar-nova-senha-master");
    if (btn) btn.disabled = true;

    try {
      const { data, error } = await db.auth.updateUser({ password: novaSenha });
      if (error) {
        return aviso.erro("Erro ao atualizar senha Master: " + error.message);
      }

      emModoRecuperacaoMaster = false;
      $("form-nova-senha-master")?.reset();
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (_) {}

      const autorizado = await usuarioEhSuperAdmin(data?.user);
      if (autorizado) {
        usuarioMasterAtual = data.user;
        alternarVisibilidadeMaster(true);
        aviso.ok("Nova senha Master definida com sucesso.");
        await carregarDadosMaster();
      } else {
        await db.auth.signOut().catch(() => {});
        usuarioMasterAtual = null;
        alternarVisibilidadeMaster(false);
        aviso.erro("Senha atualizada, mas este e-mail não está autorizado na tabela super_admins.");
      }
    } catch (err) {
      aviso.erro("Falha de rede ao salvar nova senha Master: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function sairMaster() {
    emModoRecuperacaoMaster = false;
    if (window.db?.auth) {
      await db.auth.signOut();
    }
    usuarioMasterAtual = null;
    alternarVisibilidadeMaster(false);
    window.location.reload();
  }

  function formatarDataHoraAtividade(isoStr) {
    if (!isoStr) return "-";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr);
    const partes = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }).formatToParts(dt);
    const map = Object.fromEntries(partes.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
    return `${map.day}/${map.month}/${map.year} às ${map.hour}:${map.minute}:${map.second}`;
  }

  function dentroDoPeriodoAtividade(isoStr, periodo) {
    if (!periodo || periodo === "todos") return true;
    const bsb = obterTempoBrasilia();
    const dtIso = String(isoStr || "").slice(0, 10);
    if (!dtIso) return false;
    if (periodo === "hoje") return dtIso === bsb.isoDate;
    if (periodo === "mes_atual") return dtIso.startsWith(bsb.isoDate.slice(0, 7));
    if (periodo === "ano_atual") return dtIso.startsWith(bsb.isoDate.slice(0, 4));
    if (periodo === "ultimos_7_dias") {
      const diff = diasEntre(dtIso, bsb.isoDate);
      return diff >= 0 && diff <= 7;
    }
    return true;
  }

  function preencherFiltroBarbeariasHistorico() {
    const sel = $("filtro-hist-barbearia");
    if (!sel) return;
    const atual = sel.value || "todas";
    sel.innerHTML =
      `<option value="todas">Todas as barbearias</option>` +
      barbeariasCache.map((l) => `<option value="${escaparAttr(l.id)}">${escaparHtml(l.nome)}</option>`).join("");
    if (Array.from(sel.options).some((o) => o.value === atual)) {
      sel.value = atual;
    }
  }

  function renderizarTabelaHistoricoAtividades() {
    const tbody = $("corpo-tabela-historico-atividades");
    if (!tbody) return;

    const barbId = $("filtro-hist-barbearia")?.value || "todas";
    const usuarioBusca = String($("filtro-hist-usuario")?.value || "").trim().toLowerCase();
    const tipoFiltro = $("filtro-hist-tipo")?.value || "todos";
    const periodoFiltro = $("filtro-hist-periodo")?.value || "todos";

    const filtrados = (historicoAtividadesCache || []).filter((item) => {
      if (barbId !== "todas" && String(item.barbearia_id) !== String(barbId)) return false;
      if (tipoFiltro !== "todos" && String(item.tipo_operacao) !== String(tipoFiltro)) return false;
      if (!dentroDoPeriodoAtividade(item.ocorrido_em, periodoFiltro)) return false;
      if (usuarioBusca && !String(item.usuario_responsavel || "").toLowerCase().includes(usuarioBusca)) return false;
      return true;
    });

    if ($("contador-historico-atividades")) {
      $("contador-historico-atividades").textContent = String(filtrados.length);
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">Nenhuma atividade encontrada para os filtros selecionados.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map((item) => {
      const tipoRotulo = ROTULOS_OPERACAO[item.tipo_operacao] || item.tipo_operacao || "Operação";
      return `
        <tr>
          <td><strong>${escaparHtml(item.barbearia_nome || "-")}</strong></td>
          <td>${escaparHtml(item.usuario_responsavel || "-")}</td>
          <td>${escaparHtml(item.acao_realizada || "-")}</td>
          <td>${escaparHtml(formatarDataHoraAtividade(item.ocorrido_em))}</td>
          <td><span class="badge badge-warn">${escaparHtml(tipoRotulo)}</span></td>
        </tr>`;
    }).join("");
  }

  function iconeCategoriaNotificacao(categoria) {
    if (categoria === "cadastros") return "🏪";
    if (categoria === "pagamentos") return "💳";
    return "⚡";
  }

  function rotuloCategoriaNotificacao(categoria) {
    if (categoria === "cadastros") return "Cadastros";
    if (categoria === "pagamentos") return "Pagamentos";
    return "Situação das barbearias";
  }

  function atualizarSinoNotificacoes() {
    const naoLidas = (notificacoesCache || []).filter((n) => !n.lida).length;
    const badge = $("badge-contador-notificacoes");
    const sino = $("btn-sino-notificacoes");
    const resumo = $("resumo-nao-lidas");

    if (badge) badge.textContent = String(naoLidas);
    if (sino) sino.classList.toggle("has-unread", naoLidas > 0);
    if (resumo) resumo.textContent = `${naoLidas} não lida(s)`;
  }

  function renderizarCentralNotificacoes() {
    atualizarSinoNotificacoes();
    const container = $("lista-central-notificacoes");
    if (!container) return;

    const catFiltro = $("filtro-notif-categoria")?.value || "todos";
    const perFiltro = $("filtro-notif-periodo")?.value || "todos";
    const leitFiltro = $("filtro-notif-leitura")?.value || "todas";

    const filtradas = (notificacoesCache || []).filter((item) => {
      if (catFiltro !== "todos" && item.categoria !== catFiltro) return false;
      if (!dentroDoPeriodoAtividade(item.criado_em, perFiltro)) return false;
      if (leitFiltro === "nao_lidas" && item.lida) return false;
      if (leitFiltro === "lidas" && !item.lida) return false;
      return true;
    });

    if (!filtradas.length) {
      container.innerHTML = `<p class="muted">Nenhuma notificação encontrada para os filtros selecionados.</p>`;
      return;
    }

    container.innerHTML = filtradas.map((item) => {
      const classeLida = item.lida ? "lida" : "nao-lida";
      const icone = iconeCategoriaNotificacao(item.categoria);
      const catRotulo = rotuloCategoriaNotificacao(item.categoria);
      const dataFmt = formatarDataHoraAtividade(item.criado_em);
      return `
        <div class="notif-item ${classeLida}">
          <div class="notif-item-main">
            <div class="notif-item-meta">
              <span class="notif-cat-pill">${icone} ${escaparHtml(catRotulo)}</span>
              <strong>${escaparHtml(item.barbearia_nome || "Plataforma")}</strong>
              <span class="notif-status-pill ${classeLida}">${item.lida ? "Lida" : "Não lida"}</span>
              <span class="muted">${escaparHtml(dataFmt)}</span>
            </div>
            <div style="font-weight:700; color:#0f172a; margin-bottom:2px;">${escaparHtml(item.titulo || "Notificação")}</div>
            <div class="muted">${escaparHtml(item.descricao || "")}</div>
          </div>
          <div class="row-acoes">
            ${!item.lida
              ? `<button class="btn btn-sm" type="button" data-notif-acao="marcar-lida" data-id="${escaparAttr(item.id)}">Marcar como lida</button>`
              : `<span class="muted">Lida</span>`}
          </div>
        </div>`;
    }).join("");
  }

  async function carregarCentralNotificacoes() {
    if (!masterAutorizado) return;
    const res = typeof window.listarCentralNotificacoes === "function"
      ? await window.listarCentralNotificacoes({ limite: 250 })
      : { data: [] };
    notificacoesCache = Array.isArray(res?.data) ? res.data : [];
    renderizarCentralNotificacoes();
  }

  async function handleMarcarNotificacaoLida(id) {
    if (!masterAutorizado || !id) return;
    try {
      if (typeof window.marcarNotificacaoLida === "function") {
        await window.marcarNotificacaoLida(id);
      }
      notificacoesCache = notificacoesCache.map((n) => (String(n.id) === String(id) ? { ...n, lida: true } : n));
      renderizarCentralNotificacoes();
    } catch (err) {
      aviso.erro("Erro ao marcar notificação como lida: " + (err?.message || "falha de rede."));
    }
  }

  async function handleMarcarTodasComoLidas() {
    if (!masterAutorizado) return;
    const btn = $("btn-marcar-todas-lidas");
    if (btn) btn.disabled = true;
    try {
      if (typeof window.marcarTodasNotificacoesLidas === "function") {
        await window.marcarTodasNotificacoesLidas();
      }
      notificacoesCache = notificacoesCache.map((n) => ({ ...n, lida: true }));
      renderizarCentralNotificacoes();
    } catch (err) {
      aviso.erro("Erro ao marcar notificações como lidas: " + (err?.message || "falha de rede."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function iniciarRealtimeNotificacoes() {
    if (!window.db || typeof db.channel !== "function" || canalNotificacoesRealtime) return;
    canalNotificacoesRealtime = db
      .channel("central-notificacoes-master")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "central_notificacoes" },
        () => {
          if (masterAutorizado) carregarCentralNotificacoes();
        }
      )
      .subscribe();
  }

  function pertenceALojaInspecionada(ag, loja) {
    if (!ag || !loja?.id) return false;
    const idAlvo = String(loja.id);
    const lojaIdAg = ag.loja_id != null ? String(ag.loja_id) : "";
    const barbeariaIdAg = ag.barbearia_id != null ? String(ag.barbearia_id) : "";
    return lojaIdAg === idAlvo || barbeariaIdAg === idAlvo;
  }

  function dentroDoPeriodo(dataStr, periodo) {
    const iso = String(dataStr || "").slice(0, 10);
    if (!periodo || periodo === "todos") return true;
    const bsb = obterTempoBrasilia();
    const [anoAtual, mesAtual] = bsb.isoDate.split("-");
    if (periodo === "hoje") return iso === bsb.isoDate;
    if (periodo === "mes_atual") return iso.startsWith(`${anoAtual}-${mesAtual}-`);
    if (periodo === "ano_atual") return iso.startsWith(`${anoAtual}-`);
    return true;
  }

  function pctComissaoInspecao(ag) {
    if (ag?.comissao_percentual !== undefined && ag?.comissao_percentual !== null && !Number.isNaN(Number(ag.comissao_percentual))) {
      return Number(ag.comissao_percentual);
    }
    const barb = inspBarbeiros.find((b) => String(b.id) === String(ag?.barbeiro_id));
    if (barb && barb.comissao_percentual !== undefined && barb.comissao_percentual !== null) {
      return Number(barb.comissao_percentual);
    }
    return Number(lojaInspecionada?.comissao_padrao_percentual ?? 50);
  }

  function valorComissaoInspecao(ag, valorFinal) {
    if (normalizarStatus(ag?.status) !== "finalizado") return 0;
    if (ag?.valor_comissao !== undefined && ag?.valor_comissao !== null && Number(ag.valor_comissao) > 0) {
      return Number(ag.valor_comissao);
    }
    return Number(((Number(valorFinal || 0) * pctComissaoInspecao(ag)) / 100).toFixed(2));
  }

  function nomeBarbeiroInspecao(ag) {
    if (ag?.barbeiro_nome) return ag.barbeiro_nome;
    const barb = inspBarbeiros.find((b) => String(b.id) === String(ag?.barbeiro_id));
    return barb?.nome || "Não atribuído";
  }

  function obterAgendamentosFiltradosInspecao() {
    const periodo = $("insp-filtro-periodo")?.value || "todos";
    const barbFiltro = $("insp-filtro-barbeiro")?.value || "todos";
    const statusFiltro = $("insp-filtro-status-ag")?.value || "todos";

    return inspAgendamentos.filter((ag) => {
      if (!dentroDoPeriodo(agData(ag), periodo)) return false;
      if (statusFiltro !== "todos" && normalizarStatus(ag.status) !== statusFiltro) return false;
      if (barbFiltro !== "todos") {
        if (barbFiltro === "sem_barbeiro") {
          if (ag.barbeiro_id) return false;
        } else if (String(ag.barbeiro_id || "") !== String(barbFiltro)) {
          return false;
        }
      }
      return true;
    });
  }

  function renderizarVisualizacaoIndividual() {
    if (!lojaInspecionada) return;

    const loja = lojaInspecionada;
    const sit = situacaoAssinatura(loja);
    const venc = vencimentoDaLoja(loja);

    if ($("insp-nome-barbearia")) $("insp-nome-barbearia").textContent = loja.nome || "Barbearia";
    if ($("insp-subtitulo-barbearia")) {
      $("insp-subtitulo-barbearia").textContent =
        `Slug: ${loja.slug || "-"} • Situação: ${sit} • Vencimento: ${formatarDataBr(venc)} • Visualização isolada (somente leitura)`;
    }

    const agsFiltrados = obterAgendamentosFiltradosInspecao();

    let faturamento = 0;
    let totalComissoes = 0;
    let qtdFinalizados = 0;
    let qtdPendentes = 0;
    let qtdCancelados = 0;

    const statsBarb = new Map();
    for (const b of inspBarbeiros) {
      statsBarb.set(String(b.id), {
        id: b.id,
        nome: b.nome || "Barbeiro",
        telefone: b.telefone || "-",
        especialidade: b.especialidade || "-",
        comissaoPct: Number(b.comissao_percentual ?? 50),
        ativo: b.ativo !== false,
        atendimentos: 0,
        faturamento: 0,
        comissao: 0
      });
    }

    for (const ag of agsFiltrados) {
      const st = normalizarStatus(ag.status);
      const valFinal = agValorFinal(ag);

      if (st === "finalizado") {
        qtdFinalizados += 1;
        faturamento += valFinal;
        const com = valorComissaoInspecao(ag, valFinal);
        totalComissoes += com;

        const bId = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
        if (bId && statsBarb.has(bId)) {
          const item = statsBarb.get(bId);
          item.atendimentos += 1;
          item.faturamento += valFinal;
          item.comissao += com;
        }
      } else if (st === "cancelado" || st === "faltou") {
        qtdCancelados += 1;
      } else {
        qtdPendentes += 1;
      }
    }

    const receitaLiquida = Math.max(0, faturamento - totalComissoes);

    if ($("insp-metric-faturamento")) $("insp-metric-faturamento").textContent = `R$ ${formatarMoeda(faturamento)}`;
    if ($("insp-metric-finalizados")) $("insp-metric-finalizados").textContent = String(qtdFinalizados);
    if ($("insp-metric-comissoes")) $("insp-metric-comissoes").textContent = `R$ ${formatarMoeda(totalComissoes)}`;
    if ($("insp-metric-liquida")) $("insp-metric-liquida").textContent = `R$ ${formatarMoeda(receitaLiquida)}`;
    if ($("insp-metric-pend-canc")) $("insp-metric-pend-canc").textContent = `${qtdPendentes} / ${qtdCancelados}`;
    if ($("insp-metric-cadastros")) {
      $("insp-metric-cadastros").textContent = `${inspClientes.length} / ${inspBarbeiros.length} / ${inspServicos.length}`;
    }

    if ($("insp-resumo-relatorio")) {
      $("insp-resumo-relatorio").innerHTML =
        `<div><strong>Registros no recorte:</strong> ${agsFiltrados.length} agendamento(s) • <strong>Finalizados:</strong> ${qtdFinalizados} • <strong>Pendentes:</strong> ${qtdPendentes} • <strong>Cancelados:</strong> ${qtdCancelados}</div>` +
        `<div><strong>Faturamento bruto:</strong> R$ ${formatarMoeda(faturamento)} • <strong>Comissões:</strong> R$ ${formatarMoeda(totalComissoes)} • <strong>Líquido:</strong> R$ ${formatarMoeda(receitaLiquida)}</div>`;
    }

    const tbodyAg = $("insp-tabela-agendamentos");
    if (tbodyAg) {
      tbodyAg.innerHTML = agsFiltrados.length
        ? agsFiltrados.map((ag) => {
            const valFinal = agValorFinal(ag);
            const com = valorComissaoInspecao(ag, valFinal);
            return `
              <tr>
                <td><strong>${escaparHtml(agData(ag))}</strong> <span class="muted">${escaparHtml(agHora(ag) || "")}</span></td>
                <td><div><strong>${escaparHtml(agNome(ag))}</strong></div><div class="muted">${escaparHtml(agTelefone(ag) || "-")}</div></td>
                <td>${escaparHtml(agServico(ag))}</td>
                <td><div><strong>${escaparHtml(nomeBarbeiroInspecao(ag))}</strong></div><div class="muted">Comissão: R$ ${formatarMoeda(com)}</div></td>
                <td><strong>R$ ${formatarMoeda(valFinal)}</strong></td>
                <td>${badgeStatusHtml(ag.status)}</td>
              </tr>`;
          }).join("")
        : `<tr><td colspan="6" class="muted">Nenhum agendamento encontrado para esta barbearia no recorte atual.</td></tr>`;
    }

    const tbodyBarb = $("insp-tabela-barbeiros");
    const listaBarbStats = Array.from(statsBarb.values());
    if (tbodyBarb) {
      tbodyBarb.innerHTML = listaBarbStats.length
        ? listaBarbStats.map((b) => `
            <tr>
              <td><strong>${escaparHtml(b.nome)}</strong></td>
              <td><div>${escaparHtml(b.especialidade)}</div><div class="muted">${escaparHtml(b.telefone)}</div></td>
              <td><strong>${formatarMoeda(b.comissaoPct)}%</strong></td>
              <td><strong>${b.atendimentos}</strong></td>
              <td><strong>R$ ${formatarMoeda(b.faturamento)}</strong> <span class="muted">(Com.: R$ ${formatarMoeda(b.comissao)})</span></td>
              <td>${b.ativo ? `<span class="badge badge-ok">Ativo</span>` : `<span class="badge badge-err">Inativo</span>`}</td>
            </tr>`).join("")
        : `<tr><td colspan="6" class="muted">Nenhum barbeiro cadastrado nesta barbearia.</td></tr>`;
    }

    const tbodySrv = $("insp-tabela-servicos");
    if (tbodySrv) {
      tbodySrv.innerHTML = inspServicos.length
        ? inspServicos.map((s) => `
            <tr>
              <td><strong>${escaparHtml(s.nome)}</strong></td>
              <td><strong>R$ ${formatarMoeda(s.valor ?? s.preco ?? 0)}</strong></td>
              <td>${s.ativo !== false ? `<span class="badge badge-ok">Ativo</span>` : `<span class="badge badge-err">Inativo</span>`}</td>
            </tr>`).join("")
        : `<tr><td colspan="3" class="muted">Nenhum serviço cadastrado nesta barbearia.</td></tr>`;
    }

    const mapaCli = new Map();
    for (const c of inspClientes) {
      const chave = limparTelefone(c.telefone_limpo || c.telefone || "") || String(c.id);
      mapaCli.set(chave, {
        nome: c.nome || "Cliente",
        telefone: c.telefone || "-",
        finalizados: 0,
        cancelados: 0,
        pendentes: 0
      });
    }
    for (const ag of inspAgendamentos) {
      const telLimpo = limparTelefone(agTelefone(ag));
      const chave = telLimpo || `ag-${ag.id}`;
      if (!mapaCli.has(chave)) {
        mapaCli.set(chave, {
          nome: agNome(ag),
          telefone: agTelefone(ag) || "-",
          finalizados: 0,
          cancelados: 0,
          pendentes: 0
        });
      }
      const st = normalizarStatus(ag.status);
      const item = mapaCli.get(chave);
      if (st === "finalizado") item.finalizados += 1;
      else if (st === "cancelado" || st === "faltou") item.cancelados += 1;
      else item.pendentes += 1;
    }

    const tbodyCli = $("insp-tabela-clientes");
    const listaCli = Array.from(mapaCli.values());
    if (tbodyCli) {
      tbodyCli.innerHTML = listaCli.length
        ? listaCli.map((c) => `
            <tr>
              <td><strong>${escaparHtml(c.nome)}</strong></td>
              <td>${escaparHtml(c.telefone)}</td>
              <td><span class="badge badge-ok">${c.finalizados}</span></td>
              <td><span class="badge badge-err">${c.cancelados}</span></td>
              <td><span class="badge badge-warn">${c.pendentes}</span></td>
            </tr>`).join("")
        : `<tr><td colspan="5" class="muted">Nenhum cliente registrado nesta barbearia.</td></tr>`;
    }

    const tbodyHistInsp = $("insp-tabela-historico-atividades");
    if (tbodyHistInsp) {
      tbodyHistInsp.innerHTML = inspHistoricoAtividades.length
        ? inspHistoricoAtividades.map((item) => {
            const tipoRotulo = ROTULOS_OPERACAO[item.tipo_operacao] || item.tipo_operacao || "Operação";
            return `
              <tr>
                <td><strong>${escaparHtml(item.barbearia_nome || loja.nome)}</strong></td>
                <td>${escaparHtml(item.usuario_responsavel || "-")}</td>
                <td>${escaparHtml(item.acao_realizada || "-")}</td>
                <td>${escaparHtml(formatarDataHoraAtividade(item.ocorrido_em))}</td>
                <td><span class="badge badge-warn">${escaparHtml(tipoRotulo)}</span></td>
              </tr>`;
          }).join("")
        : `<tr><td colspan="5" class="muted">Nenhuma atividade registrada para esta barbearia.</td></tr>`;
    }

    const cfgHorarios = loja.horarios_funcionamento || {};
    const resumoHorarios = cfgHorarios.abertura && cfgHorarios.fechamento
      ? `${cfgHorarios.abertura} às ${cfgHorarios.fechamento} (intervalo ${cfgHorarios.intervalo || 30} min)${Array.isArray(cfgHorarios.bloqueados) && cfgHorarios.bloqueados.length ? ` • Pausas: ${cfgHorarios.bloqueados.join(", ")}` : ""}`
      : "Grade padrão do sistema";

    const linhasConfig = [
      ["Nome do Estabelecimento", loja.nome || "-"],
      ["Identificador (Slug)", loja.slug || "-"],
      ["Responsável", loja.responsavel_nome || "-"],
      ["Telefone / WhatsApp", loja.whatsapp || loja.telefone || "-"],
      ["E-mail de Contato", emailDaLoja(loja) || "-"],
      ["Plano e Ciclo", `${loja.plano_nome || "Plano Mensal"} (${loja.ciclo_cobranca || "mensal"})`],
      ["Valor da Mensalidade", `R$ ${formatarMoeda(loja.valor_mensalidade ?? PLANO.valor ?? 99.90)}`],
      ["Vencimento da Assinatura", formatarDataBr(venc)],
      ["Agendamento Online Ativo", loja.agendamento_ativo !== false ? "Sim" : "Não"],
      ["Comissão Padrão", `${formatarMoeda(loja.comissao_padrao_percentual ?? 50)}%`],
      ["Horários de Funcionamento", resumoHorarios]
    ];

    const tbodyCfg = $("insp-tabela-configuracoes");
    if (tbodyCfg) {
      tbodyCfg.innerHTML = linhasConfig
        .map(([chave, valor]) => `<tr><td><strong>${escaparHtml(chave)}</strong></td><td>${escaparHtml(valor)}</td></tr>`)
        .join("");
    }
  }

  function preencherFiltroBarbeiroInspecao() {
    const sel = $("insp-filtro-barbeiro");
    if (!sel) return;
    const atual = sel.value || "todos";
    sel.innerHTML =
      `<option value="todos">Todos os barbeiros</option>` +
      `<option value="sem_barbeiro">Sem barbeiro atribuído</option>` +
      inspBarbeiros.map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}</option>`).join("");
    if (Array.from(sel.options).some((o) => o.value === atual)) {
      sel.value = atual;
    }
  }

  async function abrirVisualizacaoBarbearia(id) {
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const loja = lojaPorId(id);
    if (!loja) {
      return aviso.erro("Barbearia não encontrada para visualização.");
    }

    lojaInspecionada = loja;
    inspBarbeiros = [];
    inspServicos = [];
    inspAgendamentos = [];
    inspClientes = [];
    inspHistoricoAtividades = [];

    if ($("insp-filtro-periodo")) $("insp-filtro-periodo").value = "todos";
    if ($("insp-filtro-status-ag")) $("insp-filtro-status-ag").value = "todos";
    if ($("insp-filtro-barbeiro")) $("insp-filtro-barbeiro").value = "todos";

    alternarModoVisualizacaoIndividual(true);
    renderizarVisualizacaoIndividual();

    if (typeof window.registrarAuditoriaVisualizacaoMaster === "function") {
      await registrarAuditoriaVisualizacaoMaster({
        master_user_id: usuarioMasterAtual?.id || null,
        master_email: usuarioMasterAtual?.email || null,
        barbearia_id: loja.id,
        barbearia_nome: loja.nome || "Barbearia",
        barbearia_slug: loja.slug || null,
        acao: "visualizar_barbearia",
        origem: "master.html",
        acessado_em: new Date().toISOString()
      });
    }

    try {
      const [resBarb, resSrv, resAg, resCli, resHist] = await Promise.all([
        typeof window.listarBarbeiros === "function" ? window.listarBarbeiros(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarServicos === "function" ? window.listarServicos(loja.slug) : Promise.resolve({ data: [] }),
        typeof window.listarAgendamentos === "function" ? window.listarAgendamentos(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarClientes === "function" ? window.listarClientes(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarHistoricoAtividades === "function"
          ? window.listarHistoricoAtividades({ barbeariaId: loja.id, limite: 150 })
          : Promise.resolve({ data: [] })
      ]);

      inspBarbeiros = (Array.isArray(resBarb?.data) ? resBarb.data : []).filter(
        (b) => String(b.barbearia_id) === String(loja.id)
      );
      inspServicos = Array.isArray(resSrv?.data) ? resSrv.data : [];
      inspAgendamentos = (Array.isArray(resAg?.data) ? resAg.data : []).filter(
        (ag) => pertenceALojaInspecionada(ag, loja)
      );
      inspClientes = (Array.isArray(resCli?.data) ? resCli.data : []).filter(
        (c) => String(c.loja_id) === String(loja.id)
      );
      inspHistoricoAtividades = (Array.isArray(resHist?.data) ? resHist.data : []).filter(
        (h) => String(h.barbearia_id) === String(loja.id)
      );

      preencherFiltroBarbeiroInspecao();
      renderizarVisualizacaoIndividual();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      aviso.erro("Falha de rede ao inspecionar barbearia: " + (err?.message || "tente novamente."));
    }
  }

  async function voltarAoPainelMaster() {
    lojaInspecionada = null;
    inspBarbeiros = [];
    inspServicos = [];
    inspAgendamentos = [];
    inspClientes = [];
    inspHistoricoAtividades = [];
    alternarModoVisualizacaoIndividual(false);
    aviso.limpar();
    await carregarDadosMaster();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function atualizarMetricasEReceita() {
    const bsb = obterTempoBrasilia();
    const [anoAtual, mesAtual] = bsb.isoDate.split("-");

    if ($("label-mes-atual")) $("label-mes-atual").textContent = `${mesAtual}/${anoAtual}`;
    if ($("label-ano-atual")) $("label-ano-atual").textContent = anoAtual;

    let ativas = 0;
    let emTrial = 0;
    let pendentes = 0;
    let atrasadas = 0;
    let canceladas = 0;
    let receitaRecorrenteMensal = 0;

    for (const loja of barbeariasCache) {
      const sit = situacaoAssinatura(loja);
      const planoCod = planoDaLoja(loja);
      const valorPlano = Number(loja.valor_mensalidade ?? precoPlanoConfigMaster(planoCod));

      if (sit === "ativa") {
        ativas += 1;
        receitaRecorrenteMensal += valorPlano;
      } else if (sit === "trial") {
        emTrial += 1;
      } else if (sit === "pendente" || sit === "bloqueada" || sit === "expirada") {
        pendentes += 1;
      } else if (sit === "atrasada") {
        atrasadas += 1;
      } else if (sit === "cancelada") {
        canceladas += 1;
      }
    }

    let faturamentoMensal = 0;
    let faturamentoAnual = 0;

    if (Array.isArray(pagamentosCache) && pagamentosCache.length > 0) {
      for (const pg of pagamentosCache) {
        if (String(pg.status_pagamento || "pago").toLowerCase() !== "pago") continue;
        const dt = String(pg.data_pagamento || pg.criado_em || "").slice(0, 10);
        const valor = Number(pg.valor_pago ?? 0);
        if (dt.startsWith(`${anoAtual}-`)) {
          faturamentoAnual += valor;
          if (dt.startsWith(`${anoAtual}-${mesAtual}-`)) {
            faturamentoMensal += valor;
          }
        }
      }
    } else {
      for (const loja of barbeariasCache) {
        const sit = situacaoAssinatura(loja);
        if (sit === "ativa") {
          const valor = Number(loja.valor_mensalidade ?? precoPlanoConfigMaster(planoDaLoja(loja)));
          const refData = String(loja.ultimo_pagamento_em || loja.ativado_em || loja.criado_em || "").slice(0, 10);
          if (refData.startsWith(`${anoAtual}-`)) {
            faturamentoAnual += valor;
            if (refData.startsWith(`${anoAtual}-${mesAtual}-`)) {
              faturamentoMensal += valor;
            }
          }
        }
      }
    }

    if ($("metric-total-lojas")) $("metric-total-lojas").textContent = String(barbeariasCache.length);
    if ($("metric-ativas")) $("metric-ativas").textContent = String(ativas);
    if ($("metric-trial")) $("metric-trial").textContent = String(emTrial);
    if ($("metric-pendentes")) $("metric-pendentes").textContent = String(pendentes);
    if ($("metric-atrasadas")) $("metric-atrasadas").textContent = String(atrasadas);
    if ($("metric-canceladas")) $("metric-canceladas").textContent = String(canceladas);
    if ($("metric-receita-recorrente")) $("metric-receita-recorrente").textContent = `R$ ${formatarMoeda(receitaRecorrenteMensal)}`;
    if ($("metric-faturamento-mensal")) $("metric-faturamento-mensal").textContent = `R$ ${formatarMoeda(faturamentoMensal)}`;
    if ($("metric-faturamento-anual")) $("metric-faturamento-anual").textContent = `R$ ${formatarMoeda(faturamentoAnual)}`;
  }

  async function alterarSituacaoRapida(id, novaSituacao) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const lojaAtual = lojaPorId(id);
    if (!lojaAtual) return;

    const ativar = novaSituacao === "ativa";
    const cancelar = novaSituacao === "cancelada";
    const bloquear = novaSituacao === "bloqueada";

    const senhaProvisoriaGerada = ativar && !lojaAtual.senha_hash ? gerarSenhaProvisoria(10) : null;
    const vencimentoAtual = vencimentoDaLoja(lojaAtual);
    const novoVencimentoDt = new Date(Date.now() + 30 * 86400000);
    const novoVencimento = ativar
      ? (vencimentoAtual && String(vencimentoAtual).slice(0, 10) > obterTempoBrasilia().isoDate
          ? String(vencimentoAtual).slice(0, 10)
          : novoVencimentoDt.toISOString().slice(0, 10))
      : vencimentoAtual;

    const payload = {
      status_assinatura: ativar ? "ativo" : cancelar ? "cancelado" : "suspenso",
      status: ativar ? "ativo" : cancelar ? "cancelada" : "bloqueada",
      agendamento_ativo: ativar,
      aprovado_master: ativar
    };

    if (ativar) {
      payload.status_mensalidade = "em_dia";
      payload.ativado_em = lojaAtual.ativado_em || new Date().toISOString();
      payload.cancelado_em = null;
      if (novoVencimento) {
        payload.data_vencimento = String(novoVencimento).slice(0, 10);
        payload.vencimento_mensalidade = String(novoVencimento).slice(0, 10);
        payload.assinatura_ate = `${String(novoVencimento).slice(0, 10)}T23:59:59Z`;
      }
      if (senhaProvisoriaGerada) {
        payload.precisa_trocar_senha = true;
        payload.senha_provisoria = senhaProvisoriaGerada;
      }
    } else if (cancelar) {
      payload.cancelado_em = new Date().toISOString();
    } else if (bloquear) {
      payload.status_mensalidade = "atrasado";
    }

    try {
      const { error } = await salvarBarbeariaDireto(id, payload);
      if (error) {
        return aviso.erro("Erro ao atualizar assinatura: " + error.message);
      }

      await carregarDadosMaster();

      if (ativar && senhaProvisoriaGerada) {
        const emailResp = emailDaLoja(lojaAtual);
        aviso.ok(
          `Barbearia "${lojaAtual.nome}" ativada! E-mail: ${emailResp || "-"} • Senha provisória: ${senhaProvisoriaGerada}.`
        );
        exibirBoxAcessoGerado(lojaAtual, senhaProvisoriaGerada, "Assinatura ativada");
      } else if (cancelar) {
        aviso.ok(`Assinatura da barbearia "${lojaAtual.nome}" cancelada.`);
      } else if (bloquear) {
        aviso.ok(`Barbearia "${lojaAtual.nome}" bloqueada.`);
      } else {
        aviso.ok(`Situação da barbearia "${lojaAtual.nome}" atualizada.`);
      }
    } catch (err) {
      aviso.erro("Falha de rede ao alterar assinatura: " + (err?.message || "tente novamente."));
    }
  }

  async function alternarPlanoRapido(id) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const loja = lojaPorId(id);
    if (!loja) return;

    const atual = planoDaLoja(loja);
    const proximo = atual === "premium" ? "basico" : "premium";
    const preco = precoPlanoConfigMaster(proximo);

    try {
      const { error } = await salvarBarbeariaDireto(id, {
        plano: proximo,
        plano_nome: rotuloPlano(proximo),
        valor_mensalidade: Number(preco.toFixed(2))
      });
      if (error) {
        return aviso.erro("Erro ao alterar plano: " + error.message);
      }
      aviso.ok(`Plano da barbearia "${loja.nome}" alterado para ${rotuloPlano(proximo)} (R$ ${formatarMoeda(preco)}/mês).`);
      await carregarDadosMaster();
    } catch (err) {
      aviso.erro("Falha de rede ao alterar plano: " + (err?.message || "tente novamente."));
    }
  }

  async function estenderTrialRapido(id, diasExtras = 7) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const loja = lojaPorId(id);
    if (!loja) return;

    const agoraMs = Date.now();
    const fimAtualMs = loja.trial_fim ? new Date(loja.trial_fim).getTime() : 0;
    const baseMs = Number.isFinite(fimAtualMs) && fimAtualMs > agoraMs ? fimAtualMs : agoraMs;
    const novoFimIso = new Date(baseMs + diasExtras * 86400000).toISOString();

    try {
      const { error } = await salvarBarbeariaDireto(id, {
        status: "trial",
        status_assinatura: "trial",
        status_mensalidade: "trial",
        agendamento_ativo: true,
        aprovado_master: true,
        cancelado_em: null,
        trial_inicio: loja.trial_inicio || new Date().toISOString(),
        trial_fim: novoFimIso
      });
      if (error) {
        return aviso.erro("Erro ao estender trial: " + error.message);
      }
      aviso.ok(`Teste grátis de "${loja.nome}" estendido até ${formatarDataBr(novoFimIso)}.`);
      await carregarDadosMaster();
    } catch (err) {
      aviso.erro("Falha de rede ao estender trial: " + (err?.message || "tente novamente."));
    }
  }

  async function resetarSenhaBarbearia(id, btn) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const loja = lojaPorId(id);
    if (!loja) return;

    if (btn && btn.dataset.confirmando !== "1") {
      btn.dataset.confirmando = "1";
      const textoAntigo = btn.textContent;
      btn.textContent = "Confirmar Reset?";
      setTimeout(() => {
        if (btn.dataset.confirmando === "1") {
          btn.dataset.confirmando = "";
          btn.textContent = textoAntigo || "Resetar Senha";
        }
      }, 5000);
      return;
    }

    if (btn) {
      btn.dataset.confirmando = "";
      btn.disabled = true;
      btn.textContent = "Resetando...";
    }

    const novaSenha = gerarSenhaProvisoria(10);
    try {
      const res = typeof window.masterResetarSenhaBarbeariaRpc === "function"
        ? await window.masterResetarSenhaBarbeariaRpc(id, novaSenha)
        : { ok: false, erro: "Função de reset indisponível. Rode o SQL de melhorias no Supabase." };

      if (!res?.ok) {
        return aviso.erro(res?.erro || "Não foi possível redefinir a senha da barbearia.");
      }

      const emailResp = emailDaLoja(loja);
      aviso.ok(
        `Nova senha provisória gerada para "${loja.nome}" (${emailResp || "-"}): ${novaSenha}. A barbearia precisará definir uma nova senha ao entrar.`
      );
      exibirBoxAcessoGerado(loja, novaSenha, "Nova senha provisória gerada");

      await carregarDadosMaster();
    } catch (err) {
      aviso.erro("Falha de rede ao redefinir senha: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Resetar Senha";
      }
    }
  }

  async function excluirBarbeariaMaster(id, btn) {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    aviso.limpar();

    const loja = lojaPorId(id);
    if (!loja) return;

    if (btn && btn.dataset.confirmando !== "1") {
      btn.dataset.confirmando = "1";
      const textoAntigo = btn.textContent;
      btn.textContent = "Confirmar Exclusão?";
      setTimeout(() => {
        if (btn.dataset.confirmando === "1") {
          btn.dataset.confirmando = "";
          btn.textContent = textoAntigo || "Excluir";
        }
      }, 5000);
      return;
    }

    if (btn) {
      btn.dataset.confirmando = "";
      btn.disabled = true;
      btn.textContent = "Excluindo...";
    }

    try {
      const res = typeof window.masterExcluirBarbeariaRpc === "function"
        ? await window.masterExcluirBarbeariaRpc(id)
        : { ok: false, erro: "Função de exclusão indisponível." };

      if (!res?.ok) {
        return aviso.erro("Erro ao excluir barbearia: " + (res?.erro || "tente novamente."));
      }

      aviso.ok(`Barbearia "${loja.nome}" excluída com sucesso.`);
      await carregarDadosMaster();
    } catch (err) {
      aviso.erro("Falha de rede ao excluir barbearia: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Excluir";
      }
    }
  }

  function abrirModalEdicao(id) {
    if (modoVisualizacaoIndividual) return;
    const loja = lojaPorId(id);
    if (!loja) return;

    lojaEditandoId = loja.id;
    $("erro-modal-loja").textContent = "";
    $("titulo-modal-editar-loja").textContent = `Editar — ${loja.nome}`;
    $("subtitulo-modal-editar-loja").textContent = `ID: ${loja.id}`;

    const planoCod = planoDaLoja(loja);
    $("edit-loja-nome").value = loja.nome || "";
    $("edit-loja-slug").value = loja.slug || "";
    $("edit-loja-responsavel").value = loja.responsavel_nome || "";
    $("edit-loja-cpf").value = loja.cpf || loja.cpf_responsavel || "";
    $("edit-loja-telefone").value = loja.whatsapp || loja.telefone || "";
    $("edit-loja-email").value = emailDaLoja(loja);
    $("edit-loja-plano").value = planoCod;
    $("edit-loja-ciclo").value = loja.ciclo_cobranca || "mensal";
    $("edit-loja-valor").value = String(loja.valor_mensalidade ?? precoPlanoConfigMaster(planoCod));

    const trialFim = loja.trial_fim ? String(loja.trial_fim).slice(0, 10) : "";
    if ($("edit-loja-trial-fim")) $("edit-loja-trial-fim").value = trialFim;

    const venc = vencimentoDaLoja(loja);
    $("edit-loja-vencimento").value = venc ? String(venc).slice(0, 10) : "";
    $("edit-loja-situacao").value = situacaoAssinatura(loja);

    $("modal-editar-loja").classList.add("aberto");
  }

  function fecharModalEdicao() {
    lojaEditandoId = null;
    $("modal-editar-loja").classList.remove("aberto");
  }

  async function salvarEdicaoLoja() {
    if (modoVisualizacaoIndividual) return;
    if (!lojaEditandoId || !(await verificarSessaoMaster())) return;
    $("erro-modal-loja").textContent = "";

    const lojaAtual = lojaPorId(lojaEditandoId);
    const nome = $("edit-loja-nome").value.trim();
    const slug = gerarSlugBase($("edit-loja-slug").value || nome);
    const responsavel = $("edit-loja-responsavel").value.trim();
    const cpfLimpo = String($("edit-loja-cpf").value || "").replace(/\D/g, "").slice(0, 14);
    const telRaw = $("edit-loja-telefone").value.trim();
    const telLimpo = limparTelefone(telRaw);
    const email = $("edit-loja-email").value.trim().toLowerCase();
    const planoCod = $("edit-loja-plano").value === "premium" ? "premium" : "basico";
    const planoNome = rotuloPlano(planoCod);
    const cicloCobranca = $("edit-loja-ciclo").value;
    const valorMensalidade = Number(String($("edit-loja-valor").value || precoPlanoConfigMaster(planoCod)).replace(",", "."));
    const trialFimDate = $("edit-loja-trial-fim")?.value || null;
    const vencimento = $("edit-loja-vencimento").value || null;
    const situacao = $("edit-loja-situacao").value;

    if (!nome) {
      $("erro-modal-loja").textContent = "Informe o nome da barbearia.";
      return;
    }
    if (!slug) {
      $("erro-modal-loja").textContent = "Informe um identificador (slug) válido.";
      return;
    }
    if (Number.isNaN(valorMensalidade) || valorMensalidade < 0) {
      $("erro-modal-loja").textContent = "Informe um valor de mensalidade válido.";
      return;
    }

    const telChave = normalizarTelefoneChave(telRaw);
    const outraDuplicada = barbeariasCache.find((l) => {
      if (String(l.id) === String(lojaEditandoId)) return false;
      const docOutro = normalizarDocChave(l.cpf || l.cpf_responsavel || "");
      const emailOutro = normalizarEmailChave(emailDaLoja(l));
      const telOutro = normalizarTelefoneChave(l.telefone || l.whatsapp || "");
      return (cpfLimpo && docOutro === cpfLimpo)
        || (email && emailOutro === email)
        || (telChave && telOutro === telChave);
    });

    if (outraDuplicada) {
      const docOutro = normalizarDocChave(outraDuplicada.cpf || outraDuplicada.cpf_responsavel || "");
      const emailOutro = normalizarEmailChave(emailDaLoja(outraDuplicada));
      const campo = (cpfLimpo && docOutro === cpfLimpo)
        ? "CPF/CNPJ"
        : (email && emailOutro === email)
          ? "e-mail"
          : "telefone / WhatsApp";
      $("erro-modal-loja").textContent = `Este ${campo} já está em uso pela barbearia "${outraDuplicada.nome}".`;
      return;
    }

    const emTrial = situacao === "trial";
    const expirada = situacao === "expirada";
    const ativa = situacao === "ativa";
    const cancelada = situacao === "cancelada";
    const bloqueada = situacao === "bloqueada";
    const atrasada = situacao === "atrasada";

    let trialFimIso = trialFimDate ? `${trialFimDate}T23:59:59Z` : (lojaAtual?.trial_fim || null);
    if (emTrial && (!trialFimIso || new Date(trialFimIso).getTime() <= Date.now())) {
      trialFimIso = new Date(Date.now() + 7 * 86400000).toISOString();
    }

    const assinaturaAteIso = vencimento ? `${vencimento}T23:59:59Z` : null;

    const payload = {
      nome,
      slug,
      responsavel_nome: responsavel || null,
      cpf: cpfLimpo || null,
      cpf_responsavel: cpfLimpo || null,
      telefone: telChave || telLimpo || null,
      whatsapp: telChave ? normalizarTelefone(telChave) : (telLimpo ? normalizarTelefone(telLimpo) : null),
      email: email || null,
      email_responsavel: email || null,
      dono_email: email || null,
      plano: planoCod,
      plano_nome: planoNome,
      ciclo_cobranca: cicloCobranca,
      valor_mensalidade: Number(valorMensalidade.toFixed(2)),
      trial_fim: trialFimIso,
      assinatura_ate: assinaturaAteIso,
      data_vencimento: vencimento,
      vencimento_mensalidade: vencimento,
      status_assinatura: cancelada
        ? "cancelado"
        : bloqueada
          ? "suspenso"
          : emTrial
            ? "trial"
            : expirada
              ? "expirado"
              : (ativa || atrasada)
                ? "ativo"
                : "pendente",
      status: cancelada
        ? "cancelada"
        : bloqueada
          ? "bloqueada"
          : emTrial
            ? "trial"
            : expirada
              ? "expirado"
              : ativa
                ? "ativo"
                : "pendente",
      status_mensalidade: (bloqueada || atrasada) ? "atrasado" : emTrial ? "trial" : ativa ? "em_dia" : "pendente",
      agendamento_ativo: ativa || emTrial,
      aprovado_master: ativa || atrasada || emTrial,
      ...(cancelada ? { cancelado_em: new Date().toISOString() } : { cancelado_em: null })
    };

    const btnSalvar = $("btn-salvar-modal-loja");
    if (btnSalvar) btnSalvar.disabled = true;
    try {
      const { error } = await salvarBarbeariaDireto(lojaEditandoId, payload);
      if (error) {
        $("erro-modal-loja").textContent = "Erro ao salvar cadastro: " + error.message;
        return;
      }

      fecharModalEdicao();
      aviso.ok(`Cadastro, plano e assinatura de "${nome}" salvos com sucesso.`);
      await carregarDadosMaster();
    } catch (err) {
      $("erro-modal-loja").textContent = "Falha de rede ao salvar cadastro: " + (err?.message || "tente novamente.");
    } finally {
      if (btnSalvar) btnSalvar.disabled = false;
    }
  }

  function abrirModalPagamento(preSelecionarLojaId = "") {
    if (modoVisualizacaoIndividual) return;
    if (!barbeariasCache.length) {
      return aviso.erro("Nenhuma barbearia disponível para registrar pagamento.");
    }

    $("erro-modal-pagamento").textContent = "";
    const select = $("pag-barbearia-id");
    select.innerHTML = barbeariasCache
      .map((l) => `<option value="${escaparAttr(l.id)}">${escaparHtml(l.nome)} (${escaparHtml(l.slug)})</option>`)
      .join("");

    const alvoId = preSelecionarLojaId || barbeariasCache[0].id;
    select.value = alvoId;

    const loja = lojaPorId(alvoId);
    const planoLoja = planoDaLoja(loja);
    const bsb = obterTempoBrasilia();
    if ($("pag-plano-escolhido")) $("pag-plano-escolhido").value = planoLoja;
    $("pag-valor").value = String(Number(loja?.valor_mensalidade ?? precoPlanoConfigMaster(planoLoja)).toFixed(2));
    $("pag-data").value = bsb.isoDate;

    const baseVenc = vencimentoDaLoja(loja) && String(vencimentoDaLoja(loja)).slice(0, 10) >= bsb.isoDate
      ? new Date(`${String(vencimentoDaLoja(loja)).slice(0, 10)}T12:00:00Z`)
      : new Date(`${bsb.isoDate}T12:00:00Z`);
    baseVenc.setUTCDate(baseVenc.getUTCDate() + 30);
    $("pag-novo-vencimento").value = baseVenc.toISOString().slice(0, 10);
    $("pag-observacao").value = "";

    $("modal-registrar-pagamento").classList.add("aberto");
  }

  function fecharModalPagamento() {
    $("modal-registrar-pagamento").classList.remove("aberto");
  }

  async function confirmarPagamentoAssinatura() {
    if (modoVisualizacaoIndividual) return;
    if (!(await verificarSessaoMaster())) return;
    $("erro-modal-pagamento").textContent = "";

    const lojaId = $("pag-barbearia-id").value;
    const loja = lojaPorId(lojaId);
    const planoEscolhido = $("pag-plano-escolhido")?.value === "basico" ? "basico" : "premium";
    const planoNome = rotuloPlano(planoEscolhido);
    const valorPago = Number(String($("pag-valor").value || "").replace(",", "."));
    const dataPagamento = $("pag-data").value;
    const metodo = $("pag-metodo").value;
    const novoVencimento = $("pag-novo-vencimento").value || null;
    const observacao = $("pag-observacao").value.trim();

    if (!loja) {
      $("erro-modal-pagamento").textContent = "Selecione uma barbearia válida.";
      return;
    }
    if (Number.isNaN(valorPago) || valorPago <= 0) {
      $("erro-modal-pagamento").textContent = "Informe um valor pago maior que zero.";
      return;
    }
    if (!dataPagamento) {
      $("erro-modal-pagamento").textContent = "Informe a data do pagamento.";
      return;
    }

    const btnConfirmar = $("btn-confirmar-pagamento");
    if (btnConfirmar) btnConfirmar.disabled = true;

    try {
      const { error: errPg } = await registrarPagamentoAssinatura({
        barbearia_id: loja.id,
        plano_nome: planoNome,
        plano_escolhido: planoEscolhido,
        ciclo_cobranca: loja.ciclo_cobranca || "mensal",
        valor_pago: Number(valorPago.toFixed(2)),
        metodo_pagamento: metodo,
        status_pagamento: "pago",
        data_pagamento: dataPagamento,
        referencia_vencimento: novoVencimento,
        observacao: observacao || null
      });

      if (errPg) {
        $("erro-modal-pagamento").textContent = "Erro ao registrar pagamento: " + errPg.message;
        return;
      }

      const patchLoja = {
        plano: planoEscolhido,
        plano_nome: planoNome,
        valor_mensalidade: Number(precoPlanoConfigMaster(planoEscolhido).toFixed(2)),
        status_assinatura: "ativo",
        status: "ativo",
        status_mensalidade: "em_dia",
        agendamento_ativo: true,
        aprovado_master: true,
        cancelado_em: null,
        ultimo_pagamento_em: new Date().toISOString(),
        ultimo_valor_pago: Number(valorPago.toFixed(2))
      };
      if (novoVencimento) {
        patchLoja.data_vencimento = novoVencimento;
        patchLoja.vencimento_mensalidade = novoVencimento;
        patchLoja.assinatura_ate = `${novoVencimento}T23:59:59Z`;
      }

      const { error: errLoja } = await salvarBarbeariaDireto(loja.id, patchLoja);
      if (errLoja) {
        $("erro-modal-pagamento").textContent = "Pagamento salvo, mas houve erro ao atualizar a barbearia: " + errLoja.message;
        return;
      }

      fecharModalPagamento();
      aviso.ok(`Pagamento de R$ ${formatarMoeda(valorPago)} (${planoNome}) registrado para "${loja.nome}" e assinatura ativada.`);
      await carregarDadosMaster();
    } catch (err) {
      $("erro-modal-pagamento").textContent = "Falha de rede ao registrar pagamento: " + (err?.message || "tente novamente.");
    } finally {
      if (btnConfirmar) btnConfirmar.disabled = false;
    }
  }

  function enviarWhatsAppCobranca(id, tipo) {
    if (!masterAutorizado || modoVisualizacaoIndividual) return;
    const loja = lojaPorId(id);
    if (!loja) return;
    const fone = normalizarTelefone(loja.whatsapp || loja.telefone);
    if (!fone) return aviso.erro(`A barbearia "${loja.nome}" não possui WhatsApp válido cadastrado.`);
    window.open(`https://wa.me/${fone}?text=${encodeURIComponent(montarMensagemCobranca(loja, tipo).texto)}`, "_blank", "noopener,noreferrer");
  }

  function enviarEmailCobranca(id, tipo) {
    if (!masterAutorizado || modoVisualizacaoIndividual) return;
    const loja = lojaPorId(id);
    if (!loja) return;
    const email = emailDaLoja(loja);
    if (!email) return aviso.erro(`A barbearia "${loja.nome}" não possui e-mail cadastrado.`);
    const { assunto, texto } = montarMensagemCobranca(loja, tipo);
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto.replace(/\*/g, ""))}`;
  }

  function badgeSituacao(sit, loja) {
    if (sit === "ativa") return `<span class="badge badge-ok">Ativa (Paga)</span>`;
    if (sit === "trial") return `<span class="badge badge-trial">Teste Grátis (${diasRestantesTrial(loja)}d)</span>`;
    if (sit === "expirada") return `<span class="badge badge-err">Trial Expirado</span>`;
    if (sit === "atrasada") return `<span class="badge badge-err">Pagamento Atrasado</span>`;
    if (sit === "cancelada") return `<span class="badge badge-err">Cancelada</span>`;
    if (sit === "bloqueada") return `<span class="badge badge-err">Bloqueada</span>`;
    return `<span class="badge badge-warn">Pendente</span>`;
  }

  function filtrarLojas() {
    const busca = String($("filtro-busca")?.value || "").trim().toLowerCase();
    const filtroPlano = $("filtro-plano-master")?.value || "todos";
    const filtroSit = $("filtro-status-assinatura")?.value || "todos";
    const filtroVenc = $("filtro-vencimento")?.value || "todos";
    const mapaDuplicidades = filtroSit === "duplicadas" ? calcularMapaDuplicidades(barbeariasCache) : null;

    return barbeariasCache.filter((loja) => {
      const email = emailDaLoja(loja);
      const cpf = loja.cpf || loja.cpf_responsavel || "";
      const tel = loja.whatsapp || loja.telefone || "";
      const textoAlvo = `${loja.nome || ""} ${loja.slug || ""} ${loja.responsavel_nome || ""} ${email} ${cpf} ${tel}`.toLowerCase();
      if (busca && !textoAlvo.includes(busca)) return false;

      if (filtroPlano !== "todos" && planoDaLoja(loja) !== filtroPlano) return false;

      const sit = situacaoAssinatura(loja);
      if (filtroSit === "duplicadas") {
        if (!mapaDuplicidades.has(String(loja.id))) return false;
      } else if (filtroSit !== "todos" && sit !== filtroSit) {
        return false;
      }

      const dias = diasAteVencimento(vencimentoDaLoja(loja));
      if (filtroVenc === "em_5_dias" && !(dias !== null && dias >= 0 && dias <= 5)) return false;
      if (filtroVenc === "vencidos" && !(dias !== null && dias < 0)) return false;

      return true;
    });
  }

  function renderizarTabelaLojas() {
    const tbody = $("corpo-tabela-lojas");
    const filtradas = filtrarLojas();
    const mapaDuplicidades = calcularMapaDuplicidades(barbeariasCache);
    $("contador-lojas").textContent = String(filtradas.length);

    if (!filtradas.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Nenhuma barbearia encontrada para os filtros selecionados.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtradas.map((loja) => {
      const sit = situacaoAssinatura(loja);
      const planoCod = planoDaLoja(loja);
      const venc = vencimentoDaLoja(loja);
      const dias = diasAteVencimento(venc);
      const id = escaparAttr(loja.id);
      const email = emailDaLoja(loja);
      const planoNome = rotuloPlano(planoCod);
      const ciclo = loja.ciclo_cobranca || "mensal";
      const valor = Number(loja.valor_mensalidade ?? precoPlanoConfigMaster(planoCod));
      const motivosDup = mapaDuplicidades.get(String(loja.id)) || [];
      const badgeDup = motivosDup.length
        ? `<div style="margin-top:6px;"><span class="badge badge-err">Duplicado: ${escaparHtml(motivosDup.join(", "))}</span></div>`
        : "";
      const badgePlano = `<span class="${planoCod === "premium" ? "badge-plano-premium" : "badge-plano-basico"}">${escaparHtml(planoNome)}</span>`;

      let textoVenc = formatarDataBr(venc);
      let infoDias = "";
      if (sit === "trial") {
        const diasTr = diasRestantesTrial(loja);
        textoVenc = `Trial até ${formatarDataBr(loja.trial_fim)}`;
        infoDias = `<div class="muted" style="color:var(--primary); font-weight:700;">Resta(m) ${diasTr} dia(s) grátis</div>`;
      } else if (sit === "expirada") {
        textoVenc = `Trial fim ${formatarDataBr(loja.trial_fim)}`;
        infoDias = `<div class="muted" style="color:var(--err); font-weight:700;">Teste de 7 dias expirado</div>`;
      } else if (dias === null) {
        infoDias = `<div class="muted">Sem vencimento definido</div>`;
      } else if (dias < 0) {
        infoDias = `<div class="muted" style="color:var(--err); font-weight:700;">${Math.abs(dias)} dia(s) em atraso</div>`;
      } else {
        infoDias = `<div class="muted">${dias} dia(s) restante(s)</div>`;
      }

      return `
        <tr>
          <td>
            <strong>${escaparHtml(loja.nome || "-")}</strong>
            <div class="muted">Slug: ${escaparHtml(loja.slug || "-")}</div>
            <div style="margin-top:4px;">${badgePlano} <span class="muted">(${escaparHtml(ciclo)})</span></div>
            <div class="muted">Valor: <strong>R$ ${formatarMoeda(valor)}</strong></div>
          </td>
          <td>
            <div>${escaparHtml(loja.responsavel_nome || "-")}</div>
            <div class="muted">${escaparHtml(loja.whatsapp || loja.telefone || "-")}</div>
            <div class="muted">${escaparHtml(email || "-")}</div>
          </td>
          <td>${badgeSituacao(sit, loja)}${badgeDup}</td>
          <td>
            <div><strong>${escaparHtml(textoVenc)}</strong></div>
            ${infoDias}
          </td>
          <td>
            <div class="actions" style="margin-bottom:6px;">
              <button class="btn btn-sm" type="button" data-acao="visualizar" data-id="${id}">Visualizar barbearia</button>
              <button class="btn btn-sm btn-ok" type="button" data-acao="ativar" data-id="${id}">Ativar</button>
              <button class="btn btn-sm btn-warn" type="button" data-acao="bloquear" data-id="${id}">Bloquear</button>
            </div>
            <div class="actions">
              <button class="btn btn-sm btn-sec" type="button" data-acao="alternar-plano" data-id="${id}">${planoCod === "premium" ? "Mudar p/ Básico" : "Subir p/ Premium"}</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="estender-trial" data-id="${id}">+7d Trial</button>
              <button class="btn btn-sm btn-err" type="button" data-acao="cancelar" data-id="${id}">Cancelar</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="editar" data-id="${id}">Editar / Plano</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="pagar" data-id="${id}">+ Pagamento</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="resetar-senha" data-id="${id}">Resetar Senha</button>
              <button class="btn btn-sm btn-err" type="button" data-acao="excluir" data-id="${id}">Excluir</button>
            </div>
          </td>
          <td>
            <div class="actions" style="margin-bottom:6px;">
              <button class="btn btn-sm btn-warn" type="button" data-acao="whats" data-tipo="5_dias" data-id="${id}">WhatsApp 5d</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="email" data-tipo="5_dias" data-id="${id}">E-mail 5d</button>
            </div>
            <div class="actions">
              <button class="btn btn-sm btn-err" type="button" data-acao="whats" data-tipo="atraso" data-id="${id}">WhatsApp Atraso</button>
              <button class="btn btn-sm btn-sec" type="button" data-acao="email" data-tipo="atraso" data-id="${id}">E-mail Atraso</button>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  function renderizarTabelaPagamentos() {
    const tbody = $("corpo-tabela-pagamentos");
    if (!tbody) return;

    const mesFiltro = String($("filtro-mes-pagamento")?.value || "").trim();
    const buscaFiltro = String($("filtro-busca-pagamento")?.value || "").trim().toLowerCase();

    const mapaLojas = new Map(barbeariasCache.map((l) => [String(l.id), l]));

    const lista = (pagamentosCache || []).filter((pg) => {
      const dt = String(pg.data_pagamento || pg.criado_em || "").slice(0, 10);
      if (mesFiltro && !dt.startsWith(mesFiltro)) return false;
      const loja = mapaLojas.get(String(pg.barbearia_id));
      const nomeLoja = loja?.nome || "";
      const alvo = `${nomeLoja} ${pg.metodo_pagamento || ""} ${pg.plano_nome || ""} ${pg.observacao || ""}`.toLowerCase();
      if (buscaFiltro && !alvo.includes(buscaFiltro)) return false;
      return true;
    });

    if ($("contador-pagamentos")) $("contador-pagamentos").textContent = String(lista.length);

    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Nenhum pagamento encontrado para o filtro selecionado.</td></tr>`;
      return;
    }

    tbody.innerHTML = lista.map((pg) => {
      const loja = mapaLojas.get(String(pg.barbearia_id));
      const nomeLoja = loja?.nome || `Barbearia (${pg.barbearia_id})`;
      const dt = String(pg.data_pagamento || pg.criado_em || "").slice(0, 10);
      const stPg = String(pg.status_pagamento || "pago").toLowerCase();
      const badgePg = stPg === "pago"
        ? `<span class="badge badge-ok">Pago</span>`
        : `<span class="badge badge-warn">${escaparHtml(stPg)}</span>`;

      return `
        <tr>
          <td><strong>${escaparHtml(formatarDataBr(dt))}</strong></td>
          <td><strong>${escaparHtml(nomeLoja)}</strong></td>
          <td>${escaparHtml(pg.plano_nome || "Plano Mensal")} <span class="muted">(${escaparHtml(pg.ciclo_cobranca || "mensal")})</span></td>
          <td>${escaparHtml(pg.metodo_pagamento || "PIX")}</td>
          <td><strong>R$ ${formatarMoeda(pg.valor_pago)}</strong></td>
          <td>${badgePg}</td>
        </tr>`;
    }).join("");
  }

  function renderizarTabelaAuditoria() {
    const tbody = $("corpo-tabela-auditoria");
    if (!tbody) return;

    const lista = Array.isArray(auditoriaCache) ? auditoriaCache : [];
    if ($("contador-auditoria")) $("contador-auditoria").textContent = String(lista.length);

    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">Nenhum acesso de visualização individual registrado ainda.</td></tr>`;
      return;
    }

    tbody.innerHTML = lista.map((reg) => {
      const dtIso = String(reg.acessado_em || "").slice(0, 10);
      const horaFmt = String(reg.acessado_em || "").includes("T")
        ? String(reg.acessado_em).split("T")[1].slice(0, 8)
        : "";
      return `
        <tr>
          <td><strong>${escaparHtml(formatarDataBr(dtIso))}</strong> <span class="muted">${escaparHtml(horaFmt)}</span></td>
          <td>${escaparHtml(reg.master_email || reg.master_user_id || "Master")}</td>
          <td><strong>${escaparHtml(reg.barbearia_nome || "-")}</strong></td>
          <td>${escaparHtml(reg.barbearia_slug || "-")}</td>
          <td><span class="badge badge-warn">Somente leitura</span></td>
        </tr>`;
    }).join("");
  }

  async function carregarDadosMaster() {
    if (!(await verificarSessaoMaster())) return;
    if ($("erro-master")) $("erro-master").textContent = "";

    const tbody = $("corpo-tabela-lojas");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Carregando barbearias...</td></tr>`;
    }

    try {
      if (typeof window.masterSincronizarVencimentosRpc === "function") {
        await window.masterSincronizarVencimentosRpc();
      }
      const [resLojas, resPagamentos, resAuditoria, resHistorico, resNotificacoes, resPlanos] = await Promise.all([
        listarBarbearias("criado_em", false),
        typeof window.listarPagamentosAssinaturas === "function"
          ? window.listarPagamentosAssinaturas()
          : Promise.resolve({ data: [], error: null }),
        typeof window.listarAuditoriaVisualizacaoMaster === "function"
          ? window.listarAuditoriaVisualizacaoMaster(30)
          : Promise.resolve({ data: [], error: null }),
        typeof window.listarHistoricoAtividades === "function"
          ? window.listarHistoricoAtividades({ limite: 300 })
          : Promise.resolve({ data: [], error: null }),
        typeof window.listarCentralNotificacoes === "function"
          ? window.listarCentralNotificacoes({ limite: 250 })
          : Promise.resolve({ data: [], error: null }),
        typeof window.listarPlanosConfig === "function"
          ? window.listarPlanosConfig()
          : Promise.resolve(null)
      ]);

      if (resLojas.error) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="muted">Erro ao carregar barbearias.</td></tr>`;
        return aviso.erro("Erro ao carregar barbearias: " + resLojas.error.message);
      }

      if (resPlanos) {
        planosConfigMaster = resPlanos;
        preencherCamposPlanosMaster();
      }

      barbeariasCache = Array.isArray(resLojas.data) ? resLojas.data : [];
      pagamentosCache = !resPagamentos.error && Array.isArray(resPagamentos.data) ? resPagamentos.data : [];
      auditoriaCache = !resAuditoria.error && Array.isArray(resAuditoria.data) ? resAuditoria.data : [];
      historicoAtividadesCache = !resHistorico.error && Array.isArray(resHistorico.data) ? resHistorico.data : [];
      notificacoesCache = !resNotificacoes.error && Array.isArray(resNotificacoes.data) ? resNotificacoes.data : [];

      preencherFiltroBarbeariasHistorico();
      atualizarMetricasEReceita();
      renderizarTabelaLojas();
      renderizarTabelaHistoricoAtividades();
      renderizarTabelaPagamentos();
      renderizarTabelaAuditoria();
      renderizarCentralNotificacoes();
      iniciarRealtimeNotificacoes();
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="muted">Falha ao carregar dados do Painel Master.</td></tr>`;
      aviso.erro("Exceção ao carregar dados: " + (err?.message || String(err)));
    }
  }

  $("corpo-tabela-lojas").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    const { acao, id, tipo } = btn.dataset;
    if (acao === "visualizar") abrirVisualizacaoBarbearia(id);
    else if (acao === "ativar") alterarSituacaoRapida(id, "ativa");
    else if (acao === "bloquear") alterarSituacaoRapida(id, "bloqueada");
    else if (acao === "alternar-plano") alternarPlanoRapido(id);
    else if (acao === "estender-trial") estenderTrialRapido(id, 7);
    else if (acao === "cancelar") alterarSituacaoRapida(id, "cancelada");
    else if (acao === "editar") abrirModalEdicao(id);
    else if (acao === "pagar") abrirModalPagamento(id);
    else if (acao === "resetar-senha") resetarSenhaBarbearia(id, btn);
    else if (acao === "excluir") excluirBarbeariaMaster(id, btn);
    else if (acao === "whats") enviarWhatsAppCobranca(id, tipo);
    else if (acao === "email") enviarEmailCobranca(id, tipo);
  });

  $("btn-voltar-master-topo")?.addEventListener("click", voltarAoPainelMaster);
  $("btn-voltar-master")?.addEventListener("click", voltarAoPainelMaster);
  $("btn-voltar-master-rodape")?.addEventListener("click", voltarAoPainelMaster);

  $("insp-filtro-periodo")?.addEventListener("change", renderizarVisualizacaoIndividual);
  $("insp-filtro-barbeiro")?.addEventListener("change", renderizarVisualizacaoIndividual);
  $("insp-filtro-status-ag")?.addEventListener("change", renderizarVisualizacaoIndividual);

  $("btn-sino-notificacoes")?.addEventListener("click", () => {
    if (modoVisualizacaoIndividual) voltarAoPainelMaster();
    $("secao-central-notificacoes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("btn-ver-todas-notificacoes")?.addEventListener("click", () => {
    if ($("filtro-notif-categoria")) $("filtro-notif-categoria").value = "todos";
    if ($("filtro-notif-periodo")) $("filtro-notif-periodo").value = "todos";
    if ($("filtro-notif-leitura")) $("filtro-notif-leitura").value = "todas";
    renderizarCentralNotificacoes();
  });
  $("btn-marcar-todas-lidas")?.addEventListener("click", handleMarcarTodasComoLidas);
  $("filtro-notif-categoria")?.addEventListener("change", renderizarCentralNotificacoes);
  $("filtro-notif-periodo")?.addEventListener("change", renderizarCentralNotificacoes);
  $("filtro-notif-leitura")?.addEventListener("change", renderizarCentralNotificacoes);
  $("lista-central-notificacoes")?.addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-notif-acao="marcar-lida"]');
    if (btn) handleMarcarNotificacaoLida(btn.dataset.id);
  });

  $("filtro-hist-barbearia")?.addEventListener("change", renderizarTabelaHistoricoAtividades);
  $("filtro-hist-usuario")?.addEventListener("input", renderizarTabelaHistoricoAtividades);
  $("filtro-hist-tipo")?.addEventListener("change", renderizarTabelaHistoricoAtividades);
  $("filtro-hist-periodo")?.addEventListener("change", renderizarTabelaHistoricoAtividades);

  $("filtro-busca")?.addEventListener("input", renderizarTabelaLojas);
  $("filtro-plano-master")?.addEventListener("change", renderizarTabelaLojas);
  $("filtro-status-assinatura")?.addEventListener("change", renderizarTabelaLojas);
  $("filtro-vencimento")?.addEventListener("change", renderizarTabelaLojas);
  $("btn-salvar-plano-basico")?.addEventListener("click", () => salvarConfigPlanoMaster("basico"));
  $("btn-salvar-plano-premium")?.addEventListener("click", () => salvarConfigPlanoMaster("premium"));
  $("btn-atualizar-lista")?.addEventListener("click", carregarDadosMaster);
  $("btn-abrir-registrar-pagamento")?.addEventListener("click", () => abrirModalPagamento(""));
  $("btn-copiar-acesso-gerado")?.addEventListener("click", async () => {
    if (!ultimoAcessoTextoCopiar) return;
    const btn = $("btn-copiar-acesso-gerado");
    try {
      await navigator.clipboard.writeText(ultimoAcessoTextoCopiar);
      if (btn) {
        btn.textContent = "Dados copiados!";
        setTimeout(() => { btn.textContent = "Copiar Dados de Acesso"; }, 2200);
      }
    } catch (_) {
      window.prompt("Copie os dados de acesso:", ultimoAcessoTextoCopiar);
    }
  });
  $("btn-fechar-acesso-gerado")?.addEventListener("click", () => {
    $("box-acesso-gerado-master")?.classList.add("hidden");
  });

  $("filtro-mes-pagamento")?.addEventListener("change", renderizarTabelaPagamentos);
  $("filtro-busca-pagamento")?.addEventListener("input", renderizarTabelaPagamentos);

  $("btn-fechar-modal-loja")?.addEventListener("click", fecharModalEdicao);
  $("btn-salvar-modal-loja")?.addEventListener("click", salvarEdicaoLoja);
  $("edit-loja-plano")?.addEventListener("change", (e) => {
    const preco = precoPlanoConfigMaster(e.target.value);
    if ($("edit-loja-valor")) $("edit-loja-valor").value = preco.toFixed(2);
  });

  $("btn-fechar-modal-pagamento")?.addEventListener("click", fecharModalPagamento);
  $("btn-confirmar-pagamento")?.addEventListener("click", confirmarPagamentoAssinatura);
  $("pag-barbearia-id")?.addEventListener("change", (e) => {
    const loja = lojaPorId(e.target.value);
    if (loja) {
      const planoLoja = planoDaLoja(loja);
      if ($("pag-plano-escolhido")) $("pag-plano-escolhido").value = planoLoja;
      $("pag-valor").value = String(Number(loja.valor_mensalidade ?? precoPlanoConfigMaster(planoLoja)).toFixed(2));
    }
  });
  $("pag-plano-escolhido")?.addEventListener("change", (e) => {
    const preco = precoPlanoConfigMaster(e.target.value);
    if ($("pag-valor")) $("pag-valor").value = preco.toFixed(2);
  });

  if ($("form-login-master")) $("form-login-master").addEventListener("submit", processarLoginMaster);
  $("btn-esqueci-senha-master")?.addEventListener("click", () => {
    aviso.limpar();
    alternarModoRecuperarSenhaMaster(true);
  });
  $("btn-voltar-login-master")?.addEventListener("click", () => {
    aviso.limpar();
    alternarModoRecuperarSenhaMaster(false);
  });
  $("box-recuperar-senha-master")?.addEventListener("submit", solicitarRecuperacaoSenhaMaster);
  $("form-nova-senha-master")?.addEventListener("submit", salvarNovaSenhaMaster);
  $("btn-cancelar-nova-senha-master")?.addEventListener("click", async () => {
    emModoRecuperacaoMaster = false;
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch (_) {}
    await db.auth?.signOut().catch(() => {});
    alternarVisibilidadeMaster(false);
  });
  if ($("btn-sair-master")) $("btn-sair-master").addEventListener("click", sairMaster);

  if (window.db?.auth?.onAuthStateChange) {
    db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || emModoRecuperacaoMaster || urlIndicaRecuperacaoSenha()) {
        abrirSecaoNovaSenhaMaster();
        return;
      }
      if (!session?.user) {
        usuarioMasterAtual = null;
        alternarVisibilidadeMaster(false);
        return;
      }
      usuarioEhSuperAdmin(session.user).then((autorizado) => {
        usuarioMasterAtual = autorizado ? session.user : null;
        alternarVisibilidadeMaster(autorizado);
      });
    });
  }

  preencherCamposPlanosMaster();
  $("plano-pix").textContent = `${PLANO.pixRecebedor} (${PLANO.pixChave})`;

  if (urlIndicaRecuperacaoSenha()) {
    emModoRecuperacaoMaster = true;
  }
  alternarVisibilidadeMaster(false);
  carregarDadosMaster();
})();
