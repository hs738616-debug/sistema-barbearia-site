/* ==========================================================================
   index.js — página pública de agendamento e diretório de barbearias
   ========================================================================== */
(function () {
  "use strict";

  const DIAS_MAX_AGENDA = 60;
  const lojaSlugParam = lerSlugDaUrl();

  let diretorioLojas = [];
  let lojaAtual = null;
  let servicosCarregadosDaLoja = [];
  let barbeirosPublicos = [];
  let historicoClienteCache = [];
  let ultimoAgendamentoConfirmado = null;
  let agendamentoEmRemarcacao = null;
  let linkInvalido = false;
  let emModoDiretorio = false;
  let carregandoLoja = false;
  let sincronizandoHorarios = false;
  let enviandoAgendamento = false;
  let ultimaDataBrasilia = null;
  let seguindoDiaAtual = true;
  let ultimaAssinaturaGrade = "";

  function formatarTelefoneAgendamento(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length > 11) d = d.slice(2);
    d = d.slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
  }

  function telefoneAgendamentoValido(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
    if (d.length < 10 || d.length > 11) return false;
    const ddd = Number(d.slice(0, 2));
    if (ddd < 11 || ddd > 99) return false;
    if (/^(\d)\1+$/.test(d)) return false;
    if (d.length === 11 && d[2] !== "9") return false;
    return true;
  }

  function atualizarNomeBarbeariaNaInterface(nome) {
    if ($("loja-nome")) $("loja-nome").textContent = nome;
    if ($("app-loja-nome")) $("app-loja-nome").textContent = nome;
  }

  function atualizarRelogioBrasilia() {
    const bsb = obterTempoBrasilia();
    const [ano, mes, dia] = bsb.isoDate.split("-");
    $("relogio-brasilia").textContent = `Horário de Brasília: ${dia}/${mes}/${ano} • ${bsb.horaFormatada}`;
    atualizarLimitesCampoData(bsb.isoDate);
    return bsb;
  }

  function atualizarLimitesCampoData(isoHoje) {
    const campoData = $("data");
    if (!campoData || !isoHoje) return;
    campoData.min = isoHoje;
    campoData.max = somarDiasIso(isoHoje, DIAS_MAX_AGENDA);
  }

  function mostrarStatus(texto, tipo) {
    const el = $("status-msg");
    if (!el) return;
    el.textContent = texto;
    el.className = tipo ? "status " + tipo : "status";
  }

  function mostrarStatusCancelamento(texto, tipo) {
    const el = $("status-cancelamento-cliente");
    if (!el) return;
    el.textContent = texto;
    el.className = tipo ? "status " + tipo : "status";
  }

  function urlExternaSegura(raw) {
    if (typeof sanitizarUrlHttps === "function") {
      return sanitizarUrlHttps(raw, { permitirDataImagem: false });
    }
    const s = String(raw || "").trim();
    return /^https:\/\//i.test(s) ? s : "";
  }

  function urlInstagramSegura(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return urlExternaSegura(s);
    const handle = s.replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "");
    return handle ? `https://instagram.com/${handle}` : "";
  }

  function renderizarLogoBarbearia(loja) {
    const imgEl = $("loja-logo");
    const fallbackEl = $("loja-logo-fallback");
    if (!imgEl || !fallbackEl) return;

    if (!loja?.nome) {
      imgEl.classList.add("hidden");
      fallbackEl.classList.add("hidden");
      return;
    }

    const ehPremium = typeof planoDaLoja === "function" ? planoDaLoja(loja) === "premium" : String(loja.plano || "").toLowerCase() === "premium";
    const logoUrl = ehPremium && typeof sanitizarUrlHttps === "function"
      ? sanitizarUrlHttps(loja.logo_url, { permitirDataImagem: true })
      : "";
    if (logoUrl) {
      imgEl.src = logoUrl;
      imgEl.alt = `Logo de ${loja.nome}`;
      imgEl.classList.remove("hidden");
      fallbackEl.classList.add("hidden");
      imgEl.onerror = () => {
        imgEl.classList.add("hidden");
        fallbackEl.textContent = (loja.nome || "B").trim().charAt(0).toUpperCase();
        fallbackEl.classList.remove("hidden");
      };
    } else {
      imgEl.classList.add("hidden");
      fallbackEl.textContent = (loja.nome || "B").trim().charAt(0).toUpperCase();
      fallbackEl.classList.remove("hidden");
    }
  }

  function renderizarPerfilPublicoLoja(loja) {
    const box = $("box-perfil-loja-detalhes");
    const endEl = $("loja-endereco");
    const btnMaps = $("btn-loja-maps");
    const btnInsta = $("btn-loja-instagram");
    const btnWhats = $("btn-loja-whatsapp");

    renderizarLogoBarbearia(loja);

    if (!loja || !box) {
      box?.classList.add("hidden");
      return;
    }

    const ehPremium = typeof planoDaLoja === "function" ? planoDaLoja(loja) === "premium" : String(loja.plano || "").toLowerCase() === "premium";
    const endereco = String(loja.endereco || "").trim();
    const mapsUrl = ehPremium ? urlExternaSegura(loja.maps_url) : "";
    const instaUrl = ehPremium ? urlInstagramSegura(loja.instagram) : "";
    const whatsNum = normalizarWhatsappBr(loja.whatsapp || loja.telefone);

    if (endEl) {
      endEl.textContent = endereco ? `Endereço: ${endereco}` : "";
      endEl.classList.toggle("hidden", !endereco);
    }
    if (btnMaps) {
      btnMaps.href = mapsUrl || "#";
      btnMaps.classList.toggle("hidden", !mapsUrl);
    }
    if (btnInsta) {
      btnInsta.href = instaUrl || "#";
      btnInsta.textContent = loja.instagram && !/^https?:/i.test(loja.instagram)
        ? `Instagram (@${String(loja.instagram).replace(/^@+/, "")})`
        : "Instagram";
      btnInsta.classList.toggle("hidden", !instaUrl);
    }
    if (btnWhats) {
      btnWhats.href = whatsNum ? `https://wa.me/${whatsNum}` : "#";
      btnWhats.classList.toggle("hidden", !whatsNum);
    }

    const temAlgo = Boolean(endereco || mapsUrl || instaUrl || whatsNum);
    box.classList.toggle("hidden", !temAlgo);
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
      box?.classList.add("hidden");
      if ($("texto-link-individual")) $("texto-link-individual").textContent = "-";
      return;
    }
    $("texto-link-individual").textContent = montarLinkIndividual(slug);
    box.classList.remove("hidden");
  }

  function mostrarBloqueio(titulo, info, motivo) {
    atualizarNomeBarbeariaNaInterface(titulo);
    $("loja-info").textContent = info;
    $("box-form").classList.add("hidden");
    $("barra-resumo-mobile")?.classList.add("hidden");
    $("box-bloqueio").classList.remove("hidden");
    $("motivo-bloqueio").textContent = motivo;
  }

  function renderizarDiretorioLojas() {
    const container = $("lista-diretorio-lojas");
    const contador = $("contador-diretorio-lojas");
    if (!container) return;

    const termo = String($("busca-diretorio-lojas")?.value || "").trim().toLowerCase();
    const ordenadas = [...(diretorioLojas || [])]
      .filter((loja) => {
        if (!termo) return true;
        const alvo = `${loja?.nome || ""} ${loja?.endereco || ""} ${loja?.slug || ""}`.toLowerCase();
        return alvo.includes(termo);
      })
      .sort((a, b) => {
        const aPrem = String(a?.plano || "").toLowerCase() === "premium" ? 0 : 1;
        const bPrem = String(b?.plano || "").toLowerCase() === "premium" ? 0 : 1;
        if (aPrem !== bPrem) return aPrem - bPrem;
        return String(a?.nome || "").localeCompare(String(b?.nome || ""), "pt-BR");
      });

    if (contador) {
      const total = Array.isArray(diretorioLojas) ? diretorioLojas.length : 0;
      contador.textContent = total
        ? `${ordenadas.length} de ${total} barbearia(s) disponível(is)`
        : "";
    }

    if (!ordenadas.length) {
      container.innerHTML = `<div style="grid-column:1 / -1;">${
        typeof estadoVazioHtml === "function"
          ? estadoVazioHtml({
              icone: "search",
              titulo: termo ? "Nenhuma barbearia encontrada" : "Nenhuma barbearia ativa no momento",
              descricao: termo ? "Tente buscar por outro nome, bairro ou cidade." : "Cadastre sua barbearia em Planos para começar com 7 dias grátis."
            })
          : `<p class="muted">Nenhuma barbearia ativa encontrada no momento.</p>`
      }</div>`;
      return;
    }

    container.innerHTML = ordenadas.map((loja) => {
      const linkLoja = linkPagina("index.html", loja.slug);
      const ehPremium = typeof planoDaLoja === "function" ? planoDaLoja(loja) === "premium" : String(loja.plano || "").toLowerCase() === "premium";
      const logoUrl = ehPremium && typeof sanitizarUrlHttps === "function"
        ? sanitizarUrlHttps(loja.logo_url, { permitirDataImagem: true })
        : "";
      const inicial = escaparHtml((loja.nome || "B").trim().charAt(0).toUpperCase());
      const avatarHtml = logoUrl
        ? `<img class="diretorio-avatar" src="${escaparAttr(logoUrl)}" alt="${escaparAttr(loja.nome)}" />`
        : `<div class="diretorio-avatar diretorio-avatar-fallback" aria-hidden="true">${inicial}</div>`;

      const mapsUrl = ehPremium ? urlExternaSegura(loja.maps_url) : "";
      const enderecoHtml = loja.endereco
        ? `<div class="muted diretorio-end">${escaparHtml(loja.endereco)}</div>`
        : `<div class="muted diretorio-end">Agendamento online disponível</div>`;

      const badgeStatus = loja.agendamento_ativo
        ? `<span class="pill-livre">Aberto para agendamento</span>`
        : `<span class="badge-status badge-pendente">Agenda pausada</span>`;
      const badgeDestaque = ehPremium ? `<span class="badge-plano-premium">Destaque</span>` : "";

      return `
        <article class="diretorio-card${ehPremium ? " diretorio-card-premium" : ""}">
          <div class="diretorio-card-top">
            ${avatarHtml}
            <div style="min-width:0; flex:1;">
              <h3>${escaparHtml(loja.nome)}</h3>
              ${enderecoHtml}
            </div>
          </div>
          <div class="diretorio-card-meta">${badgeDestaque}${badgeStatus}</div>
          <div class="diretorio-card-acoes">
            <a class="btn" href="${escaparAttr(linkLoja)}">Agendar aqui</a>
            ${mapsUrl ? `<a class="btn btn-sec btn-sm" href="${escaparAttr(mapsUrl)}" target="_blank" rel="noopener noreferrer">Mapa</a>` : ""}
          </div>
        </article>`;
    }).join("");
  }

  async function iniciarDiretorioPublico() {
    emModoDiretorio = true;
    lojaAtual = null;
    linkInvalido = false;

    document.title = "Agendamento Online — Escolha sua Barbearia";
    $("hero-motto").textContent = "Diretório Oficial • Agende sem complicação";
    atualizarNomeBarbeariaNaInterface("Escolha sua Barbearia");
    $("loja-info").textContent = "Selecione uma unidade abaixo ou acesse o link exclusivo da sua barbearia.";
    $("loja-slug").textContent = "diretório público";
    $("nav-diretorio")?.classList.add("hidden");
    $("nav-inicio")?.classList.add("hidden");
    $("box-link-individual")?.classList.add("hidden");
    $("box-perfil-loja-detalhes")?.classList.add("hidden");
    $("barra-resumo-mobile")?.classList.add("hidden");
    renderizarLogoBarbearia(null);

    $("box-form")?.classList.add("hidden");
    $("box-bloqueio")?.classList.add("hidden");
    $("box-historico-cliente")?.classList.add("hidden");
    $("secao-diretorio-lojas")?.classList.remove("hidden");

    const lista = $("lista-diretorio-lojas");
    if (lista) {
      lista.innerHTML = typeof skeletonCardsHtml === "function"
        ? skeletonCardsHtml(3)
        : `<p class="muted">Carregando barbearias disponíveis...</p>`;
    }

    try {
      diretorioLojas = await listarBarbeariasPublicas();
      renderizarDiretorioLojas();
    } catch (err) {
      console.error("Falha ao listar barbearias:", err);
      if (lista) {
        lista.innerHTML = `<p class="muted">Não foi possível carregar as barbearias agora. Tente atualizar a página.</p>`;
      }
    }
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
    if (agendamentoEmRemarcacao?.duracao_minutos >= 15) {
      return Number(agendamentoEmRemarcacao.duracao_minutos);
    }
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
    const bsb = obterTempoBrasilia();
    const maxData = somarDiasIso(bsb.isoDate, DIAS_MAX_AGENDA);
    if (dataStr < bsb.isoDate) {
      return { aberto: false, motivo: "Escolha a data de hoje ou um dia futuro no calendário." };
    }
    if (dataStr > maxData) {
      return { aberto: false, motivo: `Agendamentos permitidos com até ${DIAS_MAX_AGENDA} dias de antecedência (até ${formatarDataBr(maxData)}).` };
    }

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

    const barbId = $("barbeiro-agendamento")?.value || "";
    if (barbId) {
      const barb = barbeirosPublicos.find((b) => String(b.id) === String(barbId));
      if (barb?.horarios_config && !barbeiroDisponivelNoHorario(barb.horarios_config, dataStr, -1, 30)) {
        return { aberto: false, motivo: `${barb.nome} está de folga ou não atende nesta data. Selecione outro dia ou outro barbeiro.` };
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
    const duracao = duracaoServicoSelecionado();
    const barbId = $("barbeiro-agendamento")?.value || "";
    const barbSel = barbId ? barbeirosPublicos.find((b) => String(b.id) === String(barbId)) : null;

    return grade.filter((hora) => {
      if (ocupadosSet.has(hora)) return false;
      const slotMin = horaParaMinutos(hora);
      if (ehHoje && slotMin <= bsb.minutosDesdeMeiaNoite) return false;

      if (barbSel?.horarios_config) {
        if (!barbeiroDisponivelNoHorario(barbSel.horarios_config, dataStr, slotMin, duracao)) return false;
      } else if (!barbId && barbeirosPublicos.length > 0) {
        const algumLivre = barbeirosPublicos.some((b) =>
          !b.horarios_config || barbeiroDisponivelNoHorario(b.horarios_config, dataStr, slotMin, duracao)
        );
        if (!algumLivre) return false;
      }

      return true;
    });
  }

  function atualizarPassosEResumoMobile() {
    const servNome = String($("servico")?.value || "").trim();
    const barbEl = $("barbeiro-agendamento");
    const temBarbSelect = barbEl && !$("box-barbeiro-agendamento")?.classList.contains("hidden");
    const barbTexto = temBarbSelect ? (barbEl.selectedOptions?.[0]?.textContent?.split(" — ")[0] || "Qualquer") : "Disponível";
    const dataIso = String($("data")?.value || "").trim();
    const horaVal = String($("hora")?.value || "").trim();
    const telVal = String($("cliente-telefone")?.value || "").trim();
    const nomeVal = String($("cliente-nome")?.value || "").trim();

    const passo1Ok = Boolean(servNome);
    const passo2Ok = passo1Ok && (!temBarbSelect || Boolean(barbEl.value !== undefined));
    const passo3Ok = Boolean(dataIso && horaVal);
    const passo4Ok = limparTelefone(telVal).length >= 8 && nomeVal.length >= 2;

    let passoAtual = 1;
    if (passo1Ok && !passo3Ok) passoAtual = 3;
    if (passo1Ok && passo3Ok && !passo4Ok) passoAtual = 4;
    if (passo1Ok && passo3Ok && passo4Ok) passoAtual = 4;

    document.querySelectorAll("#agendamento-passos .booking-step").forEach((li) => {
      const n = Number(li.getAttribute("data-step") || 0);
      const concluido =
        (n === 1 && passo1Ok) ||
        (n === 2 && passo1Ok && passo2Ok) ||
        (n === 3 && passo3Ok) ||
        (n === 4 && passo4Ok);
      li.classList.toggle("concluido", concluido);
      li.classList.toggle("ativo", n === passoAtual && !concluido);
    });

    const barra = $("barra-resumo-mobile");
    if (!barra) return;
    const exibirBarra = !emModoDiretorio && !linkInvalido && !$("box-form")?.classList.contains("hidden");
    barra.classList.toggle("hidden", !exibirBarra);
    if (!exibirBarra) return;

    const itemSrv = servicosCarregadosDaLoja.find((s) => s.nome.toLowerCase() === servNome.toLowerCase());
    const precoTxt = itemSrv ? ` · R$ ${formatarMoeda(itemSrv.valor ?? itemSrv.preco ?? 0)}` : "";

    if ($("mobile-resumo-servico")) {
      $("mobile-resumo-servico").textContent = servNome ? `${servNome}${precoTxt}` : "1. Escolha um serviço";
    }
    if ($("mobile-resumo-detalhe")) {
      if (dataIso && horaVal) {
        $("mobile-resumo-detalhe").textContent = `${formatarDataBr(dataIso)} às ${horaVal} · ${barbTexto}`;
      } else if (dataIso) {
        $("mobile-resumo-detalhe").textContent = `${formatarDataBr(dataIso)} · Selecione um horário`;
      } else {
        $("mobile-resumo-detalhe").textContent = "Selecione data e horário disponíveis";
      }
    }
    const btnResumo = $("btn-resumo-mobile-acao");
    if (btnResumo) {
      btnResumo.textContent = (passo1Ok && passo3Ok && passo4Ok)
        ? (agendamentoEmRemarcacao ? "Remarcar" : "Confirmar")
        : (!passo1Ok ? "Ver serviços" : (!passo3Ok ? "Ver horários" : "Finalizar"));
    }
  }

  function selecionarHora(hora) {
    $("hora").value = hora;
    document.querySelectorAll("#tabela-horarios-body .hora-btn[data-hora]").forEach((btn) => {
      btn.classList.toggle("selecionada", btn.dataset.hora === hora);
    });
    atualizarPassosEResumoMobile();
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
      tbody.innerHTML = typeof estadoVazioHtml === "function"
        ? estadoVazioHtml({
            colspan: 3,
            icone: "calendar",
            titulo: "Nenhum horário livre nesta data",
            descricao: "Escolha outro dia ou altere o barbeiro selecionado."
          })
        : `<tr><td colspan="3" class="muted">Sem horários disponíveis nesta data. Escolha outro dia ou outro profissional.</td></tr>`;
      atualizarPassosEResumoMobile();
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
    atualizarPassosEResumoMobile();
  }

  function mensagemNaGrade(texto) {
    $("hora").value = "";
    ultimaAssinaturaGrade = "";
    $("tabela-horarios-body").innerHTML = `<tr><td colspan="3" class="muted">${escaparHtml(texto)}</td></tr>`;
    atualizarPassosEResumoMobile();
  }

  async function carregarTabelaHorarios(forcarReset = false) {
    if (emModoDiretorio || sincronizandoHorarios) return;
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
        $("tabela-horarios-body").innerHTML = typeof skeletonTabelaHtml === "function"
          ? skeletonTabelaHtml(3, 4)
          : `<tr><td colspan="3" class="muted">Verificando disponibilidade...</td></tr>`;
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

  function podeAlterarPeloCliente(ag) {
    if (normalizarStatus(ag?.status) !== "pendente") return false;
    const dataAg = agData(ag);
    const horaAg = agHora(ag);
    if (!dataAg || !horaAg) return false;

    const bsb = obterTempoBrasilia();
    if (dataAg < bsb.isoDate) return false;
    if (dataAg === bsb.isoDate && horaParaMinutos(horaAg) <= bsb.minutosDesdeMeiaNoite) return false;
    return true;
  }

  function sairModoRemarcacao({ manterMensagem = false } = {}) {
    agendamentoEmRemarcacao = null;
    $("banner-remarcacao")?.classList.add("hidden");
    if ($("servico")) $("servico").disabled = false;
    if ($("cliente-telefone")) $("cliente-telefone").readOnly = false;
    if ($("cliente-nome")) $("cliente-nome").readOnly = false;
    if ($("btn-submit")) $("btn-submit").textContent = "Confirmar Agendamento";
    if (!manterMensagem) mostrarStatus("", "");
  }

  function entrarModoRemarcacao(ag) {
    if (!ag || !podeAlterarPeloCliente(ag)) return;
    const servNome = agServico(ag);
    const itemSrv = servicosCarregadosDaLoja.find((s) => s.nome.toLowerCase() === servNome.toLowerCase());

    agendamentoEmRemarcacao = {
      id: ag.id,
      servico: servNome,
      duracao_minutos: Number(ag.duracao_minutos || itemSrv?.duracao_minutos || 30),
      barbeiro_id: ag.barbeiro_id || "",
      data: agData(ag),
      hora: agHora(ag)
    };

    const selServ = $("servico");
    if (selServ) {
      if (!Array.from(selServ.options).some((o) => o.value === servNome)) {
        const opt = document.createElement("option");
        opt.value = servNome;
        opt.textContent = servNome;
        selServ.appendChild(opt);
      }
      selServ.value = servNome;
      selServ.disabled = true;
      atualizarDestaqueTabelaPrecos();
    }

    if ($("barbeiro-agendamento")) {
      $("barbeiro-agendamento").value = ag.barbeiro_id ? String(ag.barbeiro_id) : "";
    }

    $("cliente-telefone").readOnly = true;
    $("cliente-nome").readOnly = true;
    $("hora").value = "";
    $("btn-submit").textContent = "Confirmar Remarcação";

    $("texto-remarcacao").textContent =
      `Remarcando "${servNome}" (atual: ${formatarDataBr(agData(ag))} às ${agHora(ag)}). Escolha nova data e horário abaixo.`;
    $("banner-remarcacao")?.classList.remove("hidden");
    mostrarStatus("", "");

    carregarTabelaHorarios(true);
    $("box-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function calcularDadosFidelidadeCliente(totalFinalizados, resgates, loja) {
    const cfg = loja?.horarios_funcionamento?.fidelidade;
    if (cfg && cfg.ativo === false) {
      return { ativo: false };
    }
    const meta = Math.max(3, Math.min(20, Number(cfg?.meta_cortes || 10)));
    const premio = String(cfg?.premio || "1 Corte Grátis").trim() || "1 Corte Grátis";
    const total = Math.max(0, Number(totalFinalizados || 0));
    const qtdResgates = Math.max(0, Number(resgates || 0));
    const disponivel = Math.max(0, total - qtdResgates * meta);
    const premioPronto = disponivel >= meta;
    const resgatesDisponiveis = Math.floor(disponivel / meta);
    const selosNoCartao = premioPronto ? meta : disponivel;
    const faltam = premioPronto ? 0 : meta - selosNoCartao;
    const percentual = Math.min(100, Math.round((selosNoCartao / meta) * 100));
    return {
      ativo: true,
      meta,
      premio,
      total,
      qtdResgates,
      selosNoCartao,
      faltam,
      premioPronto,
      resgatesDisponiveis,
      percentual
    };
  }

  function renderizarCartaoFidelidadeCliente(info) {
    const box = $("box-fidelidade-cliente");
    if (!box) return;
    if (!info || !info.ativo) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }

    const selosHtml = Array.from({ length: info.meta }, (_, idx) => {
      const num = idx + 1;
      const marcado = num <= info.selosNoCartao;
      const ultimo = num === info.meta;
      const cls = [
        "fidelidade-selo",
        marcado ? "marcado" : "",
        ultimo ? "ultimo" : ""
      ].filter(Boolean).join(" ");
      const conteudo = marcado ? "✓" : (ultimo ? "★" : String(num));
      const label = marcado ? `Selo ${num} concluído` : `Selo ${num} pendente`;
      return `<span class="${cls}" title="${escaparAttr(label)}" aria-label="${escaparAttr(label)}">${conteudo}</span>`;
    }).join("");

    const badgeStatus = info.premioPronto
      ? `<span class="badge-status badge-finalizado">${info.resgatesDisponiveis > 1 ? `${info.resgatesDisponiveis}x Prêmios liberados` : "Prêmio liberado"}</span>`
      : `<span class="fidelidade-contagem">${info.selosNoCartao}/${info.meta} selos</span>`;

    const subtitulo = info.premioPronto
      ? `Parabéns! Você completou ${info.meta} atendimentos e pode resgatar: <strong>${escaparHtml(info.premio)}</strong> na recepção.`
      : `Complete <strong>${info.meta}</strong> atendimentos finalizados para ganhar <strong>${escaparHtml(info.premio)}</strong>. Faltam <strong>${info.faltam}</strong>.`;

    box.innerHTML = `
      <div class="fidelidade-topo">
        <div>
          <h3 class="fidelidade-titulo">Cartão Fidelidade Digital</h3>
          <p class="fidelidade-sub">${subtitulo}</p>
        </div>
        ${badgeStatus}
      </div>
      <div class="fidelidade-progresso-track" role="progressbar" aria-valuenow="${info.selosNoCartao}" aria-valuemin="0" aria-valuemax="${info.meta}">
        <div class="fidelidade-progresso-fill" style="width:${info.percentual}%"></div>
      </div>
      <div class="fidelidade-selos-grid">${selosHtml}</div>
      ${info.qtdResgates > 0 ? `<div class="fidelidade-rodape">Prêmios já resgatados nesta unidade: ${info.qtdResgates}</div>` : ""}
    `;
    box.classList.remove("hidden");
  }

  async function carregarHistoricoCliente(telefoneRaw, exibirCard = false) {
    const telLimpo = limparTelefone(telefoneRaw);
    const boxStatus = $("box-status-cliente");
    const boxHist = $("box-historico-cliente");

    if (!lojaAtual?.id || telLimpo.length < 8) {
      boxStatus.classList.add("hidden");
      renderizarCartaoFidelidadeCliente(null);
      if (!exibirCard) boxHist.classList.add("hidden");
      return;
    }

    try {
      const resHist = await buscarHistoricoClientePublico(lojaAtual.id, telLimpo);
      const cli = resHist?.cliente || null;
      const historico = Array.isArray(resHist?.historico) ? resHist.historico : [];
      historicoClienteCache = historico;

      const inputNome = $("cliente-nome");
      if (cli?.nome && !inputNome.value.trim()) inputNome.value = cli.nome;

      const nomeExibido = cli?.nome || inputNome.value.trim() || "Cliente";
      const qtdFinalizados = historico.filter((a) => normalizarStatus(a.status) === "finalizado").length;
      const qtdCancelados = historico.filter((a) => normalizarStatus(a.status) === "cancelado").length;
      const qtdPendentes = historico.filter((a) => normalizarStatus(a.status) === "pendente").length;

      const totalFinalizados = Number(cli?.total_finalizados ?? qtdFinalizados);
      const resgatesLocais = typeof lerResgatesFidelidadeLocais === "function"
        ? Number(lerResgatesFidelidadeLocais(lojaAtual.id)?.[telLimpo] || 0)
        : 0;
      const resgates = cli && cli.fidelidade_resgates != null
        ? Number(cli.fidelidade_resgates)
        : resgatesLocais;
      const infoFidelidade = calcularDadosFidelidadeCliente(totalFinalizados, resgates, lojaAtual);

      boxStatus.classList.remove("hidden");
      if (cli || historico.length > 0) {
        const resumoFid = infoFidelidade.ativo
          ? ` · Fidelidade: ${infoFidelidade.premioPronto ? "Prêmio liberado!" : `${infoFidelidade.selosNoCartao}/${infoFidelidade.meta}`}`
          : "";
        $("texto-status-cliente").textContent =
          `${nomeExibido} · ${qtdPendentes} pendente(s) · ${totalFinalizados} finalizado(s)${resumoFid}`;
      } else {
        $("texto-status-cliente").textContent = "Novo cliente — seu cadastro e cartão fidelidade serão iniciados ao confirmar.";
      }

      if (!exibirCard && boxHist.classList.contains("hidden")) return;

      boxHist.classList.remove("hidden");
      $("resumo-historico-cliente").textContent =
        `${nomeExibido} (${telefoneRaw.trim()}) — Pendentes: ${qtdPendentes} · Finalizados: ${qtdFinalizados} · Cancelados: ${qtdCancelados}`;

      renderizarCartaoFidelidadeCliente(infoFidelidade);

      const ehPremium = typeof planoDaLoja === "function"
        ? planoDaLoja(lojaAtual) === "premium"
        : String(lojaAtual?.plano || "").toLowerCase() === "premium";

      $("tabela-historico-body").innerHTML = historico.length
        ? historico.map((ag) => {
            const hr = agHora(ag);
            const barbTxt = ag.barbeiro_nome ? `Barbeiro: ${ag.barbeiro_nome}` : "";
            const alteravel = podeAlterarPeloCliente(ag);
            const btnIcsHtml = ehPremium
              ? `<button type="button" class="btn btn-sec btn-sm" data-acao="baixar-ics-cliente" data-id="${escaparAttr(ag.id)}">Agenda (.ics)</button>`
              : "";
            const acoesHtml = alteravel
              ? `<div class="row-acoes" style="margin-top:8px;">
                   <button type="button" class="btn btn-sec btn-sm" data-acao="remarcar-cliente" data-id="${escaparAttr(ag.id)}">Remarcar</button>
                   ${btnIcsHtml}
                   <button type="button" class="btn btn-del btn-sm" data-acao="cancelar-cliente" data-id="${escaparAttr(ag.id)}">Cancelar</button>
                 </div>`
              : "";
            return `<tr>
              <td><strong>${escaparHtml(formatarDataBr(agData(ag)))}</strong> ${hr ? `· ${escaparHtml(hr)}` : ""}</td>
              <td><div>${escaparHtml(agServico(ag))}</div>${barbTxt ? `<div class="muted">${escaparHtml(barbTxt)}</div>` : ""}</td>
              <td><strong>R$ ${formatarMoeda(agValorFinal(ag))}</strong></td>
              <td>${badgeStatusHtml(ag.status)}${acoesHtml}</td>
            </tr>`;
          }).join("")
        : `<tr><td colspan="4" class="muted">Nenhum serviço anterior registrado para este telefone.</td></tr>`;
    } catch (err) {
      console.warn("Falha ao carregar histórico do cliente:", err);
      boxStatus.classList.add("hidden");
      renderizarCartaoFidelidadeCliente(null);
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

      if (agendamentoEmRemarcacao && String(agendamentoEmRemarcacao.id) === String(agendamentoId)) {
        sairModoRemarcacao();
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
    if (!lojaSlugParam) {
      await iniciarDiretorioPublico();
      return;
    }

    emModoDiretorio = false;
    $("secao-diretorio-lojas")?.classList.add("hidden");
    $("nav-diretorio")?.classList.remove("hidden");
    $("nav-inicio")?.classList.remove("hidden");
    $("hero-motto").textContent = "Agendamento Online • Rápido e Prático";

    carregandoLoja = true;

    try {
      const bsb = atualizarRelogioBrasilia();
      $("loja-slug").textContent = "unidade: " + lojaSlugParam;
      atualizarLinkIndividual("");
      renderizarPerfilPublicoLoja(null);

      const data = await buscarLojaPublica(lojaSlugParam);

      if (!data) {
        lojaAtual = null;
        servicosCarregadosDaLoja = [];
        barbeirosPublicos = [];
        linkInvalido = true;
        document.title = "Agendamento — Barbearia";
        mostrarBloqueio(
          "Link de barbearia não encontrado",
          `Nenhuma barbearia cadastrada para o link "${lojaSlugParam}".`,
          `O link "${lojaSlugParam}" não corresponde a uma unidade ativa.`
        );
        return;
      }

      linkInvalido = false;
      lojaAtual = data;
      atualizarLinkIndividual(data.slug);
      renderizarPerfilPublicoLoja(data);

      const [servicosCadastrados, barbeirosAtivos] = await Promise.all([
        buscarServicosCadastrados(data.slug),
        typeof window.listarBarbeirosPublico === "function" ? listarBarbeirosPublico(data.id) : Promise.resolve([])
      ]);

      preencherServicosDaBarbearia(data, servicosCadastrados);
      preencherBarbeirosPublicos(barbeirosAtivos);

      if ($("nav-inicio")) $("nav-inicio").href = linkPagina("index.html", data.slug);
      document.title = `${data.nome} — Agendamento`;
      atualizarNomeBarbeariaNaInterface(data.nome);
      $("loja-slug").textContent = "unidade: " + data.slug;

      if (!data.agendamento_ativo) {
        mostrarBloqueio(data.nome, "Agendamento temporariamente indisponível.", `O agendamento online para "${data.nome}" está temporariamente indisponível.`);
        return;
      }

      $("box-bloqueio").classList.add("hidden");
      $("box-form").classList.remove("hidden");
      $("loja-info").textContent = data.status ? `${data.nome} • Status: ${data.status}` : `${data.nome} • Agendamento online disponível`;

      const campoData = $("data");
      if (!campoData.value || campoData.value < bsb.isoDate || (seguindoDiaAtual && campoData.value !== bsb.isoDate)) {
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
    if (emModoDiretorio || linkInvalido) return;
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

  function atualizarBotoesPosConfirmacao(dados) {
    ultimoAgendamentoConfirmado = dados;
    const box = $("box-confirmacao-whats");
    const linkEl = $("btn-whats-confirmacao");
    const btnIcs = $("btn-adicionar-ics");
    if (!box) return;

    const foneLoja = normalizarWhatsappBr(lojaAtual?.whatsapp || lojaAtual?.telefone);
    if (linkEl && foneLoja) {
      const barbTxt = dados.barbeiroNome ? `\n• Barbeiro: *${dados.barbeiroNome}*` : "";
      const acaoTxt = dados.remarcado ? "remarcar meu agendamento" : "confirmar meu agendamento";
      const msg =
        `Olá *${lojaAtual.nome}*! Acabei de ${acaoTxt}:\n` +
        `• Cliente: *${dados.nomeCliente}*\n` +
        `• Serviço: *${dados.servico}* (R$ ${formatarMoeda(dados.valor)})\n` +
        `• Data: *${formatarDataBr(dados.data)}* às *${dados.hora}*` +
        barbTxt;

      linkEl.href = `https://wa.me/${foneLoja}?text=${encodeURIComponent(msg)}`;
      linkEl.classList.remove("hidden");
    } else if (linkEl) {
      linkEl.href = "#";
      linkEl.classList.add("hidden");
    }

    const ehPremium = typeof planoDaLoja === "function"
      ? planoDaLoja(lojaAtual) === "premium"
      : String(lojaAtual?.plano || "").toLowerCase() === "premium";
    btnIcs?.classList.toggle("hidden", !ehPremium);
    box.classList.remove("hidden");
  }

  async function enviarAgendamento(e) {
    e.preventDefault();
    if (enviandoAgendamento || emModoDiretorio) return;

    const btn = $("btn-submit");
    const emRemarcacao = Boolean(agendamentoEmRemarcacao);
    const textoOriginalBtn = emRemarcacao ? "Confirmar Remarcação" : "Confirmar Agendamento";
    enviandoAgendamento = true;
    btn.disabled = true;
    btn.textContent = "Verificando e confirmando...";
    $("box-confirmacao-whats")?.classList.add("hidden");

    try {
      if (!$("lgpd-consentimento-agendamento")?.checked) {
        return mostrarStatus("É necessário aceitar a Política de Privacidade (LGPD) para confirmar o agendamento.", "err");
      }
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

      const servicoEscolhido = $("servico").value.trim() || agendamentoEmRemarcacao?.servico || "";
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
      if (!telefoneAgendamentoValido(telCliente)) {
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

      let resultado;
      if (emRemarcacao) {
        resultado = await remarcarAgendamentoPublico(
          lojaAtual.id,
          agendamentoEmRemarcacao.id,
          telCliente,
          dataEscolhida,
          horaEscolhida,
          barbeiroEscolhidoId
        );
      } else {
        resultado = await criarAgendamentoPublico({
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
      }

      if (!resultado?.ok) {
        if (["HORARIO_OCUPADO", "DIA_FECHADO", "DIA_BLOQUEADO", "BARBEIRO_INDISPONIVEL"].includes(resultado?.codigo)) {
          mostrarStatus(
            resultado.erro || "Esse horário não está mais disponível. Escolha outro horário livre.",
            "err"
          );
          await carregarTabelaHorarios(true);
          return;
        }
        return mostrarStatus(resultado?.erro || "Erro ao gravar agendamento. Tente novamente.", "err");
      }

      const barbNomeFinal = resultado.barbeiro_nome || ($("barbeiro-agendamento")?.selectedOptions?.[0]?.textContent?.split(" — ")[0] || "");
      const valorFinalServidor = resultado.valor_servico != null ? Number(resultado.valor_servico) : valorServico;

      if (emRemarcacao) {
        sairModoRemarcacao({ manterMensagem: true });
      }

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
      const textoSucesso = emRemarcacao
        ? `Agendamento remarcado na ${lojaAtual.nome}${infoBarb} para ${formatarDataBr(dataEscolhida)} às ${horaEscolhida}!`
        : `Cadastro e agendamento confirmados na ${lojaAtual.nome}${infoBarb} para ${formatarDataBr(dataEscolhida)} às ${horaEscolhida}!`;
      mostrarStatus(textoSucesso, "ok");

      atualizarBotoesPosConfirmacao({
        nomeCliente,
        servico: servicoEscolhido,
        valor: valorFinalServidor,
        data: dataEscolhida,
        hora: horaEscolhida,
        duracaoMinutos: duracaoEscolhida,
        barbeiroNome: barbNomeFinal !== "Qualquer barbeiro disponível" ? barbNomeFinal : "",
        remarcado: emRemarcacao
      });

      await Promise.all([carregarTabelaHorarios(true), carregarHistoricoCliente(telCliente, true)]);
    } catch (err) {
      console.error("Erro ao enviar agendamento:", err);
      mostrarStatus("Falha de conexão ao confirmar agendamento. Verifique sua internet e tente novamente.", "err");
    } finally {
      enviandoAgendamento = false;
      btn.disabled = false;
      btn.textContent = agendamentoEmRemarcacao ? "Confirmar Remarcação" : textoOriginalBtn;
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

  $("btn-adicionar-ics")?.addEventListener("click", () => {
    if (!ultimoAgendamentoConfirmado || !lojaAtual) return;
    const d = ultimoAgendamentoConfirmado;
    const barbInfo = d.barbeiroNome ? ` • Barbeiro: ${d.barbeiroNome}` : "";
    baixarArquivoIcsAgendamento({
      titulo: `${d.servico} — ${lojaAtual.nome}`,
      descricao: `Cliente: ${d.nomeCliente}${barbInfo}`,
      local: lojaAtual.endereco || lojaAtual.nome,
      dataIso: d.data,
      horaHHMM: d.hora,
      duracaoMinutos: d.duracaoMinutos || 30
    });
  });

  $("btn-cancelar-remarcacao")?.addEventListener("click", () => {
    sairModoRemarcacao();
    carregarTabelaHorarios(true);
  });

  $("busca-diretorio-lojas")?.addEventListener("input", renderizarDiretorioLojas);

  $("cliente-telefone").addEventListener("blur", (e) => carregarHistoricoCliente(e.target.value, false));
  $("cliente-telefone").addEventListener("input", (e) => {
    e.target.value = formatarTelefoneAgendamento(e.target.value);
    atualizarPassosEResumoMobile();
  });
  $("cliente-nome").addEventListener("input", atualizarPassosEResumoMobile);
  $("btn-ver-historico-cliente").addEventListener("click", () => carregarHistoricoCliente($("cliente-telefone").value, true));
  $("servico").addEventListener("change", () => {
    atualizarDestaqueTabelaPrecos();
    atualizarPassosEResumoMobile();
    carregarTabelaHorarios(true);
  });
  $("barbeiro-agendamento")?.addEventListener("change", () => {
    atualizarPassosEResumoMobile();
    carregarTabelaHorarios(true);
  });
  ["change", "input", "blur"].forEach((ev) => $("data").addEventListener(ev, aoAlterarData));

  $("btn-resumo-mobile-acao")?.addEventListener("click", () => {
    const servNome = String($("servico")?.value || "").trim();
    const horaVal = String($("hora")?.value || "").trim();
    const telVal = limparTelefone($("cliente-telefone")?.value);
    const nomeVal = String($("cliente-nome")?.value || "").trim();
    if (!servNome) {
      $("servico")?.scrollIntoView({ behavior: "smooth", block: "center" });
      $("servico")?.focus();
      return;
    }
    if (!horaVal) {
      $("tabela-horarios-body")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (telVal.length < 8 || nomeVal.length < 2) {
      $("cliente-telefone")?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (telVal.length < 8) $("cliente-telefone")?.focus();
      else $("cliente-nome")?.focus();
      return;
    }
    $("form-agendamento")?.requestSubmit?.() || $("btn-submit")?.click();
  });

  $("tabela-horarios-body").addEventListener("click", (e) => {
    const btn = e.target.closest(".hora-btn[data-hora]");
    if (btn) selecionarHora(btn.dataset.hora);
  });

  $("tabela-precos-body").addEventListener("click", (e) => {
    if (agendamentoEmRemarcacao) return;
    const btn = e.target.closest(".hora-btn[data-servico]");
    if (!btn) return;
    const select = $("servico");
    select.value = btn.dataset.servico;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  $("tabela-historico-body")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-acao]");
    if (!btn) return;
    const { acao, id } = btn.dataset;
    if (acao === "cancelar-cliente") {
      tratarCancelamentoCliente(btn);
    } else if (acao === "remarcar-cliente") {
      const ag = historicoClienteCache.find((item) => String(item.id) === String(id));
      if (ag) entrarModoRemarcacao(ag);
    } else if (acao === "baixar-ics-cliente") {
      const ag = historicoClienteCache.find((item) => String(item.id) === String(id));
      if (ag && lojaAtual) {
        baixarArquivoIcsAgendamento({
          titulo: `${agServico(ag)} — ${lojaAtual.nome}`,
          descricao: ag.barbeiro_nome ? `Barbeiro: ${ag.barbeiro_nome}` : "",
          local: lojaAtual.endereco || lojaAtual.nome,
          dataIso: agData(ag),
          horaHHMM: agHora(ag),
          duracaoMinutos: Number(ag.duracao_minutos || 30)
        });
      }
    }
  });

  $("form-agendamento").addEventListener("submit", enviarAgendamento);

  document.querySelectorAll(".app-add-service").forEach((botao) => {
    botao.addEventListener("click", () => {
      const servico = botao.dataset.service;
      const select = $("servico");
      if (!servico || !select) return;
      select.value = servico;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      $("box-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  document.querySelectorAll(".app-category").forEach((categoria) => {
    categoria.addEventListener("click", () => {
      document.querySelectorAll(".app-category").forEach((item) => item.classList.remove("active"));
      categoria.classList.add("active");
      const filtro = categoria.dataset.category;
      document.querySelectorAll(".app-service-card").forEach((card) => {
        card.classList.toggle("hidden", filtro !== "todos" && card.dataset.category !== filtro);
      });
      if (filtro === "planos" || filtro === "aluguel") {
        document.querySelector(".app-promo")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  });

  $("app-search-input")?.addEventListener("input", (evento) => {
    const termo = evento.target.value.trim().toLowerCase();
    document.querySelectorAll(".app-service-card").forEach((card) => {
      card.classList.toggle("hidden", Boolean(termo) && !card.textContent.toLowerCase().includes(termo));
    });
  });

  setInterval(cicloTempoRealBrasilia, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cicloTempoRealBrasilia(); });

  carregarLoja().then(() => atualizarPassosEResumoMobile());
})();
