/* ==========================================================================
   admin-recursos.js — QR Code da loja, chips de bloqueio, Cartão Fidelidade
   e reativação de clientes sumidos no WhatsApp
   ========================================================================== */
(function () {
  "use strict";

  let modalQrAberto = false;
  let urlQrAtual = "";
  let slugQrAtual = "barbearia";

  function estaModalQrAberto() {
    return modalQrAberto;
  }

  /* ---------- QR Code do link exclusivo (?loja=slug) ---------- */
  function abrirModalQrCode(loja) {
    if (!loja?.slug) return false;
    const modal = $("modal-qrcode-loja");
    const canvas = $("canvas-qrcode-loja");
    if (!modal || !canvas || !window.QRCodeUtils) return false;

    slugQrAtual = loja.slug;
    urlQrAtual = linkPagina("index.html", loja.slug, true);

    if ($("qr-loja-nome")) $("qr-loja-nome").textContent = loja.nome || "Barbearia";
    if ($("qr-loja-url")) $("qr-loja-url").textContent = urlQrAtual;

    try {
      window.QRCodeUtils.desenharNoCanvas(canvas, urlQrAtual, { tamanho: 260, margem: 3 });
    } catch (err) {
      console.warn("Falha ao gerar QR Code:", err);
      return false;
    }

    modal.classList.add("aberto");
    modalQrAberto = true;
    return true;
  }

  function fecharModalQrCode() {
    modalQrAberto = false;
    $("modal-qrcode-loja")?.classList.remove("aberto");
  }

  function baixarQrCodePng() {
    if (!urlQrAtual || !window.QRCodeUtils) return;
    const nomeLoja = $("qr-loja-nome")?.textContent || "Barbearia";
    const qrCanvas = document.createElement("canvas");
    if (!window.QRCodeUtils.desenharNoCanvas(qrCanvas, urlQrAtual, { tamanho: 380, margem: 3 })) return;

    const poster = document.createElement("canvas");
    poster.width = 560;
    poster.height = 680;
    const ctx = poster.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, poster.width, poster.height);

    ctx.fillStyle = "#123B70";
    ctx.fillRect(0, 0, poster.width, 16);

    ctx.fillStyle = "#0F172A";
    ctx.textAlign = "center";
    ctx.font = "700 28px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(nomeLoja.slice(0, 32), poster.width / 2, 74);

    ctx.fillStyle = "#475569";
    ctx.font = "600 18px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText("Agende seu horário online 24h", poster.width / 2, 108);

    const qrX = Math.round((poster.width - qrCanvas.width) / 2);
    const qrY = 140;
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.strokeRect(qrX - 10, qrY - 10, qrCanvas.width + 20, qrCanvas.height + 20);
    ctx.drawImage(qrCanvas, qrX, qrY);

    ctx.fillStyle = "#123B70";
    ctx.font = "700 17px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText("Aponte a câmera do celular para o QR Code", poster.width / 2, qrY + qrCanvas.height + 48);

    ctx.fillStyle = "#64748B";
    ctx.font = "500 13px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(urlQrAtual.slice(0, 68), poster.width / 2, qrY + qrCanvas.height + 78);

    const a = document.createElement("a");
    a.href = poster.toDataURL("image/png");
    a.download = `qrcode-${slugQrAtual || "barbearia"}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function imprimirCartazQrCode() {
    document.body.classList.add("imprimindo-qrcode");
    const limpar = () => document.body.classList.remove("imprimindo-qrcode");
    window.addEventListener("afterprint", limpar, { once: true });
    window.print();
    setTimeout(limpar, 1200);
  }

  async function copiarLinkQrCode() {
    if (!urlQrAtual) return;
    const btn = $("btn-copiar-link-qrcode");
    try {
      await navigator.clipboard.writeText(urlQrAtual);
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = "Link Copiado!";
        setTimeout(() => { btn.textContent = orig; }, 2200);
      }
    } catch (_) {
      window.prompt("Copie o link de agendamento:", urlQrAtual);
    }
  }

  /* ---------- Bloqueio rápido com chips (datas e horários) ---------- */
  function lerListaInput(inputId, regex) {
    const raw = String($(inputId)?.value || "");
    const set = new Set();
    raw.split(",").forEach((item) => {
      const limpo = item.trim();
      if (regex.test(limpo)) set.add(limpo);
    });
    return Array.from(set).sort();
  }

  function escreverListaInput(inputId, lista) {
    const el = $(inputId);
    if (el) el.value = (lista || []).join(", ");
  }

  function renderizarChipsDatas() {
    const cont = $("lista-chips-datas-bloqueadas");
    if (!cont) return;
    const lista = lerListaInput("datas-bloqueadas-input", /^\d{4}-\d{2}-\d{2}$/);
    if (!lista.length) {
      cont.innerHTML = `<span class="muted chips-vazio">Nenhuma data fechada adicionada.</span>`;
      return;
    }
    cont.innerHTML = lista.map((dt) => `
      <span class="chip-item">
        <span>${escaparHtml(formatarDataBr(dt))}</span>
        <button type="button" class="chip-remove" data-chip-tipo="data" data-chip-valor="${escaparAttr(dt)}" aria-label="Remover data ${escaparAttr(formatarDataBr(dt))}">×</button>
      </span>
    `).join("");
  }

  function renderizarChipsHoras() {
    const cont = $("lista-chips-horas-bloqueadas");
    if (!cont) return;
    const lista = lerListaInput("horarios-bloqueados-input", /^\d{2}:\d{2}$/);
    if (!lista.length) {
      cont.innerHTML = `<span class="muted chips-vazio">Nenhum horário bloqueado adicionado.</span>`;
      return;
    }
    cont.innerHTML = lista.map((hr) => `
      <span class="chip-item">
        <span>${escaparHtml(hr)}</span>
        <button type="button" class="chip-remove" data-chip-tipo="hora" data-chip-valor="${escaparAttr(hr)}" aria-label="Remover horário ${escaparAttr(hr)}">×</button>
      </span>
    `).join("");
  }

  function hidratarChipsBloqueio() {
    renderizarChipsDatas();
    renderizarChipsHoras();
  }

  function adicionarDataBloqueada(aviso) {
    const picker = $("nova-data-bloqueada");
    const val = String(picker?.value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      aviso?.erro("Escolha uma data no calendário antes de adicionar ao bloqueio.");
      return;
    }
    const lista = lerListaInput("datas-bloqueadas-input", /^\d{4}-\d{2}-\d{2}$/);
    if (!lista.includes(val)) {
      lista.push(val);
      lista.sort();
      escreverListaInput("datas-bloqueadas-input", lista);
    }
    if (picker) picker.value = "";
    renderizarChipsDatas();
  }

  function adicionarHoraBloqueada(aviso) {
    const picker = $("nova-hora-bloqueada");
    const val = String(picker?.value || "").trim().slice(0, 5);
    if (!/^\d{2}:\d{2}$/.test(val)) {
      aviso?.erro("Escolha um horário válido antes de bloquear.");
      return;
    }
    const lista = lerListaInput("horarios-bloqueados-input", /^\d{2}:\d{2}$/);
    if (!lista.includes(val)) {
      lista.push(val);
      lista.sort();
      escreverListaInput("horarios-bloqueados-input", lista);
    }
    if (picker) picker.value = "";
    renderizarChipsHoras();
  }

  function removerChipBloqueio(tipo, valor) {
    if (tipo === "data") {
      const lista = lerListaInput("datas-bloqueadas-input", /^\d{4}-\d{2}-\d{2}$/).filter((v) => v !== valor);
      escreverListaInput("datas-bloqueadas-input", lista);
      renderizarChipsDatas();
    } else if (tipo === "hora") {
      const lista = lerListaInput("horarios-bloqueados-input", /^\d{2}:\d{2}$/).filter((v) => v !== valor);
      escreverListaInput("horarios-bloqueados-input", lista);
      renderizarChipsHoras();
    }
  }

  /* ---------- Configuração do Cartão Fidelidade ---------- */
  function lerConfigFidelidade(loja) {
    const raw = loja?.horarios_funcionamento?.fidelidade;
    return {
      ativo: raw ? raw.ativo !== false : true,
      meta_cortes: Math.max(3, Math.min(20, Number(raw?.meta_cortes || 10))),
      premio: String(raw?.premio || "1 Corte Grátis").trim() || "1 Corte Grátis"
    };
  }

  function carregarCamposFidelidade(loja) {
    const cfg = lerConfigFidelidade(loja);
    if ($("fidelidade-ativo-check")) $("fidelidade-ativo-check").checked = cfg.ativo;
    if ($("fidelidade-meta-cortes")) $("fidelidade-meta-cortes").value = String(cfg.meta_cortes);
    if ($("fidelidade-premio-input")) $("fidelidade-premio-input").value = cfg.premio;
  }

  function lerConfigFidelidadeFormulario() {
    const ativo = $("fidelidade-ativo-check") ? Boolean($("fidelidade-ativo-check").checked) : true;
    const meta = Math.max(3, Math.min(20, Number($("fidelidade-meta-cortes")?.value || 10)));
    const premio = String($("fidelidade-premio-input")?.value || "1 Corte Grátis").trim() || "1 Corte Grátis";
    return { ativo, meta_cortes: meta, premio };
  }

  async function salvarFidelidadeBarbearia({ barbeariaAtual, sessaoToken, aviso, onSalvo }) {
    aviso?.limpar();
    if (!barbeariaAtual?.id) return aviso?.erro("Nenhuma barbearia selecionada.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso?.erro("Assinatura inativa ou pendente. Regularize para salvar o cartão fidelidade.");
    }

    const fidelidade = lerConfigFidelidadeFormulario();
    const baseCfg = (barbeariaAtual.horarios_funcionamento && typeof barbeariaAtual.horarios_funcionamento === "object")
      ? { ...barbeariaAtual.horarios_funcionamento }
      : {
          abertura: "08:00",
          fechamento: "19:30",
          intervalo: 30,
          bloqueados: [],
          dias_semana: [1, 2, 3, 4, 5, 6],
          datas_bloqueadas: [],
          antecedencia_cancelamento_horas: 2
        };

    const novoConfig = { ...baseCfg, fidelidade };
    const btn = $("btn-salvar-fidelidade");
    if (btn) btn.disabled = true;

    try {
      const res = await adminSalvarHorariosRpc(barbeariaAtual.id, novoConfig, sessaoToken);
      if (!res?.ok) {
        aviso?.erro("Erro ao salvar Cartão Fidelidade: " + (res?.erro || "operação recusada."));
        return false;
      }
      if (typeof onSalvo === "function") onSalvo(novoConfig);
      aviso?.ok("Configuração do Cartão Fidelidade salva com sucesso!");
      return true;
    } catch (err) {
      aviso?.erro("Falha de rede ao salvar Cartão Fidelidade: " + (err?.message || "tente novamente."));
      return false;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---------- Clientes, Fidelidade e Reativação WhatsApp ---------- */
  function renderizarClientesEReativacao({ barbeariaAtual, clientesLista, agendamentosLista }) {
    const tbody = $("corpo-tabela-clientes");
    if (!tbody) return;

    const busca = String($("filtro-cliente-admin")?.value || "").trim().toLowerCase();
    const buscaNum = limparTelefone(busca);
    const filtroStatus = $("filtro-status-historico")?.value || "todos";
    const hojeIso = obterTempoBrasilia().isoDate;
    const fidCfg = lerConfigFidelidade(barbeariaAtual);
    const resgatesLocais = typeof lerResgatesFidelidadeLocais === "function"
      ? lerResgatesFidelidadeLocais(barbeariaAtual?.id)
      : {};
    const urlReserva = barbeariaAtual?.slug ? linkPagina("index.html", barbeariaAtual.slug, true) : "";

    const mapa = new Map();
    const criarItem = (nome, telefone, telLimpo, resgatesBanco = null) => ({
      nome: nome || "Cliente",
      telefone: telefone || telLimpo || "Sem telefone",
      telLimpo,
      finalizados: 0,
      cancelados: 0,
      faltou: 0,
      pendentes: 0,
      ultimaVisita: "",
      ultimaFinalizada: "",
      resgatesBanco
    });

    for (const c of clientesLista || []) {
      const key = limparTelefone(c.telefone_limpo || c.telefone || "");
      if (key) {
        const resgDb = c.fidelidade_resgates != null ? Number(c.fidelidade_resgates) : null;
        mapa.set(key, criarItem(c.nome, c.telefone, key, resgDb));
      }
    }

    for (const ag of agendamentosLista || []) {
      const telRaw = agTelefone(ag);
      const key = limparTelefone(telRaw) || `sem-tel-${ag.id}`;
      if (!mapa.has(key)) mapa.set(key, criarItem(agNome(ag), telRaw, key, null));
      const item = mapa.get(key);
      if (item.nome === "Cliente" && agNome(ag) !== "Cliente") item.nome = agNome(ag);

      const st = normalizarStatus(ag.status);
      const dt = agData(ag);
      if (st === "finalizado") {
        item.finalizados += 1;
        if (dt && (!item.ultimaFinalizada || dt > item.ultimaFinalizada)) item.ultimaFinalizada = dt;
        if (dt && (!item.ultimaVisita || dt > item.ultimaVisita)) item.ultimaVisita = dt;
      } else if (st === "faltou") {
        item.faltou += 1;
      } else if (st === "cancelado") {
        item.cancelados += 1;
      } else {
        item.pendentes += 1;
        if (dt && (!item.ultimaVisita || dt > item.ultimaVisita)) item.ultimaVisita = dt;
      }
    }

    const todosClientes = Array.from(mapa.values()).map((cli) => {
      const refData = cli.ultimaFinalizada || cli.ultimaVisita;
      const diasSemVoltar = refData ? diasEntre(refData, hojeIso) : null;
      const sumido30 = diasSemVoltar !== null && diasSemVoltar >= 30 && cli.pendentes === 0;
      const sumido60 = diasSemVoltar !== null && diasSemVoltar >= 60 && cli.pendentes === 0;
      const resgates = cli.resgatesBanco != null
        ? cli.resgatesBanco
        : Number(resgatesLocais?.[cli.telLimpo] || 0);
      const disponivel = Math.max(0, cli.finalizados - resgates * fidCfg.meta_cortes);
      const premioPronto = fidCfg.ativo && disponivel >= fidCfg.meta_cortes;
      const selos = premioPronto ? fidCfg.meta_cortes : disponivel;
      return {
        ...cli,
        refData,
        diasSemVoltar,
        sumido30,
        sumido60,
        resgates,
        premioPronto,
        selos
      };
    });

    todosClientes.sort((a, b) => {
      if (a.premioPronto !== b.premioPronto) return a.premioPronto ? -1 : 1;
      return (b.diasSemVoltar ?? -1) - (a.diasSemVoltar ?? -1);
    });

    const qtdSumidos30 = todosClientes.filter((c) => c.sumido30 && normalizarWhatsappBr(c.telefone)).length;
    const alertaSumidos = $("alerta-clientes-sumidos");
    if (alertaSumidos) {
      if (qtdSumidos30 > 0) {
        alertaSumidos.classList.remove("hidden");
        if ($("texto-clientes-sumidos")) {
          $("texto-clientes-sumidos").textContent =
            `${qtdSumidos30} cliente(s) não retornam há 30 dias ou mais e não têm horário marcado. Reative no WhatsApp com 1 clique.`;
        }
      } else {
        alertaSumidos.classList.add("hidden");
      }
    }

    const filtrados = todosClientes.filter((cli) => {
      if (busca && !cli.nome.toLowerCase().includes(busca) && !(buscaNum && cli.telLimpo.includes(buscaNum))) {
        return false;
      }
      if (filtroStatus === "finalizado") return cli.finalizados > 0;
      if (filtroStatus === "faltou") return cli.faltou > 0;
      if (filtroStatus === "cancelado") return cli.cancelados > 0;
      if (filtroStatus === "pendente") return cli.pendentes > 0;
      if (filtroStatus === "sumidos_30") return cli.sumido30;
      if (filtroStatus === "sumidos_60") return cli.sumido60;
      if (filtroStatus === "fidelidade_pronta") return cli.premioPronto;
      return true;
    });

    tbody.innerHTML = filtrados.length
      ? filtrados.map((cli) => {
          const zap = normalizarWhatsappBr(cli.telefone);
          const ultimaTxt = cli.refData
            ? `Última visita: ${formatarDataBr(cli.refData)}${cli.diasSemVoltar !== null && cli.diasSemVoltar > 0 ? ` · há ${cli.diasSemVoltar}d` : ""}`
            : "Sem visitas concluídas";

          const fidBadge = fidCfg.ativo
            ? (cli.premioPronto
                ? `<div style="margin-top:4px;"><span class="badge-status badge-finalizado">Fidelidade: Prêmio liberado!</span></div>`
                : `<div class="muted" style="margin-top:4px;">Fidelidade: ${cli.selos}/${fidCfg.meta_cortes} selos</div>`)
            : "";

          const msgReativar = encodeURIComponent(
            `Olá ${cli.nome}! Tudo bem? Aqui é da *${barbeariaAtual?.nome || "barbearia"}*. ` +
            `Faz um tempinho que você não passa por aqui e queremos te ver de volta! ` +
            (cli.premioPronto
              ? `Inclusive você já completou seu Cartão Fidelidade (${fidCfg.premio}). `
              : "") +
            (urlReserva ? `Garanta seu horário em segundos pelo link: ${urlReserva}` : "Vamos agendar seu próximo horário?")
          );

          const btnResgatar = (cli.premioPronto && cli.telLimpo && !cli.telLimpo.startsWith("sem-tel-"))
            ? `<button class="btn btn-ok btn-sm" type="button" data-acao="resgatar-fidelidade" data-tel="${escaparAttr(cli.telLimpo)}" data-nome="${escaparAttr(cli.nome)}">Resgatar Prêmio</button>`
            : "";

          const btnReativar = zap
            ? `<a class="btn btn-whats btn-sm" href="https://wa.me/${zap}?text=${msgReativar}" target="_blank" rel="noopener noreferrer">${cli.sumido30 ? "Reativar no WhatsApp" : "WhatsApp"}</a>`
            : "";

          return `
            <tr>
              <td>
                <strong>${escaparHtml(cli.nome)}</strong>
                <div class="muted">${escaparHtml(mascararTelefone(cli.telefone))}</div>
                <div class="muted">${escaparHtml(ultimaTxt)}</div>
              </td>
              <td>
                <span class="badge-status badge-finalizado">${cli.finalizados}</span>
                ${fidBadge}
              </td>
              <td>
                <span class="badge-status badge-cancelado">${cli.cancelados}</span>
                ${cli.faltou > 0 ? `<span class="badge-status badge-faltou">${cli.faltou} falta(s)</span>` : ""}
              </td>
              <td>
                <div class="row-acoes">
                  <button class="btn btn-sec btn-sm" type="button" data-acao="historico" data-tel="${escaparAttr(cli.telLimpo)}">Ver Histórico</button>
                  ${btnResgatar}
                  ${btnReativar}
                </div>
              </td>
            </tr>`;
        }).join("")
      : `<tr><td colspan="4" class="muted">Nenhum cliente encontrado com o filtro atual.</td></tr>`;
  }

  window.AdminRecursos = {
    estaModalQrAberto,
    abrirModalQrCode,
    fecharModalQrCode,
    baixarQrCodePng,
    imprimirCartazQrCode,
    copiarLinkQrCode,
    hidratarChipsBloqueio,
    adicionarDataBloqueada,
    adicionarHoraBloqueada,
    removerChipBloqueio,
    lerConfigFidelidade,
    carregarCamposFidelidade,
    lerConfigFidelidadeFormulario,
    salvarFidelidadeBarbearia,
    renderizarClientesEReativacao
  };
})();
