/* ==========================================================================
   admin-caixa.js — Despesas operacionais e fechamento de caixa no painel admin
   ========================================================================== */
(function () {
  "use strict";

  let despesasLista = [];

  function limpar() {
    despesasLista = [];
    const tbody = $("corpo-tabela-despesas");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="4" class="muted">Nenhuma despesa lançada neste período.</td></tr>`;
    }
    if ($("metric-total-despesas")) $("metric-total-despesas").textContent = "R$ 0,00";
    if ($("metric-lucro-real")) $("metric-lucro-real").textContent = "R$ 0,00";
  }

  function definirDataPadrao() {
    const inputData = $("despesa-data");
    if (inputData && !inputData.value) {
      inputData.value = obterTempoBrasilia().isoDate;
    }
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

  function obterDespesasFiltradas(periodo = "todos") {
    return (despesasLista || [])
      .filter((d) => dentroDoPeriodo(d.data, periodo))
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
  }

  async function carregarDespesas(barbeariaId, sessaoToken) {
    if (!barbeariaId || typeof adminListarDespesas !== "function") {
      despesasLista = [];
      return despesasLista;
    }
    try {
      const res = await adminListarDespesas(barbeariaId, sessaoToken);
      despesasLista = res?.ok && Array.isArray(res.despesas) ? res.despesas : [];
    } catch (_) {
      despesasLista = [];
    }
    definirDataPadrao();
    return despesasLista;
  }

  function obterTotais(faturamento, comissoes, periodo = "todos") {
    const filtradas = obterDespesasFiltradas(periodo);
    const totalDespesas = Number(
      filtradas.reduce((acc, d) => acc + Number(d.valor || 0), 0).toFixed(2)
    );
    const lucroReal = Number((Number(faturamento || 0) - Number(comissoes || 0) - totalDespesas).toFixed(2));
    return { filtradas, totalDespesas, lucroReal };
  }

  function formatarValorComSinal(valor) {
    const num = Number(valor || 0);
    if (num < 0) return `-R$ ${formatarMoeda(Math.abs(num))}`;
    return `R$ ${formatarMoeda(num)}`;
  }

  function atualizarResumoERenderizar({ faturamento = 0, comissoes = 0 } = {}) {
    const periodo = $("filtro-periodo-relatorio")?.value || "todos";
    const { filtradas, totalDespesas, lucroReal } = obterTotais(faturamento, comissoes, periodo);

    if ($("metric-total-despesas")) {
      $("metric-total-despesas").textContent = `R$ ${formatarMoeda(totalDespesas)}`;
    }
    const elLucroReal = $("metric-lucro-real");
    if (elLucroReal) {
      elLucroReal.textContent = formatarValorComSinal(lucroReal);
      elLucroReal.style.color = lucroReal < 0 ? "var(--err)" : "var(--ok)";
    }

    const tbody = $("corpo-tabela-despesas");
    if (!tbody) return;

    tbody.innerHTML = filtradas.length
      ? filtradas.map((d) => `
          <tr>
            <td><strong>${escaparHtml(formatarDataBr(d.data))}</strong></td>
            <td>
              <div><strong>${escaparHtml(d.descricao || "Despesa")}</strong></div>
              <div class="muted">${escaparHtml(d.categoria || "Operacional")}</div>
            </td>
            <td><strong style="color:var(--err);">R$ ${formatarMoeda(d.valor)}</strong></td>
            <td>
              <button class="btn btn-del btn-sm" type="button" data-acao="excluir-despesa" data-id="${escaparAttr(d.id)}">Excluir</button>
            </td>
          </tr>
        `).join("")
      : (typeof estadoVazioHtml === "function"
          ? estadoVazioHtml({
              colspan: 4,
              icone: "wallet",
              titulo: "Nenhuma despesa lançada neste período",
              descricao: "Registre seus gastos operacionais acima para acompanhar o lucro real."
            })
          : `<tr><td colspan="4" class="muted">Nenhuma despesa lançada neste período.</td></tr>`);
  }

  async function salvarNovaDespesa({ barbeariaAtual, sessaoToken, aviso, onAtualizar }) {
    aviso?.limpar();
    if (!barbeariaAtual?.id) return aviso?.erro("Nenhuma barbearia selecionada.");
    if (!assinaturaLiberada(barbeariaAtual)) {
      return aviso?.erro("Assinatura inativa ou pendente. Regularize para registrar despesas.");
    }

    const descricao = String($("despesa-descricao")?.value || "").trim();
    const categoria = String($("despesa-categoria")?.value || "Operacional").trim() || "Operacional";
    const valor = Number($("despesa-valor")?.value || 0);
    const data = String($("despesa-data")?.value || "").slice(0, 10) || obterTempoBrasilia().isoDate;

    if (!descricao) return aviso?.erro("Informe a descrição da despesa (ex.: Conta de luz, Pomadas).");
    if (!Number.isFinite(valor) || valor <= 0) return aviso?.erro("Informe um valor maior que zero.");

    const btn = $("btn-salvar-despesa");
    if (btn) btn.disabled = true;
    try {
      const res = await adminSalvarDespesa(
        barbeariaAtual.id,
        { descricao, categoria, valor, data },
        sessaoToken
      );
      if (!res?.ok) {
        return aviso?.erro(res?.erro || "Não foi possível registrar a despesa.");
      }

      if (res.despesa) {
        despesasLista.unshift(res.despesa);
      } else {
        await carregarDespesas(barbeariaAtual.id, sessaoToken);
      }

      if ($("despesa-descricao")) $("despesa-descricao").value = "";
      if ($("despesa-valor")) $("despesa-valor").value = "";
      definirDataPadrao();

      aviso?.ok("Despesa lançada no fechamento de caixa.");
      if (typeof onAtualizar === "function") onAtualizar();
    } catch (err) {
      aviso?.erro("Falha de rede ao salvar despesa: " + (err?.message || "tente novamente."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function excluirDespesa({ barbeariaAtual, sessaoToken, id, aviso, onAtualizar }) {
    if (!barbeariaAtual?.id || !id) return;
    aviso?.limpar();
    try {
      const res = await adminExcluirDespesa(barbeariaAtual.id, id, sessaoToken);
      if (!res?.ok) {
        return aviso?.erro(res?.erro || "Não foi possível excluir a despesa.");
      }
      despesasLista = despesasLista.filter((d) => String(d.id) !== String(id));
      aviso?.ok("Despesa removida do caixa.");
      if (typeof onAtualizar === "function") onAtualizar();
    } catch (err) {
      aviso?.erro("Falha de rede ao excluir despesa: " + (err?.message || "tente novamente."));
    }
  }

  function obterLinhasCsv(faturamento, comissoes, periodo = "todos") {
    const { filtradas, totalDespesas, lucroReal } = obterTotais(faturamento, comissoes, periodo);
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [];
    linhas.push("");
    linhas.push(["DESPESAS OPERACIONAIS", "Categoria", "Data", "Valor (R$)"].map(esc).join(";"));
    for (const d of filtradas) {
      linhas.push([d.descricao || "", d.categoria || "Operacional", d.data || "", formatarMoeda(d.valor)].map(esc).join(";"));
    }
    linhas.push("");
    linhas.push(["FECHAMENTO DE CAIXA", "Valor (R$)"].map(esc).join(";"));
    linhas.push(["Faturamento Bruto (Finalizados)", formatarMoeda(faturamento)].map(esc).join(";"));
    linhas.push(["Total de Comissoes", formatarMoeda(comissoes)].map(esc).join(";"));
    linhas.push(["Total de Despesas", formatarMoeda(totalDespesas)].map(esc).join(";"));
    linhas.push(["Lucro Liquido Real", formatarValorComSinal(lucroReal)].map(esc).join(";"));
    return linhas;
  }

  window.AdminCaixa = {
    limpar,
    definirDataPadrao,
    carregarDespesas,
    obterTotais,
    atualizarResumoERenderizar,
    salvarNovaDespesa,
    excluirDespesa,
    obterLinhasCsv
  };
})();
