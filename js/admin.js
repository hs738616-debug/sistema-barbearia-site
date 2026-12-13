/* ==========================================================================
   admin.js — Painel exclusivo de cada barbearia (autenticação segura via RPC,
   isolamento por loja, assinatura ativa, faturamento, comissões, barbeiros,
   horários, serviços, agendamentos, clientes, histórico e tratamento de falhas)
   ========================================================================== */
(function () {
  "use strict";

  const CHAVE_SESSAO_BARBEIRO = "barbearia_admin_sessao_v1";

  let barbeariaAtual = null;
  let sessaoToken = null;
  let sessaoEmail = "";
  let senhaAtualTemporaria = "";
  let barbeirosLista = [];
  let servicosLista = [];
  let agendamentosLista = [];
  let clientesLista = [];
  let agendamentoEmEdicao = null;
  let servicoEmEdicao = null;
  let barbeiroEmEdicao = null;
  let trocaSenhaObrigatoria = false;
  let operacaoEmAndamento = false;
  let carregandoDadosAdmin = false;
  let ultimoRefreshAutoMs = 0;

  const aviso = criarFeedback("feedback-admin", "erro-admin");

  function normalizarEmail(email) {
    return String(email || "").trim().toLowerCase();
  }

  function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));
  }

  function obterClienteSupabase() {
    return window.db || window.sb || null;
  }

  function lerSessaoSalva() {
    try {
      const rawLocal = localStorage.getItem(CHAVE_SESSAO_BARBEIRO);
      if (rawLocal) return JSON.parse(rawLocal);
      const rawSession = sessionStorage.getItem(CHAVE_SESSAO_BARBEIRO);
      if (rawSession) {
        localStorage.setItem(CHAVE_SESSAO_BARBEIRO, rawSession);
        return JSON.parse(rawSession);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function salvarSessao(dados) {
    const serializado = JSON.stringify({
      email: dados.email,
      lojaId: dados.lojaId,
      slug: dados.slug,
      token: dados.token
    });
    try {
      localStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
    } catch (_) {}
    try {
      sessionStorage.setItem(CHAVE_SESSAO_BARBEIRO, serializado);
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

  function alternarVisibilidadeSecoes({ autenticado, trocarSenha = false, obrigatoria = false }) {
    trocaSenhaObrigatoria = Boolean(obrigatoria);
    $("secao-login-admin").classList.toggle("hidden", autenticado);
    $("secao-troca-senha-admin").classList.toggle("hidden", !(autenticado && trocarSenha));
    $("conteudo-autenticado-admin").classList.toggle("hidden", !(autenticado && !trocarSenha));
    $("btn-sair-admin").classList.toggle("hidden", !autenticado);
    $("btn-abrir-troca-senha").classList.toggle("hidden", !autenticado || trocarSenha);
    $("btn-cancelar-troca-senha").classList.toggle("hidden", obrigatoria);
    if (!autenticado) {
      alternarBoxEsqueciSenhaAdmin(false);
    }

    if (autenticado && trocarSenha) {
      $("descricao-troca-senha").textContent = obrigatoria
        ? "Você entrou com a senha provisória autorizada pelo Master. Defina sua nova senha para liberar o painel."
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
        ? "Informe o e-mail cadastrado da barbearia para enviar uma solicitação de nova senha provisória ao administrador Master."
        : slugParam
          ? `Entre com o e-mail cadastrado e a senha da barbearia vinculada ao identificador "${slugParam}".`
          : "Entre com o e-mail cadastrado e a senha (ou senha provisória autorizada pelo Master) da barbearia vinculada a este link.";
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

  function fecharModalDesconto() { agendamentoEmEdicao = null; fecharModal("modal-desconto"); }
  function fecharHistoricoModal() { fecharModal("modal-historico"); }
  function fecharModalServico() { servicoEmEdicao = null; fecharModal("modal-servico"); }
  function fecharModalBarbeiro() { barbeiroEmEdicao = null; fecharModal("modal-barbeiro"); }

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
    let qtdCancelados = 0;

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

        const bId = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
        if (bId && statsPorBarbeiro.has(bId)) {
          const item = statsPorBarbeiro.get(bId);
          item.atendimentos += 1;
          item.faturamento += valorFinal;
          item.comissao += com;
        }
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
      $("metric-status-resumo").textContent = `${qtdPendentes} pendente(s) • ${qtdCancelados} cancelado(s)`;
    }

    renderizarTabelaBarbeiros(Array.from(statsPorBarbeiro.values()));
  }

  function renderizarTabelaBarbeiros(statsLista) {
    const tbody = $("corpo-tabela-barbeiros");
    if (!tbody) return;

    if (!statsLista.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">Nenhum barbeiro cadastrado nesta barbearia ainda.</td></tr>`;
      return;
    }

    tbody.innerHTML = statsLista.map((st) => {
      const id = escaparAttr(st.id);
      const badgeAtivo = st.ativo
        ? `<span class="badge-status badge-finalizado">Ativo</span>`
        : `<span class="badge-status badge-cancelado">Inativo</span>`;

      return `
        <tr>
          <td>
            <strong>${escaparHtml(st.nome)}</strong> ${badgeAtivo}
            <div class="muted">${escaparHtml(st.especialidade)} • ${escaparHtml(st.telefone)}</div>
          </td>
          <td><strong>${formatarMoeda(st.comissaoPct)}%</strong></td>
          <td><strong>${st.atendimentos}</strong></td>
          <td><strong>R$ ${formatarMoeda(st.faturamento)}</strong></td>
          <td><strong style="color:var(--warn);">R$ ${formatarMoeda(st.comissao)}</strong></td>
          <td>
            <div class="row-acoes">
              <button class="btn btn-sm" type="button" data-acao="editar-barbeiro" data-id="${id}">Editar</button>
              <button class="btn btn-del btn-sm" type="button" data-acao="excluir-barbeiro" data-id="${id}">Excluir</button>
            </div>
          </td>
        </tr>`;
    }).join("");
  }

  function preencherSelectsBarbeiros() {
    const filtroSel = $("filtro-barbeiro-relatorio");
    const modalSel = $("select-barbeiro-agendamento");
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
      return aviso.erro("Assinatura inativa ou pendente. Regularize para cadastrar barbeiros.");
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
      btn.disabled = false;
    }
  }

  function abrirModalBarbeiro(id) {
    const b = barbeiroPorId(id);
    if (!b) return;
    barbeiroEmEdicao = b;
    $("erro-modal-barbeiro").textContent = "";
    $("edit-barbeiro-nome").value = b.nome || "";
    $("edit-barbeiro-telefone").value = b.telefone || "";
    $("edit-barbeiro-especialidade").value = b.especialidade || "";
    $("edit-barbeiro-comissao").value = String(b.comissao_percentual ?? 50);
    $("edit-barbeiro-ativo").value = String(b.ativo !== false);
    abrirModal("modal-barbeiro");
  }

  async function salvarBarbeiroEditado() {
    if (!barbeiroEmEdicao || operacaoEmAndamento) return;
    $("erro-modal-barbeiro").textContent = "";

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

    const btn = $("btn-salvar-barbeiro");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await adminSalvarBarbeiroRpc(
        barbeariaAtual.id,
        barbeiroEmEdicao.id,
        { nome, telefone, especialidade, comissao_percentual: comissaoPct, ativo },
        sessaoToken
      );

      if (!res?.ok) {
        $("erro-modal-barbeiro").textContent = "Erro ao atualizar barbeiro: " + (res?.erro || "operação recusada.");
        return;
      }

      fecharModalBarbeiro();
      aviso.ok(`Dados de "${nome}" atualizados.`);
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

    const horariosConfig = {
      abertura,
      fechamento,
      intervalo,
      bloqueados,
      dias_semana: diasSemana,
      datas_bloqueadas: datasBloqueadas,
      antecedencia_cancelamento_horas: antecedenciaHoras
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

  function exportarRelatorioCsv() {
    const lista = obterAgendamentosFiltradosRelatorio();
    const linhas = [
      ["Data", "Hora", "Cliente", "Telefone", "Servico", "Barbeiro", "Valor Final (R$)", "Comissao (R$)", "Status"].join(";")
    ];

    for (const ag of lista) {
      const valorFinal = agValorFinal(ag);
      const com = valorComissaoAgendamento(ag, valorFinal);
      const cols = [
        agData(ag),
        agHora(ag),
        agNome(ag),
        agTelefone(ag),
        agServico(ag),
        nomeBarbeiroAgendamento(ag),
        formatarMoeda(valorFinal),
        formatarMoeda(com),
        normalizarStatus(ag.status)
      ].map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`);
      linhas.push(cols.join(";"));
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

  async function alterarStatusAgendamento(agendamentoId, novoStatus) {
    if (operacaoEmAndamento) return;
    aviso.limpar();
    const ag = agendamentosLista.find((item) => String(item.id) === String(agendamentoId));
    const valorFinal = ag ? agValorFinal(ag) : 0;
    const pct = ag ? percentualComissaoAgendamento(ag) : Number(barbeariaAtual?.comissao_padrao_percentual ?? 50);

    const patch = {
      status: novoStatus,
      comissao_percentual: pct,
      valor_comissao: novoStatus === "finalizado" ? Number(((valorFinal * pct) / 100).toFixed(2)) : 0
    };
    if (novoStatus === "finalizado") patch.finalizado_em = new Date().toISOString();
    if (novoStatus === "cancelado") patch.cancelado_em = new Date().toISOString();

    operacaoEmAndamento = true;
    try {
      const res = await adminAtualizarAgendamentoRpc(barbeariaAtual.id, agendamentoId, patch, sessaoToken);
      if (!res?.ok) {
        aviso.erro("Erro ao atualizar status: " + (res?.erro || "operação recusada."));
        await carregarDadosBarbeariaAtual();
        return;
      }

      aviso.ok(novoStatus === "cancelado"
        ? "Agendamento cancelado — o horário voltou a ficar disponível e o histórico foi registrado."
        : "Serviço finalizado e registrado no histórico, faturamento e comissões.");
      await carregarDadosBarbeariaAtual();
    } catch (err) {
      aviso.erro("Falha de rede ao atualizar status: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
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
          return `<tr>
            <td><strong>${escaparHtml(agData(ag))}</strong> ${hr ? `• ${escaparHtml(hr)}` : ""}</td>
            <td><div>${escaparHtml(agServico(ag))}</div><div class="muted">Barbeiro: ${escaparHtml(barbNome)}</div></td>
            <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong></td>
            <td>${badgeStatusHtml(ag.status)}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="4" class="muted">Sem registros para o filtro selecionado.</td></tr>`;
    abrirModal("modal-historico");
  }

  function renderizarTabelaClientes() {
    const tbody = $("corpo-tabela-clientes");
    const busca = String($("filtro-cliente-admin").value || "").trim().toLowerCase();
    const buscaNum = limparTelefone(busca);
    const filtroStatus = $("filtro-status-historico").value || "todos";
    const mapa = new Map();

    for (const c of clientesLista) {
      const key = limparTelefone(c.telefone_limpo || c.telefone || "");
      if (key) mapa.set(key, { nome: c.nome || "Cliente", telefone: c.telefone || key, telLimpo: key, finalizados: 0, cancelados: 0, pendentes: 0 });
    }
    for (const ag of agendamentosLista) {
      const telRaw = agTelefone(ag);
      const key = limparTelefone(telRaw) || `sem-tel-${ag.id}`;
      if (!mapa.has(key)) mapa.set(key, { nome: agNome(ag), telefone: telRaw || "Sem telefone", telLimpo: key, finalizados: 0, cancelados: 0, pendentes: 0 });
      const st = normalizarStatus(ag.status);
      const item = mapa.get(key);
      if (st === "finalizado") item.finalizados += 1;
      else if (st === "cancelado") item.cancelados += 1;
      else item.pendentes += 1;
    }

    const lista = Array.from(mapa.values()).filter((cli) => {
      if (busca && !cli.nome.toLowerCase().includes(busca) && !(buscaNum && cli.telLimpo.includes(buscaNum))) return false;
      if (filtroStatus === "finalizado") return cli.finalizados > 0;
      if (filtroStatus === "cancelado") return cli.cancelados > 0;
      if (filtroStatus === "pendente") return cli.pendentes > 0;
      return true;
    });

    tbody.innerHTML = lista.length
      ? lista.map((cli) => `
          <tr>
            <td><strong>${escaparHtml(cli.nome)}</strong><div class="muted">${escaparHtml(cli.telefone)}</div></td>
            <td><span class="badge-status badge-finalizado">${cli.finalizados}</span></td>
            <td><span class="badge-status badge-cancelado">${cli.cancelados}</span></td>
            <td><button class="btn btn-sec btn-sm" type="button" data-acao="historico" data-tel="${escaparAttr(cli.telLimpo)}">Ver Histórico</button></td>
          </tr>`).join("")
      : `<tr><td colspan="4" class="muted">Nenhum cliente encontrado com o filtro atual.</td></tr>`;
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
      : `<tr><td colspan="3" class="muted">Nenhum serviço cadastrado ainda. Adicione acima para aparecer no agendamento.</td></tr>`;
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

  function verificarLiberacaoBarbearia(loja) {
    const boxAviso = $("aviso-assinatura");
    const areaOp = $("area-operacional-admin");
    if (!loja) {
      boxAviso.classList.add("hidden");
      areaOp.classList.add("hidden");
      return false;
    }

    const liberado = assinaturaLiberada(loja);
    boxAviso.classList.toggle("hidden", liberado);
    areaOp.classList.toggle("hidden", !liberado);
    if (!liberado) {
      $("texto-aviso-assinatura").textContent =
        `A barbearia "${loja.nome}" está com assinatura "${loja.status_assinatura || "pendente"}" e mensalidade "${loja.status_mensalidade || "pendente"}". ` +
        `Regularize o pagamento de R$ ${formatarMoeda(PLANO.valor)} (PIX ${PLANO.pixChave} — ${PLANO.pixRecebedor}) para liberar o uso.`;
    }
    return liberado;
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
        const alvo = `${agNome(ag)} ${agTelefone(ag)} ${agServico(ag)} ${nomeBarbeiroAgendamento(ag)}`.toLowerCase();
        if (!alvo.includes(busca)) return false;
      }
      return true;
    });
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
          const id = escaparAttr(ag.id);
          const zap = normalizarWhatsappBr(agTelefone(ag));
          const msgZap = encodeURIComponent(
            `Olá ${agNome(ag)}, confirmando seu horário na *${barbeariaAtual?.nome || "barbearia"}*:\n` +
            `• Serviço: *${agServico(ag)}*\n` +
            `• Data: *${formatarDataBr(agData(ag))}* às *${agHora(ag)}*\n` +
            `• Barbeiro: *${barbNome}*`
          );

          return `
            <tr>
              <td><strong>${escaparHtml(agNome(ag))}</strong><div class="muted">${escaparHtml(agTelefone(ag))}</div></td>
              <td><div>${escaparHtml(agServico(ag))}</div><div class="muted">${escaparHtml(dtHora)}</div></td>
              <td>
                <div><strong>${escaparHtml(barbNome)}</strong></div>
                <div class="muted">Comissão: R$ ${formatarMoeda(comissaoVal)}</div>
              </td>
              <td><strong>R$ ${formatarMoeda(valorFinal)}</strong></td>
              <td>${badgeStatusHtml(st)}</td>
              <td>
                <div class="row-acoes">
                  ${st !== "finalizado" ? `<button class="btn btn-ok btn-sm" type="button" data-acao="finalizar" data-id="${id}">Finalizar</button>` : ""}
                  ${st !== "cancelado" ? `<button class="btn btn-del btn-sm" type="button" data-acao="cancelar" data-id="${id}">Cancelar</button>` : ""}
                  <button class="btn btn-sec btn-sm" type="button" data-acao="desconto" data-id="${id}">Editar / Desconto</button>
                  ${zap ? `<a class="btn btn-whats btn-sm" href="https://wa.me/${zap}?text=${msgZap}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ""}
                </div>
              </td>
            </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="muted">Nenhum agendamento encontrado para os filtros selecionados.</td></tr>`;
  }

  async function carregarDadosBarbeariaAtual({ silencioso = false } = {}) {
    if (!barbeariaAtual?.id || carregandoDadosAdmin) return;
    carregandoDadosAdmin = true;
    const btnRecarregar = $("btn-recarregar-admin");
    if (btnRecarregar && !silencioso) btnRecarregar.disabled = true;

    try {
      const res = await adminCarregarDadosRpc(barbeariaAtual.id, sessaoToken);
      if (!res?.ok) {
        if (/expirada|não autorizada/i.test(res?.erro || "")) {
          await sairDoPainel();
          aviso.erro("Sua sessão expirou. Faça login novamente.");
          return;
        }
        if (!silencioso) aviso.erro(res?.erro || "Erro ao carregar dados da barbearia.");
        return;
      }

      if (res.barbearia) barbeariaAtual = res.barbearia;
      barbeirosLista = Array.isArray(res.barbeiros) ? res.barbeiros : [];
      servicosLista = Array.isArray(res.servicos) ? res.servicos : [];
      agendamentosLista = Array.isArray(res.agendamentos) ? res.agendamentos : [];
      clientesLista = Array.isArray(res.clientes) ? res.clientes : [];
      ultimoRefreshAutoMs = Date.now();

      $("link-agendamento").href = linkPagina("index.html", barbeariaAtual.slug);
      $("subtitulo-barbearia").textContent = `Barbearia: ${barbeariaAtual.nome} • Mensalidade: ${barbeariaAtual.status_mensalidade || "pendente"}`;
      if (!silencioso) carregarCamposHorarios();

      if (verificarLiberacaoBarbearia(barbeariaAtual)) {
        preencherSelectsBarbeiros();
        renderizarTabelaServicos();
        renderizarTabelaAgendamentos();
        renderizarTabelaClientes();
        atualizarRelatoriosEComissoes();
      }
    } catch (err) {
      console.error("Erro ao carregar painel admin:", err);
      if (!silencioso) {
        aviso.erro("Falha de rede ao carregar dados do painel. Clique em Recarregar Dados para tentar novamente.");
      }
    } finally {
      carregandoDadosAdmin = false;
      if (btnRecarregar && !silencioso) btnRecarregar.disabled = false;
    }
  }

  function preencherSeletorApenasVinculada(loja) {
    const seletor = $("seletor-barbearia");
    seletor.innerHTML = `<option value="${escaparAttr(loja.id)}">${escaparHtml(loja.nome)} (${escaparHtml(loja.slug)})</option>`;
    seletor.value = loja.id;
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

    const btn = $("btn-entrar-admin");
    const textoOriginalBtn = btn.textContent || "Entrar no Painel";
    operacaoEmAndamento = true;
    btn.disabled = true;
    btn.textContent = "Autenticando...";

    try {
      const res = await autenticarBarbeariaRpc(slugParam, email, senha);
      if (!res?.ok || !res?.barbearia) {
        return aviso.erro(res?.erro || "E-mail ou senha inválidos para esta barbearia.");
      }

      const sbClient = obterClienteSupabase();
      if (sbClient?.auth && typeof sbClient.auth.signInWithPassword === "function") {
        await sbClient.auth.signInWithPassword({ email, password: senha }).catch(() => {});
      }

      barbeariaAtual = res.barbearia;
      sessaoToken = res.token || null;
      sessaoEmail = email;
      senhaAtualTemporaria = senha;

      salvarSessao({
        email,
        lojaId: barbeariaAtual.id,
        slug: barbeariaAtual.slug,
        token: sessaoToken
      });

      preencherSeletorApenculadaSafe(barbeariaAtual);
      const precisaTrocar = Boolean(res.precisa_trocar_senha);
      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: precisaTrocar, obrigatoria: precisaTrocar });

      if (!precisaTrocar) {
        await carregarDadosBarbeariaAtual();
        aviso.ok(`Bem-vindo ao painel da ${barbeariaAtual.nome}.`);
      } else {
        $("subtitulo-barbearia").textContent = `Barbearia: ${barbeariaAtual.nome} • Alteração de senha provisória`;
        aviso.ok("Login realizado com senha provisória. Defina sua nova senha abaixo.");
      }
    } catch (err) {
      console.error("Erro no login da barbearia:", err);
      aviso.erro("Falha de conexão ao autenticar. Verifique sua internet e tente novamente.");
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
      btn.textContent = textoOriginalBtn;
    }
  }

  function preencherSeletorApenculadaSafe(loja) {
    preencherSeletorApenasVinculada(loja);
  }

  async function salvarNovaSenha(event) {
    event.preventDefault();
    if (operacaoEmAndamento) return;
    aviso.limpar();

    if (!barbeariaAtual) return aviso.erro("Nenhuma barbearia autenticada.");

    const novaSenha = $("nova-senha-barbeiro").value;
    const confirmarSenha = $("confirmar-nova-senha-barbeiro").value;

    if (!novaSenha || novaSenha.length < 6) return aviso.erro("A nova senha deve ter pelo menos 6 caracteres.");
    if (novaSenha !== confirmarSenha) return aviso.erro("A confirmação da nova senha não confere.");

    const btn = $("btn-salvar-nova-senha");
    operacaoEmAndamento = true;
    btn.disabled = true;

    try {
      const res = await definirNovaSenhaBarbeariaRpc(
        barbeariaAtual.slug,
        sessaoEmail || barbeariaAtual.dono_email || barbeariaAtual.email,
        senhaAtualTemporaria,
        novaSenha,
        sessaoToken
      );

      if (!res?.ok) {
        return aviso.erro("Erro ao salvar nova senha: " + (res?.erro || "falha no servidor."));
      }

      const sbClient = obterClienteSupabase();
      if (sbClient?.auth && typeof sbClient.auth.updateUser === "function") {
        await sbClient.auth.updateUser({ password: novaSenha }).catch(() => {});
      }

      senhaAtualTemporaria = "";
      barbeariaAtual.precisa_trocar_senha = false;

      $("form-troca-senha-barbeiro").reset();
      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: false, obrigatoria: false });
      await carregarDadosBarbeariaAtual();
      aviso.ok("Senha alterada com sucesso.");
    } catch (err) {
      aviso.erro("Falha de rede ao alterar senha: " + (err?.message || "tente novamente."));
    } finally {
      operacaoEmAndamento = false;
      btn.disabled = false;
    }
  }

  async function sairDoPainel() {
    aviso.limpar();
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
    $("form-login-barbeiro").reset();
    $("subtitulo-barbearia").textContent = "Faça login com seu e-mail cadastrado e senha para administrar sua barbearia";
    alternarVisibilidadeSecoes({ autenticado: false, trocarSenha: false, obrigatoria: false });
  }

  async function restaurarSessaoSeValida() {
    const slugParam = lerSlugDaUrl();
    if (slugParam) {
      $("descricao-login-barbearia").textContent =
        `Entre com o e-mail cadastrado e a senha da barbearia vinculada ao identificador "${slugParam}".`;
    }

    const sessao = lerSessaoSalva();
    if (!sessao?.lojaId || !sessao?.token) {
      alternarVisibilidadeSecoes({ autenticado: false });
      return;
    }

    try {
      const res = await validarSessaoBarbeariaRpc(sessao.lojaId, sessao.token);
      if (!res?.ok || !res?.barbearia) {
        limparSessaoSalva();
        alternarVisibilidadeSecoes({ autenticado: false });
        return;
      }

      if (slugParam && String(res.barbearia.slug || "").toLowerCase() !== String(slugParam).toLowerCase()) {
        limparSessaoSalva();
        alternarVisibilidadeSecoes({ autenticado: false });
        aviso.erro("Faça login para acessar esta unidade específica.");
        return;
      }

      barbeariaAtual = res.barbearia;
      sessaoToken = sessao.token;
      sessaoEmail = sessao.email || "";

      preencherSeletorApenasVinculada(barbeariaAtual);
      const precisaTrocar = Boolean(res.precisa_trocar_senha);
      alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: precisaTrocar, obrigatoria: precisaTrocar });

      if (!precisaTrocar) {
        await carregarDadosBarbeariaAtual();
      } else {
        $("subtitulo-barbearia").textContent = `Barbearia: ${barbeariaAtual.nome} • Alteração de senha provisória`;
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
    const slugParam = lerSlugDaUrl();
    if (!emailRecuperar || !emailValido(emailRecuperar)) {
      return aviso.erro("Informe um e-mail cadastrado válido da barbearia para solicitar nova senha.");
    }

    const btn = $("btn-enviar-esqueci-senha-admin") || $("btn-esqueci-senha-admin");
    operacaoEmAndamento = true;
    if (btn) btn.disabled = true;

    try {
      const res = await solicitarRedefinicaoSenhaBarbeariaRpc(slugParam, emailRecuperar);
      if (!res?.ok) {
        return aviso.erro(res?.erro || "Não foi possível enviar a solicitação agora.");
      }
      if ($("login-email-barbeiro")) $("login-email-barbeiro").value = emailRecuperar;
      alternarBoxEsqueciSenhaAdmin(false);
      aviso.ok(res.mensagem || "Solicitação enviada ao administrador Master.");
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
  $("btn-sair-admin").addEventListener("click", sairDoPainel);

  $("btn-abrir-troca-senha").addEventListener("click", () => {
    aviso.limpar();
    alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: true, obrigatoria: false });
  });

  $("btn-cancelar-troca-senha").addEventListener("click", async () => {
    aviso.limpar();
    alternarVisibilidadeSecoes({ autenticado: true, trocarSenha: false, obrigatoria: false });
    await carregarDadosBarbeariaAtual();
  });

  $("seletor-barbearia").addEventListener("change", async () => {
    if (!barbeariaAtual) return;
    preencherSeletorApenasVinculada(barbeariaAtual);
    aviso.limpar();
    await carregarDadosBarbeariaAtual();
  });

  $("filtro-periodo-relatorio")?.addEventListener("change", atualizarRelatoriosEComissoes);
  $("filtro-barbeiro-relatorio")?.addEventListener("change", atualizarRelatoriosEComissoes);
  $("btn-exportar-relatorio")?.addEventListener("click", exportarRelatorioCsv);
  $("btn-imprimir-relatorio")?.addEventListener("click", () => window.print());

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
  $("btn-recarregar-admin").addEventListener("click", carregarDadosBarbeariaAtual);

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
    if (acao === "finalizar") alterarStatusAgendamento(id, "finalizado");
    else if (acao === "cancelar") alterarStatusAgendamento(id, "cancelado");
    else if (acao === "desconto") abrirModalDesconto(id);
  });

  $("corpo-tabela-servicos").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    if (btn.dataset.acao === "editar") abrirModalServico(btn.dataset.id);
    else if (btn.dataset.acao === "excluir") removerServico(btn.dataset.id);
  });

  $("corpo-tabela-clientes").addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-acao="historico"]');
    if (btn) abrirHistoricoModal(btn.dataset.tel);
  });

  [
    ["modal-desconto", fecharModalDesconto],
    ["modal-historico", fecharHistoricoModal],
    ["modal-servico", fecharModalServico],
    ["modal-barbeiro", fecharModalBarbeiro]
  ].forEach(([id, fechar]) => {
    $(id)?.addEventListener("click", (e) => { if (e.target.id === id) fechar(); });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharModalDesconto();
      fecharHistoricoModal();
      fecharModalServico();
      fecharModalBarbeiro();
    }
  });

  function podeAtualizarAgendaAutomaticamente() {
    return Boolean(
      barbeariaAtual?.id &&
      !trocaSenhaObrigatoria &&
      !operacaoEmAndamento &&
      !agendamentoEmEdicao &&
      !servicoEmEdicao &&
      !barbeiroEmEdicao &&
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
  });

  restaurarSessaoSeValida();
})();
