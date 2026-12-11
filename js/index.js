/* ==========================================================================
   index.js — página pública de agendamento
   ========================================================================== */
(function () {
  "use strict";

  const lojaSlugParam = lerSlugDaUrl();

  let lojaAtual = null;
  let servicosCarregadosDaLoja = [];
  let linkInvalido = false;
  let carregandoLoja = false;
  let sincronizandoHorarios = false;
  let ultimaDataBrasilia = null;
  let seguindoDiaAtual = true;
  let ultimaAssinaturaGrade = "";

  /* ---------- Utilidades de tela ---------- */
  function atualizarRelogioBrasilia() {
    const bsb = obterTempoBrasilia();
    const [ano, mes, dia] = bsb.isoDate.split("-");
    $("relogio-brasilia").textContent = `Horário de Brasília: ${dia}/${mes}/${ano} • ${bsb.horaFormatada}`;
    return bsb;
  }

  function mostrarStatus(texto, tipo) {
    const el = $("status-msg");
    el.textContent = texto;
    el.className = "status " + tipo;
  }

  function montarLinkIndividual(slug) {
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("loja", slug);
    return url.toString();
  }

  function atualizarLinkIndividual(slug) {
    const box = $("box-link-individual");
    if (!slug) {
      box.classList.add("hidden");
      $("texto-link-individual").textContent = "-";
      return;
    }
    $("texto-link-individual").textContent = montarLinkIndividual(slug);
    box.classList.remove("hidden");
  }

  function mostrarBloqueio(titulo, info, motivo) {
    $("loja-nome").textContent = titulo;
    $("loja-info").textContent = info;
    $("box-form").classList.add("hidden");
    $("box-bloqueio").classList.remove("hidden");
    $("motivo-bloqueio").textContent = motivo;
  }

  /* ---------- Serviços e tabela de preços ---------- */
  function normalizarItensServico(lista) {
    return (lista || []).map((srv) => {
      const nome = typeof srv === "string" ? srv.trim() : String(srv?.nome || srv?.titulo || "").trim();
      if (!nome) return null;
      const rawPreco = typeof srv === "object" && srv !== null ? (srv.preco ?? srv.valor) : null;
      const temPreco = rawPreco != null && rawPreco !== "" && !Number.isNaN(Number(rawPreco));
      return { nome, preco: temPreco ? Number(rawPreco) : null };
    }).filter(Boolean);
  }

  function atualizarDestaqueTabelaPrecos() {
    const nomeSelecionado = $("servico").value;
    const boxTabela = $("box-tabela-precos-servico");

    if (!servicosCarregadosDaLoja.length) {
      boxTabela.classList.add("hidden");
      return;
    }

    boxTabela.classList.remove("hidden");
    const item = servicosCarregadosDaLoja.find((i) => i.nome === nomeSelecionado) || null;
    $("valor-servico-selecionado-texto").textContent = item
      ? `${item.nome}: ${item.preco != null ? `R$ ${formatarMoeda(item.preco)}` : "A combinar"}`
      : "-";

    document.querySelectorAll("#tabela-precos-body tr[data-servico]").forEach((tr) => {
      const ativa = Boolean(nomeSelecionado) && tr.dataset.servico === nomeSelecionado;
      tr.classList.toggle("selecionada", ativa);
      const btn = tr.querySelector(".hora-btn");
      if (btn) {
        btn.classList.toggle("selecionada", ativa);
        btn.textContent = ativa ? "Selecionado" : "Selecionar";
      }
    });
  }

  function renderizarTabelaPrecos(loja, itens) {
    servicosCarregadosDaLoja = itens;
    const tbody = $("tabela-precos-body");

    if (!itens.length) {
      tbody.innerHTML = "";
      $("box-tabela-precos-servico").classList.add("hidden");
      return;
    }

    $("titulo-tabela-precos").textContent = loja?.nome ? `Tabela de preços — ${loja.nome}` : "Tabela de preços da barbearia";

    tbody.innerHTML = itens.map((item) => {
      const precoFmt = item.preco != null ? `R$ ${formatarMoeda(item.preco)}` : "Consultar na barbearia";
      const attrNome = escaparAttr(item.nome);
      return `
        <tr data-servico="${attrNome}">
          <td><strong>${escaparHtml(item.nome)}</strong></td>
          <td><span class="preco-valor">${precoFmt}</span></td>
          <td><button type="button" class="hora-btn" data-servico="${attrNome}">Selecionar</button></td>
        </tr>`;
    }).join("");

    atualizarDestaqueTabelaPrecos();
  }

  function preencherServicosDaBarbearia(loja, servicosTabela = []) {
    const select = $("servico");
    const valorAtual = select.value;
    const fonte = servicosTabela.length > 0
      ? servicosTabela
      : (Array.isArray(loja?.servicos) && loja.servicos.length > 0 ? loja.servicos : SERVICOS_PADRAO);
    const itens = normalizarItensServico(fonte);

    select.innerHTML = `<option value="">Selecione um serviço</option>` + itens.map((srv) => {
      const precoTexto = srv.preco != null ? ` — R$ ${formatarMoeda(srv.preco)}` : "";
      const dataPreco = srv.preco != null ? ` data-preco="${srv.preco}"` : "";
      return `<option value="${escaparAttr(srv.nome)}"${dataPreco}>${escaparHtml(srv.nome)}${precoTexto}</option>`;
    }).join("");

    if (valorAtual && Array.from(select.options).some((opt) => opt.value === valorAtual)) select.value = valorAtual;
    renderizarTabelaPrecos(loja, itens);
  }

  /* ---------- Horários ---------- */
  function filtrarHorariosDisponiveis(dataStr, ocupadosSet) {
    const bsb = obterTempoBrasilia();
    const ehHoje = dataStr === bsb.isoDate;
    return GRADE_HORARIOS.filter((hora) => {
      if (ocupadosSet.has(hora)) return false;
      if (ehHoje && horaParaMinutos(hora) <= bsb.minutosDesdeMeiaNoite) return false;
      return true;
    });
  }

  function selecionarHora(hora) {
    $("hora").value = hora;
    document.querySelectorAll("#tabela-horarios-body .hora-btn[data-hora]").forEach((btn) => {
      btn.classList.toggle("selecionada", btn.dataset.hora === hora);
    });
  }

  function renderizarTabelaHorarios(disponiveis, forcarReset = false) {
    const tbody = $("tabela-horarios-body");
    const inputHora = $("hora");
    const assinatura = `${$("data").value}|${disponiveis.join(",")}`;
    if (!forcarReset && assinatura === ultimaAssinaturaGrade) return;
    ultimaAssinaturaGrade = assinatura;

    if (forcarReset || !disponiveis.includes(inputHora.value)) inputHora.value = "";
    if (!disponiveis.length) {
      tbody.innerHTML = `<tr><td colspan="3" class="muted">Sem horários disponíveis nesta data. Escolha outro dia.</td></tr>`;
      return;
    }

    tbody.innerHTML = disponiveis.map((hora) => {
      const ativa = hora === inputHora.value ? " selecionada" : "";
      return `
        <tr>
          <td><strong>${hora}</strong></td>
          <td><span class="pill-livre">Disponível</span></td>
          <td><button type="button" class="hora-btn${ativa}" data-hora="${hora}">Escolher ${hora}</button></td>
        </tr>`;
    }).join("");
  }

  function mensagemNaGrade(texto) {
    $("hora").value = "";
    ultimaAssinaturaGrade = "";
    $("tabela-horarios-body").innerHTML = `<tr><td colspan="3" class="muted">${escaparHtml(texto)}</td></tr>`;
  }

  async function carregarTabelaHorarios(forcarReset = false) {
    if (sincronizandoHorarios) return;
    sincronizandoHorarios = true;

    try {
      const bsb = atualizarRelogioBrasilia();
      const dataStr = $("data").value;

      if (linkInvalido || !dataStr) {
        return mensagemNaGrade(linkInvalido ? "Link de barbearia inválido ou não encontrado." : "Selecione uma data para ver os horários livres.");
      }

      if (!lojaAtual && !carregandoLoja) await carregarLoja(true);
      if (!lojaAtual?.id) return mensagemNaGrade("Acesse um link válido da barbearia para ver os horários.");

      if (!ultimaAssinaturaGrade) {
        $("tabela-horarios-body").innerHTML = `<tr><td colspan="3" class="muted">Verificando disponibilidade...</td></tr>`;
      }

      let ocupados;
      try {
        ocupados = await buscarHorariosOcupados(lojaAtual.id, dataStr);
      } catch (e) {
        console.warn("Falha ao consultar horários ocupados:", e);
        return mensagemNaGrade("Não foi possível verificar a disponibilidade agora. Tente novamente em instantes.");
      }

      renderizarTabelaHorarios(filtrarHorariosDisponiveis(dataStr, ocupados), forcarReset);
      ultimaDataBrasilia = bsb.isoDate;
    } catch (e) {
      console.error("Erro ao montar a tabela de horários:", e);
      mensagemNaGrade("Erro ao carregar os horários. Atualize a página.");
    } finally {
      sincronizandoHorarios = false;
    }
  }

  /* ---------- Histórico do cliente ---------- */
  async function carregarHistoricoCliente(telefoneRaw, exibirCard = false) {
    const telLimpo = limparTelefone(telefoneRaw);
    const boxStatus = $("box-status-cliente");
    const boxHist = $("box-historico-cliente");

    if (!lojaAtual?.id || telLimpo.length < 8) {
      boxStatus.classList.add("hidden");
      if (!exibirCard) boxHist.classList.add("hidden");
      return;
    }

    // ATENÇÃO (privacidade): hoje isto baixa TODOS os agendamentos da loja e filtra aqui no navegador.
    // Ideal: trocar por uma função RPC no Supabase que já devolva só o histórico deste telefone.
    const [{ data: cli }, { data: ags }] = await Promise.all([
      buscarClientePorTelefone(lojaAtual.id, telLimpo),
      listarAgendamentos(lojaAtual.id)
    ]);

    const historico = (ags || []).filter((ag) =>
      (cli && ag.cliente_id && String(ag.cliente_id) === String(cli.id)) ||
      limparTelefone(agTelefone(ag)) === telLimpo
    );

    const inputNome = $("cliente-nome");
    if (cli?.nome && !inputNome.value.trim()) inputNome.value = cli.nome;

    const nomeExibido = cli?.nome || inputNome.value.trim() || "Cliente";
    const qtdFinalizados = historico.filter((a) => normalizarStatus(a.status) === "finalizado").length;
    const qtdCancelados = historico.filter((a) => normalizarStatus(a.status) === "cancelado").length;

    boxStatus.classList.remove("hidden");
    $("texto-status-cliente").textContent = (cli || historico.length > 0)
      ? `Cadastro: ${nomeExibido} • ${qtdFinalizados} finalizado(s) • ${qtdCancelados} cancelado(s)`
      : "Novo cliente — seu cadastro e histórico serão iniciados ao confirmar.";

    if (!exibirCard && boxHist.classList.contains("hidden")) return;

    boxHist.classList.remove("hidden");
    $("resumo-historico-cliente").textContent =
      `${nomeExibido} (${telefoneRaw.trim()}) — Finalizados: ${qtdFinalizados} | Cancelados: ${qtdCancelados}`;

    $("tabela-historico-body").innerHTML = historico.length
      ? historico.map((ag) => {
          const hr = agHora(ag);
          return `<tr>
            <td><strong>${escaparHtml(agData(ag))}</strong> ${hr ? `• ${escaparHtml(hr)}` : ""}</td>
            <td>${escaparHtml(agServico(ag))}</td>
            <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong></td>
            <td>${badgeStatusHtml(ag.status)}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="4" class="muted">Nenhum serviço anterior registrado para este telefone.</td></tr>`;
  }

  /* ---------- Carregamento da barbearia ---------- */
  async function carregarLoja(apenasDados = false) {
    if (carregandoLoja) return;
    carregandoLoja = true;

    try {
      const bsb = atualizarRelogioBrasilia();
      $("loja-slug").textContent = lojaSlugParam ? "unidade: " + lojaSlugParam : "unidade: principal";
      atualizarLinkIndividual("");

      const data = await buscarLojaPublica(lojaSlugParam);

      if (!data) {
        lojaAtual = null;
        servicosCarregadosDaLoja = [];
        linkInvalido = Boolean(lojaSlugParam);
        document.title = "Agendamento — Barbearia";
        mostrarBloqueio(
          lojaSlugParam ? "Link de barbearia não encontrado" : "Barbearia não encontrada",
          lojaSlugParam ? `Nenhuma barbearia cadastrada para o link "${lojaSlugParam}".` : "Nenhuma barbearia cadastrada no banco de dados.",
          lojaSlugParam ? `O link "${lojaSlugParam}" não corresponde a uma unidade ativa.` : "Nenhuma barbearia disponível para agendamento no momento."
        );
        return;
      }

      linkInvalido = false;
      lojaAtual = data;
      atualizarLinkIndividual(data.slug);
      preencherServicosDaBarbearia(data, await buscarServicosCadastrados(data.slug));

      $("nav-inicio").href = linkPagina("index.html", data.slug);
      $("nav-admin").href = linkPagina("admin.html", data.slug);
      document.title = `${data.nome} — Agendamento`;
      $("loja-nome").textContent = data.nome;
      $("loja-slug").textContent = "unidade: " + data.slug;

      if (!data.agendamento_ativo) {
        mostrarBloqueio(data.nome, "Agendamento temporariamente indisponível.", `O agendamento online para "${data.nome}" está temporariamente indisponível.`);
        return;
      }

      $("box-bloqueio").classList.add("hidden");
      $("box-form").classList.remove("hidden");
      $("loja-info").textContent = data.status ? `${data.nome} • Status: ${data.status}` : `${data.nome} • Agendamento online disponível`;

      const campoData = $("data");
      if (!campoData.value || (seguindoDiaAtual && campoData.value !== bsb.isoDate)) {
        campoData.value = bsb.isoDate;
        seguindoDiaAtual = true;
      }
      ultimaDataBrasilia = bsb.isoDate;
      if (!apenasDados) await carregarTabelaHorarios(true);
    } finally {
      carregandoLoja = false;
    }
  }

  /* ---------- Atualização em tempo real (relógio + virada de dia) ---------- */
  async function cicloTempoRealBrasilia() {
    const bsb = atualizarRelogioBrasilia();
    if (linkInvalido) return;
    const campoData = $("data");
    if (ultimaDataBrasilia && bsb.isoDate !== ultimaDataBrasilia && (seguindoDiaAtual || campoData.value === ultimaDataBrasilia)) {
      campoData.value = bsb.isoDate;
      seguindoDiaAtual = true;
      await carregarTabelaHorarios(true);
      return;
    }
    if (campoData.value === bsb.isoDate) await carregarTabelaHorarios(false);
  }

  function aoAlterarData() {
    seguindoDiaAtual = $("data").value === obterTempoBrasilia().isoDate;
    carregarTabelaHorarios(true);
  }

  /* ---------- Envio do agendamento ---------- */
  async function enviarAgendamento(e) {
    e.preventDefault();
    if (!lojaAtual && !linkInvalido) await carregarLoja(true);
    if (linkInvalido || !lojaAtual?.id) return mostrarStatus("Link da barbearia inválido ou não identificado. Verifique o endereço acessado.", "err");
    if (!lojaAtual.agendamento_ativo) return mostrarStatus("Agendamento online indisponível no momento para esta barbearia.", "err");

    const horaEscolhida = $("hora").value;
    if (!horaEscolhida) return mostrarStatus("Selecione um horário disponível na tabela.", "err");

    const dataEscolhida = $("data").value;
    const bsb = obterTempoBrasilia();
    if (dataEscolhida === bsb.isoDate && horaParaMinutos(horaEscolhida) <= bsb.minutosDesdeMeiaNoite) {
      mostrarStatus("Esse horário já passou no horário de Brasília. Escolha outro horário livre.", "err");
      return carregarTabelaHorarios(true);
    }

    const nomeCliente = $("cliente-nome").value.trim();
    const telCliente = $("cliente-telefone").value.trim();
    if (limparTelefone(telCliente).length < 8) return mostrarStatus("Informe um telefone/WhatsApp válido.", "err");

    const select = $("servico");
    const precoAttr = select.options[select.selectedIndex]?.getAttribute("data-preco");
    const valorServico = (precoAttr != null && precoAttr !== "" && !Number.isNaN(Number(precoAttr))) ? Number(precoAttr) : 0;

    const btn = $("btn-submit");
    btn.disabled = true;

    try {
      // Confere de novo se o horário continua livre (reduz conflito entre dois clientes).
      // A garantia total exige um índice único no banco — veja o README.md.
      try {
        const ocupados = await buscarHorariosOcupados(lojaAtual.id, dataEscolhida);
        if (ocupados.has(horaEscolhida)) {
          mostrarStatus("Que pena, esse horário acabou de ser reservado. Escolha outro horário.", "err");
          return carregarTabelaHorarios(true);
        }
      } catch (_) { /* se a checagem falhar, segue para o insert */ }

      const clienteCadastrado = await garantirCadastroCliente(lojaAtual.id, nomeCliente, telCliente);

      const { error } = await inserirAgendamento({
        loja_id: lojaAtual.id, barbearia_id: lojaAtual.id, cliente_id: clienteCadastrado?.id || null,
        cliente_nome: nomeCliente, cliente_telefone: telCliente, servico: select.value,
        data: dataEscolhida, hora: horaEscolhida, valor_servico: valorServico,
        desconto: 0, valor_final: valorServico, status: "pendente"
      });
      if (error) return mostrarStatus("Erro ao gravar agendamento: " + error.message, "err");

      const dataMantida = $("data").value;
      e.target.reset();
      $("data").value = dataMantida;
      $("cliente-telefone").value = telCliente;
      $("cliente-nome").value = nomeCliente;
      atualizarDestaqueTabelaPrecos();
      mostrarStatus(`Cadastro e agendamento confirmados na ${lojaAtual.nome}!`, "ok");
      await Promise.all([carregarTabelaHorarios(true), carregarHistoricoCliente(telCliente, true)]);
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------- Eventos ---------- */
  $("btn-copiar-link").addEventListener("click", async () => {
    const link = $("texto-link-individual").textContent;
    if (!link || link === "-") return;
    const btn = $("btn-copiar-link");
    try {
      await navigator.clipboard.writeText(link);
      btn.textContent = "Link copiado!";
      setTimeout(() => { btn.textContent = "Copiar link"; }, 2000);
    } catch (_) {
      window.prompt("Copie o link da barbearia:", link);
    }
  });

  $("cliente-telefone").addEventListener("blur", (e) => carregarHistoricoCliente(e.target.value, false));
  $("btn-ver-historico-cliente").addEventListener("click", () => carregarHistoricoCliente($("cliente-telefone").value, true));
  $("servico").addEventListener("change", atualizarDestaqueTabelaPrecos);
  ["change", "input", "blur"].forEach((ev) => $("data").addEventListener(ev, aoAlterarData));

  // Delegação de eventos: um único listener por tabela (sem onclick inline)
  $("tabela-horarios-body").addEventListener("click", (e) => {
    const btn = e.target.closest(".hora-btn[data-hora]");
    if (btn) selecionarHora(btn.dataset.hora);
  });

  $("tabela-precos-body").addEventListener("click", (e) => {
    const btn = e.target.closest(".hora-btn[data-servico]");
    if (!btn) return;
    const select = $("servico");
    select.value = btn.dataset.servico;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  $("form-agendamento").addEventListener("submit", enviarAgendamento);

  setInterval(cicloTempoRealBrasilia, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cicloTempoRealBrasilia(); });

  carregarLoja();
})();
