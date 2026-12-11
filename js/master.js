/* ==========================================================================
   master.js — Painel Master (assinaturas, autorização e senha provisória)
   ========================================================================== */
(function () {
  "use strict";

  let barbeariasCache = [];
  const aviso = criarFeedback("feedback-master", "erro-master");

  /* ---------- Helpers ---------- */
  function normalizarTelefone(tel) {
    const digitos = limparTelefone(tel);
    if (!digitos) return "";
    return (digitos.startsWith("55") && digitos.length >= 12) ? digitos : "55" + digitos;
  }

  function emailDaLoja(loja) {
    return (loja.dono_email || loja.email_responsavel || loja.email || "").trim();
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

    return `Olá ${nomeResp}, o cadastro da barbearia *${loja.nome}* foi autorizado!\n\n` +
      `• E-mail de acesso: *${emailResp}*\n` +
      `• Senha provisória: *${senhaProvisoria}*\n` +
      `• Link do Painel do Barbeiro: ${linkAdmin}\n` +
      `• Link de Agendamento dos Clientes: ${linkCliente}\n\n` +
      `Ao fazer login, você poderá alterar essa senha provisória para a senha definitiva da sua escolha.`;
  }

  /** Dias até o vencimento (negativo = atrasado), usando a data de Brasília. */
  function diasAteVencimento(dataStr) {
    if (!dataStr) return null;
    const dias = diasEntre(obterTempoBrasilia().isoDate, dataStr);
    return Number.isNaN(dias) ? null : dias;
  }

  function montarMensagemCobranca(loja, tipo) {
    const valorFmt = formatarMoeda(loja.valor_mensalidade || PLANO.valor);
    const vencFmt = formatarDataBr(loja.vencimento_mensalidade);
    const nomeResp = loja.responsavel_nome || loja.nome;
    const pix = `Pagamento via PIX:\n• Chave (Telefone): *${PLANO.pixChave}*\n• Recebedor: *${PLANO.pixRecebedor}*`;

    if (tipo === "5_dias") {
      return {
        assunto: `Lembrete de mensalidade (5 dias) — ${loja.nome}`,
        texto: `Olá ${nomeResp}, tudo bem? Passando para lembrar que a mensalidade da barbearia *${loja.nome}* no valor de *R$ ${valorFmt}* vence em *${vencFmt}* (em até 5 dias).\n\n${pix}\n\nApós o pagamento, envie o comprovante por aqui para mantermos o sistema sem interrupções.`
      };
    }

    return {
      assunto: `Aviso de mensalidade em atraso — ${loja.nome}`,
      texto: `Olá ${nomeResp}, identificamos que a mensalidade da barbearia *${loja.nome}* no valor de *R$ ${valorFmt}* (vencimento em *${vencFmt}*) encontra-se em atraso.\n\nPara regularizar e manter ou reativar o acesso ao painel e agendamentos:\n${pix.replace("Pagamento via PIX:\n", "")}\n\nEnvie o comprovante assim que realizar o PIX. A conferência e liberação levam em média de 10 a 15 minutos.`
    };
  }

  function lojaPorId(id) {
    return barbeariasCache.find((item) => String(item.id) === String(id));
  }

  /* ---------- Ações ---------- */
  function enviarWhatsAppCobranca(id, tipo) {
    const loja = lojaPorId(id);
    if (!loja) return;
    const fone = normalizarTelefone(loja.whatsapp || loja.telefone);
    if (!fone) return aviso.erro(`A barbearia "${loja.nome}" não possui WhatsApp válido cadastrado.`);
    window.open(`https://wa.me/${fone}?text=${encodeURIComponent(montarMensagemCobranca(loja, tipo).texto)}`, "_blank", "noopener,noreferrer");
  }

  function enviarEmailCobranca(id, tipo) {
    const loja = lojaPorId(id);
    if (!loja) return;
    const email = emailDaLoja(loja);
    if (!email) return aviso.erro(`A barbearia "${loja.nome}" não possui e-mail cadastrado.`);
    const { assunto, texto } = montarMensagemCobranca(loja, tipo);
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto.replace(/\*/g, ""))}`;
  }

  function enviarWhatsAppAcesso(id, senhaProvisoria) {
    const loja = lojaPorId(id);
    if (!loja) return;
    const fone = normalizarTelefone(loja.whatsapp || loja.telefone);
    if (!fone) return;
    window.open(`https://wa.me/${fone}?text=${encodeURIComponent(montarMensagemAcesso(loja, senhaProvisoria))}`, "_blank", "noopener,noreferrer");
  }

  async function alterarStatusAssinatura(id, novoStatusAssinatura, statusLoja) {
    aviso.limpar();
    const lojaAtual = lojaPorId(id);

    // agendamento_ativo acompanha a assinatura: assim a página pública bloqueia/libera de verdade.
    const payload = {
      status_assinatura: novoStatusAssinatura,
      status: statusLoja,
      agendamento_ativo: novoStatusAssinatura === "ativo"
    };

    let senhaProvisoriaGerada = "";

    if (novoStatusAssinatura === "ativo") {
      senhaProvisoriaGerada = gerarSenhaProvisoria(10);
      payload.status_mensalidade = "em_dia";
      payload.ativado_em = new Date().toISOString();
      payload.vencimento_mensalidade = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      payload.aprovado_master = true;
      payload.precisa_trocar_senha = true;
      payload.senha_provisoria = senhaProvisoriaGerada;
    } else if (novoStatusAssinatura === "suspenso") {
      payload.status_mensalidade = "atrasado";
      payload.aprovado_master = false;
    }

    const { error } = await atualizarBarbearia(id, payload);
    if (error) return aviso.erro("Erro ao atualizar assinatura: " + error.message);

    await carregarBarbearias();

    if (novoStatusAssinatura === "ativo" && senhaProvisoriaGerada) {
      const alvo = lojaAtual || lojaPorId(id);
      const emailResp = alvo ? emailDaLoja(alvo) : "";
      aviso.ok(
        `Barbearia autorizada e ativada! E-mail: ${emailResp || "-"} • Senha provisória: ${senhaProvisoriaGerada} (disponível para alteração no login).`
      );
      if (alvo && normalizarTelefone(alvo.whatsapp || alvo.telefone)) {
        enviarWhatsAppAcesso(id, senhaProvisoriaGerada);
      }
    } else {
      aviso.ok("Status da barbearia atualizado com sucesso.");
    }
  }

  /* ---------- Tabela ---------- */
  function badgeAssinatura(loja, dias) {
    const ativa = loja.status_assinatura === "ativo";
    if (ativa && dias !== null && dias < 0) return `<span class="badge badge-err">Atrasada</span>`;
    if (ativa) return `<span class="badge badge-ok">Ativa</span>`;
    if (loja.status_assinatura === "suspenso") return `<span class="badge badge-err">Suspensa</span>`;
    return `<span class="badge badge-warn">Pendente</span>`;
  }

  function filtrarLojas() {
    const busca = $("filtro-busca").value.trim().toLowerCase();
    const filtroVenc = $("filtro-vencimento").value;

    return barbeariasCache.filter((loja) => {
      const email = emailDaLoja(loja);
      const textoAlvo = `${loja.nome || ""} ${loja.slug || ""} ${loja.responsavel_nome || ""} ${email}`.toLowerCase();
      if (busca && !textoAlvo.includes(busca)) return false;

      const dias = diasAteVencimento(loja.vencimento_mensalidade);
      const ativa = loja.status_assinatura === "ativo";
      if (filtroVenc === "em_5_dias") return dias !== null && dias >= 0 && dias <= 5;
      if (filtroVenc === "vencidos") return (dias !== null && dias < 0) || loja.status_mensalidade === "atrasado";
      if (filtroVenc === "pendentes") return !ativa && loja.status_assinatura !== "suspenso";
      if (filtroVenc === "ativos") return ativa && loja.status_mensalidade !== "atrasado";
      return true;
    });
  }

  function renderizarTabela() {
    const tbody = $("corpo-tabela-lojas");
    const filtradas = filtrarLojas();
    $("contador-lojas").textContent = String(filtradas.length);

    if (!filtradas.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Nenhuma barbearia encontrada para o filtro selecionado.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtradas.map((loja) => {
      const dias = diasAteVencimento(loja.vencimento_mensalidade);
      const id = escaparAttr(loja.id);
      const email = emailDaLoja(loja);

      const infoDias = dias === null
        ? ""
        : dias < 0
          ? `<div class="muted" style="color:var(--err); font-weight:600;">${Math.abs(dias)} dia(s) em atraso</div>`
          : `<div class="muted">${dias} dia(s) restante(s)</div>`;

      const infoSenha = loja.precisa_trocar_senha && loja.senha_provisoria
        ? `<div class="muted">Senha prov.: <strong>${escaparHtml(loja.senha_provisoria)}</strong> (troca pendente)</div>`
        : "";

      return `
        <tr>
          <td>
            <strong>${escaparHtml(loja.nome || "-")}</strong>
            <div class="muted">Slug: ${escaparHtml(loja.slug || "-")}</div>
            <div class="muted">Valor: R$ ${formatarMoeda(loja.valor_mensalidade || PLANO.valor)}</div>
            ${infoSenha}
          </td>
          <td>
            <div>${escaparHtml(loja.responsavel_nome || "-")}</div>
            <div class="muted">${escaparHtml(loja.whatsapp || loja.telefone || "-")}</div>
            <div class="muted">${escaparHtml(email || "-")}</div>
          </td>
          <td>${badgeAssinatura(loja, dias)}</td>
          <td><div>${escaparHtml(formatarDataBr(loja.vencimento_mensalidade))}</div>${infoDias}</td>
          <td>
            <div class="actions">
              <button class="btn btn-sm btn-ok" type="button" data-acao="ativar" data-id="${id}">Autorizar / Ativar</button>
              <button class="btn btn-sm btn-err" type="button" data-acao="suspender" data-id="${id}">Suspender</button>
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

  async function carregarBarbearias() {
    $("erro-master").textContent = "";
    const { data, error } = await listarBarbearias("criado_em", false);
    if (error) return aviso.erro("Erro ao carregar barbearias: " + error.message);
    barbeariasCache = data || [];
    renderizarTabela();
  }

  /* ---------- Eventos ---------- */
  $("corpo-tabela-lojas").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    const { acao, id, tipo } = btn.dataset;
    if (acao === "ativar") alterarStatusAssinatura(id, "ativo", "ativa");
    else if (acao === "suspender") alterarStatusAssinatura(id, "suspenso", "suspensa");
    else if (acao === "whats") enviarWhatsAppCobranca(id, tipo);
    else if (acao === "email") enviarEmailCobranca(id, tipo);
  });

  $("filtro-busca").addEventListener("input", renderizarTabela);
  $("filtro-vencimento").addEventListener("change", renderizarTabela);
  $("btn-atualizar-lista").addEventListener("click", carregarBarbearias);

  $("plano-valor").textContent = `R$ ${formatarMoeda(PLANO.valor)}`;
  $("plano-pix").textContent = `${PLANO.pixRecebedor} (${PLANO.pixChave})`;

  carregarBarbearias();
})();
