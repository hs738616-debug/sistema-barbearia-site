/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia com CPF/CNPJ,
   validação de telefone e e-mail, OTP, bloqueio de duplo envio e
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
  let barbeariasCadastradasLista = [];

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
  }

  function limparDocumento(doc) {
    return String(doc || "").replace(/\D/g, "").slice(0, 14);
  }

  function formatarCpfOuCnpj(doc) {
    const d = limparDocumento(doc);
    if (d.length <= 11) {
      if (d.length <= 3) return d;
      if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
      if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
      return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
    }
    if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
  }

  function cpfValido(d) {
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

  function cnpjValido(d) {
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

  function formatarTelefoneBr(tel) {
    let d = limparTelefone(tel);
    if (d.startsWith("55") && d.length > 11) d = d.slice(2);
    d = d.slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
  }

  function normalizarTelefoneBr(tel) {
    const digitos = limparTelefone(tel);
    if (!digitos) return "";
    return digitos.startsWith("55") && digitos.length >= 12 ? digitos : "55" + digitos;
  }

  function telefoneE164(tel) {
    const norm = normalizarTelefoneBr(tel);
    return norm ? `+${norm}` : "";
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

  function obterClienteSupabase() {
    return window.db || window.sb || null;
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
      $("status-otp-email").textContent = "E-mail alterado; autentique novamente";
    }

    const telAtual = limparTelefone($("telefone-barbearia").value);
    if (telefoneVerificado && telAtual !== telefoneVerificadoValor) {
      telefoneVerificado = false;
      telefoneVerificadoValor = "";
      $("status-otp-telefone").textContent = "Telefone alterado; confirme novamente";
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
        if ($("status-otp-email")) {
          $("status-otp-email").textContent = `E-mail ${emailSessao} autenticado com sucesso!`;
        }
      }
    } catch (_) {}
  }

  async function verificarDuplicidadeCpfEmail(doc, email, telefone = "") {
    if (typeof window.verificarCadastroExistente === "function") {
      return await window.verificarCadastroExistente(doc, email, telefone);
    }
    return { duplicado: false };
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

  async function enviarOtpEmail() {
    limparErro();
    const email = normalizarEmail($("email-barbearia").value);
    if (!email || !emailValido(email)) {
      return mostrarErro("Informe um e-mail válido antes de enviar o código OTP.");
    }

    const checagemEmail = await verificarDuplicidadeCpfEmail("", email, "");
    if (checagemEmail?.duplicado) {
      return mostrarErro(checagemEmail.mensagem);
    }

    const sbClient = obterClienteSupabase();
    if (!sbClient?.auth || typeof sbClient.auth.signInWithOtp !== "function") {
      return mostrarErro("Cliente de autenticação do Supabase indisponível.");
    }

    const btn = $("btn-enviar-otp-email");
    btn.disabled = true;
    try {
      const nome = $("nome-barbearia").value.trim();
      const slug = gerarSlugBase($("slug-barbearia").value || nome);
      const linkAdmin = linkPagina("admin.html", slug, true);

      const { error } = await sbClient.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: linkAdmin
        }
      });

      if (error) {
        return mostrarErro("Não foi possível enviar o código para o e-mail: " + error.message);
      }

      $("status-otp-email").textContent = `Código/link enviado para ${email}. Digite o código abaixo ou confirme pelo e-mail.`;
    } catch (err) {
      mostrarErro("Falha de rede ao enviar OTP por e-mail: " + (err?.message || "tente novamente."));
    } finally {
      btn.disabled = false;
    }
  }

  async function confirmarOtpEmail() {
    limparErro();
    const email = normalizarEmail($("email-barbearia").value);
    const token = String($("codigo-otp-email").value || "").trim();

    if (!email || !emailValido(email)) return mostrarErro("Informe um e-mail válido.");
    if (!token) return mostrarErro("Digite o código OTP recebido no seu e-mail.");

    const sbClient = obterClienteSupabase();
    if (!sbClient?.auth || typeof sbClient.auth.verifyOtp !== "function") {
      return mostrarErro("Verificação OTP indisponível no momento.");
    }

    const btn = $("btn-confirmar-otp-email");
    btn.disabled = true;
    try {
      let res = await sbClient.auth.verifyOtp({ email, token, type: "email" });
      if (res.error) {
        res = await sbClient.auth.verifyOtp({ email, token, type: "signup" });
      }

      if (res.error) {
        return mostrarErro("Código OTP do e-mail inválido ou expirado: " + res.error.message);
      }

      emailAutenticado = true;
      emailAutenticadoValor = email;
      ownerIdAutenticado = res.data?.user?.id || ownerIdAutenticado;
      $("status-otp-email").textContent = `E-mail ${email} autenticado com sucesso!`;
    } catch (err) {
      mostrarErro("Falha de rede ao confirmar código do e-mail: " + (err?.message || "tente novamente."));
    } finally {
      btn.disabled = false;
    }
  }

  async function enviarOtpTelefone() {
    limparErro();
    const telefone = $("telefone-barbearia").value.trim();
    if (!telefoneValido(telefone)) {
      return mostrarErro("Informe um telefone / WhatsApp válido com DDD antes de enviar o código OTP.");
    }

    const checagemTel = await verificarDuplicidadeCpfEmail("", "", telefone);
    if (checagemTel?.duplicado) {
      return mostrarErro(checagemTel.mensagem);
    }

    const sbClient = obterClienteSupabase();
    const phoneE164 = telefoneE164(telefone);
    const btn = $("btn-enviar-otp-telefone");
    btn.disabled = true;

    try {
      if (sbClient?.auth && typeof sbClient.auth.signInWithOtp === "function") {
        const { error } = await sbClient.auth.signInWithOtp({ phone: phoneE164 });
        if (!error) {
          $("status-otp-telefone").textContent = `Código OTP enviado para ${telefone}. Digite abaixo para confirmar.`;
          return;
        }
      }

      telefoneVerificado = false;
      $("status-otp-telefone").textContent = `Telefone ${telefone} validado no formato DDD (SMS OTP não ativo no projeto).`;
    } catch (err) {
      mostrarErro("Falha de rede ao validar telefone: " + (err?.message || "tente novamente."));
    } finally {
      btn.disabled = false;
    }
  }

  async function confirmarOtpTelefone() {
    limparErro();
    const telefone = $("telefone-barbearia").value.trim();
    const token = String($("codigo-otp-telefone").value || "").trim();

    if (!telefoneValido(telefone)) return mostrarErro("Informe um telefone / WhatsApp válido com DDD.");
    if (!token) return mostrarErro("Digite o código OTP recebido via SMS no telefone informado.");

    const sbClient = obterClienteSupabase();
    const phoneE164 = telefoneE164(telefone);
    const btn = $("btn-confirmar-otp-telefone");
    btn.disabled = true;

    try {
      if (!sbClient?.auth || typeof sbClient.auth.verifyOtp !== "function") {
        return mostrarErro("Verificação SMS OTP indisponível no momento.");
      }

      const { data, error } = await sbClient.auth.verifyOtp({
        phone: phoneE164,
        token,
        type: "sms"
      });
      if (error) {
        return mostrarErro("Código OTP do telefone inválido ou expirado: " + error.message);
      }

      ownerIdAutenticado = data?.user?.id || ownerIdAutenticado;
      telefoneVerificado = true;
      telefoneVerificadoValor = limparTelefone(telefone);
      $("status-otp-telefone").textContent = `Telefone ${telefone} autenticado com sucesso!`;
    } catch (err) {
      mostrarErro("Falha de rede ao confirmar telefone: " + (err?.message || "tente novamente."));
    } finally {
      btn.disabled = false;
    }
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
      const valorPlano = Number(registro?.valor_mensalidade ?? PLANO?.valor ?? 99.90);
      const resPix = await window.gerarPixAutomaticoAssinatura(registro.id, emailPadrao, valorPlano);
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
    const aprovado = Boolean(registro?.aprovado_master) || registro?.status_assinatura === "ativo";
    const blocoLinks = $("bloco-links-aprovados");
    const blocoPagamento = $("bloco-pagamento-aprovacao");

    $("resumo-barbearia-criada").textContent =
      `Unidade "${nomeCriado}" (${slugCriado}) registrada com e-mail "${emailPadrao}".`;

    const avisoMaster = $("aviso-autorizacao-master");
    if (aprovado) {
      const linkCliente = linkPagina("index.html", slugCriado, true);
      const linkAdmin = linkPagina("admin.html", slugCriado, true);

      if (avisoMaster) {
        avisoMaster.textContent = "Cadastro aprovado! Seus links individuais e o acesso ao painel já estão disponíveis.";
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
      if (avisoMaster) {
        avisoMaster.textContent =
          "Cadastro pendente de pagamento e aprovação no painel Master. Após a liberação, seus links individuais e senha provisória serão enviados.";
      }
      if ($("cadastro-plano-valor")) $("cadastro-plano-valor").textContent = `R$ ${formatarMoeda(PLANO?.valor ?? 99.90)}`;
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
    const slugEntrada = $("slug-barbearia").value.trim();
    const doc = limparDocumento($("cpf-responsavel").value);
    const telefone = $("telefone-barbearia").value.trim();
    const email = normalizarEmail($("email-barbearia").value);
    const codigoEmail = String($("codigo-otp-email").value || "").trim();

    if (!nome || nome.length < 2) return mostrarErro("Informe o nome completo da barbearia.");
    if (!cpfOuCnpjValido(doc)) return mostrarErro("Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.");
    if (!telefoneValido(telefone)) return mostrarErro("Informe um telefone / WhatsApp válido com DDD (10 ou 11 dígitos).");
    if (!email || !emailValido(email)) return mostrarErro("Informe um e-mail válido para autenticação e acesso ao painel.");
    if (codigoEmail && !emailAutenticado) {
      return mostrarErro("Clique em 'Confirmar E-mail' para validar o código OTP digitado antes de enviar.");
    }
    if (!emailAutenticado || emailAutenticadoValor !== email) {
      return mostrarErro("Confirme seu e-mail antes de concluir: clique em 'Enviar Código OTP do E-mail' e valide o código ou link enviado para sua caixa de entrada.");
    }

    const btn = $("btn-cadastrar-barbearia");
    const textoOriginalBtn = btn.textContent || "Solicitar Cadastro da Barbearia";
    cadastrando = true;
    btn.disabled = true;
    btn.textContent = "Enviando solicitação...";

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
        slug: slugFinal,
        cpf: doc,
        cpf_responsavel: doc,
        telefone: telefoneLimpo,
        whatsapp: whatsappNormalizado,
        telefone_verificado: telefoneVerificado,
        email,
        email_responsavel: email,
        dono_email: email,
        email_autenticado: emailAutenticado,
        ...(ownerIdAutenticado ? { owner_id: ownerIdAutenticado } : {}),
        aprovado_master: false,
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
      iniciarMonitoramentoAprovacao(criada, nome, slugFinal, email);

      const avisoServicos = $("aviso-servicos-iniciais");
      avisoServicos.classList.add("hidden");

      emailAutenticado = false;
      emailAutenticadoValor = "";
      telefoneVerificado = false;
      telefoneVerificadoValor = "";
      ownerIdAutenticado = null;
      $("status-otp-email").textContent = "E-mail ainda não autenticado por código";
      $("status-otp-telefone").textContent = "Telefone ainda não verificado por código";

      boxOk.classList.remove("hidden");
      e.target.reset();
      atualizarPrevia();
      boxOk.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
      mostrarErro("Erro ao cadastrar barbearia: " + traduzirErroCadastro(err?.message || String(err)));
    } finally {
      cadastrando = false;
      btn.disabled = false;
      btn.textContent = textoOriginalBtn;
    }
  }

  $("cpf-responsavel").addEventListener("input", (e) => {
    e.target.value = formatarCpfOuCnpj(e.target.value);
  });
  $("telefone-barbearia").addEventListener("input", (e) => {
    e.target.value = formatarTelefoneBr(e.target.value);
    sincronizarEstadoVerificacao();
  });
  $("email-barbearia").addEventListener("input", sincronizarEstadoVerificacao);
  $("btn-enviar-otp-telefone").addEventListener("click", enviarOtpTelefone);
  $("btn-confirmar-otp-telefone").addEventListener("click", confirmarOtpTelefone);
  $("btn-enviar-otp-email").addEventListener("click", enviarOtpEmail);
  $("btn-confirmar-otp-email").addEventListener("click", confirmarOtpEmail);
  $("nome-barbearia").addEventListener("input", atualizarPrevia);
  $("slug-barbearia").addEventListener("input", atualizarPrevia);
  $("form-filiacao").addEventListener("submit", cadastrarBarbearia);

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

  function renderizarBarbeariasCadastradas() {
    const container = $("lista-barbearias-cadastro");
    const contador = $("contador-barbearias-cadastro");
    if (!container) return;

    const termo = String($("busca-barbearias-cadastro")?.value || "").trim().toLowerCase();
    const filtradas = (barbeariasCadastradasLista || []).filter((loja) => {
      if (!termo) return true;
      const alvo = `${loja.nome || ""} ${loja.endereco || ""} ${loja.slug || ""}`.toLowerCase();
      return alvo.includes(termo);
    });

    if (contador) {
      contador.textContent = barbeariasCadastradasLista.length
        ? `${filtradas.length} de ${barbeariasCadastradasLista.length} barbearia(s) ativa(s)`
        : "0 barbearias ativas no momento";
    }

    if (!filtradas.length) {
      container.innerHTML = `<p class="muted" style="grid-column:1 / -1;">${
        barbeariasCadastradasLista.length
          ? "Nenhuma barbearia encontrada para a busca digitada."
          : "Nenhuma barbearia ativa encontrada no momento."
      }</p>`;
      return;
    }

    container.innerHTML = filtradas.map((loja) => {
      const slug = String(loja.slug || "");
      const linkAgendamentoRel = linkPagina("index.html", slug);
      const linkAgendamentoAbs = linkPagina("index.html", slug, true);
      const linkAdminRel = linkPagina("admin.html", slug);

      const logoUrl = String(loja.logo_url || "").trim();
      const logoValida =
        /^https?:\/\//i.test(logoUrl) ||
        /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(logoUrl);
      const inicial = escaparHtml((loja.nome || "B").trim().charAt(0).toUpperCase());
      const avatarHtml = logoValida
        ? `<img class="diretorio-avatar" src="${escaparAttr(logoUrl)}" alt="${escaparAttr(loja.nome)}" />`
        : `<div class="diretorio-avatar diretorio-avatar-fallback" aria-hidden="true">${inicial}</div>`;

      const enderecoHtml = loja.endereco
        ? `<div class="muted diretorio-end">${escaparHtml(loja.endereco)}</div>`
        : `<div class="muted diretorio-end">Endereço / cidade não informado</div>`;

      const badgeAtiva = loja.agendamento_ativo
        ? `<span class="pill-livre">Ativa</span>`
        : `<span class="badge-status badge-pendente">Inativa</span>`;

      return `
        <article class="diretorio-card cadastro-loja-card">
          <div class="diretorio-card-top">
            ${avatarHtml}
            <div style="min-width:0; flex:1;">
              <h3>${escaparHtml(loja.nome)}</h3>
              ${enderecoHtml}
            </div>
          </div>

          <div class="diretorio-card-meta">
            ${badgeAtiva}
            <span class="pill">?loja=${escaparHtml(slug)}</span>
          </div>

          <div class="cadastro-loja-link-box">
            <span class="muted link-label">Link de agendamento</span>
            <span class="link-url">${escaparHtml(linkAgendamentoAbs)}</span>
          </div>

          <div class="cadastro-loja-acoes">
            <button type="button" class="btn btn-sec btn-sm" data-acao="copiar-link-loja" data-url="${escaparAttr(linkAgendamentoAbs)}">Copiar Link</button>
            <a class="btn btn-sm" href="${escaparAttr(linkAgendamentoRel)}">Abrir Agendamento</a>
            <a class="btn btn-sec btn-sm" href="${escaparAttr(linkAdminRel)}">Acessar Painel</a>
          </div>
        </article>`;
    }).join("");
  }

  async function carregarBarbeariasCadastradas() {
    const container = $("lista-barbearias-cadastro");
    const btnAtualizar = $("btn-atualizar-barbearias-cadastro");
    if (!container || typeof window.listarBarbeariasPublicas !== "function") return;

    if (btnAtualizar) btnAtualizar.disabled = true;
    container.innerHTML = `<p class="muted" style="grid-column:1 / -1;">Carregando barbearias ativas...</p>`;

    try {
      const lista = await window.listarBarbeariasPublicas();
      barbeariasCadastradasLista = Array.isArray(lista)
        ? lista.filter((l) => l && l.agendamento_ativo !== false)
        : [];
      renderizarBarbeariasCadastradas();
    } catch (_) {
      container.innerHTML = `<p class="muted" style="grid-column:1 / -1;">Não foi possível carregar as barbearias agora.</p>`;
    } finally {
      if (btnAtualizar) btnAtualizar.disabled = false;
    }
  }

  $("busca-barbearias-cadastro")?.addEventListener("input", renderizarBarbeariasCadastradas);
  $("btn-atualizar-barbearias-cadastro")?.addEventListener("click", carregarBarbeariasCadastradas);
  $("btn-ir-barbearias-cadastro")?.addEventListener("click", () => {
    setTimeout(() => $("busca-barbearias-cadastro")?.focus(), 250);
  });

  $("lista-barbearias-cadastro")?.addEventListener("click", async (e) => {
    const btn = e.target.closest('button[data-acao="copiar-link-loja"]');
    if (!btn) return;
    const url = btn.getAttribute("data-url") || "";
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      const original = btn.textContent;
      btn.textContent = "Link Copiado!";
      setTimeout(() => { btn.textContent = original || "Copiar Link"; }, 2200);
    } catch (_) {
      window.prompt("Copie o link de agendamento:", url);
    }
  });

  const sbAuth = obterClienteSupabase();
  if (sbAuth?.auth?.onAuthStateChange) {
    sbAuth.auth.onAuthStateChange(() => {
      sincronizarSessaoAuthEmail();
    });
  }

  sincronizarSessaoAuthEmail();
  atualizarPrevia();
  carregarBarbeariasCadastradas();
})();
