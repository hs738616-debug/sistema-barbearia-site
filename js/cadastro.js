/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia com validação de e-mail
   e aguardando autorização do Painel Master para senha provisória
   ========================================================================== */
(function () {
  "use strict";

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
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

    if (!nome) return mostrarErro("Informe o nome da barbearia.");
    if (limparTelefone(telefone).length < 10) return mostrarErro("Informe um telefone/WhatsApp válido, com DDD.");
    if (!email || !emailValido(email)) {
      return mostrarErro("Informe um e-mail válido para validar o cadastro e receber o acesso.");
    }

    const btn = $("btn-cadastrar-barbearia");
    btn.disabled = true;

    try {
      const slugBase = gerarSlugBase(slugEntrada || nome);
      const slugFinal = await gerarSlugUnico(slugBase);

      const estadoInicial = typeof CADASTRO_ESTADO_INICIAL !== "undefined" ? CADASTRO_ESTADO_INICIAL : {};

      const payloadBarbearia = {
        nome,
        slug: slugFinal,
        telefone,
        email,
        email_responsavel: email,
        aprovado_master: false,
        precisa_trocar_senha: true,
        ...estadoInicial
      };

      const { data: criada, error } = await criarBarbearia(payloadBarbearia);
      if (error) throw new Error(error.message);

      const { error: erroServicos } = await inserirServicos(slugFinal, SERVICOS_INICIAIS);

      const linkCliente = linkPagina("index.html", slugFinal, true);
      const linkAdmin = linkPagina("admin.html", slugFinal, true);

      const nomeCriado = criada?.nome || nome;
      const slugCriado = criada?.slug || slugFinal;

      $("resumo-barbearia-criada").textContent =
        `Unidade "${nomeCriado}" registrada com slug "${slugCriado}" e e-mail "${email}" validado.`;

      const avisoMaster = $("aviso-autorizacao-master");
      if (avisoMaster) {
        avisoMaster.textContent =
          `Cadastro pendente de autorização no Painel Master. Assim que for aprovado, o acesso com e-mail (${email}) e senha provisória será liberado, com opção de alterar a senha no login.`;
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
