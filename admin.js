/* ==========================================================================
   admin.js — Painel do Barbeiro
   ATENÇÃO: este painel ainda NÃO tem login. Antes de divulgar, proteja com
   Supabase Auth + RLS (veja README.md). Hoje o seletor lista TODAS as barbearias.
   ========================================================================== */
(function () {
  "use strict";

  let barbeariasLista = [];
  let barbeariaAtual = null;
  let servicosLista = [];
  let agendamentosLista = [];
  let clientesLista = [];
  let agendamentoEmEdicao = null;
  let servicoEmEdicao = null;

  const aviso = criarFeedback("feedback-admin", "erro-admin");

  /* ---------- Modais (abrir / fechar) ---------- */
  const abrirModal = (id) => $(id).classList.add("aberto");
  const fecharModal = (id) => $(id).classList.remove("aberto");

  function fecharModalDesconto() { agendamentoEmEdicao = null; fecharModal("modal-desconto"); }
  function fecharHistoricoModal() { fecharModal("modal-historico"); }
  function fecharModalServico() { servicoEmEdicao = null; fecharModal("modal-servico"); }

  /* ---------- Desconto ---------- */
  function calcularValoresDesconto(valorServico, tipo, entrada) {
    const base = Math.max(0, Number(valorServico || 0));
    const qtd = Math.max(0, Number(entrada || 0));
    const descontoReais = Number((tipo === "percentual" ? (base * Math.min(100, qtd)) / 100 : Math.min(base, qtd)).toFixed(2));
    return { base, descontoReais, valorFinal: Number(Math.max(0, base - descontoReais).toFixed(2)) };
  }

  function atualizarResumoModal() {
    if (!agendamentoEmEdicao) return;
    const tipo = $("tipo-desconto").value;
    $("label-entrada-desconto").textContent = tipo === "percentual" ? "Percentual de Desconto (%)" : "Valor do Desconto (R$)";
    const { base, descontoReais, valorFinal } = calcularValoresDesconto(agendamentoEmEdicao.valorBase, tipo, $("valor-entrada-desconto").value);
    $("resumo-valor-servico").textContent = formatarMoeda(base);
    $("resumo-valor-desconto").textContent = formatarMoeda(descontoReais);
    $("resumo-valor-final").textContent = formatarMoeda(valorFinal);
  }

  function abrirModalDesconto(agendamentoId) {
    const ag = agendamentosLista.find((item) => String(item.id) === String(agendamentoId));
    if (!ag) return;
    agendamentoEmEdicao = { id: ag.id, valorBase: agValorBase(ag) };
    $("cliente-modal-desconto").textContent = `Cliente: ${agNome(ag)} — Serviço: ${agServico(ag)}`;
    $("tipo-desconto").value = "valor";
    $("valor-entrada-desconto").value = String(Number(ag.desconto ?? 0));
    atualizarResumoModal();
    abrirModal("modal-desconto");
  }

  async function salvarDescontoNoBanco() {
    if (!agendamentoEmEdicao) return;
    aviso.limpar();
    const { base, descontoReais, valorFinal } = calcularValoresDesconto(
      agendamentoEmEdicao.valorBase, $("tipo-desconto").value, $("valor-entrada-desconto").value
    );
    const { error } = await atualizarAgendamento(agendamentoEmEdicao.id, { valor_servico: base, desconto: descontoReais, valor_final: valorFinal });
    if (error) return aviso.erro("Erro ao salvar desconto: " + error.message);
    aviso.ok(`Desconto de R$ ${formatarMoeda(descontoReais)} aplicado. Valor final: R$ ${formatarMoeda(valorFinal)}.`);
    fecharModalDesconto();
    await carregarAgendamentosEClientes();
  }

  /* ---------- Status do agendamento ---------- */
  async function alterarStatusAgendamento(agendamentoId, novoStatus) {
    aviso.limpar();
    const patch = { status: novoStatus };
    if (novoStatus === "finalizado") patch.finalizado_em = new Date().toISOString();
    if (novoStatus === "cancelado") patch.cancelado_em = new Date().toISOString();
    const { error } = await atualizarAgendamento(agendamentoId, patch);
    if (error) return aviso.erro("Erro ao atualizar status: " + error.message);
    aviso.ok(novoStatus === "cancelado"
      ? "Agendamento cancelado — o horário voltou a ficar disponível e consta no histórico do cliente."
      : "Serviço marcado como finalizado no histórico do cliente.");
    await carregarAgendamentosEClientes();
  }

  /* ---------- Histórico do cliente (modal) ---------- */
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
          return `<tr>
            <td><strong>${escaparHtml(agData(ag))}</strong> ${hr ? `• ${escaparHtml(hr)}` : ""}</td>
            <td>${escaparHtml(agServico(ag))}</td>
            <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong></td>
            <td>${badgeStatusHtml(ag.status)}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="4" class="muted">Sem registros para o filtro selecionado.</td></tr>`;
    abrirModal("modal-historico");
  }

  /* ---------- Clientes ---------- */
  async function cadastrarClienteNoPainel(event) {
    event.preventDefault();
    aviso.limpar();
    if (!barbeariaAtual?.id) return aviso.erro("Selecione uma barbearia antes de cadastrar um cliente.");

    const nome = $("nome-cliente-admin").value.trim();
    const telefone = $("telefone-cliente-admin").value.trim();
    const telLimpo = limparTelefone(telefone);
    if (!nome || telLimpo.length < 8) return aviso.erro("Informe o nome e um telefone/WhatsApp válido.");

    const { error } = await salvarCliente(barbeariaAtual.id, nome, telefone, telLimpo);
    if (error) return aviso.erro("Erro ao salvar cliente: " + error.message);

    $("nome-cliente-admin").value = "";
    $("telefone-cliente-admin").value = "";
    aviso.ok(`Cliente "${nome}" salvo na barbearia.`);
    await carregarAgendamentosEClientes();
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

  /* ---------- Serviços (cortes) ---------- */
  async function carregarServicos() {
    const tbody = $("corpo-tabela-servicos");
    if (!barbeariaAtual?.slug) {
      tbody.innerHTML = `<tr><td colspan="3" class="muted">Nenhuma barbearia selecionada.</td></tr>`;
      return;
    }
    const { data, error } = await listarServicos(barbeariaAtual.slug);
    if (error) {
      tbody.innerHTML = `<tr><td colspan="3" class="msg-err">Erro ao carregar cortes: ${escaparHtml(error.message)}</td></tr>`;
      return;
    }

    servicosLista = data || [];
    tbody.innerHTML = servicosLista.length
      ? servicosLista.map((srv) => `
          <tr>
            <td><strong>${escaparHtml(srv.nome)}</strong></td>
            <td><strong>R$ ${formatarMoeda(srv.valor)}</strong></td>
            <td>
              <div class="row-acoes">
                <button class="btn btn-sm" type="button" data-acao="editar" data-id="${escaparAttr(srv.id)}">Editar</button>
                <button class="btn btn-del btn-sm" type="button" data-acao="excluir" data-id="${escaparAttr(srv.id)}">Excluir</button>
              </div>
            </td>
          </tr>`).join("")
      : `<tr><td colspan="3" class="muted">Nenhum corte cadastrado ainda. Adicione acima para aparecer no início do agendamento.</td></tr>`;
  }

  async function adicionarServico(event) {
    event.preventDefault();
    aviso.limpar();
    if (!barbeariaAtual?.slug) return aviso.erro("Selecione uma barbearia antes de adicionar um corte.");

    const nome = $("nome-servico-input").value.trim();
    const valor = Number(String($("valor-servico-input").value).replace(",", "."));
    if (!nome || Number.isNaN(valor) || valor < 0) return aviso.erro("Informe um nome válido e um valor maior ou igual a zero.");

    const { error } = await inserirServico(barbeariaAtual.slug, nome, Number(valor.toFixed(2)));
    if (error) return aviso.erro("Erro ao salvar corte: " + error.message);

    $("nome-servico-input").value = "";
    $("valor-servico-input").value = "";
    aviso.ok(`Corte "${nome}" (R$ ${formatarMoeda(valor)}) adicionado ao início do agendamento.`);
    await carregarServicos();
  }

  function abrirModalServico(id) {
    const srv = servicosLista.find((item) => String(item.id) === String(id));
    if (!srv) return;
    servicoEmEdicao = srv;
    $("edit-servico-nome").value = srv.nome;
    $("edit-servico-valor").value = String(srv.valor ?? "");
    $("erro-modal-servico").textContent = "";
    abrirModal("modal-servico");
    $("edit-servico-nome").focus();
  }

  async function salvarServicoEditado() {
    if (!servicoEmEdicao) return;
    const nome = $("edit-servico-nome").value.trim();
    const valor = Number(String($("edit-servico-valor").value).replace(",", "."));
    if (!nome || Number.isNaN(valor) || valor < 0) {
      $("erro-modal-servico").textContent = "Informe um nome válido e um valor maior ou igual a zero.";
      return;
    }

    aviso.limpar();
    const { error } = await atualizarServico(servicoEmEdicao.id, { nome, valor: Number(valor.toFixed(2)) });
    if (error) {
      $("erro-modal-servico").textContent = "Erro ao atualizar corte: " + error.message;
      return;
    }
    fecharModalServico();
    aviso.ok(`Corte "${nome}" atualizado para R$ ${formatarMoeda(valor)}.`);
    await carregarServicos();
  }

  async function removerServico(id) {
    if (!window.confirm("Deseja remover este corte do agendamento?")) return;
    aviso.limpar();
    const { error } = await excluirServico(id);
    if (error) return aviso.erro("Erro ao excluir corte: " + error.message);
    aviso.ok("Corte removido com sucesso.");
    await carregarServicos();
  }

  /* ---------- Assinatura ---------- */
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

  /* ---------- Agendamentos ---------- */
  async function carregarAgendamentosEClientes() {
    const tbody = $("corpo-tabela-agendamentos");
    if (!barbeariaAtual?.id) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">Nenhuma barbearia selecionada.</td></tr>`;
      return;
    }

    const [{ data: ags, error }, { data: clis }] = await Promise.all([
      listarAgendamentos(barbeariaAtual.id),
      listarClientes(barbeariaAtual.id)
    ]);

    clientesLista = clis || [];
    if (error) {
      tbody.innerHTML = `<tr><td colspan="5" class="msg-err">Erro ao carregar agendamentos: ${escaparHtml(error.message)}</td></tr>`;
      renderizarTabelaClientes();
      return;
    }

    agendamentosLista = ags || [];
    tbody.innerHTML = agendamentosLista.length
      ? agendamentosLista.map((ag) => {
          const valorServico = agValorBase(ag);
          const valorFinal = Number(ag.valor_final ?? Math.max(0, valorServico - Number(ag.desconto ?? 0)));
          const st = normalizarStatus(ag.status);
          const dtHora = [agData(ag), agHora(ag)].filter(Boolean).join(" • ");
          const id = escaparAttr(ag.id);
          return `
            <tr>
              <td><strong>${escaparHtml(agNome(ag))}</strong><div class="muted">${escaparHtml(agTelefone(ag))}</div></td>
              <td><div>${escaparHtml(agServico(ag))}</div><div class="muted">${escaparHtml(dtHora)}</div></td>
              <td><strong>R$ ${formatarMoeda(valorFinal)}</strong></td>
              <td>${badgeStatusHtml(st)}</td>
              <td>
                <div class="row-acoes">
                  ${st !== "finalizado" ? `<button class="btn btn-ok btn-sm" type="button" data-acao="finalizar" data-id="${id}">Finalizar</button>` : ""}
                  ${st !== "cancelado" ? `<button class="btn btn-del btn-sm" type="button" data-acao="cancelar" data-id="${id}">Cancelar</button>` : ""}
                  <button class="btn btn-sec btn-sm" type="button" data-acao="desconto" data-id="${id}">Desconto</button>
                </div>
              </td>
            </tr>`;
        }).join("")
      : `<tr><td colspan="5" class="muted">Nenhum agendamento encontrado para esta barbearia.</td></tr>`;

    renderizarTabelaClientes();
  }

  /* ---------- Barbearias ---------- */
  async function carregarDadosBarbeariaAtual() {
    if (!barbeariaAtual) return;
    $("link-agendamento").href = linkPagina("index.html", barbeariaAtual.slug);
    $("subtitulo-barbearia").textContent = `Barbearia: ${barbeariaAtual.nome} • Mensalidade: ${barbeariaAtual.status_mensalidade || "pendente"}`;
    if (verificarLiberacaoBarbearia(barbeariaAtual)) {
      await Promise.all([carregarServicos(), carregarAgendamentosEClientes()]);
    }
  }

  async function carregarBarbeariasAdmin() {
    aviso.limpar();
    const seletor = $("seletor-barbearia");
    const slugParam = new URLSearchParams(window.location.search).get("loja");
    const { data, error } = await listarBarbearias("nome", true);
    if (error) return aviso.erro("Erro ao carregar barbearias: " + error.message);

    barbeariasLista = data || [];
    if (!barbeariasLista.length) {
      seletor.innerHTML = `<option value="">Nenhuma barbearia cadastrada</option>`;
      verificarLiberacaoBarbearia(null);
      return;
    }

    seletor.innerHTML = barbeariasLista
      .map((loja) => `<option value="${escaparAttr(loja.id)}">${escaparHtml(loja.nome)} (${escaparHtml(loja.slug)})</option>`)
      .join("");
    barbeariaAtual = barbeariasLista.find((l) => l.slug === slugParam) || barbeariasLista[0];
    seletor.value = barbeariaAtual.id;
    await carregarDadosBarbeariaAtual();
  }

  /* ---------- Eventos ---------- */
  $("seletor-barbearia").addEventListener("change", async (e) => {
    barbeariaAtual = barbeariasLista.find((l) => String(l.id) === String(e.target.value)) || null;
    aviso.limpar();
    if (barbeariaAtual) await carregarDadosBarbeariaAtual();
    else verificarLiberacaoBarbearia(null);
  });

  $("form-novo-servico").addEventListener("submit", adicionarServico);
  $("form-novo-cliente").addEventListener("submit", cadastrarClienteNoPainel);
  $("filtro-cliente-admin").addEventListener("input", renderizarTabelaClientes);
  $("filtro-status-historico").addEventListener("change", renderizarTabelaClientes);
  $("btn-recarregar-admin").addEventListener("click", carregarBarbeariasAdmin);

  $("tipo-desconto").addEventListener("change", atualizarResumoModal);
  $("valor-entrada-desconto").addEventListener("input", atualizarResumoModal);
  $("btn-fechar-modal").addEventListener("click", fecharModalDesconto);
  $("btn-salvar-desconto").addEventListener("click", salvarDescontoNoBanco);
  $("btn-fechar-historico").addEventListener("click", fecharHistoricoModal);
  $("btn-fechar-servico").addEventListener("click", fecharModalServico);
  $("btn-salvar-servico").addEventListener("click", salvarServicoEditado);

  // Delegação de eventos (sem onclick inline)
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

  // Fechar modal clicando fora ou com ESC
  [["modal-desconto", fecharModalDesconto], ["modal-historico", fecharHistoricoModal], ["modal-servico", fecharModalServico]]
    .forEach(([id, fechar]) => $(id).addEventListener("click", (e) => { if (e.target.id === id) fechar(); }));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { fecharModalDesconto(); fecharHistoricoModal(); fecharModalServico(); }
  });

  carregarBarbeariasAdmin();
})();
