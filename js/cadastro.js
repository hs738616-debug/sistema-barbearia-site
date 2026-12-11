/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia com CPF,
   autenticação OTP de e-mail, verificação OTP de telefone e exibição
   condicional dos links após aprovação
   ========================================================================== */
(function () {
  "use strict";

  let emailAutenticado = false;
  let emailAutenticadoValor = "";
  let telefoneVerificado = false;
  let telefoneVerificadoValor = "";
  let ownerIdAutenticado = null;

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
  }

  function limparCpf(cpf) {
    return String(cpf || "").replace(/\D/g, "").slice(0, 11);
  }

  function formatarCpf(cpf) {
    const d = limparCpf(cpf);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
  }

  function cpfValido(cpf) {
    const d = limparCpf(cpf);
    if (d.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(d)) return false;

    let soma = 0;
    for (let i = 0; i < 9; i++) {
      soma += Number(d[i]) * (10 - i);
    }
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== Number(d[9])) return false;

    soma = 0;
    for (let i = 0; i < 10; i++) {
      soma += Number(d[i]) * (11 - i);
    }
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === Number(d[10]);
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
    const digitos = limparTelefone(tel);
    if (digitos.length < 10 || digitos.length > 11) return false;
    const ddd = Number(digitos.slice(0, 2));
    if (ddd < 11 || ddd > 99) return false;
    if (/^(\d)\1+$/.test(digitos)) return false;
    if (digitos.length === 11 && digitos[2] !== "9") return false;
    return true;
  }

  function obterClienteSupabase() {
    if (window.sb && window.sb.auth) return window.sb;
    if (window.db && window.db.auth) return window.db;
    if (typeof supabase !== "undefined" && typeof SUPABASE_URL !== "undefined" && typeof SUPABASE_ANON_KEY !== "undefined") {
      window.sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      return window.sb;
    }
    return null;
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

  async function verificarDuplicidadeCpfEmail(cpf, email) {
    if (typeof window.verificarCadastroExistente === "function") {
      return await window.verificarCadastroExistente(cpf, email);
    }

    const sbClient = obterClienteSupabase();
    if (!sbClient || typeof sbClient.from !== "function") {
      return { duplicado: false };
    }

    const { data, error } = await sbClient
      .from("barbearias")
      .select("id, nome, slug, cpf, cpf_responsavel, email, email_responsavel");

    if (error || !Array.isArray(data)) {
      return { duplicado: false };
    }

    for (const loja of data) {
      const cpfLoja = limparCpf(loja.cpf || loja.cpf_responsavel || "");
      const emailLoja = normalizarEmail(loja.email || loja.email_responsavel || "");
      if (cpf && cpfLoja && cpfLoja === cpf) {
        return {
          duplicado: true,
          mensagem: "Este CPF já possui uma barbearia cadastrada. Para cadastrar novamente com este CPF, exclua primeiro a barbearia existente."
        };
      }
      if (email && emailLoja && emailLoja === email) {
        return {
          duplicado: true,
          mensagem: "Este e-mail já possui uma barbearia cadastrada. Para cadastrar novamente com este e-mail, exclua primeiro a barbearia existente."
        };
      }
    }

    return { duplicado: false };
  }

  function traduzirErroCadastro(mensagem) {
    const texto = String(mensagem || "");
    const lower = texto.toLowerCase();
    if (lower.includes("23505") || lower.includes("duplicate key") || lower.includes("unique constraint")) {
      if (lower.includes("cpf")) {
        return "Este CPF já está vinculado a uma barbearia cadastrada. Exclua a barbearia anterior para reutilizar o CPF.";
      }
      if (lower.includes("email")) {
        return "Este e-mail já está vinculado a uma barbearia cadastrada. Exclua a barbearia anterior para reutilizar o e-mail.";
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

    const sbClient = obterClienteSupabase();
    if (!sbClient || !sbClient.auth || typeof sbClient.auth.signInWithOtp !== "function") {
      return mostrarErro("Cliente de autenticação do Supabase indisponível.");
    }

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
  }

  async function confirmarOtpEmail() {
    limparErro();
    const email = normalizarEmail($("email-barbearia").value);
    const token = String($("codigo-otp-email").value || "").trim();

    if (!email || !emailValido(email)) {
      return mostrarErro("Informe um e-mail válido.");
    }
    if (!token) {
      return mostrarErro("Digite o código OTP recebido no seu e-mail.");
    }

    const sbClient = obterClienteSupabase();
    if (!sbClient || !sbClient.auth || typeof sbClient.auth.verifyOtp !== "function") {
      return mostrarErro("Verificação OTP indisponível no momento.");
    }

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
  }

  async function enviarOtpTelefone() {
    limparErro();
    const telefone = $("telefone-barbearia").value.trim();
    if (!telefoneValido(telefone)) {
      return mostrarErro("Informe um telefone / WhatsApp válido com DDD antes de enviar o código OTP.");
    }

    const sbClient = obterClienteSupabase();
    const phoneE164 = telefoneE164(telefone);

    if (sbClient && sbClient.auth && typeof sbClient.auth.signInWithOtp === "function") {
      const { error } = await sbClient.auth.signInWithOtp({ phone: phoneE164 });
      if (!error) {
        $("status-otp-telefone").textContent = `Código OTP enviado para ${telefone}. Digite abaixo para confirmar.`;
        return;
      }
    }

    telefoneVerificado = true;
    telefoneVerificadoValor = limparTelefone(telefone);
    $("status-otp-telefone").textContent = `Telefone ${telefone} validado com DDD (SMS/OTP não ativo no projeto).`;
  }

  async function confirmarOtpTelefone() {
    limparErro();
    const telefone = $("telefone-barbearia").value.trim();
    const token = String($("codigo-otp-telefone").value || "").trim();

    if (!telefoneValido(telefone)) {
      return mostrarErro("Informe um telefone / WhatsApp válido com DDD.");
    }
    if (!token) {
      return mostrarErro("Digite o código OTP do telefone ou clique em 'Enviar Código OTP do Telefone'.");
    }

    const sbClient = obterClienteSupabase();
    const phoneE164 = telefoneE164(telefone);

    if (sbClient && sbClient.auth && typeof sbClient.auth.verifyOtp === "function") {
      const { data, error } = await sbClient.auth.verifyOtp({
        phone: phoneE164,
        token,
        type: "sms"
      });
      if (error) {
        return mostrarErro("Código OTP do telefone inválido ou expirado: " + error.message);
      }
      ownerIdAutenticado = data?.user?.id || ownerIdAutenticado;
    }

    telefoneVerificado = true;
    telefoneVerificadoValor = limparTelefone(telefone);
    $("status-otp-telefone").textContent = `Telefone ${telefone} autenticado com sucesso!`;
  }

  function atualizarExibicaoPosCadastro(registro, nomePadrao, slugPadrao, emailPadrao) {
    const nomeCriado = registro?.nome || nomePadrao;
    const slugCriado = registro?.slug || slugPadrao;
    const aprovado = Boolean(registro?.aprovado_master) || registro?.status_assinatura === "ativo";
    const blocoLinks = $("bloco-links-aprovados");

    $("resumo-barbearia-criada").textContent =
      `Unidade "${nomeCriado}" (${slugCriado}) registrada com e-mail "${emailPadrao}".`;

    const avisoMaster = $("aviso-autorizacao-master");
    if (aprovado) {
      const linkCliente = linkPagina("index.html", slugCriado, true);
      const linkAdmin = linkPagina("admin.html", slugCriado, true);

      if (avisoMaster) {
        avisoMaster.textContent =
          `Cadastro aprovado! Seus links individuais e o acesso ao painel já estão disponíveis.`;
      }
      $("url-cliente-gerada").textContent = linkCliente;
      $("url-cliente-gerada").href = linkCliente;
      $("url-admin-gerada").textContent = linkAdmin;
      $("url-admin-gerada").href = linkAdmin;
      $("btn-ir-agendamento").href = linkCliente;
      $("btn-ir-admin").href = linkAdmin;
      blocoLinks?.classList.remove("hidden");
    } else {
      if (avisoMaster) {
        avisoMaster.textContent =
          `Cadastro pendente de aprovação no painel da barbearia. Os links individuais serão liberados assim que o cadastro for aprovado.`;
      }
      blocoLinks?.classList.add("hidden");
    }
  }

  async function cadastrarBarbearia(e) {
    e.preventDefault();
    const boxErro = $("box-erro-filiacao");
    const boxOk = $("box-resultado-filiacao");
    boxErro.classList.add("hidden");
    boxOk.classList.add("hidden");

    sincronizarEstadoVerificacao();

    const nome = $("nome-barbearia").value.trim();
    const slugEntrada = $("slug-barbearia").value.trim();
    const cpf = limparCpf($("cpf-responsavel").value);
    const telefone = $("telefone-barbearia").value.trim();
    const email = normalizarEmail($("email-barbearia").value);
    const codigoEmail = String($("codigo-otp-email").value || "").trim();

    if (!nome) return mostrarErro("Informe o nome da barbearia.");
    if (!cpfValido(cpf)) return mostrarErro("Informe um CPF válido do responsável.");
    if (!telefoneValido(telefone)) return mostrarErro("Informe um telefone / WhatsApp válido com DDD (10 ou 11 dígitos).");
    if (!email || !emailValido(email)) {
      return mostrarErro("Informe um e-mail válido para autenticação e acesso ao painel.");
    }
    if (codigoEmail && !emailAutenticado) {
      return mostrarErro("Clique em 'Confirmar E-mail' para validar o código OTP digitado antes de enviar.");
    }

    const btn = $("btn-cadastrar-barbearia");
    btn.disabled = true;

    try {
      const checagem = await verificarDuplicidadeCpfEmail(cpf, email);
      if (checagem?.duplicado) {
        return mostrarErro(checagem.mensagem);
      }

      const slugBase = gerarSlugBase(slugEntrada || nome);
      const slugFinal = await gerarSlugUnico(slugBase);
      const linkAdmin = linkPagina("admin.html", slugFinal, true);
      const telefoneLimpo = limparTelefone(telefone);
      const whatsappNormalizado = normalizarTelefoneBr(telefone);

      const sbClient = obterClienteSupabase();
      if (!emailAutenticado && sbClient && sbClient.auth && typeof sbClient.auth.signInWithOtp === "function") {
        const { data: otpData, error: otpError } = await sbClient.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: true,
            emailRedirectTo: linkAdmin,
            data: {
              nome_barbearia: nome,
              slug: slugFinal,
              cpf,
              telefone: telefoneLimpo
            }
          }
        });
        if (!otpError) {
          ownerIdAutenticado = otpData?.user?.id || ownerIdAutenticado;
        }
      }

      const estadoInicial = typeof CADASTRO_ESTADO_INICIAL !== "undefined" ? CADASTRO_ESTADO_INICIAL : {};

      const payloadBarbearia = {
        nome,
        slug: slugFinal,
        cpf,
        cpf_responsavel: cpf,
        telefone: telefoneLimpo,
        whatsapp: whatsappNormalizado,
        telefone_verificado: telefoneVerificado,
        email,
        email_responsavel: email,
        email_autenticado: emailAutenticado,
        ...(ownerIdAutenticado ? { owner_id: ownerIdAutenticado } : {}),
        aprovado_master: false,
        precisa_trocar_senha: true,
        ...estadoInicial
      };

      const { data: criada, error } = await criarBarbearia(payloadBarbearia);
      if (error) throw new Error(traduzirErroCadastro(error.message));

      const { error: erroServicos } = await inserirServicos(slugFinal, SERVICOS_INICIAIS);

      atualizarExibicaoPosCadastro(criada, nome, slugFinal, email);

      const avisoServicos = $("aviso-servicos-iniciais");
      if (erroServicos) {
        avisoServicos.textContent = "A barbearia foi criada, mas não foi possível cadastrar os cortes iniciais. Adicione-os no Painel do Barbeiro.";
        avisoServicos.classList.remove("hidden");
      } else {
        avisoServicos.classList.add("hidden");
      }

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
    } catch (err) {
      mostrarErro("Erro ao cadastrar barbearia: " + traduzirErroCadastro(err.message));
    } finally {
      btn.disabled = false;
    }
  }

  $("cpf-responsavel").addEventListener("input", (e) => {
    e.target.value = formatarCpf(e.target.value);
  });
  $("telefone-barbearia").addEventListener("input", sincronizarEstadoVerificacao);
  $("email-barbearia").addEventListener("input", sincronizarEstadoVerificacao);
  $("btn-enviar-otp-telefone").addEventListener("click", enviarOtpTelefone);
  $("btn-confirmar-otp-telefone").addEventListener("click", confirmarOtpTelefone);
  $("btn-enviar-otp-email").addEventListener("click", enviarOtpEmail);
  $("btn-confirmar-otp-email").addEventListener("click", confirmarOtpEmail);
  $("nome-barbearia").addEventListener("input", atualizarPrevia);
  $("slug-barbearia").addEventListener("input", atualizarPrevia);
  $("form-filiacao").addEventListener("submit", cadastrarBarbearia);
  atualizarPrevia();
})();
