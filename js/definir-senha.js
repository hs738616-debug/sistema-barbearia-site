(function () {
  "use strict";

  const sb = window.db || window.sb;
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get("b") || "").trim();
  const chavePendente = "cadastro_pendente_v1";
  const form = document.getElementById("form-definir-senha");
  const status = document.getElementById("definir-senha-status");
  const erro = document.getElementById("definir-senha-erro");
  const botao = document.getElementById("btn-definir-senha");
  const novaSenha = document.getElementById("nova-senha");
  const confirmarSenha = document.getElementById("confirmar-nova-senha");

  function mostrarErro(mensagem) {
    erro.textContent = mensagem;
    erro.classList.remove("hidden");
  }

  function atualizarBotao() {
    botao.disabled = !(novaSenha.value.length >= 6 && novaSenha.value === confirmarSenha.value);
  }

  novaSenha.addEventListener("input", atualizarBotao);
  confirmarSenha.addEventListener("input", atualizarBotao);

  function lerDadosPendentes() {
    try {
      const dados = JSON.parse(localStorage.getItem(chavePendente) || "null");
      if (!dados || typeof dados !== "object") return null;
      return dados;
    } catch (_) {
      return null;
    }
  }

  async function barbeariaExiste(slugConsulta) {
    if (typeof window.consultarBarbeariaPorSlugDefinirSenha !== "function") {
      return { consultada: false, existe: false };
    }
    return await window.consultarBarbeariaPorSlugDefinirSenha(slugConsulta);
  }

  async function concluirCadastro(secao) {
    if (!secao) return;

    const existente = await barbeariaExiste(slug);
    if (existente.existe) {
      localStorage.removeItem(chavePendente);
      status.textContent = "Cadastro confirmado. Defina sua senha.";
      novaSenha.disabled = false;
      confirmarSenha.disabled = false;
      return;
    }

    if (typeof window.cadastrarBarbeariaPublica !== "function") {
      throw new Error("Serviço de cadastro indisponível.");
    }

    const payload = {
      nome: secao.nomeBarbearia,
      nome_responsavel: secao.nomeResponsavel,
      responsavel_nome: secao.nomeResponsavel,
      slug,
      cpf: secao.cpf || "",
      cpf_responsavel: secao.cpf || "",
      telefone: secao.telefone || "",
      whatsapp: secao.whatsapp || secao.telefone || "",
      telefone_verificado: false,
      email: secao.email,
      email_responsavel: secao.email,
      dono_email: secao.email,
      email_autenticado: true,
      owner_id: secao.ownerId || null,
      plano: secao.plano === "basico" ? "basico" : "premium",
      aprovado_master: true,
      precisa_trocar_senha: true,
      lgpd_aceite: Boolean(secao.lgpdAceite),
      lgpd_aceite_em: secao.lgpdAceiteEm || null,
      lgpd_versao: secao.lgpdVersao || null,
      servicos: Array.isArray(window.SERVICOS_INICIAIS) ? window.SERVICOS_INICIAIS : [],
      status: "trial",
      status_assinatura: "trial",
      status_mensalidade: "trial",
      agendamento_ativo: true
    };

    const resultado = await window.cadastrarBarbeariaPublica(payload);
    if (!resultado?.ok) {
      throw new Error(resultado?.erro || "Não foi possível concluir o cadastro da barbearia.");
    }

    localStorage.removeItem(chavePendente);
    status.textContent = "Cadastro confirmado. Defina sua senha.";
    novaSenha.disabled = false;
    confirmarSenha.disabled = false;
  }

  async function iniciar() {
    if (!slug) {
      status.textContent = "Identificador da barbearia não informado.";
      return;
    }
    if (!sb?.auth?.getSession) {
      status.textContent = "Cliente de autenticação indisponível.";
      return;
    }

    let finalizando = false;
    const finalizarSessao = async (session) => {
      if (!session?.user) {
        status.textContent = "Sessão ativa não encontrada. Abra novamente o link enviado ao seu e-mail.";
        return;
      }
      if (finalizando) return;
      finalizando = true;
      const dadosPendentes = lerDadosPendentes();
      if (!dadosPendentes) {
        const existente = await barbeariaExiste(slug);
        if (existente.existe) {
          status.textContent = "Cadastro confirmado. Defina sua senha.";
          novaSenha.disabled = false;
          confirmarSenha.disabled = false;
          finalizando = false;
          return;
        }
        status.textContent = "Dados pendentes do cadastro não encontrados neste dispositivo.";
        finalizando = false;
        return;
      }
      dadosPendentes.ownerId = session.user.id;
      try {
        await concluirCadastro(dadosPendentes);
      } catch (err) {
        mostrarErro(err?.message || "Não foi possível concluir o cadastro.");
        status.textContent = "Falha ao concluir o cadastro.";
      } finally {
        finalizando = false;
      }
    };

    sb.auth.onAuthStateChange((_event, session) => {
      if (session?.user) finalizarSessao(session);
    });

    const { data, error } = await sb.auth.getSession();
    if (error || !data?.session) {
      status.textContent = "Aguardando a validação da sessão pelo link enviado ao seu e-mail...";
      return;
    }
    await finalizarSessao(data.session);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    erro.classList.add("hidden");

    if (novaSenha.value.length < 6) return mostrarErro("A senha deve ter pelo menos 6 caracteres.");
    if (novaSenha.value !== confirmarSenha.value) return mostrarErro("As senhas não conferem.");

    botao.disabled = true;
    botao.textContent = "Salvando...";
    const { error } = await sb.auth.updateUser({ password: novaSenha.value });
    if (error) {
      botao.disabled = false;
      botao.textContent = "Salvar senha e abrir painel";
      return mostrarErro("Não foi possível salvar a senha: " + error.message);
    }

    localStorage.removeItem(chavePendente);
    window.location.href = `./admin.html?b=${encodeURIComponent(slug)}`;
  });

  novaSenha.disabled = true;
  confirmarSenha.disabled = true;
  iniciar();
})();
