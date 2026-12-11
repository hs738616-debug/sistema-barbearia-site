/* ==========================================================================
   cadastro.js — filiação / cadastro de nova barbearia
   ========================================================================== */
(function () {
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
