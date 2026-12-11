/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia
   ========================================================================== */
(function () /* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia com validação de e-mail
   ========================================================================== */
(function () {
  "use strict";

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
  }

  function obterClienteSupabase() {
    if (window.sb && window.sb.auth) return window.sb;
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

  async function cadastrarBarbearia(e) {
    e.preventDefault();
    const boxErro = $("box-erro-filiacao");
    const boxOk = $("box-resultado-filiacao");
    boxErro.classList.add("hidden");
    boxOk.classList.add("hidden");

    const nome = $("nome-barbearia").value.trim();
    const slugEntrada = $("slug-barbearia").value.trim();
    const telefone = $("telefone-barbearia").value.trim();
    const email = normalizarEmail($("email-barbearia").value);
    const senha = $("senha-barbearia").value;
    const confirmarSenha = $("confirmar-senha-barbearia").value;

    if (!nome) return mostrarErro("Informe o nome da barbearia.");
    if (limparTelefone(telefone).length < 10) return mostrarErro("Informe um telefone/WhatsApp válido, com DDD.");
    if (!email || !emailValido(email)) {
      return mostrarErro("Informe um e-mail válido para receber o link individual e acessar o painel.");
    }
    if (!senha || senha.length < 6) {
      return mostrarErro("Crie uma senha com pelo menos 6 caracteres.");
    }
    if (senha !== confirmarSenha) {
      return mostrarErro("A confirmação de senha não confere.");
    }

    const btn = $("btn-cadastrar-barbearia");
    btn.disabled = true;

    try {
      const slugBase = gerarSlugBase(slugEntrada || nome);
      const slugFinal = await gerarSlugUnico(slugBase);
      const linkCliente = linkPagina("index.html", slugFinal, true);
      const linkAdmin = linkPagina("admin.html", slugFinal, true);

      let ownerId = null;
      let precisaConfirmarEmail = false;

      const sbClient = obterClienteSupabase();
      if (sbClient) {
        const { data: authData, error: authError } = await sbClient.auth.signUp({
          email,
          password: senha,
          options: {
            emailRedirectTo: linkAdmin,
            data: {
              nome_barbearia: nome,
              slug: slugFinal,
              telefone
            }
          }
        });

        if (authError) {
          throw new Error(authError.message);
        }

        ownerId = authData?.user?.id || null;
        precisaConfirmarEmail = !authData?.session;
      }

      const payloadBarbearia = {
        nome,
        slug: slugFinal,
        telefone,
        email,
        email_responsavel: email,
        ...(ownerId ? { owner_id: ownerId } : {}),
        ...CADASTRO_ESTADO_INICIAL
      };

      const { data: criada, error } = await criarBarbearia(payloadBarbearia);
      if (error) throw new Error(error.message);

      const { error: erroServicos } = await inserirServicos(slugFinal, SERVICOS_INICIAIS);

      const nomeCriado = criada?.nome || nome;
      const slugCriado = criada?.slug || slugFinal;

      $("resumo-barbearia-criada").textContent =
        `Unidade "${nomeCriado}" criada com slug "${slugCriado}" vinculada ao e-mail ${email}.`;

      const avisoEmail = $("aviso-confirmacao-email");
      if (avisoEmail) {
        avisoEmail.textContent = precisaConfirmarEmail
          ? `Enviamos uma mensagem de confirmação para ${email}. Confirme o e-mail (verifique também a caixa de spam) para ativar o login com sua senha.`
          : `E-mail ${email} validado e vinculado ao seu acesso com senha.`;
      }

      $("url-cliente-gerada").textContent = linkCliente;
      $("url-cliente-gerada").href = linkCliente;
      $("url-admin-gerada").textContent = linkAdmin;
      $("url-admin-gerada").href = linkAdmin;
      $("btn-ir-agendamento").href = linkCliente;
      $("btn-ir-admin").href = linkAdmin;

      const avisoServicos = $("aviso-servicos-iniciais");
      if (erroServicos) {
        avisoServicos.textContent = "A barbearia foi criada, mas não foi possível cadastrar os cortes iniciais. Adicione-os no Painel do Barbeiro.";
        avisoServicos.classList.remove("hidden");
      } else {
        avisoServicos.classList.add("hidden");
      }

      boxOk.classList.remove("hidden");
      e.target.reset();
      atualizarPrevia();
    } catch (err) {
      mostrarErro("Erro ao cadastrar barbearia: " + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  $("nome-barbearia").addEventListener("input", atualizarPrevia);
  $("slug-barbearia").addEventListener("input", atualizarPrevia);
  $("form-filiacao").addEventListener("submit", cadastrarBarbearia);
  atualizarPrevia();
})();
  "use strict";

  function atualizarPrevia() {
    const base = gerarSlugBase($("slug-barbearia").value || $("nome-barbearia").value);
    $("previa-slug").textContent = linkPagina("index.html", base, true);
  }

  function mostrarErro(msg) {
    const box = $("box-erro-filiacao");
    box.textContent = msg;
    box.classList.remove("hidden");
  }

  async function cadastrarBarbearia(e) {
    e.preventDefault();
    const boxErro = $("box-erro-filiacao");
    const boxOk = $("box-resultado-filiacao");
    boxErro.classList.add("hidden");
    boxOk.classList.add("hidden");

    const nome = $("nome-barbearia").value.trim();
    const slugEntrada = $("slug-barbearia").value.trim();
    const telefone = $("telefone-barbearia").value.trim();

    if (!nome) return mostrarErro("Informe o nome da barbearia.");
    if (limparTelefone(telefone).length < 10) return mostrarErro("Informe um telefone/WhatsApp válido, com DDD.");

    const btn = $("btn-cadastrar-barbearia");
    btn.disabled = true;

    try {
      const slugFinal = await gerarSlugUnico(gerarSlugBase(slugEntrada || nome));
      const { data: criada, error } = await criarBarbearia({
        nome, slug: slugFinal, telefone, ...CADASTRO_ESTADO_INICIAL
      });
      if (error) throw new Error(error.message);

      const { error: erroServicos } = await inserirServicos(slugFinal, SERVICOS_INICIAIS);

      const linkCliente = linkPagina("index.html", slugFinal, true);
      const linkAdmin = linkPagina("admin.html", slugFinal, true);

      $("resumo-barbearia-criada").textContent = `Unidade "${criada.nome}" criada com slug "${criada.slug}".`;
      $("url-cliente-gerada").textContent = linkCliente;
      $("url-cliente-gerada").href = linkCliente;
      $("url-admin-gerada").textContent = linkAdmin;
      $("url-admin-gerada").href = linkAdmin;
      $("btn-ir-agendamento").href = linkCliente;
      $("btn-ir-admin").href = linkAdmin;

      const aviso = $("aviso-servicos-iniciais");
      if (erroServicos) {
        aviso.textContent = "A barbearia foi criada, mas não foi possível cadastrar os cortes iniciais. Adicione-os no Painel do Barbeiro.";
        aviso.classList.remove("hidden");
      } else {
        aviso.classList.add("hidden");
      }

      boxOk.classList.remove("hidden");
      e.target.reset();
      atualizarPrevia();
    } catch (err) {
      mostrarErro("Erro ao cadastrar barbearia: " + err.message);
    } finally {
      btn.disabled = false;
    }
  }

  $("nome-barbearia").addEventListener("input", atualizarPrevia);
  $("slug-barbearia").addEventListener("input", atualizarPrevia);
  $("form-filiacao").addEventListener("submit", cadastrarBarbearia);
  atualizarPrevia();
})();
