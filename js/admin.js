/* ==========================================================================
   admin.js — Painel exclusivo de cada barbearia
   (PIX no painel, agendamento manual/encaixe, forma de pagamento, faltou,
    alerta sonoro/visual de novos agendamentos, escala individual de barbeiro
    e perfil público da loja)
   ========================================================================== */
(function () {
  "use strict";

  const CHAVE_SESSAO_BARBEIRO = "barbearia_admin_sessao_v1";
  const CHAVE_SOM_ALERTA = "barbearia_som_novo_agendamento_v1";

  let barbeariaAtual = null;
  let sessaoToken = null;
  let sessaoEmail = "";
  let senhaAtualTemporaria = "";
  let barbeirosLista = [];
  let servicosLista = [];
  let agendamentosLista = [];
  let clientesLista = [];
  let agendamentoEmEdicao = null;
  let agendamentoParaFinalizar = null;
  let servicoEmEdicao = null;
  let barbeiroEmEdicao = null;
  let modalNovoAgAberto = false;
  let planosConfigCache = null;
  let idsPendentesConhecidos = new Set();
  let agendaInicialCarregada = false;
  let trocaSenhaObrigatoria = false;
  let emModoRecuperacaoAdmin = false;
  let emailRecuperacaoAuth = "";
  let operacaoEmAndamento = false;
  let carregandoDadosAdmin = false;
  let ultimoRefreshAutoMs = 0;

  const aviso = criarFeedback("feedback-admin", "erro-admin");

  function obterClienteSupabase() {
    return window.db || window.sb || null;
  }

  function ehPlanoPremiumAtivo() {
    return lojaEhPremium(barbeariaAtual);
  }

  function obterPrecoPlanoAdmin(codigo) {
    const cod = String(codigo || "").toLowerCase() === "basico" ? "basico" : "premium";
    if (planosConfigCache?.[cod]?.preco_mensal) {
      return Number(planosConfigCache[cod].preco_mensal);
    }
    return cod === "basico" ? Number(PLANO?.valorBasico ?? 59.90) : Number(PLANO?.valorPremium ?? 89.90);
  }

  async function carregarPlanosConfigAdmin() {
    if (planosConfigCache) return planosConfigCache;
    if (typeof window.listarPlanosConfig === "function") {
      try {
        planosConfigCache = await window.listarPlanosConfig();
        return planosConfigCache;
      } catch (_) {}
    }
    planosConfigCache = {
      basico: { codigo: "basico", nome: "Plano Básico", preco_mensal: Number(PLANO?.valorBasico ?? 59.90) },
      premium: { codigo: "premium", nome: "Plano Premium", preco_mensal: Number(PLANO?.valorPremium ?? 89.90) }
    };
    return planosConfigCache;
  }

  function somAlertaAtivo() {
    try {
      return localStorage.getItem(CHAVE_SOM_ALERTA) !== "0";
    } catch (_) {
      return true;
    }
  }

  function atualizarBotaoSomAlerta() {
    const btn = $("btn-toggle-som-admin");
    if (!btn) return;
    if (barbeariaAtual && !ehPlanoPremiumAtivo()) {
      btn.textContent = "Alertas Inteligentes (Premium)";
      return;
    }
    const ativo = somAlertaAtivo();
    btn.textContent = ativo ? "Som de Alerta: Ligado" : "Som de Alerta: Silenciado";
  }

  function lerSessaoSalva() {
    try {
      const rawSession = sessionStorage.getItem(CHAVE_SESSAO_BARBEIRO);
      if (rawSession) return JSON.parse(rawSession);
      const rawLocal = localStorage.getItem(CHAVE_SESSAO_BARBEIRO);
      if (rawLocal) return JSON.parse(rawLocal);
      return null;
    } catch (_) {
      return null;
    }
  }

  function salvarSessao(dados, persistirLocal = false) {
    const serializado = JSON.stringify({
      email: dados.email,
      lojaId: dados.lojaId,
      slug: dados.slug,
      token: dados.token
    });
    try {
      sessionStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
    } catch (_) {}
    try {
      if (persistirLocal) {
        localStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
      } else {
        localStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
      }
    } catch (_) {}
  }

  function limparSessaoSalva() {
    try {
      localStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
    try {
      sessionStorage.removeItem(CHAVE_SESSAO_BARBEIRO);
    } catch (_) {}
  }

  function alternarVisibilidadeSecoes({ autenticado, trocarSenha = false, obrigatoria = false, recuperacao = false }) {
    trocaSenhaObrigatoria = Boolean(obrigatoria);
    emModoRecuperacaoAdmin = Boolean(recuperacao);
    $("secao-login-admin").classList.toggle("hidden", autenticado || recuperacao);
    $("secao-troca-senha-admin").classList.toggle("hidden", !(recuperacao || (autenticado && trocarSenha)));
    $("conteudo-autenticado-admin").classList.toggle("hidden", !(!recuperacao && autenticado && !trocarSenha));
    $("btn-sair-admin").classList.toggle("hidden", !autenticado || recuperacao);
    $("btn-abrir-troca-senha").classList.toggle("hidden", !autenticado || trocarSenha || recuperacao);
    $("btn-cancelar-troca-senha").classList.toggle("hidden", Boolean(obrigatoria));
    if (!autenticado && !recuperacao) {
      alternarBoxEsqueciSenhaAdmin(false);
    }

    const tituloTroca = $("titulo-troca-senha");
    if (recuperacao) {
      if (tituloTroca) tituloTroca.textContent = "Redefinir Senha de Acesso";
      $("descricao-troca-senha").textContent =
        "Link de recuperação validado. Digite e confirme sua nova senha abaixo para acessar o painel da barbearia.";
    } else if (autenticado && trocarSenha) {
      if (tituloTroca) tituloTroca.textContent = "Alterar Senha de Acesso";
      $("descricao-troca-senha").textContent = obrigatoria
        ? "Você entrou com a senha provisória enviada pelo suporte. Defina sua nova senha para liberar o painel."
        : "Altere a senha de acesso desta barbearia quando desejar.";
    }
  }

  function alternarBoxEsqueciSenhaAdmin(ativo) {
    const mostrar = Boolean(ativo);
    $("form-login-barbeiro")?.classList.toggle("hidden", mostrar);
    $("box-esqueci-senha-admin")?.classList.toggle("hidden", !mostrar);

    const titulo = $("titulo-login-admin");
    const desc = $("descricao-login-barbearia");
    const slugParam = lerSlugDaUrl();

    if (titulo) {
      titulo.textContent = mostrar ? "Recuperar Senha da Barbearia" : "Acesso Restrito da Barbearia";
    }
    if (desc) {
      desc.textContent = mostrar
        ? "Informe o e-mail cadastrado da barbearia para receber um link de redefinição de senha diretamente na sua caixa de entrada."
        : slugParam
          ? `Entre com o e-mail cadastrado e a senha da barbearia vinculada ao identificador "${slugParam}".`
          : "Entre com o e-mail cadastrado e a senha (ou senha provisória enviada pelo suporte) da barbearia vinculada a este link.";
    }

    if (mostrar) {
      const emailDigitado = normalizarEmail($("login-email-barbeiro")?.value);
      if ($("recuperar-email-barbeiro") && emailDigitado) {
        $("recuperar-email-barbeiro").value = emailDigitado;
      }
      $("recuperar-email-barbeiro")?.focus();
    }
  }

  const abrirModal = (id) => $(id).classList.add("aberto");
  const fecharModal = (id) => $(id).classList.remove("aberto");

  function abrirBloqueioAssinatura() {
    $("modal-bloqueio-assinatura")?.classList.add("aberto");
  }

  function fecharBloqueioAssinatura() {
    $("modal-bloqueio-assinatura")?.classList.remove("aberto");
  }

  function fecharModalDesconto() { agendamentoEmEdicao = null; fecharModal("modal-desconto"); }
  function fecharModalFinalizar() { agendamentoParaFinalizar = null; fecharModal("modal-finalizar-agendamento"); }
  function fecharModalNovoAgendamento() { modalNovoAgAberto = false; fecharModal("modal-novo-agendamento"); }
  function fecharHistoricoModal() { fecharModal("modal-historico"); }
  function fecharModalServico() { servicoEmEdicao = null; fecharModal("modal-servico"); }
  function fecharModalBarbeiro() { barbeiroEmEdicao = null; fecharModal("modal-barbeiro"); }

  function pararPollingPixAdmin() {
    window.AdminPix?.pararPolling();
  }

  function fecharModalPixAdmin() {
    window.AdminPix?.fecharModalPix();
  }

  function barbeiroPorId(id) {
    return barbeirosLista.find((b) => String(b.id) === String(id)) || null;
  }

  function percentualComissaoAgendamento(ag) {
    if (ag?.comissao_percentual !== undefined && ag?.comissao_percentual !== null && !Number.isNaN(Number(ag.comissao_percentual))) {
      return Number(ag.comissao_percentual);
    }
    const barb = barbeiroPorId(ag?.barbeiro_id);
    if (barb && barb.comissao_percentual !== undefined && barb.comissao_percentual !== null) {
      return Number(barb.comissao_percentual);
    }
    return Number(barbeariaAtual?.comissao_padrao_percentual ?? 50);
  }

  function valorComissaoAgendamento(ag, valorFinalCalc = null) {
    const baseFinal = valorFinalCalc !== null ? Number(valorFinalCalc) : agValorFinal(ag);
    if (normalizarStatus(ag?.status) !== "finalizado") return 0;
    if (ag?.valor_comissao !== undefined && ag?.valor_comissao !== null && Number(ag.valor_comissao) > 0) {
      return Number(ag.valor_comissao);
    }
    const pct = percentualComissaoAgendamento(ag);
    return Number(((baseFinal * pct) / 100).toFixed(2));
  }

  function nomeBarbeiroAgendamento(ag) {
    if (ag?.barbeiro_nome) return ag.barbeiro_nome;
    const barb = barbeiroPorId(ag?.barbeiro_id);
    return barb?.nome || "Não atribuído";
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

  function obterAgendamentosFiltradosRelatorio() {
    const periodo = $("filtro-periodo-relatorio")?.value || "todos";
    const barbeiroFiltro = $("filtro-barbeiro-relatorio")?.value || "todos";

    return agendamentosLista.filter((ag) => {
      if (!dentroDoPeriodo(agData(ag), periodo)) return false;
      if (barbeiroFiltro !== "todos") {
        if (barbeiroFiltro === "sem_barbeiro") {
          if (ag.barbeiro_id) return false;
        } else if (String(ag.barbeiro_id || "") !== String(barbeiroFiltro)) {
          return false;
        }
      }
      return true;
    });
  }

  function atualizarRelatoriosEComissoes() {
    const lista = obterAgendamentosFiltradosRelatorio();

    let faturamento = 0;
    let totalComissoes = 0;
    let qtdFinalizados = 0;
    let qtdPendentes = 0;
    let qtdFaltou = 0;
    let qtdCancelados = 0;
    let totPix = 0;
    let totDinheiro = 0;
    let totCredito = 0;
    let totDebito = 0;

    const statsPorBarbeiro = new Map();
    for (const b of barbeirosLista) {
      statsPorBarbeiro.set(String(b.id), {
        id: b.id,
        nome: b.nome,
        telefone: b.telefone || "-",
        especialidade: b.especialidade || "-",
        comissaoPct: Number(b.comissao_percentual ?? 50),
        ativo: b.ativo !== false,
        atendimentos: 0,
        faturamento: 0,
        comissao: 0
      });
    }

    for (const ag of lista) {
      const st = normalizarStatus(ag.status);
      const valorFinal = agValorFinal(ag);

      if (st === "finalizado") {
        qtdFinalizados += 1;
        faturamento += valorFinal;
        const com = valorComissaoAgendamento(ag, valorFinal);
        totalComissoes += com;

        const fp = String(ag.forma_pagamento || "").toLowerCase().trim();
        if (fp === "pix") totPix += valorFinal;
        else if (fp === "dinheiro") totDinheiro += valorFinal;
        else if (fp === "cartao_credito" || fp === "credito") totCredito += valorFinal;
        else if (fp === "cartao_debito" || fp === "debito") totDebito += valorFinal;

        const bId = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
        if (bId && statsPorBarbeiro.has(bId)) {
          const item = statsPorBarbeiro.get(bId);
          item.atendimentos += 1;
          item.faturamento += valorFinal;
          item.comissao += com;
        }
      } else if (st === "faltou") {
        qtdFaltou += 1;
      } else if (st === "cancelado") {
        qtdCancelados += 1;
      } else {
        qtdPendentes += 1;
      }
    }

    const receitaLiquida = Math.max(0, faturamento - totalComissoes);

    if ($("metric-faturamento-barbearia")) $("metric-faturamento-barbearia").textContent = `R$ ${formatarMoeda(faturamento)}`;
    if ($("metric-qtd-atendimentos")) $("metric-qtd-atendimentos").textContent = String(qtdFinalizados);
    if ($("metric-total-comissoes")) $("metric-total-comissoes").textContent = `R$ ${formatarMoeda(totalComissoes)}`;
    if ($("metric-receita-liquida")) $("metric-receita-liquida").textContent = `R$ ${formatarMoeda(receitaLiquida)}`;
    if ($("metric-status-resumo")) {
      $("metric-status-resumo").textContent = `${qtdPendentes} pendente(s) • ${qtdFaltou} falta(s) • ${qtdCancelados} cancelado(s)`;
    }
    if ($("metric-pag-pix")) $("metric-pag-pix").textContent = `R$ ${formatarMoeda(totPix)}`;
    if ($("metric-pag-dinheiro")) $("metric-pag-dinheiro").textContent = `R$ ${formatarMoeda(totDinheiro)}`;
    if ($("metric-pag-credito")) $("metric-pag-credito").textContent = `R$ ${formatarMoeda(totCredito)}`;
    if ($("metric-pag-debito")) $("metric-pag-debito").textContent = `R$ ${formatarMoeda(totDebito)}`;

    window.AdminCaixa?.atualizarResumoERenderizar({ faturamento, comissoes: totalComissoes });
    renderizarTabelaBarbeiros(Array.from(statsPorBarbeiro.values()));
  }

  function resumoEscalaBarbeiro(b) {
    const cfg = b?.horarios_config;
    if (!cfg || typeof cfg !== "object") return "Segue horário da loja";
    const partes = [];
    if (cfg.pausa_inicio && cfg.pausa_fim) {
      partes.push(`Pausa ${cfg.pausa_inicio}-${cfg.pausa_fim}`);
    }
    if (Array.isArray(cfg.folgas_datas) && cfg.folgas_datas.length > 0) {
      partes.push(`${cfg.folgas_datas.length} folga(s)`);
    }
    return partes.length ? partes.join(" • ") : "Escala configurada";
  }

  function renderizarTabelaBarbeiros(statsLista) {
    const tbody = $("corpo-tabela-barbeiros");
    if (!tbody) return;

    const ehPremium = ehPlanoPremiumAtivo();

    if (!statsLista.length) {
      tbody.innerHTML = typeof estadoVazioHtml === "function"
        ? estadoVazioHtml({
            colspan: 6,
            icone: "users",
            titulo: "Nenhum barbeiro cadastrado ainda",
            descricao: "Cadastre sua equipe no formulário acima para liberar agenda e comissões."
          })
        : `<tr><td colspan="6" class="muted">Nenhum barbeiro cadastrado nesta barbearia ainda.</td></tr>`;
      return;
    }

    tbody.innerHTML = statsLista.map((st) => {
      const orig = barbeiroPorId(st.id);
      const id = escaparAttr(st.id);
      const badgeAtivo = st.ativo
        ? `<span class="badge-status badge-finalizado">Ativo</span>`
        : `<span class="badge-status badge-cancelado">Inativo</span>`;
      const escalaResumo = ehPremium ? resumoEscalaBarbeiro(orig) : "Escala individual (Recurso Premium)";

      return `
        <tr>
          <td>
            <strong>${escaparHtml(st.nome)}</strong> ${badgeAtivo}
            <div class="muted">${escaparHtml(st.especialidade)} • ${escaparHtml(st.telefone)}</div>
            <div class="muted">${escaparHtml(escalaResumo)}</div>
          </td>
          <td><strong>${formatarMoeda(st.comissaoPct)}%</strong></td>
          <td><strong>${st.atendimentos}</strong></td>
          <td><strong>R$ ${formatarMoeda(st.faturamento)}</strong></td>
          <td>${ehPremium
            ? `<strong style="color:var(--warn);">R$ ${formatarMoeda(st.comissao)}</strong>`
            : `<span class="badge-recurso-premium-inline">Recurso Premium</span>`}</td>
          <td>
            <div class="row-acoes">
              <button class="btn btn-sm" type="button" data-acao="editar-barbeiro" data-id="${id}">${ehPremium ? "Editar / Escala" : "Editar"}</button>
              <button class="btn btn-del btn-sm" type="button" data-acao="excluir-barbeiro" data-id="${id}">Excluir</button>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  function preencherSelectsBarbeiros() {
    const filtroSel = $("filtro-barbeiro-relatorio");
    const modalSel = $("select-barbeiro-agendamento");
    const novoBarbSel = $("novo-ag-barbeiro");
    const valorFiltroAtual = filtroSel?.value || "todos";

    if (filtroSel) {
      filtroSel.innerHTML =
        `<option value="todos">Todos os barbeiros</option>` +
        `<option value="sem_barbeiro">Sem barbeiro atribuído</option>` +
        barbeirosLista.map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}</option>`).join("");
      if (Array.from(filtroSel.options).some((o) => o.value === valorFiltroAtual)) {
        filtroSel.value = valorFiltroAtual;
      }
    }

    if (modalSel) {
      modalSel.innerHTML =
        `<option value="">Sem barbeiro atribuído</option>` +
        barbeirosLista
          .filter((b) => b.ativo !== false)
          .map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)} (${Number(b.comissao_percentual ?? 50)}%)</option>`)
          .join("");
    }

    if (novoBarbSel) {
      novoBarbSel.innerHTML =
        `<option value="">Sem barbeiro específico</option>` +
        barbeirosLista
          .filter((b) => b.ativo !== false)
          .map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}</option>`)
          .join("");
    }

    const agendaBarbSel = $("filtro-agenda-barbeiro");
    if (agendaBarbSel) {
      const valAtual = agendaBarbSel.value || "todos";
      agendaBarbSel.innerHTML =
        `<option value="todos">Todos os barbeiros</option>` +
        `<option value="sem_barbeiro">Sem barbeiro atribuído</option>` +
        barbeirosLista.map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}</option>`).join("");
      if (Array.from(agendaBarbSel.options).some((o) => o.value === valAtual)) {
        agendaBarbSel.value = valAtual;
      }
    }
  }

  async function adicionarBarbeiro(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();
    if (!barbeariaAtual?.id) return aviso.erro("Nenhuma barbearia selecionada.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso.erro("Assinatura inativa ou período grátis expirado. Ative via PIX para cadastrar barbeiros.");
    }
    if (!ehPlanoPremiumAtivo() && barbeirosLista.length >= 2) {
      aviso.erro("O Plano Básico permite até 2 barbeiros cadastrados. Faça upgrade para o Plano Premium para equipe ilimitada.");
      abrirModalPixRenovacao("premium");
      return;
    }

    const nome = $("nome-barbeiro-input").value.trim();
    const telefone = $("telefone-barbeiro-input").value.trim();
    const especialidade = $("especialidade-barbeiro-input").value.trim();
    const comissaoPct = Number(String($("comissao-barbeiro-input").value || "50").replace(",", "."));

    if (!nome) return aviso.erro("Informe o nome do barbeiro.");
    if (Number.isNaN(comissaoPct) || comissaoPct < 0 || comissaoPct > 100) {
      return aviso.erro("Informe um percentual de comissão entre 0% e 100%.");
    }

    const btn = $("btn-adicionar-barbeiro");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarBarbeiroRpc(
        barbeariaAtual.id,
        null,
        { nome, telefone, especialidade, comissao_percentual: comissaoPct, ativo: true },
        sessaoToken
      );

      if (!res?.ok) {
        aviso.erro("Erro ao adicionar barbeiro: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }

      $("form-novo-barbeiro").reset();
      $("comissao-barbeiro-input").value = "50";
      aviso.ok(`Barbeiro "${nome}" adicionado à equipe.`);
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de conexão ao adicionar barbeiro: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      aplicarRecursosPorPlano(barbeariaAtual);
    }
  }

  function abrirModalBarbeiro(id) {
    const b = barbeiroPorId(id);
    if (!b) return;
    barbeiroEmEdicao = b;
    const ehPremium = ehPlanoPremiumAtivo();

    $("erro-modal-barbeiro").textContent = "";
    $("edit-barbeiro-nome").value = b.nome || "";
    $("edit-barbeiro-telefone").value = b.telefone || "";
    $("edit-barbeiro-especialidade").value = b.especialidade || "";
    $("edit-barbeiro-comissao").value = String(b.comissao_percentual ?? 50);
    $("edit-barbeiro-ativo").value = String(b.ativo !== false);

    const cfg = b.horarios_config && typeof b.horarios_config === "object" ? b.horarios_config : {};
    const diasLoja = Array.isArray(barbeariaAtual?.horarios_funcionamento?.dias_semana)
      ? barbeariaAtual.horarios_funcionamento.dias_semana.map(Number)
      : [1, 2, 3, 4, 5, 6];
    const diasBarb = Array.isArray(cfg.dias_semana) && cfg.dias_semana.length ? cfg.dias_semana.map(Number) : diasLoja;

    $("lock-premium-escala-barbeiro")?.classList.toggle("hidden", ehPremium);
    $("bloco-escala-barbeiro-premium")?.classList.toggle("recurso-premium-bloqueado", !ehPremium);

    document.querySelectorAll('input[name="barbeiro-dia-semana"]').forEach((chk) => {
      chk.checked = diasBarb.includes(Number(chk.value));
      chk.disabled = !ehPremium;
    });
    if ($("edit-barbeiro-pausa-inicio")) {
      $("edit-barbeiro-pausa-inicio").value = cfg.pausa_inicio || "";
      $("edit-barbeiro-pausa-inicio").disabled = !ehPremium;
    }
    if ($("edit-barbeiro-pausa-fim")) {
      $("edit-barbeiro-pausa-fim").value = cfg.pausa_fim || "";
      $("edit-barbeiro-pausa-fim").disabled = !ehPremium;
    }
    if ($("edit-barbeiro-folgas")) {
      $("edit-barbeiro-folgas").value = Array.isArray(cfg.folgas_datas) ? cfg.folgas_datas.join(", ") : "";
      $("edit-barbeiro-folgas").disabled = !ehPremium;
    }

    abrirModal("modal-barbeiro");
  }

  async function salvarBarbeiroEditado() {
    if (!barbeiroEmEdicao || operacaoEmAndamento) return;
    $("erro-modal-barbeiro").textContent = "";

    const ehPremium = ehPlanoPremiumAtivo();
    const nome = $("edit-barbeiro-nome").value.trim();
    const telefone = $("edit-barbeiro-telefone").value.trim();
    const especialidade = $("edit-barbeiro-especialidade").value.trim();
    const comissaoPct = Number(String($("edit-barbeiro-comissao").value || "0").replace(",", "."));
    const ativo = $("edit-barbeiro-ativo").value === "true";

    if (!nome) {
      $("erro-modal-barbeiro").textContent = "Informe o nome do barbeiro.";
      return;
    }
    if (Number.isNaN(comissaoPct) || comissaoPct < 0 || comissaoPct > 100) {
      $("erro-modal-barbeiro").textContent = "Comissão deve estar entre 0% e 100%.";
      return;
    }

    let horariosConfig = null;
    if (ehPremium) {
      const diasSemana = Array.from(document.querySelectorAll('input[name="barbeiro-dia-semana"]:checked'))
        .map((chk) => Number(chk.value));
      const pausaInicio = $("edit-barbeiro-pausa-inicio")?.value || "";
      const pausaFim = $("edit-barbeiro-pausa-fim")?.value || "";
      const folgasDatas = String($("edit-barbeiro-folgas")?.value || "")
        .split(",")
        .map((d) => d.trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));

      if (!diasSemana.length) {
        $("erro-modal-barbeiro").textContent = "Selecione pelo menos um dia de trabalho para o barbeiro.";
        return;
      }
      if ((pausaInicio && !pausaFim) || (!pausaInicio && pausaFim)) {
        $("erro-modal-barbeiro").textContent = "Informe início e fim da pausa/almoço, ou deixe ambos em branco.";
        return;
      }
      if (pausaInicio && pausaFim && horaParaMinutos(pausaFim) <= horaParaMinutos(pausaInicio)) {
        $("erro-modal-barbeiro").textContent = "O fim da pausa/almoço deve ser posterior ao início.";
        return;
      }

      horariosConfig = {
        dias_semana: diasSemana,
        pausa_inicio: pausaInicio || null,
        pausa_fim: pausaFim || null,
        folgas_datas: folgasDatas
      };
    }

    const btn = $("btn-salvar-barbeiro");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarBarbeiroRpc(
        barbeariaAtual.id,
        barbeiroEmEdicao.id,
        {
          nome,
          telefone,
          especialidade,
          comissao_percentual: comissaoPct,
          ativo,
          horarios_config: horariosConfig
        },
        sessaoToken
      );

      if (!res?.ok) {
        $("erro-modal-barbeiro").textContent = "Erro ao atualizar barbeiro: " + (res?.erro || "operação recusada.");
        return;
      }

      fecharModalBarbeiro();
      aviso.ok(ehPremium ? `Dados e escala de "${nome}" atualizados.` : `Dados de "${nome}" atualizados.`);
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      $("erro-modal-barbeiro").textContent = "Falha de rede ao salvar barbeiro: " + (err?.message || "tente novamente.");
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  async function removerBarbeiro(id) {
    if (operacaoEmAndamento) return;
    if (!window.confirm("Deseja remover este barbeiro da equipe?")) return;
    aviso.limpar();
    operacaoEmAndamento = true;

    try {
      const res = await adminExcluirBarbeiroRpc(barbeariaAtual.id, id, sessaoToken);
      if (!res?.ok) {
        aviso.erro("Erro ao excluir barbeiro: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }
      aviso.ok("Barbeiro removido.");
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de rede ao remover barbeiro: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
    }
  }

  function carregarCamposHorarios() {
    const cfg = barbeariaAtual?.horarios_funcionamento || {};
    $("hora-abertura-input").value = cfg.abertura || "08:00";
    $("hora-fechamento-input").value = cfg.fechamento || "19:30";
    $("intervalo-minutos-select").value = String(cfg.intervalo || 30);
    $("horarios-bloqueados-input").value = Array.isArray(cfg.bloqueados) ? cfg.bloqueados.join(", ") : "";
    if ($("datas-bloqueadas-input")) {
      $("datas-bloqueadas-input").value = Array.isArray(cfg.datas_bloqueadas) ? cfg.datas_bloqueadas.join(", ") : "";
    }
    if ($("antecedencia-cancelamento-select")) {
      $("antecedencia-cancelamento-select").value = String(cfg.antecedencia_cancelamento_horas ?? 2);
    }

    const diasConfig = Array.isArray(cfg.dias_semana) ? cfg.dias_semana.map(Number) : [1, 2, 3, 4, 5, 6];
    document.querySelectorAll('input[name="dia-funcionamento"]').forEach((chk) => {
      chk.checked = diasConfig.includes(Number(chk.value));
    });

    window.AdminRecursos?.hidratarChipsBloqueio();
    window.AdminRecursos?.carregarCamposFidelidade(barbeariaAtual);
  }

  async function salvarHorariosBarbearia(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();
    if (!barbeariaAtual?.id) return aviso.erro("Nenhuma barbearia selecionada.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso.erro("Assinatura inativa ou pendente. Regularize para salvar horários.");
    }

    const abertura = $("hora-abertura-input").value;
    const fechamento = $("hora-fechamento-input").value;
    const intervalo = Number($("intervalo-minutos-select").value || 30);
    const bloqueados = String($("horarios-bloqueados-input").value || "")
      .split(",")
      .map((h) => h.trim())
      .filter((h) => /^\d{2}:\d{2}$/.test(h));
    const datasBloqueadas = String($("datas-bloqueadas-input")?.value || "")
      .split(",")
      .map((d) => d.trim())
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    const diasSemana = Array.from(document.querySelectorAll('input[name="dia-funcionamento"]:checked'))
      .map((chk) => Number(chk.value));
    const antecedenciaHoras = Number($("antecedencia-cancelamento-select")?.value ?? 2);

    if (!abertura || !fechamento || horaParaMinutos(fechamento) <= horaParaMinutos(abertura)) {
      return aviso.erro("O horário de fechamento deve ser posterior ao de abertura.");
    }
    if (!diasSemana.length) {
      return aviso.erro("Selecione pelo menos um dia da semana de funcionamento.");
    }

    const fidelidadePreservada = barbeariaAtual?.horarios_funcionamento?.fidelidade
      || window.AdminRecursos?.lerConfigFidelidade(barbeariaAtual)
      || { ativo: true, meta_cortes: 10, premio: "1 Corte Grátis" };

    const horariosConfig = {
      abertura,
      fechamento,
      intervalo,
      bloqueados,
      dias_semana: diasSemana,
      datas_bloqueadas: datasBloqueadas,
      antecedencia_cancelamento_horas: antecedenciaHoras,
      fidelidade: fidelidadePreservada
    };
    const btn = $("btn-salvar-horarios");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarHorariosRpc(barbeariaAtual.id, horariosConfig, sessaoToken);
      if (!res?.ok) {
        aviso.erro("Erro ao salvar horários: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }

      barbeariaAtual.horarios_funcionamento = horariosConfig;
      aviso.ok("Horários, dias de funcionamento e política de cancelamento salvos.");
    } catch (err) {
      aviso.erro("Falha de rede ao salvar horários: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  function atualizarPreviewLogoPerfil(url) {
    const img = $("perfil-logo-preview");
    const vazio = $("perfil-logo-vazio");
    if (!img || !vazio) return;
    const limpa = String(url || "").trim();
    const valido = /^https?:\/\//i.test(limpa) || /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(limpa);
    if (valido) {
      img.src = limpa;
      img.classList.remove("hidden");
      vazio.classList.add("hidden");
    } else {
      img.removeAttribute("src");
      img.classList.add("hidden");
      vazio.classList.remove("hidden");
    }
  }

  function carregarCamposPerfil() {
    if (!barbeariaAtual) return;
    if ($("perfil-nome")) $("perfil-nome").value = barbeariaAtual.nome || "";
    if ($("perfil-telefone")) $("perfil-telefone").value = barbeariaAtual.whatsapp || barbeariaAtual.telefone || "";
    if ($("perfil-endereco")) $("perfil-endereco").value = barbeariaAtual.endereco || "";
    if ($("perfil-maps-url")) $("perfil-maps-url").value = barbeariaAtual.maps_url || "";
    if ($("perfil-instagram")) $("perfil-instagram").value = barbeariaAtual.instagram || "";
    if ($("perfil-logo-url")) $("perfil-logo-url").value = barbeariaAtual.logo_url || "";
    atualizarPreviewLogoPerfil(barbeariaAtual.logo_url || "");
  }

  function comprimirLogoParaDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Arquivo de imagem inválido."));
        img.onload = () => {
          const maxDim = 240;
          let w = img.width || 240;
          let h = img.height || 240;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.max(1, Math.round((h * maxDim) / w));
              w = maxDim;
            } else {
              w = Math.max(1, Math.round((w * maxDim) / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/webp", 0.84) || canvas.toDataURL("image/jpeg", 0.84);
          resolve(dataUrl);
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  async function salvarPerfilBarbearia(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();
    if (!barbeariaAtual?.id) return aviso.erro("Nenhuma barbearia selecionada.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso.erro("Assinatura inativa ou período grátis expirado. Ative via PIX para atualizar o perfil.");
    }

    const ehPremium = ehPlanoPremiumAtivo();
    const nome = $("perfil-nome")?.value.trim() || "";
    const telefone = $("perfil-telefone")?.value.trim() || "";
    const endereco = $("perfil-endereco")?.value.trim() || "";
    const mapsUrl = ehPremium ? ($("perfil-maps-url")?.value.trim() || "") : (barbeariaAtual.maps_url || "");
    const instagram = ehPremium ? ($("perfil-instagram")?.value.trim() || "") : (barbeariaAtual.instagram || "");
    const logoUrl = ehPremium ? ($("perfil-logo-url")?.value.trim() || "") : (barbeariaAtual.logo_url || "");

    if (!nome) return aviso.erro("Informe o nome da barbearia.");
    if (ehPremium && mapsUrl && !/^https?:\/\//i.test(mapsUrl)) {
      return aviso.erro("O link do Google Maps deve começar com https:// ou http://.");
    }

    const btn = $("btn-salvar-perfil");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarPerfilBarbeariaRpc(
        barbeariaAtual.id,
        {
          nome,
          telefone,
          endereco,
          maps_url: mapsUrl,
          instagram,
          logo_url: logoUrl
        },
        sessaoToken
      );

      if (!res?.ok) {
        aviso.erro("Erro ao salvar perfil: " + (res?.erro || "operação recusada."));
        return;
      }

      if (res.barbearia) {
        barbeariaAtual = res.barbearia;
        preencherSeletorApenasVinculada(barbeariaAtual);
      }
      aviso.ok("Perfil da barbearia salvo com sucesso!");
    } catch (err) {
      aviso.erro("Falha de rede ao salvar perfil: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  function exportarRelatorioCsv() {
    if (!ehPlanoPremiumAtivo()) {
      aviso.erro("Exportação de relatórios em CSV é exclusiva do Plano Premium.");
      abrirModalPixRenovacao("premium");
      return;
    }
    const periodo = $("filtro-periodo-relatorio")?.value || "todos";
    const lista = obterAgendamentosFiltradosRelatorio();
    const linhas = [
      ["Data", "Hora", "Cliente", "Telefone", "Servico", "Barbeiro", "Valor Final (R$)", "Comissao (R$)", "Forma de Pagamento", "Status", "Observacao"].join(";")
    ];

    let fatTotal = 0;
    let comTotal = 0;
    for (const ag of lista) {
      const valorFinal = agValorFinal(ag);
      const com = valorComissaoAgendamento(ag, valorFinal);
      if (normalizarStatus(ag.status) === "finalizado") {
        fatTotal += valorFinal;
        comTotal += com;
      }
      const cols = [
        agData(ag),
        agHora(ag),
        agNome(ag),
        agTelefone(ag),
        agServico(ag),
        nomeBarbeiroAgendamento(ag),
        formatarMoeda(valorFinal),
        formatarMoeda(com),
        rotuloFormaPagamento(ag.forma_pagamento) || "-",
        normalizarStatus(ag.status),
        ag.observacao || ""
      ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`);
      linhas.push(cols.join(";"));
    }

    if (window.AdminCaixa?.obterLinhasCsv) {
      linhas.push(...window.AdminCaixa.obterLinhasCsv(fatTotal, comTotal, periodo));
    }

    const blob = new Blob(["\uFEFF" + linhas.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = barbeariaAtual?.slug || "barbearia";
    a.href = url;
    a.download = `relatorio-${slug}-${obterTempoBrasilia().isoDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function erroColunaTenantAusente(err) {
    const texto = `${err?.message || ""} ${err?.details || ""} ${err?.hint || ""}`;
    return err?.code === "42703" || /column .*barbearia_slug|barbearia_slug.*does not exist|PGRST204/i.test(texto);
  }

  async function buscarDadosExportacaoTenant() {
    const slug = String(barbeariaAtual?.slug || "").trim();
    const lojaId = String(barbeariaAtual?.id || "").trim();
    const db = obterClienteSupabase();

    let clientes = [];
    let agendamentos = [];

    if (db && slug) {
      try {
        let res = await db.from("clientes_barbearia").select("*").eq("barbearia_slug", slug);
        if (res.error && erroColunaTenantAusente(res.error)) {
          res = lojaId
            ? await db.from("clientes_barbearia").select("*").eq("loja_id", lojaId)
            : { data: [], error: new Error("Barbearia sem identificador.") };
        }
        if (res.error) throw res.error;
        clientes = Array.isArray(res.data) ? res.data : [];
      } catch (err) {
        if (!erroColunaTenantAusente(err)) throw err;
        clientes = (clientesLista || []).filter((c) => {
          if (c.barbearia_slug) return String(c.barbearia_slug) === slug;
          if (c.barbearia_slug === null && lojaId) return String(c.loja_id || "") === lojaId;
          return lojaId ? String(c.loja_id || "") === lojaId : false;
        });
      }

      try {
        let res = await db.from("agendamentos").select("*").eq("barbearia_slug", slug);
        if (res.error && erroColunaTenantAusente(res.error)) {
          res = lojaId
            ? await db.from("agendamentos").select("*").or(`loja_id.eq.${lojaId},barbearia_id.eq.${lojaId}`)
            : { data: [], error: new Error("Barbearia sem identificador.") };
        }
        if (res.error) throw res.error;
        agendamentos = Array.isArray(res.data) ? res.data : [];
      } catch (err) {
        if (!erroColunaTenantAusente(err)) throw err;
        agendamentos = (agendamentosLista || []).filter((ag) => {
          if (ag.barbearia_slug) return String(ag.barbearia_slug) === slug;
          if (ag.loja_id != null) return String(ag.loja_id) === lojaId;
          if (ag.barbearia_id != null) return String(ag.barbearia_id) === lojaId;
          return false;
        });
      }
    } else {
      clientes = clientesLista || [];
      agendamentos = agendamentosLista || [];
    }

    clientes = clientes.filter((c) => {
      if (c.barbearia_slug != null) return String(c.barbearia_slug) === slug;
      if (c.loja_id != null) return String(c.loja_id) === lojaId;
      return true;
    });
    agendamentos = agendamentos.filter((ag) => {
      if (ag.barbearia_slug != null) return String(ag.barbearia_slug) === slug;
      if (ag.loja_id != null) return String(ag.loja_id) === lojaId;
      if (ag.barbearia_id != null) return String(ag.barbearia_id) === lojaId;
      return true;
    });

    return { clientes, agendamentos };
  }

  function csvValor(valor) {
    return `"${String(valor ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
  }

  function baixarCsv(nomeArquivo, linhas) {
    const blob = new Blob(["\uFEFF" + linhas.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function montarResumoClientes(clientes, agendamentos) {
    const mapa = new Map();

    const adicionarCliente = (nome, telefone) => {
      const telLimpo = limparTelefone(telefone);
      if (!telLimpo) return null;
      if (!mapa.has(telLimpo)) {
        mapa.set(telLimpo, { nome: nome || "Cliente", telefone: telefone || telLimpo, total: 0, ultimo: "" });
      } else if (mapa.get(telLimpo).nome === "Cliente" && nome) {
        mapa.get(telLimpo).nome = nome;
      }
      return mapa.get(telLimpo);
    };

    (clientes || []).forEach((cliente) => {
      const telefone = cliente.telefone_limpo || cliente.telefone || cliente.whatsapp || "";
      adicionarCliente(cliente.nome || cliente.cliente_nome, telefone);
    });

    (agendamentos || []).forEach((ag) => {
      const telefone = agTelefone(ag);
      const item = adicionarCliente(agNome(ag), telefone);
      if (!item) return;
      item.total += 1;
      const data = agData(ag);
      const hora = agHora(ag);
      const candidato = `${data}${hora ? ` ${hora}` : ""}`;
      if (data && (!item.ultimo || `${item.ultimo}` < candidato)) item.ultimo = candidato;
    });

    return Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }

  async function exportarClientesCsv() {
    const slug = String(barbeariaAtual?.slug || "").trim();
    if (!slug) return aviso.erro("Nenhuma barbearia autenticada selecionada.");
    const btn = $("btn-exportar-clientes-csv");
    if (btn) btn.disabled = true;
    try {
      const dados = await buscarDadosExportacaoTenant();
      const linhas = [
        ["Nome", "Telefone/WhatsApp", "Total de Agendamentos", "Ultimo Agendamento"].map((v) => csvValor(v)).join(";")
      ];
      montarResumoClientes(dados.clientes, dados.agendamentos).forEach((cliente) => {
        linhas.push([
          cliente.nome,
          cliente.telefone,
          cliente.total,
          cliente.ultimo || "-"
        ].map(csvValor).join(";"));
      });
      baixarCsv(`clientes-${slug}-${obterTempoBrasilia().isoDate}.csv`, linhas);
    } catch (err) {
      aviso.erro(`Não foi possível exportar clientes: ${err?.message || "tente novamente."}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function exportarTudoCsv() {
    const slug = String(barbeariaAtual?.slug || "").trim();
    if (!slug) return aviso.erro("Nenhuma barbearia autenticada selecionada.");
    const btn = $("btn-exportar-tudo-csv");
    if (btn) btn.disabled = true;
    try {
      const dados = await buscarDadosExportacaoTenant();
      const linhas = [
        ["Tipo", "Nome", "Telefone/WhatsApp", "Total de Agendamentos", "Ultimo Agendamento", "Data", "Hora", "Servico", "Status"].map(csvValor).join(";")
      ];

      montarResumoClientes(dados.clientes, dados.agendamentos).forEach((cliente) => {
        linhas.push([
          "Cliente",
          cliente.nome,
          cliente.telefone,
          cliente.total,
          cliente.ultimo || "-",
          "",
          "",
          "",
          ""
        ].map(csvValor).join(";"));
      });

      dados.agendamentos.forEach((ag) => {
        linhas.push([
          "Agendamento",
          agNome(ag),
          agTelefone(ag),
          "",
          "",
          agData(ag),
          agHora(ag),
          agServico(ag),
          normalizarStatus(ag.status)
        ].map(csvValor).join(";"));
      });

      baixarCsv(`clientes-agendamentos-${slug}-${obterTempoBrasilia().isoDate}.csv`, linhas);
    } catch (err) {
      aviso.erro(`Não foi possível exportar os dados: ${err?.message || "tente novamente."}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function calcularValoresDesconto(valorServico, tipo, entrada) {
    const base = Math.max(0, Number(valorServico || 0));
    const qtd = Math.max(0, Number(entrada || 0));
    const descontoReais = Number((tipo === "percentual" ? (base * Math.min(100, qtd)) / 100 : Math.min(base, qtd)).toFixed(2));
    const valorFinal = Number(Math.max(0, base - descontoReais).toFixed(2));
    const barbId = $("select-barbeiro-agendamento")?.value || "";
    const barb = barbeiroPorId(barbId);
    const comissaoPct = barb ? Number(barb.comissao_percentual ?? 50) : Number(barbeariaAtual?.comissao_padrao_percentual ?? 50);
    const valorComissao = Number(((valorFinal * comissaoPct) / 100).toFixed(2));
    return { base, descontoReais, valorFinal, comissaoPct, valorComissao };
  }

  function atualizarResumoModal() {
    if (!agendamentoEmEdicao) return;
    const tipo = $("tipo-desconto").value;
    $("label-entrada-desconto").textContent = tipo === "percentual" ? "Percentual de Desconto (%)" : "Valor do Desconto (R$)";
    const { base, descontoReais, valorFinal, comissaoPct, valorComissao } = calcularValoresDesconto(
      agendamentoEmEdicao.valorBase,
      tipo,
      $("valor-entrada-desconto").value
    );
    $("resumo-valor-servico").textContent = formatarMoeda(base);
    $("resumo-valor-desconto").textContent = formatarMoeda(descontoReais);
    $("resumo-valor-final").textContent = formatarMoeda(valorFinal);
    if ($("resumo-comissao-pct")) $("resumo-comissao-pct").textContent = formatarMoeda(comissaoPct);
    if ($("resumo-valor-comissao")) $("resumo-valor-comissao").textContent = formatarMoeda(valorComissao);
  }

  function abrirModalDesconto(agendamentoId) {
    const ag = agendamentosLista.find((item) => String(item.id) === String(agendamentoId));
    if (!ag) return;
    agendamentoEmEdicao = { id: ag.id, valorBase: agValorBase(ag), status: ag.status };
    $("cliente-modal-desconto").textContent = `Cliente: ${agNome(ag)} — Serviço: ${agServico(ag)}`;
    if ($("select-barbeiro-agendamento")) {
      $("select-barbeiro-agendamento").value = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
    }
    $("tipo-desconto").value = "valor";
    $("valor-entrada-desconto").value = String(Number(ag.desconto ?? 0));
    atualizarResumoModal();
    abrirModal("modal-desconto");
  }

  async function salvarDescontoNoBanco() {
    if (!agendamentoEmEdicao || operacaoEmAndamento) return;
    aviso.limpar();

    const { base, descontoReais, valorFinal, comissaoPct, valorComissao } = calcularValoresDesconto(
      agendamentoEmEdicao.valorBase,
      $("tipo-desconto").value,
      $("valor-entrada-desconto").value
    );

    const barbId = $("select-barbeiro-agendamento")?.value || null;
    const barb = barbId ? barbeiroPorId(barbId) : null;
    const btn = $("btn-salvar-desconto");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminAtualizarAgendamentoRpc(
        barbeariaAtual.id,
        agendamentoEmEdicao.id,
        {
          valor_servico: base,
          desconto: descontoReais,
          valor_final: valorFinal,
          barbeiro_id: barb ? barb.id : null,
          barbeiro_nome: barb ? barb.nome : null,
          comissao_percentual: comissaoPct,
          valor_comissao: normalizarStatus(agendamentoEmEdicao.status) === "finalizado" ? valorComissao : 0
        },
        sessaoToken
      );

      if (!res?.ok) {
        aviso.erro("Erro ao salvar alterações: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }

      aviso.ok(`Agendamento atualizado (Valor final: R$ ${formatarMoeda(valorFinal)}).`);
      fecharModalDesconto();
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de rede ao salvar agendamento: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  function abrirModalFinalizarAgendamento(agendamentoId) {
    const ag = agendamentosLista.find((item) => String(item.id) === String(agendamentoId));
    if (!ag) return;
    agendamentoParaFinalizar = ag;
    $("erro-modal-finalizar").textContent = "";
    const valorFinal = agValorFinal(ag);
    $("subtitulo-modal-finalizar").textContent =
      `Cliente: ${agNome(ag)} • ${agServico(ag)} • Valor final: R$ ${formatarMoeda(valorFinal)}`;
    if ($("finalizar-forma-pagamento")) {
      $("finalizar-forma-pagamento").value = ag.forma_pagamento || "pix";
    }
    abrirModal("modal-finalizar-agendamento");
  }

  async function confirmarFinalizacaoModal() {
    if (!agendamentoParaFinalizar || operacaoEmAndamento) return;
    const ag = agendamentoParaFinalizar;
    const formaPagamento = $("finalizar-forma-pagamento")?.value || "pix";
    const btn = $("btn-confirmar-finalizar");
    $("erro-modal-finalizar").textContent = "";
    btn.disabled = true;

    try {
      const ok = await alterarStatusAgendamento(ag.id, "finalizado", formaPagamento, (msg) => {
        $("erro-modal-finalizar").textContent = msg;
      });
      if (ok) fecharModalFinalizar();
    } finally {
      btn.disabled = false;
    }
  }

  async function alterarStatusAgendamento(agendamentoId, novoStatus, formaPagamento = null, onErroInline = null) {
    if (operacaoEmAndamento) return false;
    aviso.limpar();
    const ag = agendamentosLista.find((item) => String(item.id) === String(agendamentoId));
    const valorFinal = ag ? agValorFinal(ag) : 0;
    const pct = ag ? percentualComissaoAgendamento(ag) : Number(barbeariaAtual?.comissao_padrao_percentual ?? 50);

    const patch = {
      status: novoStatus,
      comissao_percentual: pct,
      valor_comissao: novoStatus === "finalizado" ? Number(((valorFinal * pct) / 100).toFixed(2)) : 0
    };
    if (novoStatus === "finalizado") {
      patch.finalizado_em = new Date().toISOString();
      if (formaPagamento) patch.forma_pagamento = formaPagamento;
    }
    if (novoStatus === "cancelado" || novoStatus === "faltou") {
      patch.cancelado_em = new Date().toISOString();
    }

    operacaoEmAndamento = true;
    try {
      const res = await adminAtualizarAgendamentoRpc(barbeariaAtual.id, agendamentoId, patch, sessaoToken);
      if (!res?.ok) {
        const msgErro = "Erro ao atualizar status: " + (res?.erro || "operação recusada.");
        if (onErroInline) onErroInline(msgErro);
        else aviso.erro(msgErro);
        await carregarDadosBarbeariaAtual();
        return false;
      }

      if (novoStatus === "cancelado") {
        aviso.ok("Agendamento cancelado — o horário voltou a ficar disponível.");
      } else if (novoStatus === "faltou") {
        aviso.ok("Falta (no-show) registrada — o horário foi liberado na agenda.");
      } else {
        const fpTxt = formaPagamento ? ` (${rotuloFormaPagamento(formaPagamento)})` : "";
        aviso.ok(`Serviço finalizado${fpTxt} e registrado no faturamento e comissões.`);
      }
      await carregarDadosBarbeariaAtual();
      return true;
    } catch (err) {
      const msgErro = "Falha de rede ao atualizar status: " + (err?.message || "tente novamente.");
      if (onErroInline) onErroInline(msgErro);
      else aviso.erro(msgErro);
      return false;
    } finally {
      operacaoEmAndamento = false;
    }
  }

  function preencherSelectServicosNovoAg() {
    const sel = $("novo-ag-servico");
    const valInput = $("novo-ag-valor");
    const boxOutro = $("box-novo-ag-servico-outro");
    if (!sel) return;

    const lista = servicosLista.filter((s) => s.ativo !== false);
    sel.innerHTML =
      lista.map((s) => `<option value="${escaparAttr(s.nome)}" data-valor="${Number(s.valor ?? s.preco ?? 0)}">${escaparHtml(s.nome)} — R$ ${formatarMoeda(s.valor ?? s.preco ?? 0)}</option>`).join("") +
      `<option value="__outro__" data-valor="0">Outro serviço (digitar nome)</option>`;

    const atualizarValor = () => {
      const opt = sel.options[sel.selectedIndex];
      const ehOutro = sel.value === "__outro__";
      boxOutro?.classList.toggle("hidden", !ehOutro);
      if (valInput && opt) {
        valInput.value = Number(opt.getAttribute("data-valor") || 0).toFixed(2);
      }
    };
    atualizarValor();
  }

  function abrirModalNovoAgendamento() {
    if (!barbeariaAtual?.id) return;
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso.erro("Assinatura inativa ou período grátis expirado. Ative via PIX para criar agendamentos.");
    }
    if (!ehPlanoPremiumAtivo()) {
      aviso.erro("Encaixe manual rápido no balcão é um recurso exclusivo do Plano Premium.");
      abrirModalPixRenovacao("premium");
      return;
    }

    const bsb = obterTempoBrasilia();
    modalNovoAgAberto = true;
    $("erro-modal-novo-ag").textContent = "";
    $("novo-ag-nome").value = "";
    $("novo-ag-telefone").value = "";
    $("novo-ag-data").value = bsb.isoDate;

    const minRest = Math.ceil((bsb.minutosDesdeMeiaNoite + 15) / 30) * 30;
    const hh = String(Math.min(23, Math.floor(minRest / 60))).padStart(2, "0");
    const mm = String(minRest % 60).padStart(2, "0");
    $("novo-ag-hora").value = `${hh}:${mm}`;
    $("novo-ag-desconto").value = "0";
    $("novo-ag-observacao").value = "";
    $("novo-ag-encaixe").checked = false;

    preencherSelectServicosNovoAg();
    abrirModal("modal-novo-agendamento");
    $("novo-ag-nome").focus();
  }

  async function salvarNovoAgendamentoManual() {
    if (!barbeariaAtual?.id || operacaoEmAndamento) return;
    $("erro-modal-novo-ag").textContent = "";

    const nome = $("novo-ag-nome").value.trim();
    const telefone = $("novo-ag-telefone").value.trim();
    const servSel = $("novo-ag-servico").value;
    const servico = servSel === "__outro__" ? $("novo-ag-servico-outro").value.trim() : servSel;
    const valor = Number(String($("novo-ag-valor").value || "0").replace(",", "."));
    const desconto = Number(String($("novo-ag-desconto").value || "0").replace(",", "."));
    const barbeiroId = $("novo-ag-barbeiro")?.value || null;
    const data = $("novo-ag-data").value;
    const hora = $("novo-ag-hora").value;
    const encaixe = Boolean($("novo-ag-encaixe")?.checked);
    const observacao = $("novo-ag-observacao")?.value.trim() || "";

    if (!nome) {
      $("erro-modal-novo-ag").textContent = "Informe o nome do cliente.";
      return;
    }
    if (!servico) {
      $("erro-modal-novo-ag").textContent = "Informe ou selecione o serviço.";
      return;
    }
    if (!data || !hora) {
      $("erro-modal-novo-ag").textContent = "Informe data e horário válidos.";
      return;
    }
    if (Number.isNaN(valor) || valor < 0 || Number.isNaN(desconto) || desconto < 0) {
      $("erro-modal-novo-ag").textContent = "Valores de serviço e desconto inválidos.";
      return;
    }

    const btn = $("btn-salvar-novo-ag");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminCriarAgendamentoRpc(
        barbeariaAtual.id,
        {
          cliente_nome: nome,
          cliente_telefone: telefone,
          servico,
          data,
          hora,
          valor_servico: valor,
          desconto,
          barbeiro_id: barbeiroId,
          permitir_encaixe: encaixe,
          observacao
        },
        sessaoToken
      );

      if (!res?.ok) {
        $("erro-modal-novo-ag").textContent = res?.erro || "Não foi possível registrar o agendamento.";
        return;
      }

      fecharModalNovoAgendamento();
      aviso.ok(`Agendamento registrado para ${nome} (${formatarDataBr(data)} às ${hora}).`);
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      $("erro-modal-novo-ag").textContent = "Falha de rede ao registrar agendamento: " + (err?.message || "tente novamente.");
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  function abrirHistoricoModal(telLimpo) {
    const filtroStatus = $("filtro-status-historico").value || "todos";
    const agsCliente = agendamentosLista.filter((ag) =>
      limparTelefone(agTelefone(ag)) === telLimpo &&
      (filtroStatus === "todos" || normalizarStatus(ag.status) === filtroStatus)
    );
    const cli = clientesLista.find((c) => c.telefone_limpo === telLimpo);

    $("titulo-modal-historico").textContent = `Histórico — ${cli?.nome || (agsCliente[0] && agNome(agsCliente[0])) || "Cliente"}`;
    $("subtitulo-modal-historico").textContent = `Telefone: ${cli?.telefone || (agsCliente[0] && agTelefone(agsCliente[0])) || telLimpo}`;

    $("corpo-modal-historico").innerHTML = agsCliente.length
      ? agsCliente.map((ag) => {
          const hr = agHora(ag);
          const barbNome = nomeBarbeiroAgendamento(ag);
          const fp = rotuloFormaPagamento(ag.forma_pagamento);
          return `<tr>
            <td><strong>${escaparHtml(agData(ag))}</strong> ${hr ? `• ${escaparHtml(hr)}` : ""}</td>
            <td><div>${escaparHtml(agServico(ag))}</div><div class="muted">Barbeiro: ${escaparHtml(barbNome)}</div></td>
            <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong>${fp ? `<div class="muted">${escaparHtml(fp)}</div>` : ""}</td>
            <td>${badgeStatusHtml(ag.status)}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="4" class="muted">Sem registros para o filtro selecionado.</td></tr>`;
    abrirModal("modal-historico");
  }

  function renderizarTabelaClientes() {
    if (window.AdminRecursos?.renderizarClientesEReativacao) {
      window.AdminRecursos.renderizarClientesEReativacao({
        barbeariaAtual,
        clientesLista,
        agendamentosLista
      });
    }
  }

  function renderizarTabelaServicos() {
    const tbody = $("corpo-tabela-servicos");
    if (!tbody) return;

    tbody.innerHTML = servicosLista.length
      ? servicosLista.map((srv) => {
          const preco = srv.valor ?? srv.preco ?? 0;
          const duracao = Math.max(15, Number(srv.duracao_minutos ?? 30));
          return `
            <tr>
              <td><strong>${escaparHtml(srv.nome)}</strong></td>
              <td><strong>R$ ${formatarMoeda(preco)}</strong><div class="muted">${duracao} min</div></td>
              <td>
                <div class="row-acoes">
                  <button class="btn btn-sm" type="button" data-acao="editar" data-id="${escaparAttr(srv.id)}">Editar</button>
                  <button class="btn btn-del btn-sm" type="button" data-acao="excluir" data-id="${escaparAttr(srv.id)}">Excluir</button>
                </div>
              </td>
            </tr>`;
        }).join("")
      : (typeof estadoVazioHtml === "function"
          ? estadoVazioHtml({
              colspan: 3,
              icone: "scissors",
              titulo: "Nenhum serviço cadastrado",
              descricao: "Adicione seu primeiro corte ou combo acima para exibir aos clientes."
            })
          : `<tr><td colspan="3" class="muted">Nenhum serviço cadastrado ainda. Adicione acima para aparecer no agendamento.</td></tr>`);
  }

  async function adicionarServico(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();
    if (!barbeariaAtual?.id) return aviso.erro("Selecione uma barbearia antes de adicionar um serviço.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso.erro("Assinatura inativa ou pendente. Regularize para cadastrar serviços.");
    }

    const nome = $("nome-servico-input").value.trim();
    const valor = Number(String($("valor-servico-input").value).replace(",", "."));
    const duracao = Math.max(15, Number($("duracao-servico-input")?.value || 30));
    if (!nome || Number.isNaN(valor) || valor < 0) return aviso.erro("Informe um nome válido e um valor maior ou igual a zero.");

    const btn = $("btn-adicionar-servico");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarServicoRpc(barbeariaAtual.id, null, nome, Number(valor.toFixed(2)), sessaoToken, duracao);
      if (!res?.ok) {
        aviso.erro("Erro ao salvar serviço: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }

      $("nome-servico-input").value = "";
      $("valor-servico-input").value = "";
      if ($("duracao-servico-input")) $("duracao-servico-input").value = "30";
      aviso.ok(`Serviço "${nome}" (R$ ${formatarMoeda(valor)} • ${duracao} min) adicionado.`);
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de rede ao salvar serviço: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  function abrirModalServico(id) {
    const srv = servicosLista.find((item) => String(item.id) === String(id));
    if (!srv) return;
    servicoEmEdicao = srv;
    $("edit-servico-nome").value = srv.nome;
    $("edit-servico-valor").value = String(srv.valor ?? srv.preco ?? "");
    if ($("edit-servico-duracao")) {
      $("edit-servico-duracao").value = String(Math.max(15, Number(srv.duracao_minutos ?? 30)));
    }
    $("erro-modal-servico").textContent = "";
    abrirModal("modal-servico");
    $("edit-servico-nome").focus();
  }

  async function salvarServicoEditado() {
    if (!servicoEmEdicao || operacaoEmAndamento) return;
    const nome = $("edit-servico-nome").value.trim();
    const valor = Number(String($("edit-servico-valor").value).replace(",", "."));
    const duracao = Math.max(15, Number($("edit-servico-duracao")?.value || 30));
    if (!nome || Number.isNaN(valor) || valor < 0) {
      $("erro-modal-servico").textContent = "Informe um nome válido e um valor maior ou igual a zero.";
      return;
    }

    aviso.limpar();
    const btn = $("btn-salvar-servico");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarServicoRpc(barbeariaAtual.id, servicoEmEdicao.id, nome, Number(valor.toFixed(2)), sessaoToken, duracao);
      if (!res?.ok) {
        $("erro-modal-servico").textContent = "Erro ao atualizar serviço: " + (res?.erro || "operação recusada.");
        return;
      }
      fecharModalServico();
      aviso.ok(`Serviço "${nome}" atualizado para R$ ${formatarMoeda(valor)} (${duracao} min).`);
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      $("erro-modal-servico").textContent = "Falha de rede ao atualizar serviço: " + (err?.message || "tente novamente.");
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  async function removerServico(id) {
    if (operacaoEmAndamento) return;
    if (!window.confirm("Deseja remover este serviço do agendamento?")) return;
    aviso.limpar();
    operacaoEmAndamento = true;

    try {
      const res = await adminExcluirServicoRpc(barbeariaAtual.id, id, sessaoToken);
      if (!res?.ok) {
        aviso.erro("Erro ao excluir serviço: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }
      aviso.ok("Serviço removido com sucesso.");
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de rede ao excluir serviço: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
    }
  }

  function atualizarInfoVencimento(loja) {
    const el = $("info-vencimento-admin");
    if (!el || !loja) return;

    const planoNome = rotuloPlano(planoDaLoja(loja));
    if (lojaEmTrial(loja) && !trialExpirado(loja)) {
      const diasTrial = diasRestantesTrial(loja);
      el.textContent = `Teste Grátis (${planoNome}): resta(m) ${diasTrial} dia(s) • válido até ${formatarDataBr(loja.trial_fim)}`;
      el.style.color = diasTrial <= 2 ? "var(--warn)" : "var(--ok)";
      return;
    }

    if (trialExpirado(loja)) {
      el.textContent = `Teste Grátis de 7 dias expirado${loja.trial_fim ? ` em ${formatarDataBr(loja.trial_fim)}` : ""}`;
      el.style.color = "var(--err)";
      return;
    }

    const venc = loja.assinatura_ate || loja.data_vencimento || loja.vencimento_mensalidade || null;
    if (!venc) {
      el.textContent = `${planoNome} • Aguardando ativação`;
      el.style.color = "";
      return;
    }
    const dias = diasEntre(obterTempoBrasilia().isoDate, String(venc).slice(0, 10));
    if (dias < 0) {
      el.textContent = `${planoNome} vencido em ${formatarDataBr(venc)} (${Math.abs(dias)} dia(s) em atraso)`;
      el.style.color = "var(--err)";
    } else if (dias <= 7) {
      el.textContent = `${planoNome} • Vencimento próximo: ${formatarDataBr(venc)} (em ${dias} dia(s))`;
      el.style.color = "var(--warn)";
    } else {
      el.textContent = `${planoNome} ativo até ${formatarDataBr(venc)} (${dias} dia(s) restantes)`;
      el.style.color = "var(--ok)";
    }
  }

  function atualizarBannerTrialEStatus(loja) {
    const banner = $("banner-trial-admin");
    if (!banner) return;
    if (!loja) {
      banner.classList.add("hidden");
      return;
    }

    const plano = planoDaLoja(loja);
    const badge = $("badge-plano-banner");
    const titulo = $("texto-banner-trial-titulo");
    const detalhe = $("texto-banner-trial-detalhe");
    const btn = $("btn-banner-assinar-upgrade");
    const vencimento = loja.assinatura_ate || loja.data_vencimento || loja.vencimento_mensalidade || null;
    const diasVencimento = vencimento
      ? diasEntre(obterTempoBrasilia().isoDate, String(vencimento).slice(0, 10))
      : null;
    const diasRestantes = lojaEmTrial(loja) && !trialExpirado(loja)
      ? diasRestantesTrial(loja)
      : diasVencimento;
    const mostrarAviso = Number.isFinite(diasRestantes) && diasRestantes >= 0 && diasRestantes <= 3;

    banner.classList.toggle("hidden", !mostrarAviso);
    if (!mostrarAviso) return;

    if (badge) {
      badge.textContent = rotuloPlano(plano);
      badge.className = plano === "premium" ? "badge-plano-premium" : "badge-plano-basico";
    }

    banner.classList.remove("banner-trial-expirado", "banner-trial-ativo", "banner-plano-ativo");

    if (lojaEmTrial(loja) && !trialExpirado(loja)) {
      const dias = diasRestantes;
      banner.classList.add("banner-trial-ativo");
      if (titulo) {
        titulo.textContent = dias === 1 ? "Teste Grátis: resta 1 dia" : `Teste Grátis: restam ${dias} dias`;
      }
      if (detalhe) {
        detalhe.textContent = `Você está avaliando o ${rotuloPlano(plano)} até ${formatarDataBr(loja.trial_fim)}.`;
      }
      if (btn) {
        btn.textContent = "Renovar Agora";
      }
      return;
    }

    if (assinaturaLiberada(loja)) {
      const dtRef = vencimento;
      banner.classList.add("banner-plano-ativo");
      if (titulo) {
        titulo.textContent = diasRestantes === 1
          ? `${rotuloPlano(plano)}: resta 1 dia`
          : `${rotuloPlano(plano)}: restam ${diasRestantes} dias`;
      }
      if (detalhe) {
        detalhe.textContent = dtRef
          ? `Assinatura válida até ${formatarDataBr(dtRef)}. Renove para evitar interrupções.`
          : "Assinatura regularizada e agendamentos online liberados.";
      }
      if (btn) {
        btn.textContent = "Renovar Agora";
      }
      return;
    }
  }

  function aplicarRecursosPorPlano(loja) {
    const ehPremium = lojaEhPremium(loja);
    const liberado = assinaturaLiberada(loja);

    document.querySelectorAll("[data-badge-premium]").forEach((el) => {
      el.classList.toggle("hidden", ehPremium);
    });

    // 1. Faturamento avançado e comissões
    $("lock-premium-faturamento")?.classList.toggle("hidden", ehPremium);
    $("card-metric-comissoes")?.classList.toggle("recurso-premium-bloqueado", !ehPremium);
    $("card-metric-liquida")?.classList.toggle("recurso-premium-bloqueado", !ehPremium);
    $("card-metric-pagamentos")?.classList.toggle("recurso-premium-bloqueado", !ehPremium);
    const btnExp = $("btn-exportar-relatorio");
    if (btnExp) {
      btnExp.textContent = ehPremium ? "Exportar CSV" : "Exportar CSV (Premium)";
    }

    // 2. Encaixe manual e alertas sonoros inteligentes
    $("lock-premium-agenda")?.classList.toggle("hidden", ehPremium);
    const btnNovoAg = $("btn-abrir-novo-agendamento");
    if (btnNovoAg) {
      btnNovoAg.textContent = ehPremium ? "+ Novo Agendamento / Encaixe" : "+ Encaixe Manual (Premium)";
    }
    atualizarBotaoSomAlerta();

    // 3. Limite de barbeiros (até 2 no Plano Básico) e trava da equipe
    const qtdBarbeiros = barbeirosLista.length;
    const limiteAtingido = !ehPremium && qtdBarbeiros >= 2;
    const badgeLimite = $("badge-limite-barbeiros");
    if (badgeLimite) {
      badgeLimite.textContent = ehPremium
        ? `${qtdBarbeiros} barbeiro(s) • Ilimitado (Premium)`
        : `${qtdBarbeiros} de 2 barbeiros (Plano Básico)`;
      badgeLimite.className = ehPremium ? "badge-plano-premium" : "badge-plano-basico";
    }
    $("lock-premium-equipe")?.classList.toggle("hidden", ehPremium);
    if ($("titulo-lock-equipe") && $("texto-lock-equipe")) {
      if (limiteAtingido) {
        $("titulo-lock-equipe").textContent = "Limite de 2 barbeiros atingido no Plano Básico";
        $("texto-lock-equipe").textContent =
          "Faça upgrade para o Plano Premium para cadastrar barbeiros ilimitados, escala individual e comissões automáticas.";
      } else {
        $("titulo-lock-equipe").textContent = "Comissões automáticas, escala individual e barbeiros ilimitados";
        $("texto-lock-equipe").textContent =
          "No Plano Básico você pode cadastrar até 2 barbeiros. Faça upgrade para liberar equipe ilimitada, comissões detalhadas e pausa de almoço/folgas.";
      }
    }

    const travarFormBarb = !liberado || limiteAtingido;
    ["nome-barbeiro-input", "telefone-barbeiro-input", "comissao-barbeiro-input", "especialidade-barbeiro-input"].forEach((id) => {
      if ($(id)) $(id).disabled = travarFormBarb;
    });
    if ($("btn-adicionar-barbeiro")) {
      $("btn-adicionar-barbeiro").disabled = operacaoEmAndamento || !liberado || limiteAtingido;
      $("btn-adicionar-barbeiro").textContent = limiteAtingido ? "Limite de 2 atingido (Upgrade)" : "+ Adicionar Barbeiro";
    }

    // 4. Perfil público completo (Maps, Instagram e Logo)
    $("lock-premium-perfil")?.classList.toggle("hidden", ehPremium);
    $("bloco-perfil-completo-premium")?.classList.toggle("recurso-premium-bloqueado", !ehPremium);
    ["perfil-maps-url", "perfil-instagram", "perfil-logo-arquivo", "perfil-logo-url", "btn-limpar-logo-perfil"].forEach((id) => {
      if ($(id)) $(id).disabled = !ehPremium;
    });
  }

  function verificarLiberacaoBarbearia(loja) {
    const boxAviso = $("aviso-assinatura");
    const areaOp = $("area-operacional-admin");
    atualizarInfoVencimento(loja);
    atualizarBannerTrialEStatus(loja);

    if (!loja) {
      boxAviso.classList.add("hidden");
      areaOp.classList.add("hidden");
      fecharBloqueioAssinatura();
      return false;
    }

    const liberado = assinaturaLiberada(loja);
    boxAviso.classList.toggle("hidden", liberado);
    areaOp.classList.toggle("hidden", !liberado);
    if (!liberado) {
      abrirBloqueioAssinatura();
      const precoBasico = obterPrecoPlanoAdmin("basico");
      const precoPremium = obterPrecoPlanoAdmin("premium");
      const emTrialVencido = trialExpirado(loja);
      if ($("titulo-aviso-assinatura")) {
        $("titulo-aviso-assinatura").textContent = emTrialVencido
          ? "Seu Teste Grátis de 7 dias expirou:"
          : "Assinatura vencida ou pendente:";
      }
      $("texto-aviso-assinatura").textContent =
        (emTrialVencido
          ? `O período gratuito da barbearia "${loja.nome}" chegou ao fim e novos agendamentos foram pausados. `
          : `A barbearia "${loja.nome}" precisa ativar ou renovar a assinatura para liberar o painel e os agendamentos. `) +
        `Escolha Plano Básico (R$ ${formatarMoeda(precoBasico)}/mês) ou Plano Premium (R$ ${formatarMoeda(precoPremium)}/mês) via PIX para liberar na hora.`;
    }
    aplicarRecursosPorPlano(loja);
    if (liberado) fecharBloqueioAssinatura();
    return liberado;
  }

  function sincronizarContextoPixAdmin() {
    window.AdminPix?.configurar({
      obterLoja: () => barbeariaAtual,
      obterEmail: () => sessaoEmail,
      obterPrecoPlano: obterPrecoPlanoAdmin,
      carregarPlanos: carregarPlanosConfigAdmin,
      recarregarDados: () => carregarDadosBarbeariaAtual()
    });
  }

  async function verificarStatusPixAdmin(exibirPendente = false) {
    sincronizarContextoPixAdmin();
    return window.AdminPix?.verificarStatus(exibirPendente);
  }

  async function gerarPixParaPlanoModal(planoCodigo) {
    sincronizarContextoPixAdmin();
    return window.AdminPix?.gerarParaPlano(planoCodigo);
  }

  async function abrirModalPixRenovacao(planoPreferido = null) {
    sincronizarContextoPixAdmin();
    return window.AdminPix?.abrirModalPix(planoPreferido);
  }

  function filtrarAgendaLista() {
    const periodo = $("filtro-agenda-periodo")?.value || "todos";
    const barbFiltro = $("filtro-agenda-barbeiro")?.value || "todos";
    const busca = String($("filtro-agenda-busca")?.value || "").trim().toLowerCase();
    const bsb = obterTempoBrasilia();
    const amanha = diaSeguinte(bsb.isoDate);

    return agendamentosLista.filter((ag) => {
      const dt = agData(ag);
      const st = normalizarStatus(ag.status);
      if (periodo === "hoje" && dt !== bsb.isoDate) return false;
      if (periodo === "amanha" && dt !== amanha) return false;
      if (periodo === "pendentes" && st !== "pendente") return false;

      if (barbFiltro !== "todos") {
        if (barbFiltro === "sem_barbeiro") {
          if (ag.barbeiro_id) return false;
        } else if (String(ag.barbeiro_id || "") !== String(barbFiltro)) {
          return false;
        }
      }

      if (busca) {
        const alvo = `${agNome(ag)} ${agTelefone(ag)} ${agServico(ag)} ${nomeBarbeiroAgendamento(ag)} ${ag.observacao || ""}`.toLowerCase();
        if (!alvo.includes(busca)) return false;
      }
      return true;
    });
  }

  function verificarNovosAgendamentosPendentes(silencioso) {
    const pendentes = (agendamentosLista || []).filter((ag) => normalizarStatus(ag.status) === "pendente");
    const idsAtuais = new Set(pendentes.map((ag) => String(ag.id)));

    if (!agendaInicialCarregada) {
      idsPendentesConhecidos = idsAtuais;
      agendaInicialCarregada = true;
      return;
    }

    const novos = pendentes.filter((ag) => !idsPendentesConhecidos.has(String(ag.id)));
    idsPendentesConhecidos = idsAtuais;

    if (!ehPlanoPremiumAtivo()) return;

    if (silencioso && novos.length > 0) {
      const primeiro = novos[0];
      const msg = novos.length === 1
        ? `${agNome(primeiro)} agendou ${agServico(primeiro)} para ${formatarDataBr(agData(primeiro))} às ${agHora(primeiro)}.`
        : `${novos.length} novos agendamentos recebidos! Último: ${agNome(primeiro)} às ${agHora(primeiro)}.`;
      if ($("texto-alerta-novo-agendamento")) $("texto-alerta-novo-agendamento").textContent = msg;
      $("alerta-novo-agendamento")?.classList.remove("hidden");
      if (somAlertaAtivo()) tocarAlertaNovoAgendamento();
    }
  }

  function renderizarTabelaAgendamentos() {
    const tbody = $("corpo-tabela-agendamentos");
    if (!tbody) return;

    const filtrados = filtrarAgendaLista();

    tbody.innerHTML = filtrados.length
      ? filtrados.map((ag) => {
          const valorServico = agValorBase(ag);
          const valorFinal = Number(ag.valor_final ?? Math.max(0, valorServico - Number(ag.desconto ?? 0)));
          const st = normalizarStatus(ag.status);
          const dtHora = [formatarDataBr(agData(ag)), agHora(ag)].filter(Boolean).join(" • ");
          const barbNome = nomeBarbeiroAgendamento(ag);
          const comissaoVal = valorComissaoAgendamento(ag, valorFinal);
          const fpTxt = rotuloFormaPagamento(ag.forma_pagamento);
          const ehEncaixe = String(ag.origem || "").toLowerCase() === "encaixe";
          const id = escaparAttr(ag.id);
          const zap = normalizarWhatsappBr(agTelefone(ag));

          const msgZap = encodeURIComponent(
            `Olá ${agNome(ag)}, confirmando seu horário na *${barbeariaAtual?.nome || "barbearia"}*:\n` +
            `• Serviço: *${agServico(ag)}*\n` +
            `• Data: *${formatarDataBr(agData(ag))}* às *${agHora(ag)}*\n` +
            `• Barbeiro: *${barbNome}*`
          );

          const msgLembrete = encodeURIComponent(
            `Olá ${agNome(ag)}! Passando para lembrar do seu horário na *${barbeariaAtual?.nome || "barbearia"}* ` +
            `em *${formatarDataBr(agData(ag))}* às *${agHora(ag)}* (${agServico(ag)} com ${barbNome}). Te esperamos lá!`
          );

          return `
            <tr>
              <td>
                <strong>${escaparHtml(agNome(ag))}</strong>
                <div class="muted">${escaparHtml(mascararTelefone(agTelefone(ag)))}</div>
                ${ehEncaixe ? `<span class="badge badge-warn" style="margin-top:4px;">Encaixe</span>` : ""}
              </td>
              <td>
                <div>${escaparHtml(agServico(ag))}</div>
                <div class="muted">${escaparHtml(dtHora)}</div>
                ${ag.observacao ? `<div class="muted">Obs.: ${escaparHtml(ag.observacao)}</div>` : ""}
              </td>
              <td>
                <div><strong>${escaparHtml(barbNome)}</strong></div>
                <div class="muted">Comissão: R$ ${formatarMoeda(comissaoVal)}</div>
              </td>
              <td>
                <strong>R$ ${formatarMoeda(valorFinal)}</strong>
                ${fpTxt ? `<div class="muted">Pago: ${escaparHtml(fpTxt)}</div>` : ""}
              </td>
              <td>${badgeStatusHtml(st)}</td>
              <td>
                <div class="row-acoes">
                  ${st !== "finalizado" ? `<button class="btn btn-ok btn-sm" type="button" data-acao="finalizar" data-id="${id}">Finalizar</button>` : ""}
                  ${st === "pendente" ? `<button class="btn btn-warn btn-sm" type="button" data-acao="faltou" data-id="${id}">Faltou</button>` : ""}
                  ${st !== "cancelado" && st !== "faltou" ? `<button class="btn btn-del btn-sm" type="button" data-acao="cancelar" data-id="${id}">Cancelar</button>` : ""}
                  <button class="btn btn-sec btn-sm" type="button" data-acao="desconto" data-id="${id}">Editar / Desconto</button>
                  ${zap ? `<a class="btn btn-whats btn-sm" href="https://wa.me/${zap}?text=${msgZap}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ""}
                  ${zap && st === "pendente" ? `<a class="btn btn-sec btn-sm" href="https://wa.me/${zap}?text=${msgLembrete}" target="_blank" rel="noopener noreferrer">Lembrar</a>` : ""}
                </div>
              </td>
            </tr>`;
        }).join("")
      : (typeof estadoVazioHtml === "function"
          ? estadoVazioHtml({
              colspan: 6,
              icone: "calendar",
              titulo: "Nenhum agendamento encontrado",
              descricao: "Ajuste os filtros acima ou crie um novo encaixe manual."
            })
          : `<tr><td colspan="6" class="muted">Nenhum agendamento encontrado para os filtros selecionados.</td></tr>`);
  }

  async function carregarDadosBarbeariaAtual({ silencioso = false } = {}) {
    if (!barbeariaAtual?.id || carregandoDadosAdmin) return;
    carregandoDadosAdmin = true;
    const btnRecarregar = $("btn-recarregar-admin");
    const btnErroRecarregar = $("btn-recarregar-erro-admin");
    if (!silencioso) {
      if (btnRecarregar) btnRecarregar.disabled = true;
      if (btnErroRecarregar) btnErroRecarregar.disabled = true;
    }

    try {
      const sbClient = obterClienteSupabase();
      if (!sessaoToken && sbClient?.auth?.getSession) {
        const { data: sessionData, error: sessionError } = await sbClient.auth.getSession().catch((err) => ({
          data: null,
          error: err
        }));
        if (sessionError || !sessionData?.session?.user) {
          console.warn("[admin] Query protegida cancelada: sessão Supabase/Auth ausente", {
            code: sessionError?.code ?? null,
            status: sessionError?.status ?? null,
            message: sessionError?.message ?? "Nenhuma sessão ativa"
          });
          $("subtitulo-barbearia").textContent = "Entrar";
          if (!silencioso) {
            alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: false, obrigatoria: false, recuperacao: false });
          }
          return;
        }
      }
      const [res] = await Promise.all([
        adminCarregarDadosRpc(barbeariaAtual.id, sessaoToken),
        carregarPlanosConfigAdmin(),
        window.AdminCaixa ? window.AdminCaixa.carregarDespesas(barbeariaAtual.id, sessaoToken) : Promise.resolve([])
      ]);
      if (!res?.ok) {
        console.warn("[admin] Falha ao carregar dados da barbearia", {
          barbeariaId: barbeariaAtual.id,
          status: res?.status ?? null,
          code: res?.code ?? null,
          message: res?.erro || "Resposta RPC sem sucesso"
        });
        const erroTecnico = `code: ${res?.code || "SEM_CODE"} | status: ${res?.status ?? "N/A"} | message: ${res?.erro || res?.message || "Erro desconhecido"}`;
        if (/expirada|não autorizada/i.test(res?.erro || "")) {
          await sairDoPainel();
          aviso.erro("Sua sessão expirou. Faça login novamente.");
          return;
        }
        if (!silencioso) aviso.erro(erroTecnico);
        $("corpo-tabela-agendamentos").innerHTML = `
          <tr><td colspan="6">
            <div class="agenda-load-error">
              <strong>Não foi possível carregar os agendamentos</strong>
              <p class="muted">A consulta não foi concluída. Tente novamente.</p>
              <button type="button" class="btn btn-sec btn-sm" data-acao="recarregar-agenda">Recarregar Dados</button>
            </div>
          </td></tr>`;
        return;
      }

      if (res.barbearia) barbeariaAtual = res.barbearia;
      barbeirosLista = Array.isArray(res.barbeiros) ? res.barbeiros : [];
      servicosLista = Array.isArray(res.servicos) ? res.servicos : [];
      agendamentosLista = Array.isArray(res.agendamentos) ? res.agendamentos : [];
      clientesLista = Array.isArray(res.clientes) ? res.clientes : [];
      ultimoRefreshAutoMs = Date.now();

      verificarNovosAgendamentosPendentes(silencioso);

      const linkAgendamento = $("link-agendamento");
      if (linkAgendamento && barbeariaAtual?.slug) {
        linkAgendamento.href = linkPagina("index.html", barbeariaAtual.slug);
      }
      $("subtitulo-barbearia").textContent = barbeariaAtual.nome || "Barbearia";
      if (!silencioso) {
        carregarCamposHorarios();
        carregarCamposPerfil();
      }

      if (verificarLiberacaoBarbearia(barbeariaAtual)) {
        preencherSelectsBarbeiros();
        renderizarTabelaServicos();
        renderizarTabelaAgendamentos();
        renderizarTabelaClientes();
        atualizarRelatoriosEComissoes();
      }
    } catch (err) {
      console.error("Erro ao carregar painel admin:", err);
      console.warn("[admin] Exceção no fetch protegido", {
        status: err?.status ?? null,
        code: err?.code ?? null,
        message: err?.message || String(err)
      });
      if (!silencioso) {
        aviso.erro(`code: ${err?.code || "SEM_CODE"} | status: ${err?.status ?? "N/A"} | message: ${err?.message || "Falha de rede ao carregar dados do painel."}`);
      }
      $("corpo-tabela-agendamentos").innerHTML = `
        <tr><td colspan="6">
          <div class="agenda-load-error">
            <strong>Não foi possível carregar os agendamentos</strong>
            <p class="muted">Verifique sua conexão e tente novamente.</p>
            <button type="button" class="btn btn-sec btn-sm" data-acao="recarregar-agenda">Recarregar Dados</button>
          </div>
        </td></tr>`;
    } finally {
      carregandoDadosAdmin = false;
      if (!silencioso) {
        if (btnRecarregar) btnRecarregar.disabled = false;
        if (btnErroRecarregar) btnErroRecarregar.disabled = false;
      }
    }
  }

  function preencherSeletorApenasVinculada(loja) {
    const seletor = $("seletor-barbearia");
    seletor.innerHTML = `<option value="${escaparAttr(loja.id)}">${escaparHtml(loja.nome)} (${escaparHtml(loja.slug)})</option>`;
    seletor.value = loja.id;
  }

  function urlIndicaRecuperacaoSenha() {
    const hash = String(window.location.hash || "").toLowerCase();
    const search = String(window.location.search || "").toLowerCase();
    return hash.includes("type=recovery") || search.includes("type=recovery");
  }

  function limparUrlPosRecuperacao() {
    try {
      const url = new URL(window.location.href);
      ["type", "code", "token_hash", "error", "error_code", "error_description"].forEach((k) => {
        url.searchParams.delete(k);
      });
      url.hash = "";
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch (_) {}
  }

  function abrirModoRecuperacaoSenha(session = null) {
    if (session?.user?.email) {
      emailRecuperacaoAuth = normalizarEmail(session.user.email);
    }
    $("subtitulo-barbearia").textContent = "Recuperar senha";
    alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: true, obrigatoria: false, recuperacao: true });
    setTimeout(() => $("nova-senha-barbeiro")?.focus(), 40);
  }

  async function realizarLoginBarbeiro(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();

    const email = normalizarEmail($("login-email-barbeiro").value);
    const senha = $("login-senha-barbeiro").value;
    const slugParam = lerSlugDaUrl();

    if (!email || !emailValido(email)) return aviso.erro("Informe um e-mail válido.");
    if (!senha) return aviso.erro("Informe sua senha ou senha provisória.");
    if (window.AppSistema?.ehMasterEmail(email)) {
      return aviso.erro("E-mail ou senha inválidos para esta barbearia.");
    }

    const btn = $("btn-entrar-admin");
    const textoOriginalBtn = btn.textContent || "Entrar no Painel";
    operacaoEmAndamento = true;
    btn.disabled = true;
    btn.textContent = "Autenticando...";

    try {
      const sbClient = obterClienteSupabase();
      if (!sbClient?.auth || typeof sbClient.auth.signInWithPassword !== "function") {
        return aviso.erro("Supabase Auth indisponível neste ambiente.");
      }
      const { data: authData, error: authErr } = await sbClient.auth.signInWithPassword({ email, password: senha });
      if (authErr || !authData?.session?.user) {
        return aviso.erro("E-mail ou senha inválidos para o acesso da barbearia.");
      }

      const lojaProp = typeof window.buscarBarbeariaPropriaSupabase === "function"
        ? await window.buscarBarbeariaPropriaSupabase(email, slugParam)
        : null;
      if (!lojaProp) {
        await sbClient.auth.signOut().catch(() => {});
        return aviso.erro(slugParam
          ? "Este e-mail não está vinculado à barbearia deste link."
          : "Nenhuma barbearia vinculada a este e-mail.");
      }

      const superAdmin = typeof window.usuarioEhSuperAdmin === "function"
        ? await window.usuarioEhSuperAdmin(authData.session.user)
        : false;
      const ownerId = String(lojaProp.owner_id || "");
      const authUserId = String(authData.session.user.id || "");
      if (!superAdmin && (!ownerId || ownerId !== authUserId)) {
        await sbClient.auth.signOut().catch(() => {});
        return aviso.erro("Este usuário não é dono autorizado desta barbearia.");
      }

      const stLoja = String(lojaProp.status || "").toLowerCase().trim();
      const stAss = String(lojaProp.status_assinatura || "").toLowerCase().trim();
      const bloqueadaOuCancelada = ["cancelada", "cancelado", "bloqueada", "bloqueado", "suspensa", "suspenso"].includes(stLoja) ||
        ["cancelado", "cancelada", "suspenso", "bloqueado"].includes(stAss);
      if (bloqueadaOuCancelada) {
        await sbClient.auth.signOut().catch(() => {});
        return aviso.erro("Esta barbearia encontra-se bloqueada ou cancelada. Contate o suporte da plataforma.");
      }

      barbeariaAtual = lojaProp;
      sessaoToken = null;
      sessaoEmail = email;
      senhaAtualTemporaria = "";
      idsPendentesConhecidos = new Set();
      agendaInicialCarregada = false;

      const manterConectado = Boolean($("manter-conectado-admin")?.checked);
      salvarSessao({
        email,
        lojaId: barbeariaAtual.id,
        slug: barbeariaAtual.slug,
        token: null,
        authSupabase: true
      }, manterConectado);

      preencherSeletorApenasVinculada(barbeariaAtual);
      const precisaTrocar = Boolean(barbeariaAtual.precisa_trocar_senha);
      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: precisaTrocar, obrigatoria: precisaTrocar });
      $("subtitulo-barbearia").textContent = barbeariaAtual.nome || "Barbearia";
      if (!precisaTrocar) {
        await carregarDadosBarbeariaAtual();
        aviso.ok(`Bem-vindo ao painel da ${barbeariaAtual.nome}.`);
      } else {
        $("subtitulo-barbearia").textContent = barbeariaAtual.nome || "Barbearia";
        aviso.ok("Login realizado. Defina sua nova senha abaixo.");
      }
      return;
    } catch (err) {
      console.error("Erro no login da barbearia:", err);
      aviso.erro("Falha de conexão ao autenticar. Verifique sua internet e tente novamente.");
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
      btn.textContent = textoOriginalBtn;
    }
  }

  async function atualizarSenhaPainelOuAuth(novaSenha, confirmarSenha, { emRecuperacao = false } = {}) {
    if (!novaSenha || novaSenha.length < 6) {
      return { ok: false, erro: "A nova senha deve ter pelo menos 6 caracteres." };
    }
    if (novaSenha !== confirmarSenha) {
      return { ok: false, erro: "A confirmação da nova senha não confere." };
    }

    const sbClient = obterClienteSupabase();
    let sessaoAuthAtiva = false;
    if (sbClient?.auth && typeof sbClient.auth.getSession === "function") {
      const { data: sessionData } = await sbClient.auth.getSession().catch(() => ({ data: null }));
      sessaoAuthAtiva = Boolean(sessionData?.session?.user);
    }

    let authUserRetornado = null;
    let authAtualizada = false;

    if (emRecuperacao) {
      if (!sbClient?.auth || typeof sbClient.auth.updateUser !== "function") {
        return { ok: false, erro: "Cliente de autenticação indisponível." };
      }
      const { data, error } = await sbClient.auth.updateUser({ password: novaSenha });
      if (error) {
        return { ok: false, erro: "Não foi possível atualizar sua senha: " + error.message };
      }
      authUserRetornado = data?.user || null;
      authAtualizada = true;
      return { ok: true, authAtualizada, user: authUserRetornado };
    }

    if (sessaoAuthAtiva && sbClient?.auth && typeof sbClient.auth.updateUser === "function") {
      const { data, error } = await sbClient.auth.updateUser({ password: novaSenha });
      if (error) {
        return { ok: false, erro: "Erro ao atualizar senha no Supabase Auth: " + error.message };
      }
      authUserRetornado = data?.user || null;
      authAtualizada = true;

      if (barbeariaAtual?.id || barbeariaAtual?.slug) {
        const atualizarBarbeariaPorIdentificador =
          typeof window.atualizarBarbeariaPorIdentificador === "function"
            ? window.atualizarBarbeariaPorIdentificador
            : null;
        if (!atualizarBarbeariaPorIdentificador) {
          return { ok: false, erro: "Serviço de atualização da barbearia indisponível." };
        }
        const { data: barbeariaAtualizada, error: erroBarbearia } =
          await atualizarBarbeariaPorIdentificador(
            barbeariaAtual.id,
            barbeariaAtual.slug,
            { precisa_trocar_senha: false, senha_provisoria: null }
          );
        if (erroBarbearia) {
          return {
            ok: false,
            erro: "Senha atualizada no login, mas não foi possível confirmar a troca na barbearia. Verifique as permissões (RLS): " + erroBarbearia.message
          };
        }
        if (!barbeariaAtualizada) {
          return {
            ok: false,
            erro: "Senha atualizada no login, mas o Supabase não confirmou a atualização da barbearia."
          };
        }
        barbeariaAtual.precisa_trocar_senha = false;
        barbeariaAtual.senha_provisoria = null;
      }
    }

    if (!authAtualizada) {
      return { ok: false, erro: "Sessão expirada. Faça login novamente para alterar sua senha." };
    }

    return { ok: true, authAtualizada, rpcAtualizada: false, user: authUserRetornado };
  }

  async function salvarNovaSenha(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();

    const emRecuperacao = Boolean(emModoRecuperacaoAdmin);
    if (!emRecuperacao && !barbeariaAtual) {
      return aviso.erro("Nenhuma barbearia autenticada.");
    }

    const novaSenha = $("nova-senha-barbeiro").value;
    const confirmarSenha = $("confirmar-nova-senha-barbeiro").value;

    const btn = $("btn-salvar-nova-senha");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await atualizarSenhaPainelOuAuth(novaSenha, confirmarSenha, { emRecuperacao });
      if (!res?.ok) {
        return aviso.erro(res?.erro || "Não foi possível salvar a nova senha.");
      }

      $("form-troca-senha-barbeiro").reset();

      if (emRecuperacao) {
        limparUrlPosRecuperacao();
        emModoRecuperacaoAdmin = false;

        const emailUser = normalizarEmail(res.user?.email || emailRecuperacaoAuth);
        const slugParam = lerSlugDaUrl();
        const lojaProp = typeof window.buscarBarbeariaPropriaSupabase === "function"
          ? await window.buscarBarbeariaPropriaSupabase(emailUser, slugParam)
          : null;

        const stLojaRec = String(lojaProp?.status || "").toLowerCase().trim();
        const stAssRec = String(lojaProp?.status_assinatura || "").toLowerCase().trim();
        const podeEntrarRec = lojaProp &&
          !["cancelada", "cancelado", "bloqueada", "bloqueado", "suspensa", "suspenso"].includes(stLojaRec) &&
          !["cancelado", "cancelada", "suspenso", "bloqueado"].includes(stAssRec);
        if (podeEntrarRec) {
          const atualizarBarbeariaPorIdentificador =
            typeof window.atualizarBarbeariaPorIdentificador === "function"
              ? window.atualizarBarbeariaPorIdentificador
              : null;
          if (!atualizarBarbeariaPorIdentificador) {
            aviso.erro("Serviço de atualização da barbearia indisponível.");
            return;
          }
          const { data: barbeariaAtualizadaRec, error: erroBarbeariaRec } =
            await atualizarBarbeariaPorIdentificador(
              lojaProp.id,
              lojaProp.slug,
              { precisa_trocar_senha: false, senha_provisoria: null }
            );
          if (erroBarbeariaRec) {
            aviso.erro("Senha atualizada no login, mas não foi possível confirmar a troca na barbearia. Verifique as permissões (RLS): " + erroBarbeariaRec.message);
            return;
          }
          if (!barbeariaAtualizadaRec) {
            aviso.erro("Senha atualizada no login, mas o Supabase não confirmou a atualização da barbearia.");
            return;
          }

          barbeariaAtual = lojaProp;
          barbeariaAtual.precisa_trocar_senha = false;
          barbeariaAtual.senha_provisoria = null;
          sessaoToken = null;
          sessaoEmail = emailUser;
          senhaAtualTemporaria = novaSenha;
          idsPendentesConhecidos = new Set();
          agendaInicialCarregada = false;

          salvarSessao({
            email: emailUser,
            lojaId: barbeariaAtual.id,
            slug: barbeariaAtual.slug,
            token: null,
            authSupabase: true
          });

          preencherSeletorApenasVinculada(barbeariaAtual);
          alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: false, obrigatoria: false, recuperacao: false });
          await carregarDadosBarbeariaAtual();
          aviso.ok("Nova senha definida com sucesso! Acesso liberado ao painel.");
        } else {
          if (sbClient?.auth && typeof sbClient.auth.signOut === "function") {
            await sbClient.auth.signOut().catch(() => {});
          }
          if ($("login-email-barbeiro") && emailUser) $("login-email-barbeiro").value = emailUser;
          $("subtitulo-barbearia").textContent = "Entrar";
          alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: false, obrigatoria: false, recuperacao: false });
          aviso.ok("Nova senha definida com sucesso! Faça login com sua nova senha.");
        }
        return;
      }

      senhaAtualTemporaria = "";

      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: false, obrigatoria: false, recuperacao: false });
      await carregarDadosBarbeariaAtual();
      aviso.ok("Senha alterada com sucesso.");
    } catch (err) {
      aviso.erro("Falha de rede ao alterar senha: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  async function salvarNovaSenhaPerfil(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();

    if (!barbeariaAtual) return aviso.erro("Nenhuma barbearia autenticada.");

    const novaSenha = $("perfil-nova-senha")?.value || "";
    const confirmarSenha = $("perfil-confirmar-nova-senha")?.value || "";
    const btn = $("btn-salvar-senha-perfil");
    operacaoEmAndamento = true;
    if (btn) btn.disabled = true;

    try {
      const res = await atualizarSenhaPainelOuAuth(novaSenha, confirmarSenha, { emRecuperacao: false });
      if (!res?.ok) {
        return aviso.erro(res?.erro || "Não foi possível alterar sua senha.");
      }

      senhaAtualTemporaria = "";
      $("form-alterar-senha-perfil")?.reset();
      $("form-alterar-senha-perfil")?.classList.add("hidden");
      aviso.ok("Sua senha foi atualizada com sucesso.");
    } catch (err) {
      aviso.erro("Falha de rede ao alterar senha: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      if (btn) btn.disabled = false;
    }
  }

  async function sairDoPainel() {
    aviso.limpar();
    pararPollingPixAdmin();
    window.AdminRecursos?.fecharModalQrCode();
    window.AdminCaixa?.limpar();
    emModoRecuperacaoAdmin = false;
    emailRecuperacaoAuth = "";
    try {
      if (sessaoToken) {
        await encerrarSessaoBarbeariaRpc(sessaoToken);
      }
      const sbClient = obterClienteSupabase();
      if (sbClient?.auth && typeof sbClient.auth.signOut === "function") {
        await sbClient.auth.signOut().catch(() => {});
      }
    } catch (_) {}

    limparSessaoSalva();
    barbeariaAtual = null;
    sessaoToken = null;
    sessaoEmail = "";
    senhaAtualTemporaria = "";
    barbeirosLista = [];
    servicosLista = [];
    agendamentosLista = [];
    clientesLista = [];
    idsPendentesConhecidos = new Set();
    agendaInicialCarregada = false;
    $("alerta-novo-agendamento")?.classList.add("hidden");
    $("form-login-barbeiro").reset();
    $("form-alterar-senha-perfil")?.reset();
    $("form-alterar-senha-perfil")?.classList.add("hidden");
    $("subtitulo-barbearia").textContent = "Entrar";
    alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: false, obrigatoria: false, recuperacao: false });
  }

  async function restaurarSessaoSeValida() {
    const slugParam = lerSlugDaUrl();
    if (slugParam) {
      $("descricao-login-barbearia").textContent =
        `Entre com o e-mail cadastrado e a senha da barbearia vinculada ao identificador "${slugParam}".`;
    }

    if (emModoRecuperacaoAdmin || urlIndicaRecuperacaoSenha()) {
      const sbClient = obterClienteSupabase();
      const { data } = sbClient?.auth?.getSession
        ? await sbClient.auth.getSession().catch(() => ({ data: null }))
        : { data: null };
      abrirModoRecuperacaoSenha(data?.session || null);
      return;
    }

    const sessao = lerSessaoSalva();
    if (!sessao?.lojaId || sessao.authSupabase !== true) {
      alternarVisibilidadeSecoes({ autenticado: false });
      return;
    }

    try {
      const sbClient = obterClienteSupabase();
      const { data } = sbClient?.auth?.getSession
        ? await sbClient.auth.getSession().catch(() => ({ data: null }))
        : { data: null };
      const authUser = data?.session?.user;
      if (!authUser) {
        limparSessaoSalva();
        alternarVisibilidadeSecoes({ autenticado: false });
        return;
      }

      const lojaProp = typeof window.buscarBarbeariaPropriaSupabase === "function"
        ? await window.buscarBarbeariaPropriaSupabase(sessao.email || authUser.email, slugParam || sessao.slug)
        : null;
      if (!lojaProp || String(lojaProp.id) !== String(sessao.lojaId)) {
        limparSessaoSalva();
        alternarVisibilidadeSecoes({ autenticado: false });
        return;
      }

      const superAdmin = typeof window.usuarioEhSuperAdmin === "function"
        ? await window.usuarioEhSuperAdmin(authUser)
        : false;
      if (!superAdmin && String(lojaProp.owner_id || "") !== String(authUser.id)) {
        limparSessaoSalva();
        await sbClient.auth.signOut().catch(() => {});
        alternarVisibilidadeSecoes({ autenticado: false });
        return;
      }

      if (slugParam && String(lojaProp.slug || "").toLowerCase() !== String(slugParam).toLowerCase()) {
        limparSessaoSalva();
        alternarVisibilidadeSecoes({ autenticado: false });
        aviso.erro("Faça login para acessar esta unidade específica.");
        return;
      }

      barbeariaAtual = lojaProp;
      sessaoToken = null;
      sessaoEmail = sessao.email || "";
      idsPendentesConhecidos = new Set();
      agendaInicialCarregada = false;

      preencherSeletorApenasVinculada(barbeariaAtual);
      const precisaTrocar = Boolean(lojaProp.precisa_trocar_senha);
      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: precisaTrocar, obrigatoria: precisaTrocar });
      $("subtitulo-barbearia").textContent = barbeariaAtual.nome || "Barbearia";

      if (!precisaTrocar) {
        await carregarDadosBarbeariaAtual();
      } else {
        $("subtitulo-barbearia").textContent = barbeariaAtual.nome || "Barbearia";
      }
    } catch (err) {
      console.warn("Falha ao restaurar sessão:", err);
      alternarVisibilidadeSecoes({ autenticado: false });
      aviso.erro("Não foi possível verificar sua sessão agora devido a uma falha de rede.");
    }
  }

  async function solicitarNovaSenhaAdmin(event) {
    if (event) event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();

    const emailRecuperar = normalizarEmail($("recuperar-email-barbeiro")?.value || $("login-email-barbeiro")?.value);
    if (!emailRecuperar || !emailValido(emailRecuperar)) {
      return aviso.erro("Informe um e-mail cadastrado válido da barbearia para receber o link de redefinição.");
    }

    const sbClient = obterClienteSupabase();
    if (!sbClient?.auth || typeof sbClient.auth.resetPasswordForEmail !== "function") {
      return aviso.erro("Serviço de recuperação de senha indisponível no momento.");
    }

    const btn = $("btn-enviar-esqueci-senha-admin") || $("btn-esqueci-senha-admin");
    operacaoEmAndamento = true;
    if (btn) btn.disabled = true;

    try {
      const redirectTo = window.location.origin + "/admin.html";
      const { error } = await sbClient.auth.resetPasswordForEmail(emailRecuperar, { redirectTo });
      if (error) {
        return aviso.erro("Não foi possível enviar o e-mail de recuperação: " + error.message);
      }

      if ($("login-email-barbeiro")) $("login-email-barbeiro").value = emailRecuperar;
      alternarBoxEsqueciSenhaAdmin(false);
      aviso.ok(
        `Link de redefinição enviado para ${emailRecuperar}. Verifique sua caixa de entrada e também a pasta de Spam.`
      );
    } catch (err) {
      aviso.erro("Falha de conexão ao solicitar redefinição de senha.");
    } finally {
      operacaoEmAndamento = false;
      if (btn) btn.disabled = false;
    }
  }

  $("form-login-barbeiro").addEventListener("submit", realizarLoginBarbeiro);
  $("btn-esqueci-senha-admin")?.addEventListener("click", () => {
    aviso.limpar();
    alternarBoxEsqueciSenhaAdmin(true);
  });
  $("btn-voltar-login-admin")?.addEventListener("click", () => {
    aviso.limpar();
    alternarBoxEsqueciSenhaAdmin(false);
  });
  $("box-esqueci-senha-admin")?.addEventListener("submit", solicitarNovaSenhaAdmin);
  $("form-troca-senha-barbeiro").addEventListener("submit", salvarNovaSenha);
  $("form-alterar-senha-perfil")?.addEventListener("submit", salvarNovaSenhaPerfil);
  $("btn-toggle-alterar-senha-perfil")?.addEventListener("click", () => {
    aviso.limpar();
    const form = $("form-alterar-senha-perfil");
    if (!form) return;
    form.classList.toggle("hidden");
    if (!form.classList.contains("hidden")) {
      $("perfil-nova-senha")?.focus();
    }
  });
  $("btn-cancelar-senha-perfil")?.addEventListener("click", () => {
    $("form-alterar-senha-perfil")?.reset();
    $("form-alterar-senha-perfil")?.classList.add("hidden");
  });
  $("btn-sair-admin").addEventListener("click", sairDoPainel);

  $("btn-exportar-dados-admin")?.addEventListener("click", () => {
    if (!barbeariaAtual?.id) {
      $("status-lgpd-admin").textContent = "Nenhuma barbearia vinculada foi encontrada.";
      return;
    }
    const dados = {
      exportado_em: new Date().toISOString(),
      barbearia: barbeariaAtual,
      barbeiros: barbeirosLista,
      servicos: servicosLista,
      agendamentos: agendamentosLista,
      clientes: clientesLista
    };
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dados-${String(barbeariaAtual.slug || barbeariaAtual.id)}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    $("status-lgpd-admin").textContent = "Exportação preparada e iniciada.";
  });

  $("btn-solicitar-exclusao-admin")?.addEventListener("click", async () => {
    if (!barbeariaAtual?.id) {
      $("status-lgpd-admin").textContent = "Nenhuma barbearia vinculada foi encontrada.";
      return;
    }
    if (!window.confirm("Solicitar exclusão da conta da barbearia? A solicitação será enviada para análise no Master; os dados não serão apagados automaticamente.")) return;
    const payload = {
      barbearia_id: barbeariaAtual.id,
      titulo: "Solicitação de exclusão LGPD",
      mensagem: `Solicitação de exclusão da conta da barbearia ${barbeariaAtual.nome || barbeariaAtual.id}.`,
      categoria: "lgpd",
      lida: false,
      criado_em: new Date().toISOString()
    };
    try {
      const { error } = await window.inserirCentralNotificacao(payload);
      if (error) throw error;
      $("status-lgpd-admin").textContent = "Solicitação registrada na Central de Notificações do Master.";
    } catch (err) {
      $("status-lgpd-admin").textContent = "Não foi possível registrar a solicitação: " + (err?.message || "tente novamente.");
    }
  });

  $("btn-solicitar-anonimizacao-cliente")?.addEventListener("click", async () => {
    if (!barbeariaAtual?.id) {
      $("status-lgpd-admin").textContent = "Nenhuma barbearia vinculada foi encontrada.";
      return;
    }
    const telefone = window.prompt("Informe o telefone do cliente que deseja excluir ou anonimizar:");
    if (!telefone) return;
    const motivo = window.prompt("Motivo da solicitação (opcional):") || "Solicitação LGPD do titular";
    const payload = {
      barbearia_id: barbeariaAtual.id,
      titulo: "Solicitação de exclusão/anonimização de cliente",
      mensagem: `Barbearia ${barbeariaAtual.nome || barbeariaAtual.id} solicita análise LGPD do telefone ${telefone}. Motivo: ${motivo}`,
      categoria: "lgpd",
      lida: false,
      criado_em: new Date().toISOString()
    };
    try {
      const { error } = await window.inserirCentralNotificacao(payload);
      if (error) throw error;
      $("status-lgpd-admin").textContent = "Solicitação de exclusão/anonimização do cliente registrada para análise.";
    } catch (err) {
      $("status-lgpd-admin").textContent = "Não foi possível registrar a solicitação: " + (err?.message || "tente novamente.");
    }
  });

  $("btn-abrir-troca-senha").addEventListener("click", () => {
    aviso.limpar();
    alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: true, obrigatoria: false });
  });

  $("btn-cancelar-troca-senha").addEventListener("click", async () => {
    aviso.limpar();
    if (emModoRecuperacaoAdmin) {
      emModoRecuperacaoAdmin = false;
      limparUrlPosRecuperacao();
      const sbClient = obterClienteSupabase();
      await sbClient?.auth?.signOut().catch(() => {});
      $("form-troca-senha-barbeiro")?.reset();
      $("subtitulo-barbearia").textContent = "Entrar";
      alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: false, obrigatoria: false, recuperacao: false });
      return;
    }
    alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: false, obrigatoria: false });
    await carregarDadosBarbeariaAtual();
  });

  $("seletor-barbearia").addEventListener("change", async () => {
    if (!barbeariaAtual) return;
    idsPendentesConhecidos = new Set();
    agendaInicialCarregada = false;
    preencherSeletorApenasVinculada(barbeariaAtual);
    aviso.limpar();
    await carregarDadosBarbeariaAtual();
  });

  $("btn-abrir-renovacao-pix")?.addEventListener("click", () => abrirModalPixRenovacao(null));
  $("btn-premium-pix-agenda")?.addEventListener("click", () => abrirModalPixRenovacao(null));
  $("btn-renovar-pix-bloqueio")?.addEventListener("click", () => abrirModalPixRenovacao(null));
  $("btn-banner-assinar-upgrade")?.addEventListener("click", () => {
    window.location.href = "./planos.html";
  });
  $("btn-bloqueio-renovar-pix")?.addEventListener("click", () => {
    fecharBloqueioAssinatura();
    abrirModalPixRenovacao(null);
  });
  $("btn-pix-plano-basico")?.addEventListener("click", () => gerarPixParaPlanoModal("basico"));
  $("btn-pix-plano-premium")?.addEventListener("click", () => gerarPixParaPlanoModal("premium"));
  document.addEventListener("click", (e) => {
    const btnUpgrade = e.target.closest('button[data-acao="upgrade-premium"]');
    if (!btnUpgrade) return;
    if (barbeiroEmEdicao) fecharModalBarbeiro();
    abrirModalPixRenovacao("premium");
  });
  $("btn-fechar-pix-admin")?.addEventListener("click", fecharModalPixAdmin);
  $("btn-verificar-pix-admin")?.addEventListener("click", async () => {
    const btn = $("btn-verificar-pix-admin");
    if (btn) btn.disabled = true;
    try {
      await verificarStatusPixAdmin(true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
  $("btn-copiar-pix-admin")?.addEventListener("click", async () => {
    const codigo = $("admin-pix-copia-cola")?.textContent?.trim() || "";
    if (!codigo) return;
    const btn = $("btn-copiar-pix-admin");
    try {
      await navigator.clipboard.writeText(codigo);
      btn.textContent = "PIX Copiado!";
      setTimeout(() => { btn.textContent = "Copiar PIX Copia e Cola"; }, 2200);
    } catch (_) {
      window.prompt("Copie o código PIX:", codigo);
    }
  });
  $("btn-copiar-chave-pix-admin")?.addEventListener("click", async () => {
    const chave = PLANO?.pixChave || $("admin-pix-chave")?.textContent || "";
    if (!chave || chave === "-") return;
    const btn = $("btn-copiar-chave-pix-admin");
    try {
      await navigator.clipboard.writeText(chave);
      btn.textContent = "Chave Copiada!";
      setTimeout(() => { btn.textContent = "Copiar Chave PIX"; }, 2200);
    } catch (_) {
      window.prompt("Copie a chave PIX:", chave);
    }
  });

  $("btn-toggle-som-admin")?.addEventListener("click", () => {
    if (barbeariaAtual && !ehPlanoPremiumAtivo()) {
      aviso.erro("Alertas sonoros em tempo real são exclusivos do Plano Premium.");
      abrirModalPixRenovacao("premium");
      return;
    }
    const proximo = !somAlertaAtivo();
    try {
      localStorage.setItem(CHAVE_SOM_ALERTA, proximo ? "1" : "0");
    } catch (_) {}
    atualizarBotaoSomAlerta();
    if (proximo) tocarAlertaNovoAgendamento();
  });
  $("btn-dispensar-alerta-agenda")?.addEventListener("click", () => {
    $("alerta-novo-agendamento")?.classList.add("hidden");
  });

  $("btn-abrir-novo-agendamento")?.addEventListener("click", abrirModalNovoAgendamento);
  $("btn-fechar-novo-ag")?.addEventListener("click", fecharModalNovoAgendamento);
  $("btn-salvar-novo-ag")?.addEventListener("click", salvarNovoAgendamentoManual);
  $("novo-ag-servico")?.addEventListener("change", () => {
    const sel = $("novo-ag-servico");
    const opt = sel.options[sel.selectedIndex];
    $("box-novo-ag-servico-outro")?.classList.toggle("hidden", sel.value !== "__outro__");
    if ($("novo-ag-valor") && opt) {
      $("novo-ag-valor").value = Number(opt.getAttribute("data-valor") || 0).toFixed(2);
    }
  });

  $("btn-fechar-finalizar")?.addEventListener("click", fecharModalFinalizar);
  $("btn-confirmar-finalizar")?.addEventListener("click", confirmarFinalizacaoModal);

  $("form-perfil-barbearia")?.addEventListener("submit", salvarPerfilBarbearia);
  $("perfil-logo-url")?.addEventListener("input", (e) => atualizarPreviewLogoPerfil(e.target.value));
  $("btn-limpar-logo-perfil")?.addEventListener("click", () => {
    if ($("perfil-logo-url")) $("perfil-logo-url").value = "";
    if ($("perfil-logo-arquivo")) $("perfil-logo-arquivo").value = "";
    atualizarPreviewLogoPerfil("");
  });
  $("perfil-logo-arquivo")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    aviso.limpar();
    try {
      const dataUrl = await comprimirLogoParaDataUrl(file);
      if ($("perfil-logo-url")) $("perfil-logo-url").value = dataUrl;
      atualizarPreviewLogoPerfil(dataUrl);
      aviso.ok("Logo carregada! Clique em 'Salvar Perfil da Barbearia' para publicar.");
    } catch (err) {
      aviso.erro(err?.message || "Não foi possível processar esta imagem.");
    }
  });

  $("filtro-periodo-relatorio")?.addEventListener("change", atualizarRelatoriosEComissoes);
  $("filtro-barbeiro-relatorio")?.addEventListener("change", atualizarRelatoriosEComissoes);
  $("btn-exportar-relatorio")?.addEventListener("click", exportarRelatorioCsv);
  $("btn-exportar-clientes-csv")?.addEventListener("click", exportarClientesCsv);
  $("btn-exportar-tudo-csv")?.addEventListener("click", exportarTudoCsv);
  $("btn-imprimir-relatorio")?.addEventListener("click", () => window.print());

  $("btn-compartilhar-whatsapp")?.addEventListener("click", () => {
    const linkAgendamento = $("link-agendamento");
    const url = barbeariaAtual?.slug
      ? linkPagina("index.html", barbeariaAtual.slug, true)
      : (linkAgendamento?.href || "");
    if (!url) return aviso.erro("Link público da barbearia indisponível.");
    const mensagem = `Olá! Agende seu horário online na ${barbeariaAtual?.nome || "nossa barbearia"} de forma rápida pelo link: ${url}`;
    const popup = window.open(`https://wa.me/?text=${encodeURIComponent(mensagem)}`, "_blank", "noopener,noreferrer");
    if (popup) popup.opener = null;
  });

  $("form-novo-barbeiro")?.addEventListener("submit", adicionarBarbeiro);
  $("btn-fechar-barbeiro")?.addEventListener("click", fecharModalBarbeiro);
  $("btn-salvar-barbeiro")?.addEventListener("click", salvarBarbeiroEditado);

  $("form-horarios-barbearia")?.addEventListener("submit", salvarHorariosBarbearia);

  $("filtro-agenda-periodo")?.addEventListener("change", renderizarTabelaAgendamentos);
  $("filtro-agenda-barbeiro")?.addEventListener("change", renderizarTabelaAgendamentos);
  $("filtro-agenda-busca")?.addEventListener("input", renderizarTabelaAgendamentos);

  $("form-novo-servico").addEventListener("submit", adicionarServico);
  $("filtro-cliente-admin").addEventListener("input", renderizarTabelaClientes);
  $("filtro-status-historico").addEventListener("change", renderizarTabelaClientes);
  $("btn-recarregar-admin").addEventListener("click", async () => {
    await carregarDadosBarbeariaAtual();
  });
  $("btn-recarregar-erro-admin")?.addEventListener("click", async () => {
    await carregarDadosBarbeariaAtual();
  });

  $("select-barbeiro-agendamento")?.addEventListener("change", atualizarResumoModal);
  $("tipo-desconto").addEventListener("change", atualizarResumoModal);
  $("valor-entrada-desconto").addEventListener("input", atualizarResumoModal);
  $("btn-fechar-modal").addEventListener("click", fecharModalDesconto);
  $("btn-salvar-desconto").addEventListener("click", salvarDescontoNoBanco);
  $("btn-fechar-historico").addEventListener("click", fecharHistoricoModal);
  $("btn-fechar-servico").addEventListener("click", fecharModalServico);
  $("btn-salvar-servico").addEventListener("click", salvarServicoEditado);

  $("corpo-tabela-barbeiros")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    if (btn.dataset.acao === "editar-barbeiro") abrirModalBarbeiro(btn.dataset.id);
    else if (btn.dataset.acao === "excluir-barbeiro") removerBarbeiro(btn.dataset.id);
  });

  $("corpo-tabela-agendamentos").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    const { acao, id } = btn.dataset;
    if (acao === "recarregar-agenda") {
      carregarDadosBarbeariaAtual();
    } else if (acao === "finalizar") abrirModalFinalizarAgendamento(id);
    else if (acao === "faltou") {
      if (window.confirm("Confirmar que este cliente faltou ao horário? O horário voltará a ficar disponível.")) {
        alterarStatusAgendamento(id, "faltou");
      }
    } else if (acao === "cancelar") {
      if (window.confirm("Confirmar o cancelamento deste agendamento?")) {
        alterarStatusAgendamento(id, "cancelado");
      }
    } else if (acao === "desconto") {
      abrirModalDesconto(id);
    }
  });

  $("corpo-tabela-servicos").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    if (btn.dataset.acao === "editar") abrirModalServico(btn.dataset.id);
    else if (btn.dataset.acao === "excluir") removerServico(btn.dataset.id);
  });

  $("corpo-tabela-clientes")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    const acao = btn.dataset.acao;
    if (acao === "historico") {
      abrirHistoricoModal(btn.dataset.tel);
    } else if (acao === "resgatar-fidelidade") {
      const tel = btn.dataset.tel;
      const nome = btn.dataset.nome || "este cliente";
      if (!tel || !barbeariaAtual?.id) return;
      if (!window.confirm(`Confirmar resgate do prêmio de fidelidade para ${nome}?`)) return;
      btn.disabled = true;
      try {
        const res = await adminResgatarFidelidadeCliente(barbeariaAtual.id, tel, sessaoToken);
        if (!res?.ok) {
          aviso.erro(res?.erro || "Não foi possível registrar o resgate.");
          return;
        }
        const cli = clientesLista.find((c) => limparTelefone(c.telefone_limpo || c.telefone) === limparTelefone(tel));
        if (cli) cli.fidelidade_resgates = Number(res.fidelidade_resgates || 0);
        aviso.ok(`Prêmio de fidelidade resgatado para ${nome}!`);
        renderizarTabelaClientes();
      } catch (err) {
        aviso.erro("Falha ao registrar resgate: " + (err?.message || "tente novamente."));
      } finally {
        btn.disabled = false;
      }
    }
  });

  $("btn-ver-clientes-sumidos")?.addEventListener("click", () => {
    if ($("filtro-status-historico")) {
      $("filtro-status-historico").value = "sumidos_30";
      renderizarTabelaClientes();
    }
  });

  $("form-nova-despesa")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!window.AdminCaixa) return;
    await window.AdminCaixa.salvarNovaDespesa({
      barbeariaAtual,
      sessaoToken,
      aviso,
      onAtualizar: atualizarRelatoriosEComissoes
    });
  });

  $("corpo-tabela-despesas")?.addEventListener("click", async (e) => {
    const btn = e.target.closest('button[data-acao="excluir-despesa"]');
    if (!btn || !window.AdminCaixa) return;
    if (!window.confirm("Confirmar exclusão desta despesa do fechamento de caixa?")) return;
    await window.AdminCaixa.excluirDespesa({
      barbeariaAtual,
      sessaoToken,
      id: btn.dataset.id,
      aviso,
      onAtualizar: atualizarRelatoriosEComissoes
    });
  });

  $("btn-add-data-bloqueada")?.addEventListener("click", () => {
    window.AdminRecursos?.adicionarDataBloqueada(aviso);
  });
  $("btn-add-hora-bloqueada")?.addEventListener("click", () => {
    window.AdminRecursos?.adicionarHoraBloqueada(aviso);
  });
  ["lista-chips-datas-bloqueadas", "lista-chips-horas-bloqueadas"].forEach((idCont) => {
    $(idCont)?.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-chip-tipo]");
      if (!btn) return;
      window.AdminRecursos?.removerChipBloqueio(btn.dataset.chipTipo, btn.dataset.chipValor);
    });
  });

  $("form-fidelidade-barbearia")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!window.AdminRecursos) return;
    await window.AdminRecursos.salvarFidelidadeBarbearia({
      barbeariaAtual,
      sessaoToken,
      aviso,
      onSalvo: (novoCfg) => {
        if (barbeariaAtual) barbeariaAtual.horarios_funcionamento = novoCfg;
        renderizarTabelaClientes();
      }
    });
  });

  $("btn-abrir-qrcode-admin")?.addEventListener("click", () => {
    if (!barbeariaAtual?.slug) {
      aviso.erro("Carregue sua barbearia primeiro para gerar o QR Code.");
      return;
    }
    window.AdminRecursos?.abrirModalQrCode(barbeariaAtual);
  });
  $("btn-fechar-qrcode")?.addEventListener("click", () => window.AdminRecursos?.fecharModalQrCode());
  $("btn-baixar-qrcode-png")?.addEventListener("click", () => window.AdminRecursos?.baixarQrCodePng());
  $("btn-imprimir-qrcode")?.addEventListener("click", () => window.AdminRecursos?.imprimirCartazQrCode());
  $("btn-copiar-link-qrcode")?.addEventListener("click", () => window.AdminRecursos?.copiarLinkQrCode());

  const sidebarLinksAdmin = Array.from(document.querySelectorAll(".sidebar-nav-link"));
  sidebarLinksAdmin.forEach((link) => {
    link.addEventListener("click", () => {
      sidebarLinksAdmin.forEach((item) => item.classList.remove("ativo"));
      link.classList.add("ativo");
      if (window.innerWidth <= 960 && typeof link.scrollIntoView === "function") {
        link.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    });
  });

  const btnCopiarAdmin = $("btn-copiar-link-admin");
  const linkAgAdmin = $("link-agendamento");
  if (btnCopiarAdmin && linkAgAdmin) {
    btnCopiarAdmin.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(linkAgAdmin.href);
        const original = btnCopiarAdmin.textContent;
        btnCopiarAdmin.textContent = "Link Copiado!";
        setTimeout(() => { btnCopiarAdmin.textContent = original; }, 2200);
      } catch (_) {
        aviso.ok("Link de agendamento: " + linkAgAdmin.href);
      }
    });
  }

  [
    ["modal-desconto", fecharModalDesconto],
    ["modal-finalizar-agendamento", fecharModalFinalizar],
    ["modal-novo-agendamento", fecharModalNovoAgendamento],
    ["modal-pix-renovacao", fecharModalPixAdmin],
    ["modal-qrcode-loja", () => window.AdminRecursos?.fecharModalQrCode()],
    ["modal-historico", fecharHistoricoModal],
    ["modal-servico", fecharModalServico],
    ["modal-barbeiro", fecharModalBarbeiro]
  ].forEach(([id, fechar]) => {
    $(id)?.addEventListener("click", (e) => { if (e.target.id === id) fechar(); });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharModalDesconto();
      fecharModalFinalizar();
      fecharModalNovoAgendamento();
      fecharModalPixAdmin();
      window.AdminRecursos?.fecharModalQrCode();
      fecharHistoricoModal();
      fecharModalServico();
      fecharModalBarbeiro();
    }
  });

  function podeAtualizarAgendaAutomaticamente() {
    const pixAberto = Boolean(window.AdminPix?.estaAberto());
    const qrAberto = Boolean(window.AdminRecursos?.estaModalQrAberto());
    return Boolean(
      barbeariaAtual?.id &&
      !trocaSenhaObrigatoria &&
      !operacaoEmAndamento &&
      !agendamentoEmEdicao &&
      !agendamentoParaFinalizar &&
      !servicoEmEdicao &&
      !barbeiroEmEdicao &&
      !modalNovoAgAberto &&
      !pixAberto &&
      !qrAberto &&
      document.visibilityState !== "hidden"
    );
  }

  setInterval(() => {
    if (podeAtualizarAgendaAutomaticamente()) {
      carregarDadosBarbeariaAtual({ silencioso: true });
    }
  }, 45000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && podeAtualizarAgendaAutomaticamente() && (Date.now() - ultimoRefreshAutoMs) > 10000) {
      carregarDadosBarbeariaAtual({ silencioso: true });
    }
    if (!document.hidden && window.AdminPix?.estaAberto()) {
      verificarStatusPixAdmin(false);
    }
  });

  const sbAuthAdmin = obterClienteSupabase();
  if (sbAuthAdmin?.auth && typeof sbAuthAdmin.auth.onAuthStateChange === "function") {
    sbAuthAdmin.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && urlIndicaRecuperacaoSenha())) {
        abrirModoRecuperacaoSenha(session);
      }
    });
  }

  if (urlIndicaRecuperacaoSenha()) {
    emModoRecuperacaoAdmin = true;
  }

  sincronizarContextoPixAdmin();
  window.AdminCaixa?.definirDataPadrao();
  atualizarBotaoSomAlerta();
  restaurarSessaoSeValida();
})();
