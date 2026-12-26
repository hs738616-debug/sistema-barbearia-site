(function () {
  "use strict";

  const sb = window.db || window.sb;
  const params = new URLSearchParams(window.location.search);
  const chavePendente = "cadastro_pendente_v1";
  const form = document.getElementById("form-definir-senha");
  const status = document.getElementById("definir-senha-status");
  const erro = document.getElementById("definir-senha-erro");
  const botao = document.getElementById("btn-definir-senha");
  const novaSenha = document.getElementById("nova-senha");
  const confirmarSenha = document.getElementById("confirmar-nova-senha");
  let sessaoAtual = null;

  function mostrarErro(mensagem) {
    erro.textContent = mensagem;
    erro.classList.remove("hidden");
  }

  function atualizarBotao() {
    botao.disabled = !(novaSenha.value.length >= 6 && novaSenha.value === confirmarSenha.value && sessaoAtual);
  }

  novaSenha.addEventListener("input", atualizarBotao);
  confirmarSenha.addEventListener("input", atualizarBotao);

  function lerLocalStorage() {
    try {
      const dados = JSON.parse(localStorage.getItem(chavePendente) || "null");
      return dados && typeof dados === "object" ? dados : null;
    } catch (_) {
      return null;
    }
  }

  function resolverDados(session) {
    const local = lerLocalStorage();
    const metadata = session?.user?.user_metadata || {};
    const urlSlug = (params.get("b") || "").trim();

    const dados = {
      slug: local?.slug || urlSlug || metadata.slug || "",
      nome: local?.nomeBarbearia || params.get("nome") || metadata.barbearia_nome || "",
      responsavel: local?.nomeResponsavel || params.get("resp") || metadata.responsavel || "",
      whatsapp: local?.whatsapp || params.get("tel") || metadata.whatsapp || "",
      telefone: local?.telefone || "",
      plano: local?.plano || params.get("plano") || metadata.plano || "premium",
      email: local?.email || session?.user?.email || "",
      cpf: local?.cpf || "",
      lgpdAceito: local?.lgpdAceite !== false && metadata.lgpd_aceito !== false,
      lgpdAceiteEm: local?.lgpdAceiteEm || null,
      lgpdVersao: local?.lgpdVersao || null
    };

    if (dados.slug) dados.slug = dados.slug.trim();
    return dados;
  }

  async function iniciar() {
    if (!sb?.auth?.getSession) {
      status.textContent = "Cliente de autenticação indisponível.";
      return;
    }

    sb.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        sessaoAtual = session;
        status.textContent = "Sessão ativa confirmada.";
        novaSenha.disabled = false;
        confirmarSenha.disabled = false;
        atualizarBotao();
      }
    });

    const { data, error } = await sb.auth.getSession();
    if (error || !data?.session?.user) {
      status.textContent = "Aguardando a validação da sessão pelo link enviado ao seu e-mail...";
      return;
    }

    sessaoAtual = data.session;
    status.textContent = "Sessão ativa confirmada.";
    novaSenha.disabled = false;
    confirmarSenha.disabled = false;
    atualizarBotao();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    erro.classList.add("hidden");

    if (!sessaoAtual?.user) return mostrarErro("Sessão ativa não encontrada. Abra novamente o link enviado ao seu e-mail.");
    if (novaSenha.value.length < 6) return mostrarErro("A senha deve ter pelo menos 6 caracteres.");
    if (novaSenha.value !== confirmarSenha.value) return mostrarErro("As senhas não conferem.");

    const dados = resolverDados(sessaoAtual);
    if (!dados.slug) return mostrarErro("Identificador da barbearia não foi encontrado no cadastro.");
    if (!dados.nome) return mostrarErro("Dados da barbearia não foram encontrados. Solicite um novo link de cadastro.");

    botao.disabled = true;
    botao.textContent = "Salvando...";
    try {
      const { error: erroSenha } = await sb.auth.updateUser({ password: novaSenha.value });
      if (erroSenha) throw new Error("Não foi possível salvar a senha: " + erroSenha.message);

      if (typeof window.garantirBarbeariaCadastroDefinirSenha !== "function") {
        throw new Error("Serviço de cadastro indisponível.");
      }
      const resultado = await window.garantirBarbeariaCadastroDefinirSenha(dados, sessaoAtual.user.id);
      if (!resultado?.ok) throw new Error(resultado?.erro || "Não foi possível concluir o cadastro da barbearia.");

      localStorage.removeItem(chavePendente);
      window.location.href = `./admin.html?b=${encodeURIComponent(dados.slug)}`;
    } catch (err) {
      mostrarErro(err?.message || "Não foi possível concluir o cadastro.");
      botao.disabled = false;
      botao.textContent = "Salvar senha e abrir painel";
    }
  });

  novaSenha.disabled = true;
  confirmarSenha.disabled = true;
  iniciar();
})();
