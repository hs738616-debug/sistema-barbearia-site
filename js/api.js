/* ==========================================================================
   api.js — TODAS as chamadas ao Supabase ficam aqui.
   As páginas não chamam `db.from(...)` diretamente; usam estas funções.
   ========================================================================== */
(function () {
  "use strict";

  const COLUNAS_LOJA_PUBLICA =
    "id, nome, slug, telefone, whatsapp, aprovado_master, agendamento_ativo, status_assinatura, status_mensalidade, horarios_funcionamento, created_at";

  const COLUNAS_LOJA =
    "id, nome, slug, status, status_mensalidade, status_assinatura, agendamento_ativo, aprovado_master, horarios_funcionamento, comissao_padrao_percentual";

  function normalizarLoja(row) {
    if (!row) return null;
    const ativo = row.agendamento_ativo !== false && assinaturaLiberada(row);
    return {
      id: row.id,
      nome: row.nome || row.name || row.slug || "Barbearia",
      slug: row.slug || row.id,
      status: row.status || null,
      servicos: row.servicos || null,
      horarios_funcionamento: row.horarios_funcionamento || null,
      comissao_padrao_percentual: row.comissao_padrao_percentual ?? 50,
      aprovado_master: row.aprovado_master,
      status_assinatura: row.status_assinatura,
      status_mensalidade: row.status_mensalidade,
      agendamento_ativo: ativo
    };
  }

  async function buscarLojaPublica(slug) {
    if (!window.db) return null;

    if (slug) {
      try {
        const { data: rpcData, error: rpcErr } = await db.rpc("info_publica_barbearia", { p_slug: slug });
        if (!rpcErr && Array.isArray(rpcData) && rpcData.length > 0) return normalizarLoja(rpcData[0]);
      } catch (_) {}

      const viewSlug = await db
        .from("barbearias_publicas")
        .select(COLUNAS_LOJA_PUBLICA)
        .eq("slug", slug)
        .maybeSingle();
      if (!viewSlug.error && viewSlug.data) return normalizarLoja(viewSlug.data);

      const porSlug = await db.from("barbearias").select(COLUNAS_LOJA).eq("slug", slug).maybeSingle();
      if (!porSlug.error && porSlug.data) return normalizarLoja(porSlug.data);

      const lojasSlug = await db.from("lojas").select(`${COLUNAS_LOJA}, name`).eq("slug", slug).maybeSingle();
      if (!lojasSlug.error && lojasSlug.data) return normalizarLoja(lojasSlug.data);

      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
        const viewId = await db
          .from("barbearias_publicas")
          .select(COLUNAS_LOJA_PUBLICA)
          .eq("id", slug)
          .maybeSingle();
        if (!viewId.error && viewId.data) return normalizarLoja(viewId.data);

        const porId = await db.from("barbearias").select(COLUNAS_LOJA).eq("id", slug).maybeSingle();
        if (!porId.error && porId.data) return normalizarLoja(porId.data);
      }
      return null;
    }

    try {
      const { data: rpcPadrao, error: rpcPadraoErr } = await db.rpc("info_publica_barbearia", { p_slug: null });
      if (!rpcPadraoErr && Array.isArray(rpcPadrao) && rpcPadrao.length > 0) return normalizarLoja(rpcPadrao[0]);
    } catch (_) {}

    const resView = await db
      .from("barbearias_publicas")
      .select(COLUNAS_LOJA_PUBLICA)
      .order("nome", { ascending: true })
      .limit(1);
    if (!resView.error && resView.data?.length) return normalizarLoja(resView.data[0]);

    const resBarb = await db.from("barbearias").select(COLUNAS_LOJA).order("nome", { ascending: true }).limit(1);
    if (!resBarb.error && resBarb.data?.length) return normalizarLoja(resBarb.data[0]);

    const resLojas = await db.from("lojas").select(`${COLUNAS_LOJA}, name`).limit(1);
    return (!resLojas.error && resLojas.data?.length) ? normalizarLoja(resLojas.data[0]) : null;
  }

  async function listarBarbearias(colunaOrdem = "criado_em", crescente = false) {
    if (!window.db) return { data: [], error: new Error("Cliente Supabase não inicializado.") };
    const res = await db.from("barbearias").select("*").order(colunaOrdem, { ascending: crescente });
    if (!res.error) return res;
    return await db.from("barbearias").select("*");
  }

  const atualizarBarbearia = (id, patch) =>
    db.from("barbearias").update(patch).eq("id", id).select().maybeSingle();

  /* ---------- Auditoria de Visualização Individual pelo Master ---------- */
  async function registrarAuditoriaVisualizacaoMaster(payload) {
    if (!window.db || !payload?.barbearia_id) return { data: null, error: null };
    try {
      return await db.from("auditoria_acessos_master").insert([payload]).select().maybeSingle();
    } catch (err) {
      return { data: null, error: err };
    }
  }

  async function listarAuditoriaVisualizacaoMaster(limite = 30) {
    if (!window.db) return { data: [], error: null };
    try {
      const res = await db
        .from("auditoria_acessos_master")
        .select("*")
        .order("acessado_em", { ascending: false })
        .limit(limite);
      if (!res.error) return res;
      return { data: [], error: res.error };
    } catch (err) {
      return { data: [], error: err };
    }
  }

  /* ---------- Histórico de Atividades ---------- */
  async function registrarAcessoBarbearia(barbeariaId, usuarioEmail, acao = "Login e acesso ao painel da barbearia") {
    if (!window.db || !barbeariaId) return;
    try {
      await db.rpc("registrar_acesso_barbearia", {
        p_barbearia_id: barbeariaId,
        p_usuario_email: usuarioEmail || null,
        p_acao: acao
      });
    } catch (_) {}
  }

  async function listarHistoricoAtividades({ barbeariaId = null, tipoOperacao = null, limite = 300 } = {}) {
    if (!window.db) return { data: [], error: new Error("Cliente Supabase não inicializado.") };
    try {
      let q = db
        .from("historico_atividades")
        .select("*")
        .order("ocorrido_em", { ascending: false })
        .limit(limite);

      if (barbeariaId && barbeariaId !== "todas") q = q.eq("barbearia_id", barbeariaId);
      if (tipoOperacao && tipoOperacao !== "todos") q = q.eq("tipo_operacao", tipoOperacao);

      const res = await q;
      if (!res.error) return res;
      return { data: [], error: res.error };
    } catch (err) {
      return { data: [], error: err };
    }
  }

  /* ---------- Central de Notificações ---------- */
  async function listarCentralNotificacoes({ categoria = "todos", apenasNaoLidas = false, limite = 250 } = {}) {
    if (!window.db) return { data: [], error: new Error("Cliente Supabase não inicializado.") };
    try {
      let q = db
        .from("central_notificacoes")
        .select("*")
        .order("criado_em", { ascending: false })
        .limit(limite);

      if (categoria && categoria !== "todos") q = q.eq("categoria", categoria);
      if (apenasNaoLidas) q = q.eq("lida", false);

      const res = await q;
      if (!res.error) return res;
      return { data: [], error: res.error };
    } catch (err) {
      return { data: [], error: err };
    }
  }

  async function marcarNotificacaoLida(id) {
    if (!window.db || !id) return { data: null, error: null };
    return await db
      .from("central_notificacoes")
      .update({ lida: true, lida_em: new Date().toISOString() })
      .eq("id", id)
      .select()
      .maybeSingle();
  }

  async function marcarTodasNotificacoesLidas() {
    if (!window.db) return { error: null };
    return await db
      .from("central_notificacoes")
      .update({ lida: true, lida_em: new Date().toISOString() })
      .eq("lida", false);
  }

  async function notificarRetornoBarbearia(barbeariaId) {
    if (!window.db || !barbeariaId) return;
    try {
      await db.rpc("notificar_retorno_barbearia", { p_barbearia_id: barbeariaId });
    } catch (_) {}
  }

  /* ---------- Barbeiros da barbearia ---------- */
  async function listarBarbeiros(barbeariaId) {
    if (!window.db || !barbeariaId) return { data: [], error: null };
    const res = await db
      .from("barbeiros")
      .select("*")
      .eq("barbearia_id", barbeariaId)
      .order("nome", { ascending: true });
    if (!res.error) return res;
    return { data: [], error: res.error };
  }

  async function inserirBarbeiro(payload) {
    if (!window.db) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    return await db.from("barbeiros").insert([payload]).select().single();
  }

  async function atualizarBarbeiro(id, patch) {
    if (!window.db) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    return await db.from("barbeiros").update(patch).eq("id", id).select().maybeSingle();
  }

  async function excluirBarbeiro(id) {
    if (!window.db) return { error: new Error("Cliente Supabase não inicializado.") };
    return await db.from("barbeiros").delete().eq("id", id);
  }

  async function listarPagamentosAssinaturas() {
    if (!window.db) return { data: [], error: null };
    const res = await db
      .from("pagamentos_assinaturas")
      .select("*")
      .order("data_pagamento", { ascending: false })
      .order("criado_em", { ascending: false });
    if (!res.error) return res;
    return { data: [], error: res.error };
  }

  async function registrarPagamentoAssinatura(payload) {
    if (!window.db) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    return await db.from("pagamentos_assinaturas").insert([payload]).select().single();
  }

  async function slugJaExiste(slug) {
    const viewRes = await db.from("barbearias_publicas").select("id").eq("slug", slug).maybeSingle();
    if (!viewRes.error && viewRes.data) return true;

    const baseRes = await db.from("barbearias").select("id").eq("slug", slug).maybeSingle();
    if (!baseRes.error && baseRes.data) return true;

    return false;
  }

  async function gerarSlugUnico(baseSlug) {
    let candidato = baseSlug;
    for (let i = 0; i < 20; i++) {
      if (!(await slugJaExiste(candidato))) return candidato;
      candidato = `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`;
    }
    return `${baseSlug}-${Date.now().toString().slice(-4)}`;
  }

  async function verificarCadastroExistente(cpf, email) {
    const cpfLimpo = String(cpf || "").replace(/\D/g, "").slice(0, 11);
    const emailNorm = String(email || "").trim().toLowerCase();

    if (!cpfLimpo && !emailNorm) {
      return { duplicado: false };
    }

    const { data, error } = await db
      .from("barbearias")
      .select("id, nome, slug, cpf, cpf_responsavel, email, email_responsavel, dono_email");

    if (error || !Array.isArray(data)) {
      return { duplicado: false };
    }

    for (const loja of data) {
      const cpfLoja = String(loja.cpf || loja.cpf_responsavel || "").replace(/\D/g, "").slice(0, 11);
      const emailLoja = String(loja.email || loja.email_responsavel || loja.dono_email || "").trim().toLowerCase();

      if (cpfLimpo && cpfLoja && cpfLoja === cpfLimpo) {
        return {
          duplicado: true,
          mensagem: "Este CPF já está vinculado a uma barbearia cadastrada. Exclua a barbearia para cadastrar novamente com este CPF."
        };
      }

      if (emailNorm && emailLoja && emailLoja === emailNorm) {
        return {
          duplicado: true,
          mensagem: "Este e-mail já está vinculado a uma barbearia cadastrada. Exclua a barbearia para cadastrar novamente com este e-mail."
        };
      }
    }

    return { duplicado: false };
  }

  const criarBarbearia = (dados) => db.from("barbearias").insert([dados]).select().single();

  async function autenticarBarbeariaRpc(slug, email, senha) {
    const { data, error } = await db.rpc("autenticar_barbearia", {
      p_slug: String(slug || "").trim(),
      p_email: String(email || "").trim().toLowerCase(),
      p_senha: String(senha || "")
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Resposta inválida do servidor." };
  }

  async function definirNovaSenhaBarbeariaRpc(slug, email, senhaAtual, novaSenha) {
    const { data, error } = await db.rpc("definir_nova_senha_barbearia", {
      p_slug: String(slug || "").trim(),
      p_email: String(email || "").trim().toLowerCase(),
      p_senha_atual: String(senhaAtual || ""),
      p_nova_senha: String(novaSenha || "")
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao atualizar senha." };
  }

  async function resolverBarbeariaIdPorSlug(slug) {
    if (!slug) return null;
    const loja = await buscarLojaPublica(slug);
    if (loja?.id) return loja.id;

    const { data } = await db.from("barbearias").select("id").eq("slug", slug).maybeSingle();
    return data?.id || null;
  }

  function normalizarServicoRow(row) {
    const preco = row.preco !== undefined && row.preco !== null ? Number(row.preco) : Number(row.valor ?? 0);
    return {
      ...row,
      valor: preco,
      preco
    };
  }

  async function buscarServicosCadastrados(slug) {
    if (!slug) return [];
    try {
      const { data: legData, error: legErr } = await db
        .from("servicos_barbearia")
        .select("nome, valor, ativo")
        .eq("barbearia_slug", slug)
        .order("criado_em", { ascending: true });

      if (!legErr && Array.isArray(legData) && legData.length > 0) {
        return legData
          .filter((i) => i.ativo !== false)
          .map((i) => ({ nome: i.nome, preco: Number(i.valor ?? 0) }));
      }
    } catch (e) {
      console.warn("Falha ao consultar serviços:", e);
    }
    return [];
  }

  async function listarServicos(slug) {
    const res = await db
      .from("servicos_barbearia")
      .select("*")
      .eq("barbearia_slug", slug)
      .order("criado_em", { ascending: true });
    if (!res.error) {
      return { ...res, data: (res.data || []).map(normalizarServicoRow) };
    }
    return res;
  }

  async function inserirServico(slug, nome, valor) {
    const precoNum = Number(valor || 0);
    return db.from("servicos_barbearia").insert([{ barbearia_slug: slug, nome, valor: precoNum, ativo: true }]);
  }

  async function inserirServicos(slug, lista) {
    if (!Array.isArray(lista) || lista.length === 0) return { data: [], error: null };
    return db.from("servicos_barbearia").insert(
      lista.map((s) => ({
        barbearia_slug: slug,
        nome: s.nome,
        valor: Number(s.valor ?? s.preco ?? 0),
        ativo: true
      }))
    );
  }

  async function atualizarServico(id, patch) {
    const payload = { ...patch };
    if (payload.preco !== undefined && payload.valor === undefined) {
      payload.valor = Number(payload.preco);
      delete payload.preco;
    }
    return db.from("servicos_barbearia").update(payload).eq("id", id);
  }

  async function excluirServico(id) {
    return db.from("servicos_barbearia").delete().eq("id", id);
  }

  function listarAgendamentos(lojaId, dataIso = null) {
    let q = db.from("agendamentos").select("*").or(`loja_id.eq.${lojaId},barbearia_id.eq.${lojaId}`);
    if (dataIso) q = q.gte("data", dataIso).lt("data", diaSeguinte(dataIso));
    return q.order("criado_em", { ascending: false });
  }

  async function buscarHorariosOcupados(lojaId, dataIso) {
    const { data, error } = await listarAgendamentos(lojaId, dataIso);
    if (error) throw new Error(error.message);
    const ocupados = new Set();
    (data || []).forEach((ag) => {
      if (agData(ag) === dataIso && normalizarStatus(ag.status) !== "cancelado" && agHora(ag)) ocupados.add(agHora(ag));
    });
    return ocupados;
  }

  const inserirAgendamento = (dados) => db.from("agendamentos").insert([dados]);
  const atualizarAgendamento = (id, patch) => db.from("agendamentos").update(patch).eq("id", id);

  const buscarClientePorTelefone = (lojaId, telLimpo) =>
    db.from("clientes_barbearia").select("*").eq("loja_id", lojaId).eq("telefone_limpo", telLimpo).maybeSingle();

  const listarClientes = (lojaId) =>
    db.from("clientes_barbearia").select("*").eq("loja_id", lojaId).order("nome", { ascending: true });

  const salvarCliente = (lojaId, nome, telefone, telLimpo) =>
    db.from("clientes_barbearia").upsert([{
      loja_id: lojaId, nome, telefone, telefone_limpo: telLimpo, atualizado_em: new Date().toISOString()
    }], { onConflict: "loja_id,telefone_limpo" });

  async function garantirCadastroCliente(lojaId, nome, telefone) {
    const telLimpo = limparTelefone(telefone);
    const nomeLimpo = String(nome || "").trim();
    if (!lojaId || !telLimpo) return null;

    try {
      const { data: existente } = await buscarClientePorTelefone(lojaId, telLimpo);

      if (existente) {
        if (nomeLimpo && nomeLimpo !== existente.nome) {
          const { data: atualizado } = await db
            .from("clientes_barbearia")
            .update({ nome: nomeLimpo, telefone: telefone.trim(), atualizado_em: new Date().toISOString() })
            .eq("id", existente.id)
            .select()
            .maybeSingle();
          return atualizado || { ...existente, nome: nomeLimpo };
        }
        return existente;
      }

      const { data: criado, error } = await db
        .from("clientes_barbearia")
        .insert([{ loja_id: lojaId, nome: nomeLimpo || "Cliente", telefone: telefone.trim(), telefone_limpo: telLimpo }])
        .select()
        .maybeSingle();

      if (error) {
        console.warn("Falha ao cadastrar cliente automaticamente:", error);
        return null;
      }
      return criado;
    } catch (e) {
      console.warn("Erro em garantirCadastroCliente:", e);
      return null;
    }
  }

  Object.assign(window, {
    normalizarLoja,
    buscarLojaPublica,
    listarBarbearias,
    atualizarBarbearia,
    registrarAuditoriaVisualizacaoMaster,
    listarAuditoriaVisualizacaoMaster,
    registrarAcessoBarbearia,
    listarHistoricoAtividades,
    listarCentralNotificacoes,
    marcarNotificacaoLida,
    marcarTodasNotificacoesLidas,
    notificarRetornoBarbearia,
    listarBarbeiros,
    inserirBarbeiro,
    atualizarBarbeiro,
    excluirBarbeiro,
    listarPagamentosAssinaturas,
    registrarPagamentoAssinatura,
    slugJaExiste,
    gerarSlugUnico,
    verificarCadastroExistente,
    criarBarbearia,
    autenticarBarbeariaRpc,
    definirNovaSenhaBarbeariaRpc,
    resolverBarbeariaIdPorSlug,
    buscarServicosCadastrados,
    listarServicos,
    inserirServico,
    inserirServicos,
    atualizarServico,
    excluirServico,
    listarAgendamentos,
    buscarHorariosOcupados,
    inserirAgendamento,
    atualizarAgendamento,
    buscarClientePorTelefone,
    listarClientes,
    salvarCliente,
    garantirCadastroCliente
  });
})();
