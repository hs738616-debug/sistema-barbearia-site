/* ==========================================================================
   index.js — página pública de agendamento
   (com escolha de barbeiro, duração de serviço, dias/feriados, WhatsApp e
   autoatendimento de cancelamento pelo cliente)
   ========================================================================== */
(function () {
  "use strict";

  const lojaSlugParam = lerSlugDaUrl();

  let lojaAtual = null;
  let servicosCarregadosDaLoja = [];
  let barbeirosPublicos = [];
  let linkInvalido = false;
  let carregandoLoja = false;
  let sincronizandoHorarios = false;
  let enviandoAgendamento = false;
  let ultimaDataBrasilia = null;
  let seguindoDiaAtual = true;
  let ultimaAssinaturaGrade = "";

  function atualizarRelogioBrasilia() {
    const bsb = obterTempoBrasilia();
    const [ano, mes, dia] = bsb.isoDate.split("-");
    $("relogio-brasilia").textContent = `Horário de Brasília: ${dia}/${mes}/${ano} • ${bsb.horaFormatada}`;
    return bsb;
  }

  function mostrarStatus(texto, tipo) {
    const el = $("status-msg");
    if (!el) return;
    el.textContent = texto;
    el.className = "status " + tipo;
  }

  function mostrarStatusCancelamento(texto, tipo) {
    const el = $("status-cancelamento-cliente");
    if (!el) return;
    el.textContent = texto;
    el.className = tipo ? "status " + tipo : "status";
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

  function normalizarItensServico(lista) {
    return (lista || []).map((srv) => {
      const nome = typeof srv === "string" ? srv.trim() : String(srv?.nome || srv?.titulo || "").trim();
      if (!nome) return null;
      const rawPreco = typeof srv === "object" && srv !== null ? (srv.preco ?? srv.valor) : null;
      const temPreco = rawPreco != null && rawPreco !== "" && !Number.isNaN(Number(rawPreco));
      const duracao = typeof srv === "object" && srv !== null
        ? Math.max(15, Number(srv.duracao_minutos ?? 30))
        : 30;
      return { nome, preco: temPreco ? Number(rawPreco) : null, duracao_minutos: duracao };
    }).filter(Boolean);
  }

  function duracaoServicoSelecionado() {
    const select = $("servico");
    const opt = select?.options?.[select.selectedIndex];
    const attrDur = Number(opt?.getAttribute("data-duracao") || 0);
    if (attrDur >= 15) return attrDur;
    const item = servicosCarregadosDaLoja.find((i) => i.nome === select?.value);
    return item?.duracao_minutos || 30;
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
      ? `${item.nome} (${item.duracao_minutos || 30} min): ${item.preco != null ? `R$ ${formatarMoeda(item.preco)}` : "A combinar"}`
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
      const durFmt = `${item.duracao_minutos || 30} min`;
      const attrNome = escaparAttr(item.nome);
      return `
        <tr data-servico="${attrNome}">
          <td><strong>${escaparHtml(item.nome)}</strong><div class="muted">${escaparHtml(durFmt)}</div></td>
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
      const durTexto = srv.duracao_minutos ? ` (${srv.duracao_minutos} min)` : "";
      const dataPreco = srv.preco != null ? ` data-preco="${srv.preco}"` : "";
      const dataDur = ` data-duracao="${srv.duracao_minutos || 30}"`;
      return `<option value="${escaparAttr(srv.nome)}"${dataPreco}${dataDur}>${escaparHtml(srv.nome)}${durTexto}${precoTexto}</option>`;
    }).join("");

    if (valorAtual && Array.from(select.options).some((opt) => opt.value === valorAtual)) select.value = valorAtual;
    renderizarTabelaPrecos(loja, itens);
  }

  function preencherBarbeirosPublicos(lista) {
    barbeirosPublicos = Array.isArray(lista) ? lista : [];
    const box = $("box-barbeiro-agendamento");
    const sel = $("barbeiro-agendamento");
    if (!box || !sel) return;

    const atual = sel.value || "";
    if (!barbeirosPublicos.length) {
      sel.innerHTML = `<option value="">Qualquer barbeiro disponível</option>`;
      box.classList.add("hidden");
      return;
    }

    sel.innerHTML =
      `<option value="">Qualquer barbeiro disponível</option>` +
      barbeirosPublicos.map((b) => {
        const esp = b.especialidade ? ` — ${b.especialidade}` : "";
        return `<option value="${escaparAttr(b.id)}">${escaparHtml(b.nome)}${escaparHtml(esp)}</option>`;
      }).join("");

    if (atual && Array.from(sel.options).some((o) => o.value === atual)) {
      sel.value = atual;
    }
    box.classList.remove("hidden");
  }

  function verificarDiaAberto(dataStr) {
    const cfg = lojaAtual?.horarios_funcionamento;
    if (!cfg || !dataStr) return { aberto: true };

    if (Array.isArray(cfg.datas_bloqueadas) && cfg.datas_bloqueadas.includes(dataStr)) {
      return { aberto: false, motivo: "A barbearia estará fechada nesta data. Escolha outro dia." };
    }

    if (Array.isArray(cfg.dias_semana) && cfg.dias_semana.length > 0) {
      const [a, m, d] = dataStr.split("-").map(Number);
      const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
      if (!cfg.dias_semana.map(Number).includes(dow)) {
        return { aberto: false, motivo: "A barbearia não funciona neste dia da semana. Escolha outra data." };
      }
    }

    return { aberto: true };
  }

  function obterGradeDaLoja() {
    const cfg = lojaAtual?.horarios_funcionamento;
    if (!cfg || !cfg.abertura || !cfg.fechamento) return GRADE_HORARIOS;

    const inicioMin = horaParaMinutos(cfg.abertura);
    const fimMin = horaParaMinutos(cfg.fechamento);
    const passo = Math.max(15, Number(cfg.intervalo || 30));
    const bloqueados = new Set(Array.isArray(cfg.bloqueados) ? cfg.bloqueados : []);

    if (inicioMin < 0 || fimMin <= inicioMin) return GRADE_HORARIOS;

    const grade = [];
    for (let min = inicioMin; min <= fimMin; min += passo) {
      const hh = String(Math.floor(min / 60)).padStart(2, "0");
      const mm = String(min % 60).padStart(2, "0");
      const slot = `${hh}:${mm}`;
      if (!bloqueados.has(slot)) grade.push(slot);
    }
    return grade.length ? grade : GRADE_HORARIOS;
  }

  function filtrarHorariosDisponiveis(dataStr, ocupadosSet) {
    const bsb = obterTempoBrasilia();
    const ehHoje = dataStr === bsb.isoDate;
    const grade = obterGradeDaLoja();
    return grade.filter((hora) => {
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
    const barbId = $("barbeiro-agendamento")?.value || "";
    const duracao = duracaoServicoSelecionado();
    const assinatura = `${$("data").value}|${barbId}|${duracao}|${disponiveis.join(",")}`;
    if (!forcarReset && assinatura === ultimaAssinaturaGrade) return;
    ultimaAssinaturaGrade = assinatura;

    if (forcarReset || !disponiveis.includes(inputHora.value)) inputHora.value = "";
    if (!disponiveis.length) {
      tbody.innerHTML = `<tr><td colspan="3" class="muted">Sem horários disponíveis nesta data. Escolha outro dia ou outro profissional.</td></tr>`;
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

      const diaCheck = verificarDiaAberto(dataStr);
      if (!diaCheck.aberto) {
        return mensagemNaGrade(diaCheck.motivo);
      }

      if (!ultimaAssinaturaGrade) {
        $("tabela-horarios-body").innerHTML = `<tr><td colspan="3" class="muted">Verificando disponibilidade...</td></tr>`;
      }

      const barbeiroId = $("barbeiro-agendamento")?.value || null;
      const duracao = duracaoServicoSelecionado();

      let ocupados;
      try {
        ocupados = await buscarHorariosOcupados(lojaAtual.id, dataStr, barbeiroId, duracao);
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

  function podeCancelarPeloCliente(ag) {
    if (normalizarStatus(ag?.status) !== "pendente") return false;
    const dataAg = agData(ag);
    const horaAg = agHora(ag);
    if (!dataAg || !horaAg) return false;

    const bsb = obterTempoBrasilia();
    if (dataAg < bsb.isoDate) return false;
    if (dataAg === bsb.isoDate && horaParaMinutos(horaAg) <= bsb.minutosDesdeMeiaNoite) return false;
    return true;
  }

  async function carregarHistoricoCliente(telefoneRaw, exibirCard = false) {
    const telLimpo = limparTelefone(telefoneRaw);
    const boxStatus = $("box-status-cliente");
    const boxHist = $("box-historico-cliente");

    if (!lojaAtual?.id || telLimpo.length < 8) {
      boxStatus.classList.add("hidden");
      if (!exibirCard) boxHist.classList.add("hidden");
      return;
    }

    try {
      const resHist = await buscarHistoricoClientePublico(lojaAtual.id, telLimpo);
      const cli = resHist?.cliente || null;
      const historico = Array.isArray(resHist?.historico) ? resHist.historico : [];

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
            const barbTxt = ag.barbeiro_nome ? `Barbeiro: ${ag.barbeiro_nome}` : "";
            const btnCancelar = podeCancelarPeloCliente(ag)
              ? `<div style="margin-top:6px;"><button type="button" class="btn btn-del btn-sm" data-acao="cancelar-cliente" data-id="${escaparAttr(ag.id)}">Cancelar</button></div>`
              : "";
            return `<tr>
              <td><strong>${escaparHtml(formatarDataBr(agData(ag)))}</strong> ${hr ? `• ${escaparHtml(hr)}` : ""}</td>
              <td><div>${escaparHtml(agServico(ag))}</div>${barbTxt ? `<div class="muted">${escaparHtml(barbTxt)}</div>` : ""}</td>
              <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong></td>
              <td>${badgeStatusHtml(ag.status)}${btnCancelar}</td>
            </tr>`;
          }).join("")
        : `<tr><td colspan="4" class="muted">Nenhum serviço anterior registrado para este telefone.</td></tr>`;
    } catch (err) {
      console.warn("Falha ao carregar histórico do cliente:", err);
      boxStatus.classList.add("hidden");
      if (exibirCard) {
        boxHist.classList.remove("hidden");
        $("tabela-historico-body").innerHTML =
          `<tr><td colspan="4" class="muted">Não foi possível consultar o histórico no momento. Tente novamente em instantes.</td></tr>`;
      }
    }
  }

  async function tratarCancelamentoCliente(btn) {
    if (!lojaAtual?.id || !btn) return;
    if (btn.dataset.confirmando !== "1") {
      btn.dataset.confirmando = "1";
      btn.textContent = "Confirmar?";
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.confirmando === "1") {
          btn.dataset.confirmando = "";
          btn.textContent = "Cancelar";
        }
      }, 5000);
      return;
    }

    const agendamentoId = btn.dataset.id;
    const telefone = $("cliente-telefone").value.trim();
    btn.disabled = true;
    btn.textContent = "Cancelando...";
    mostrarStatusCancelamento("", "");

    try {
      const res = await cancelarAgendamentoPublico(lojaAtual.id, agendamentoId, telefone);
      if (!res?.ok) {
        mostrarStatusCancelamento(res?.erro || "Não foi possível cancelar este horário.", "err");
        return;
      }

      mostrarStatusCancelamento(res.mensagem || "Agendamento cancelado com sucesso!", "ok");
      await Promise.all([carregarTabelaHorarios(true), carregarHistoricoCliente(telefone, true)]);
    } catch (err) {
      mostrarStatusCancelamento("Falha de conexão ao cancelar agendamento. Tente novamente.", "err");
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.dataset.confirmando = "";
        btn.textContent = "Cancelar";
      }
    }
  }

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
        barbeirosPublicos = [];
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

      const [servicosCadastrados, barbeirosAtivos] = await Promise.all([
        buscarServicosCadastrados(data.slug),
        typeof window.listarBarbeirosPublico === "function" ? listarBarbeirosPublico(data.id) : Promise.resolve([])
      ]);

      preencherServicosDaBarbearia(data, servicosCadastrados);
      preencherBarbeirosPublicos(barbeirosAtivos);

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
    } catch (err) {
      console.error("Erro ao carregar barbearia:", err);
      mostrarBloqueio(
        "Falha de conexão",
        "Não foi possível conectar ao servidor agora.",
        "Erro de rede ao carregar os dados desta barbearia. Atualize a página e tente novamente."
      );
    } finally {
      carregandoLoja = false;
    }
  }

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

  function atualizarBotaoWhatsappConfirmacao(dados) {
    const box = $("box-confirmacao-whats");
    const linkEl = $("btn-whats-confirmacao");
    if (!box || !linkEl) return;

    const foneLoja = normalizarWhatsappBr(lojaAtual?.whatsapp || lojaAtual?.telefone);
    if (!foneLoja) {
      box.classList.add("hidden");
      return;
    }

    const barbTxt = dados.barbeiroNome ? `\n• Barbeiro: *${dados.barbeiroNome}*` : "";
    const msg =
      `Olá *${lojaAtual.nome}*! Acabei de confirmar meu agendamento:\n` +
      `• Cliente: *${dados.nomeCliente}*\n` +
      `• Serviço: *${dados.servico}* (R$ ${formatarMoeda(dados.valor)})\n` +
      `• Data: *${formatarDataBr(dados.data)}* às *${dados.hora}*` +
      barbTxt;

    linkEl.href = `https://wa.me/${foneLoja}?text=${encodeURIComponent(msg)}`;
    box.classList.remove("hidden");
  }

  async function enviarAgendamento(e) {
    e.preventDefault();
    if (enviandoAgendamento) return;

    const btn = $("btn-submit");
    const textoOriginalBtn = btn.textContent || "Confirmar Agendamento";
    enviandoAgendamento = true;
    btn.disabled = true;
    btn.textContent = "Verificando e confirmando...";
    $("box-confirmacao-whats")?.classList.add("hidden");

    try {
      const lojaAtualizada = await buscarLojaPublica(lojaSlugParam || lojaAtual?.slug);
      if (lojaAtualizada) {
        lojaAtual = lojaAtualizada;
      }

      if (linkInvalido || !lojaAtual?.id) {
        return mostrarStatus("Link da barbearia inválido ou não identificado. Verifique o endereço acessado.", "err");
      }
      if (!lojaAtual.agendamento_ativo) {
        mostrarBloqueio(
          lojaAtual.nome,
          "Agendamento temporariamente indisponível.",
          `O agendamento online para "${lojaAtual.nome}" está indisponível no momento.`
        );
        return mostrarStatus("Agendamento online indisponível no momento para esta barbearia.", "err");
      }

      const servicoEscolhido = $("servico").value.trim();
      if (!servicoEscolhido) {
        return mostrarStatus("Selecione o tipo de corte ou serviço.", "err");
      }

      const horaEscolhida = $("hora").value.trim();
      if (!horaEscolhida) {
        return mostrarStatus("Selecione um horário disponível na tabela.", "err");
      }

      const dataEscolhida = $("data").value;
      const bsb = obterTempoBrasilia();
      if (!dataEscolhida) {
        return mostrarStatus("Selecione uma data válida para o agendamento.", "err");
      }
      const diaCheck = verificarDiaAberto(dataEscolhida);
      if (!diaCheck.aberto) {
        await carregarTabelaHorarios(true);
        return mostrarStatus(diaCheck.motivo, "err");
      }
      if (dataEscolhida < bsb.isoDate || (dataEscolhida === bsb.isoDate && horaParaMinutos(horaEscolhida) <= bsb.minutosDesdeMeiaNoite)) {
        mostrarStatus("Esse horário já passou no horário de Brasília. Escolha outro horário livre.", "err");
        await carregarTabelaHorarios(true);
        return;
      }

      const nomeCliente = $("cliente-nome").value.trim();
      const telCliente = $("cliente-telefone").value.trim();
      if (!nomeCliente || nomeCliente.length < 2) {
        return mostrarStatus("Informe seu nome completo.", "err");
      }
      if (limparTelefone(telCliente).length < 10) {
        return mostrarStatus("Informe um telefone/WhatsApp válido com DDD.", "err");
      }

      const select = $("servico");
      const precoAttr = select.options[select.selectedIndex]?.getAttribute("data-preco");
      const valorServico = (precoAttr != null && precoAttr !== "" && !Number.isNaN(Number(precoAttr))) ? Number(precoAttr) : 0;
      const barbeiroEscolhidoId = $("barbeiro-agendamento")?.value || null;
      const duracaoEscolhida = duracaoServicoSelecionado();

      const ocupados = await buscarHorariosOcupados(lojaAtual.id, dataEscolhida, barbeiroEscolhidoId, duracaoEscolhida);
      if (ocupados.has(horaEscolhida)) {
        mostrarStatus("Que pena! Outro cliente acabou de reservar esse horário. Escolha outro horário livre.", "err");
        await carregarTabelaHorarios(true);
        return;
      }

      const resultado = await criarAgendamentoPublico({
        loja_id: lojaAtual.id,
        barbearia_id: lojaAtual.id,
        cliente_nome: nomeCliente,
        cliente_telefone: telCliente,
        servico: servicoEscolhido,
        data: dataEscolhida,
        hora: horaEscolhida,
        valor_servico: valorServico,
        barbeiro_id: barbeiroEscolhidoId
      });

      if (!resultado?.ok) {
        if (resultado?.codigo === "HORARIO_OCUPADO" || resultado?.codigo === "DIA_FECHADO" || resultado?.codigo === "DIA_BLOQUEADO") {
          mostrarStatus(
            resultado.erro || "Que pena! Outro cliente acabou de reservar esse horário. Escolha outro horário livre.",
            "err"
          );
          await carregarTabelaHorarios(true);
          return;
        }
        return mostrarStatus(resultado?.erro || "Erro ao gravar agendamento. Tente novamente.", "err");
      }

      const barbNomeFinal = resultado.barbeiro_nome || ($("barbeiro-agendamento")?.selectedOptions?.[0]?.textContent?.split(" — ")[0] || "");
      const valorFinalServidor = resultado.valor_servico != null ? Number(resultado.valor_servico) : valorServico;

      const dataMantida = $("data").value;
      e.target.reset();
      $("data").value = dataMantida;
      $("cliente-telefone").value = telCliente;
      $("cliente-nome").value = nomeCliente;
      if (barbeiroEscolhidoId && $("barbeiro-agendamento")) {
        $("barbeiro-agendamento").value = barbeiroEscolhidoId;
      }
      atualizarDestaqueTabelaPrecos();

      const infoBarb = barbNomeFinal && barbNomeFinal !== "Qualquer barbeiro disponível" ? ` com ${barbNomeFinal}` : "";
      mostrarStatus(
        `Cadastro e agendamento confirmados na ${lojaAtual.nome}${infoBarb} para ${formatarDataBr(dataEscolhida)} às ${horaEscolhida}!`,
        "ok"
      );

      atualizarBotaoWhatsappConfirmacao({
        nomeCliente,
        servico: servicoEscolhido,
        valor: valorFinalServidor,
        data: dataEscolhida,
        hora: horaEscolhida,
        barbeiroNome: barbNomeFinal !== "Qualquer barbeiro disponível" ? barbNomeFinal : ""
      });

      await Promise.all([carregarTabelaHorarios(true), carregarHistoricoCliente(telCliente, true)]);
    } catch (err) {
      console.error("Erro ao enviar agendamento:", err);
      mostrarStatus("Falha de conexão ao confirmar agendamento. Verifique sua internet e tente novamente.", "err");
    } finally {
      enviandoAgendamento = false;
      btn.disabled = false;
      btn.textContent = textoOriginalBtn;
    }
  }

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
  $("servico").addEventListener("change", () => {
    atualizarDestaqueTabelaPrecos();
    carregarTabelaHorarios(true);
  });
  $("barbeiro-agendamento")?.addEventListener("change", () => carregarTabelaHorarios(true));
  ["change", "input", "blur"].forEach((ev) => $("data").addEventListener(ev, aoAlterarData));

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

  $("tabela-historico-body")?.addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-acao="cancelar-cliente"]');
    if (btn) tratarCancelamentoCliente(btn);
  });

  $("form-agendamento").addEventListener("submit", enviarAgendamento);

  setInterval(cicloTempoRealBrasilia, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cicloTempoRealBrasilia(); });

  carregarLoja();
})();
