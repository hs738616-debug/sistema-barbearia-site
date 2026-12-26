(function () {
  "use strict";

  const sb = window.db || window.sb;
  const params = new URLSearchParams(window.location.search);
  const slug = (params.get("b") || "").trim();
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

  async function iniciar() {
    if (!slug) {
      status.textContent = "Identificador da barbearia não informado.";
      return;
    }
    if (!sb?.auth?.getSession) {
      status.textContent = "Cliente de autenticação indisponível.";
      return;
    }

    const { data, error } = await sb.auth.getSession();
    if (error || !data?.session) {
      status.textContent = "Sessão ativa não encontrada. Confirme o código de e-mail novamente.";
      return;
    }

    status.textContent = "Sessão ativa confirmada.";
    novaSenha.disabled = false;
    confirmarSenha.disabled = false;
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

    window.location.href = `./admin.html?b=${encodeURIComponent(slug)}`;
  });

  novaSenha.disabled = true;
  confirmarSenha.disabled = true;
  iniciar();
})();
