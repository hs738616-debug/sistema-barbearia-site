/* ==========================================================================
   master-inspecao.js — Visualização individual somente leitura no Painel Master
   ========================================================================== */
(function () {
  "use strict";

  let modoVisualizacaoIndividual = false;
  let lojaInspecionada = null;
  let inspBarbeiros = [];
  let inspServicos = [];
  let inspAgendamentos = [];
  let inspClientes = [];
  let inspHistoricoAtividades = [];
  let cpfInspecaoRevelado = false;

  let deps = {
    aviso: null,
    rotulosOperacao: {},
    situacaoAssinatura: () => "pendente",
    vencimentoDaLoja: () => null,
    emailDaLoja: () => "",
    formatarDataHoraAtividade: (v) => String(v || "-"),
    alternarModoVisualizacaoIndividual: () => {},
    verificarSessaoMaster: async () => false,
    lojaPorId: () => null,
    obterUsuarioMaster: () => null,
    recarregarPainelMaster: async () => {}
  };

  function configurar(novasDeps) {
    deps = { ...deps, ...(novasDeps || {}) };
  }

  function estaAtivo() {
    return modoVisualizacaoIndividual;
  }

  function definirAtivo(ativo) {
    modoVisualizacaoIndividual = Boolean(ativo);
  }

  function pertenceALojaInspecionada(ag, loja) {
    if (!ag || !loja?.id) return false;
    const idAlvo = String(loja.id);
    const lojaIdAg = ag.loja_id != null ? String(ag.loja_id) : "";
    const barbeariaIdAg = ag.barbearia_id != null ? String(ag.barbearia_id) : "";
    return lojaIdAg === idAlvo || barbeariaIdAg === idAlvo;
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

  function pctComissaoInspecao(ag) {
    if (ag?.comissao_percentual !== undefined && ag?.comissao_percentual !== null && !Number.isNaN(Number(ag.comissao_percentual))) {
      return Number(ag.comissao_percentual);
    }
    const barb = inspBarbeiros.find((b) => String(b.id) === String(ag?.barbeiro_id));
    if (barb && barb.comissao_percentual !== undefined && barb.comissao_percentual !== null) {
      return Number(barb.comissao_percentual);
    }
    return Number(lojaInspecionada?.comissao_padrao_percentual ?? 50);
  }

  function valorComissaoInspecao(ag, valorFinal) {
    if (normalizarStatus(ag?.status) !== "finalizado") return 0;
    if (ag?.valor_comissao !== undefined && ag?.valor_comissao !== null && Number(ag.valor_comissao) > 0) {
      return Number(ag.valor_comissao);
    }
    return Number(((Number(valorFinal || 0) * pctComissaoInspecao(ag)) / 100).toFixed(2));
  }

  function nomeBarbeiroInspecao(ag) {
    if (ag?.barbeiro_nome) return ag.barbeiro_nome;
    const barb = inspBarbeiros.find((b) => String(b.id) === String(ag?.barbeiro_id));
    return barb?.nome || "Não atribuído";
  }

  function mascararNomeCliente(nome) {
    const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return "Cliente";
    if (partes.length === 1) return partes[0];
    return `${partes[0]} ${partes[partes.length - 1].charAt(0).toUpperCase()}.`;
  }

  function mascararTelefoneCliente(tel) {
    const d = String(tel || "").replace(/\D/g, "");
    if (!d) return "-";
    const ultimos = d.slice(-4);
    const semPais = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
    const ddd = semPais.length >= 10 ? semPais.slice(0, 2) : "";
    return semPais.length > 4 ? `(${ddd}) ${semPais.length >= 11 ? "9" : ""}****-${ultimos}` : `*****-${ultimos}`;
  }

  function mascararDocumento(doc) {
    const d = String(doc || "").replace(/\D/g, "");
    if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(-2)}`;
    if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(-2)}`;
    return d ? "***.***.***-**" : "-";
  }

  function obterAgendamentosFiltradosInspecao() {
    const periodo = $("insp-filtro-periodo")?.value || "todos";
    const barbFiltro = $("insp-filtro-barbeiro")?.value || "todos";
    const statusFiltro = $("insp-filtro-status-ag")?.value || "todos";

    return inspAgendamentos.filter((ag) => {
      if (!dentroDoPeriodo(agData(ag), periodo)) return false;
      if (statusFiltro !== "todos" && normalizarStatus(ag.status) !== statusFiltro) return false;
      if (barbFiltro !== "todos") {
        if (barbFiltro === "sem_barbeiro") {
          if (ag.barbeiro_id) return false;
        } else if (String(ag.barbeiro_id || "") !== String(barbFiltro)) {
          return false;
        }
      }
      return true;
    });
  }

  function renderizarVisualizacaoIndividual() {
    if (!lojaInspecionada) return;

    const loja = lojaInspecionada;
    const sit = deps.situacaoAssinatura(loja);
    const venc = deps.vencimentoDaLoja(loja);

    if ($("insp-nome-barbearia")) $("insp-nome-barbearia").textContent = loja.nome || "Barbearia";
    if ($("insp-subtitulo-barbearia")) {
      $("insp-subtitulo-barbearia").textContent =
        `Slug: ${loja.slug || "-"} · Situação: ${sit} · Vencimento: ${formatarDataBr(venc)} · Visualização isolada (somente leitura)`;
    }

    const agsFiltrados = obterAgendamentosFiltradosInspecao();

    let faturamento = 0;
    let totalComissoes = 0;
    let qtdFinalizados = 0;
    let qtdPendentes = 0;
    let qtdCancelados = 0;

    const statsBarb = new Map();
    for (const b of inspBarbeiros) {
      statsBarb.set(String(b.id), {
        id: b.id,
        nome: b.nome || "Barbeiro",
        telefone: b.telefone || "-",
        especialidade: b.especialidade || "-",
        comissaoPct: Number(b.comissao_percentual ?? 50),
        ativo: b.ativo !== false,
        atendimentos: 0,
        faturamento: 0,
        comissao: 0
      });
    }

    for (const ag of agsFiltrados) {
      const st = normalizarStatus(ag.status);
      const valFinal = agValorFinal(ag);

      if (st === "finalizado") {
        qtdFinalizados += 1;
        faturamento += valFinal;
        const com = valorComissaoInspecao(ag, valFinal);
        totalComissoes += com;

        const bId = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
        if (bId && statsBarb.has(bId)) {
          const item = statsBarb.get(bId);
          item.atendimentos += 1;
          item.faturamento += valFinal;
          item.comissao += com;
        }
      } else if (st === "cancelado" || st === "faltou") {
        qtdCancelados += 1;
      } else {
        qtdPendentes += 1;
      }
    }

    const receitaLiquida = Math.max(0, faturamento - totalComissoes);

    if ($("insp-metric-faturamento")) $("insp-metric-faturamento").textContent = `R$ ${formatarMoeda(faturamento)}`;
    if ($("insp-metric-finalizados")) $("insp-metric-finalizados").textContent = String(qtdFinalizados);
    if ($("insp-metric-comissoes")) $("insp-metric-comissoes").textContent = `R$ ${formatarMoeda(totalComissoes)}`;
    if ($("insp-metric-liquida")) $("insp-metric-liquida").textContent = `R$ ${formatarMoeda(receitaLiquida)}`;
    if ($("insp-metric-pend-canc")) $("insp-metric-pend-canc").textContent = `${qtdPendentes} / ${qtdCancelados}`;
    if ($("insp-metric-cadastros")) {
      $("insp-metric-cadastros").textContent = `${inspClientes.length} / ${inspBarbeiros.length} / ${inspServicos.length}`;
    }

    if ($("insp-resumo-relatorio")) {
      $("insp-resumo-relatorio").innerHTML =
        `<div><strong>Registros no recorte:</strong> ${agsFiltrados.length} agendamento(s) · <strong>Finalizados:</strong> ${qtdFinalizados} · <strong>Pendentes:</strong> ${qtdPendentes} · <strong>Cancelados:</strong> ${qtdCancelados}</div>` +
        `<div><strong>Faturamento bruto:</strong> R$ ${formatarMoeda(faturamento)} · <strong>Comissões:</strong> R$ ${formatarMoeda(totalComissoes)} · <strong>Líquido:</strong> R$ ${formatarMoeda(receitaLiquida)}</div>`;
    }

    const tbodyAg = $("insp-tabela-agendamentos");
    if (tbodyAg) {
      tbodyAg.innerHTML = agsFiltrados.length
        ? agsFiltrados.map((ag) => {
            const valFinal = agValorFinal(ag);
            const com = valorComissaoInspecao(ag, valFinal);
            return `
              <tr>
                <td><strong>${escaparHtml(agData(ag))}</strong> <span class="muted">${escaparHtml(agHora(ag) || "")}</span></td>
                <td><div><strong>${escaparHtml(mascararNomeCliente(agNome(ag)))}</strong></div><div class="muted">${escaparHtml(mascararTelefoneCliente(agTelefone(ag)))}</div></td>
                <td>${escaparHtml(agServico(ag))}</td>
                <td><div><strong>${escaparHtml(nomeBarbeiroInspecao(ag))}</strong></div><div class="muted">Comissão: R$ ${formatarMoeda(com)}</div></td>
                <td><strong>R$ ${formatarMoeda(valFinal)}</strong></td>
                <td>${badgeStatusHtml(ag.status)}</td>
              </tr>`;
          }).join("")
        : `<tr><td colspan="6" class="muted">Nenhum agendamento encontrado para esta barbearia no recorte atual.</td></tr>`;
    }

    const tbodyBarb = $("insp-tabela-barbeiros");
    const listaBarbStats = Array.from(statsBarb.values());
    if (tbodyBarb) {
      tbodyBarb.innerHTML = listaBarbStats.length
        ? listaBarbStats.map((b) => `
            <tr>
              <td><strong>${escaparHtml(b.nome)}</strong></td>
              <td><div>${escaparHtml(b.especialidade)}</div><div class="muted">${escaparHtml(b.telefone)}</div></td>
              <td><strong>${formatarMoeda(b.comissaoPct)}%</strong></td>
              <td><strong>${b.atendimentos}</strong></td>
              <td><strong>R$ ${formatarMoeda(b.faturamento)}</strong> <span class="muted">(Com.: R$ ${formatarMoeda(b.comissao)})</span></td>
              <td>${b.ativo ? `<span class="badge badge-ok">Ativo</span>` : `<span class="badge badge-err">Inativo</span>`}</td>
            </tr>`).join("")
        : `<tr><td colspan="6" class="muted">Nenhum barbeiro cadastrado nesta barbearia.</td></tr>`;
    }

    const tbodySrv = $("insp-tabela-servicos");
    if (tbodySrv) {
      tbodySrv.innerHTML = inspServicos.length
        ? inspServicos.map((s) => `
            <tr>
              <td><strong>${escaparHtml(s.nome)}</strong></td>
              <td><strong>R$ ${formatarMoeda(s.valor ?? s.preco ?? 0)}</strong></td>
              <td>${s.ativo !== false ? `<span class="badge badge-ok">Ativo</span>` : `<span class="badge badge-err">Inativo</span>`}</td>
            </tr>`).join("")
        : `<tr><td colspan="3" class="muted">Nenhum serviço cadastrado nesta barbearia.</td></tr>`;
    }

    const mapaCli = new Map();
    for (const c of inspClientes) {
      const chave = limparTelefone(c.telefone_limpo || c.telefone || "") || String(c.id);
      mapaCli.set(chave, {
        nome: c.nome || "Cliente",
        telefone: c.telefone || "-",
        finalizados: 0,
        cancelados: 0,
        pendentes: 0
      });
    }
    for (const ag of inspAgendamentos) {
      const telLimpo = limparTelefone(agTelefone(ag));
      const chave = telLimpo || `ag-${ag.id}`;
      if (!mapaCli.has(chave)) {
        mapaCli.set(chave, {
          nome: agNome(ag),
          telefone: agTelefone(ag) || "-",
          finalizados: 0,
          cancelados: 0,
          pendentes: 0
        });
      }
      const st = normalizarStatus(ag.status);
      const item = mapaCli.get(chave);
      if (st === "finalizado") item.finalizados += 1;
      else if (st === "cancelado" || st === "faltou") item.cancelados += 1;
      else item.pendentes += 1;
    }

    const tbodyCli = $("insp-tabela-clientes");
    const listaCli = Array.from(mapaCli.values());
    if (tbodyCli) {
      tbodyCli.innerHTML = listaCli.length
        ? listaCli.map((c) => `
            <tr>
              <td><strong>${escaparHtml(mascararNomeCliente(c.nome))}</strong></td>
              <td>${escaparHtml(mascararTelefoneCliente(c.telefone))}</td>
              <td><span class="badge badge-ok">${c.finalizados}</span></td>
              <td><span class="badge badge-err">${c.cancelados}</span></td>
              <td><span class="badge badge-warn">${c.pendentes}</span></td>
            </tr>`).join("")
        : `<tr><td colspan="5" class="muted">Nenhum cliente registrado nesta barbearia.</td></tr>`;
    }

    const tbodyHistInsp = $("insp-tabela-historico-atividades");
    if (tbodyHistInsp) {
      tbodyHistInsp.innerHTML = inspHistoricoAtividades.length
        ? inspHistoricoAtividades.map((item) => {
            const tipoRotulo = deps.rotulosOperacao[item.tipo_operacao] || item.tipo_operacao || "Operação";
            return `
              <tr>
                <td><strong>${escaparHtml(item.barbearia_nome || loja.nome)}</strong></td>
                <td>${escaparHtml(item.usuario_responsavel || "-")}</td>
                <td>${escaparHtml(item.acao_realizada || "-")}</td>
                <td>${escaparHtml(deps.formatarDataHoraAtividade(item.ocorrido_em))}</td>
                <td><span class="badge badge-warn">${escaparHtml(tipoRotulo)}</span></td>
              </tr>`;
          }).join("")
        : `<tr><td colspan="5" class="muted">Nenhuma atividade registrada para esta barbearia.</td></tr>`;
    }

    const cfgHorarios = loja.horarios_funcionamento || {};
    const resumoHorarios = cfgHorarios.abertura && cfgHorarios.fechamento
      ? `${cfgHorarios.abertura} às ${cfgHorarios.fechamento} (intervalo ${cfgHorarios.intervalo || 30} min)${Array.isArray(cfgHorarios.bloqueados) && cfgHorarios.bloqueados.length ? ` · Pausas: ${cfgHorarios.bloqueados.join(", ")}` : ""}`
      : "Grade padrão do sistema";

    const documentoLoja = loja.cpf_cnpj || loja.cpf || loja.cpf_responsavel || "";
    const documentoExibido = cpfInspecaoRevelado ? documentoLoja || "-" : mascararDocumento(documentoLoja);
    const linhasConfig = [
      ["Nome do Estabelecimento", loja.nome || "-"],
      ["Identificador (Slug)", loja.slug || "-"],
      ["Responsável", loja.responsavel_nome || "-"],
      ["Telefone / WhatsApp", mascararTelefoneCliente(loja.whatsapp || loja.telefone)],
      ["E-mail de Contato", window.mascararEmail(deps.emailDaLoja(loja) || "")],
      ["CPF/CNPJ", `${escaparHtml(documentoExibido)} <button type="button" class="btn btn-sec btn-sm" id="insp-cpf-toggle">${cpfInspecaoRevelado ? "Ocultar" : "Revelar"}</button> <button type="button" class="btn btn-sec btn-sm" id="insp-cpf-copy">Copiar</button>`],
      ["Plano e Ciclo", `${loja.plano_nome || "Plano Mensal"} (${loja.ciclo_cobranca || "mensal"})`],
      ["Valor da Mensalidade", `R$ ${formatarMoeda(loja.valor_mensalidade ?? PLANO.valor ?? 99.90)}`],
      ["Vencimento da Assinatura", formatarDataBr(venc)],
      ["Agendamento Online Ativo", loja.agendamento_ativo !== false ? "Sim" : "Não"],
      ["Comissão Padrão", `${formatarMoeda(loja.comissao_padrao_percentual ?? 50)}%`],
      ["Horários de Funcionamento", resumoHorarios]
    ];

    const tbodyCfg = $("insp-tabela-configuracoes");
    if (tbodyCfg) {
      tbodyCfg.innerHTML = linhasConfig
        .map(([chave, valor]) => `<tr><td><strong>${escaparHtml(chave)}</strong></td><td>${chave === "CPF/CNPJ" ? valor : escaparHtml(valor)}</td></tr>`)
        .join("");
    }
  }

  function preencherFiltroBarbeiroInspecao() {
    const sel = $("insp-filtro-barbeiro");
    if (!sel) return;
    const atual = sel.value || "todos";
    sel.innerHTML =
      `<option value="todos">Todos os barbeiros</option>` +
      `<option value="sem_barbeiro">Sem barbeiro atribuído</option>` +
      inspBarbeiros.map((b) => `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}</option>`).join("");
    if (Array.from(sel.options).some((o) => o.value === atual)) {
      sel.value = atual;
    }
  }

  async function abrirVisualizacaoBarbearia(id) {
    if (!(await deps.verificarSessaoMaster())) return;
    deps.aviso?.limpar();

    const loja = deps.lojaPorId(id);
    if (!loja) {
      deps.aviso?.erro("Barbearia não encontrada para visualização.");
      return;
    }

    lojaInspecionada = loja;
    inspBarbeiros = [];
    inspServicos = [];
    inspAgendamentos = [];
    inspClientes = [];
    inspHistoricoAtividades = [];

    if ($("insp-filtro-periodo")) $("insp-filtro-periodo").value = "todos";
    if ($("insp-filtro-status-ag")) $("insp-filtro-status-ag").value = "todos";
    if ($("insp-filtro-barbeiro")) $("insp-filtro-barbeiro").value = "todos";

    modoVisualizacaoIndividual = true;
    deps.alternarModoVisualizacaoIndividual(true);
    renderizarVisualizacaoIndividual();

    const usuario = deps.obterUsuarioMaster();
    if (typeof window.registrarAuditoriaVisualizacaoMaster === "function") {
      Promise.resolve(registrarAuditoriaVisualizacaoMaster({
        master_user_id: usuario?.id || null,
        master_email: usuario?.email || null,
        barbearia_id: loja.id,
        barbearia_nome: loja.nome || "Barbearia",
        barbearia_slug: loja.slug || null,
        acao: "visualizar_barbearia",
        origem: "master.html",
        acessado_em: new Date().toISOString()
      })).catch(() => {});
    }
    if (typeof window.registrarHistoricoVisualizacaoMaster === "function") {
      Promise.resolve(registrarHistoricoVisualizacaoMaster({
        master_email: usuario?.email || null,
        barbearia_id: loja.id,
        barbearia_nome: loja.nome || "Barbearia",
        acessado_em: new Date().toISOString()
      })).catch(() => {});
    }

    try {
      const [resBarb, resSrv, resAg, resCli, resHist] = await Promise.all([
        typeof window.listarBarbeiros === "function" ? window.listarBarbeiros(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarServicos === "function" ? window.listarServicos(loja.slug) : Promise.resolve({ data: [] }),
        typeof window.listarAgendamentos === "function" ? window.listarAgendamentos(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarClientes === "function" ? window.listarClientes(loja.id) : Promise.resolve({ data: [] }),
        typeof window.listarHistoricoAtividades === "function"
          ? window.listarHistoricoAtividades({ barbeariaId: loja.id, limite: 150 })
          : Promise.resolve({ data: [] })
      ]);

      inspBarbeiros = (Array.isArray(resBarb?.data) ? resBarb.data : []).filter(
        (b) => String(b.barbearia_id) === String(loja.id)
      );
      inspServicos = Array.isArray(resSrv?.data) ? resSrv.data : [];
      inspAgendamentos = (Array.isArray(resAg?.data) ? resAg.data : []).filter(
        (ag) => pertenceALojaInspecionada(ag, loja)
      );
      inspClientes = (Array.isArray(resCli?.data) ? resCli.data : []).filter(
        (c) => String(c.loja_id) === String(loja.id)
      );
      inspHistoricoAtividades = (Array.isArray(resHist?.data) ? resHist.data : []).filter(
        (h) => String(h.barbearia_id) === String(loja.id)
      );

      preencherFiltroBarbeiroInspecao();
      renderizarVisualizacaoIndividual();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      deps.aviso?.erro("Falha de rede ao inspecionar barbearia: " + (err?.message || "tente novamente."));
    }
  }

  async function voltarAoPainelMaster() {
    modoVisualizacaoIndividual = false;
    lojaInspecionada = null;
    inspBarbeiros = [];
    inspServicos = [];
    inspAgendamentos = [];
    inspClientes = [];
    inspHistoricoAtividades = [];
    deps.alternarModoVisualizacaoIndividual(false);
    deps.aviso?.limpar();
    await deps.recarregarPainelMaster();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("#insp-cpf-toggle")) {
      cpfInspecaoRevelado = !cpfInspecaoRevelado;
      renderizarVisualizacaoIndividual();
    }
    if (event.target.closest("#insp-cpf-copy")) {
      const documento = lojaInspecionada?.cpf_cnpj || lojaInspecionada?.cpf || lojaInspecionada?.cpf_responsavel || "";
      if (documento && navigator.clipboard) navigator.clipboard.writeText(documento).catch(() => {});
    }
  });

  window.MasterInspecao = {
    configurar,
    estaAtivo,
    definirAtivo,
    renderizarVisualizacaoIndividual,
    abrirVisualizacaoBarbearia,
    voltarAoPainelMaster
  };
})();
