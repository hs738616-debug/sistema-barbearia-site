/* ==========================================================================
   api.js — TODAS as chamadas ao Supabase ficam aqui.
   As páginas não chamam `db.from(...)` diretamente; usam estas funções.
   ========================================================================== */
(function () {
  "use strict";

  const COLUNAS_LOJA_PUBLICA =
    "id, nome, slug, telefone, whatsapp, endereco, maps_url, instagram, logo_url, plano, status, aprovado_master, agendamento_ativo, status_assinatura, status_mensalidade, data_vencimento, vencimento_mensalidade, trial_inicio, trial_fim, assinatura_ate, horarios_funcionamento, comissao_padrao_percentual, created_at";

  const COLUNAS_LOJA =
    "id, nome, slug, endereco, maps_url, instagram, logo_url, plano, status, status_mensalidade, status_assinatura, data_vencimento, vencimento_mensalidade, agendamento_ativo, aprovado_master, trial_inicio, trial_fim, assinatura_ate, horarios_funcionamento, comissao_padrao_percentual";

  function normalizarLoja(row) {
    if (!row) return null;
    const planoNorm = String(row.plano || "").toLowerCase().trim() === "premium" ? "premium" : "basico";
    const ativo = row.agendamento_ativo !== false && assinaturaLiberada(row);
    return {
      id: row.id,
      nome: row.nome || row.name || row.slug || "Barbearia",
      slug: row.slug || row.id,
      telefone: row.telefone || null,
      whatsapp: row.whatsapp || row.telefone || null,
      endereco: row.endereco || null,
      maps_url: row.maps_url || null,
      instagram: row.instagram || null,
      logo_url: row.logo_url || null,
      plano: planoNorm,
      status: row.status || null,
      trial_inicio: row.trial_inicio || null,
      trial_fim: row.trial_fim || null,
      assinatura_ate: row.assinatura_ate || null,
      data_vencimento: row.data_vencimento || null,
      vencimento_mensalidade: row.vencimento_mensalidade || null,
      servicos: row.servicos || null,
      horarios_funcionamento: row.horarios_funcionamento || null,
      comissao_padrao_percentual: row.comissao_padrao_percentual ?? 50,
      aprovado_master: row.aprovado_master,
      status_assinatura: row.status_assinatura,
      status_mensalidade: row.status_mensalidade,
      agendamento_ativo: ativo
    };
  }

  async function listarPlanosConfig() {
    const padrao = window.PLANOS_CONFIG_PADRAO || {
      basico: { codigo: "basico", nome: "Plano Básico", preco_mensal: 59.90, limite_barbeiros: 2, destaque: false },
      premium: { codigo: "premium", nome: "Plano Premium", preco_mensal: 89.90, limite_barbeiros: null, destaque: true }
    };
    const resultado = {
      basico: { ...padrao.basico },
      premium: { ...padrao.premium },
      lista: [{ ...padrao.basico }, { ...padrao.premium }]
    };
    if (!window.db) return resultado;

    let rows = null;
    try {
      const rpcRes = await db.rpc("listar_planos_config");
      if (!rpcRes.error && Array.isArray(rpcRes.data) && rpcRes.data.length) {
        rows = rpcRes.data;
      }
    } catch (_) {}

    if (!rows) {
      try {
        const tblRes = await db.from("planos_config").select("*").eq("ativo", true);
        if (!tblRes.error && Array.isArray(tblRes.data) && tblRes.data.length) {
          rows = tblRes.data;
        }
      } catch (_) {}
    }

    if (Array.isArray(rows)) {
      rows.forEach((r) => {
        const cod = String(r?.codigo || "").toLowerCase().trim();
        if (cod === "basico" || cod === "premium") {
          resultado[cod] = {
            ...resultado[cod],
            ...r,
            codigo: cod,
            preco_mensal: Number(r.preco_mensal ?? resultado[cod].preco_mensal)
          };
        }
      });
      resultado.lista = [resultado.basico, resultado.premium];
    }

    return resultado;
  }

  async function salvarPlanoConfigMaster(codigo, dados) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    const cod = String(codigo || "").toLowerCase().trim();
    const preco = Number(dados?.preco_mensal);
    if (!["basico", "premium"].includes(cod)) return { ok: false, erro: "Código de plano inválido." };
    if (!Number.isFinite(preco) || preco <= 0) return { ok: false, erro: "Informe um valor mensal válido." };

    try {
      const { data, error } = await db.rpc("master_atualizar_plano_config", {
        p_codigo: cod,
        p_preco_mensal: Number(preco.toFixed(2)),
        p_nome: dados?.nome ? String(dados.nome).trim() : null,
        p_descricao: dados?.descricao ? String(dados.descricao).trim() : null
      });
      if (!error && data) return data;
      if (error && !/could not find the function|does not exist/i.test(error.message || "")) {
        return { ok: false, erro: error.message };
      }
    } catch (_) {}

    const patch = { preco_mensal: Number(preco.toFixed(2)), atualizado_em: new Date().toISOString() };
    if (dados?.nome) patch.nome = String(dados.nome).trim();
    if (dados?.descricao) patch.descricao = String(dados.descricao).trim();
    const { data: upd, error: updErr } = await db
      .from("planos_config")
      .update(patch)
      .eq("codigo", cod)
      .select()
      .maybeSingle();
    if (updErr) return { ok: false, erro: updErr.message };
    return { ok: true, plano: upd };
  }

  async function listarBarbeariasPublicas() {
    if (!window.db) return [];
    try {
      const { data, error } = await db.rpc("listar_barbearias_publicas");
      if (!error && Array.isArray(data)) {
        return data.map((row) => ({
          ...normalizarLoja({ ...row, aprovado_master: true, agendamento_ativo: true, status_assinatura: "ativo", status_mensalidade: "em_dia" }),
          agendamento_ativo: true
        }));
      }
    } catch (_) {}

    try {
      const res = await db
        .from("barbearias_publicas")
        .select(COLUNAS_LOJA_PUBLICA)
        .eq("agendamento_ativo", true)
        .order("nome", { ascending: true });
      if (!res.error && Array.isArray(res.data)) {
        return res.data
          .map(normalizarLoja)
          .filter((l) => l && l.agendamento_ativo)
          .sort((a, b) => (a.plano === "premium" ? 0 : 1) - (b.plano === "premium" ? 0 : 1) || a.nome.localeCompare(b.nome, "pt-BR"));
      }
    } catch (_) {}

    return [];
  }

  async function buscarBarbeariaPropriaSupabase(email = "", slug = "") {
    if (!window.db) return null;
    const emailNorm = String(email || "").trim().toLowerCase();
    const slugNorm = String(slug || "").trim().toLowerCase();
    try {
      const res = await db
        .from("barbearias")
        .select(
          COLUNAS_LOJA +
            ", owner_id, email, dono_email, email_responsavel, responsavel_nome, telefone, whatsapp, data_vencimento, vencimento_mensalidade, valor_mensalidade, plano_nome, ciclo_cobranca, precisa_trocar_senha, criado_em"
        )
        .order("criado_em", { ascending: true });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return null;

      if (slugNorm) {
        const porSlug = res.data.find((b) => String(b.slug || "").toLowerCase() === slugNorm) || null;
        if (!porSlug) return null;
        if (emailNorm) {
          const emailLoja = String(porSlug.dono_email || porSlug.email_responsavel || porSlug.email || "").trim().toLowerCase();
          if (emailLoja !== emailNorm) return null;
        }
        return porSlug;
      }
      if (emailNorm) {
        const porEmail = res.data.find(
          (b) => String(b.dono_email || b.email_responsavel || b.email || "").trim().toLowerCase() === emailNorm
        );
        if (porEmail) return porEmail;
      }
      return res.data[0] || null;
    } catch (_) {
      return null;
    }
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

      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
        const viewId = await db
          .from("barbearias_publicas")
          .select(COLUNAS_LOJA_PUBLICA)
          .eq("id", slug)
          .maybeSingle();
        if (!viewId.error && viewId.data) return normalizarLoja(viewId.data);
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

    return null;
  }

  async function listarBarbearias(colunaOrdem = "criado_em", crescente = false) {
    if (!window.db) return { data: [], error: new Error("Cliente Supabase não inicializado.") };
    const res = await db.from("barbearias").select("*").order(colunaOrdem, { ascending: crescente });
    if (!res.error) return res;
    return await db.from("barbearias").select("*");
  }

  const atualizarBarbearia = (id, patch) =>
    db.from("barbearias").update(patch).eq("id", id).select().maybeSingle();

  async function atualizarBarbeariaPorIdentificador(id, slug, patch) {
    if (!window.db) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    if (!id && !slug) return { data: null, error: new Error("Identificador da barbearia inválido.") };

    let consulta = db
      .from("barbearias")
      .update(patch)
      .select("id");
    consulta = id ? consulta.eq("id", id) : consulta.eq("slug", slug);
    return await consulta.maybeSingle();
  }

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

  async function registrarHistoricoVisualizacaoMaster(payload) {
    if (!window.db || !payload?.barbearia_id) return { data: null, error: null };
    try {
      return await db.from("historico_atividades").insert([{
        barbearia_id: payload.barbearia_id,
        barbearia_nome: payload.barbearia_nome || null,
        usuario_responsavel: payload.master_email || null,
        acao_realizada: "Master abriu o modo Visualizar barbearia (somente leitura)",
        ocorrido_em: payload.acessado_em || new Date().toISOString(),
        tipo_operacao: "login_acesso"
      }]).select().maybeSingle();
    } catch (err) {
      return { data: null, error: err };
    }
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
  function chaveEventoCentralNotificacao(payload = {}) {
    const informada = String(payload.chave_evento || "").trim();
    if (informada) return informada;

    const barbeariaId = String(payload.barbearia_id || "").trim();
    const categoria = String(payload.categoria || "geral").trim().toLowerCase();
    const identificador = String(payload.titulo || payload.tipo || payload.descricao || payload.mensagem || "evento")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80);

    const escopo = barbeariaId || "global";
    return `${categoria}_${escopo}_${identificador}`;
  }

  async function inserirCentralNotificacao(payload) {
    if (!window.db || !payload) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    try {
      const normalizado = {
        ...payload,
        chave_evento: chaveEventoCentralNotificacao(payload)
      };
      return await db
        .from("central_notificacoes")
        .upsert([normalizado], { onConflict: "chave_evento" });
    } catch (err) {
      return { data: null, error: err };
    }
  }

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

  async function usuarioEhSuperAdmin(user) {
    if (!user?.id || !window.db || typeof db.from !== "function") return false;
    if (window.AppSistema && typeof window.AppSistema.ehMasterEmail === "function" &&
        !window.AppSistema.ehMasterEmail(user.email)) return false;
    try {
      const { data, error } = await db
        .from("super_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .limit(1);
      return !error && Boolean(data?.length);
    } catch (_) {
      return false;
    }
  }

  /* ---------- Barbeiros da barbearia ---------- */
  async function listarBarbeirosPublico(barbeariaId) {
    if (!window.db || !barbeariaId) return [];
    try {
      const { data, error } = await db.rpc("listar_barbeiros_publico", {
        p_barbearia_id: barbeariaId
      });
      if (!error && Array.isArray(data)) return data;
    } catch (_) {}
    return [];
  }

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

  async function atualizarBarbeiro(id, patch, barbeariaId) {
    if (!window.db) return { data: null, error: new Error("Cliente Supabase não inicializado.") };
    if (!id || !barbeariaId) return { data: null, error: new Error("Barbearia e registro são obrigatórios.") };
    return await db.from("barbeiros").update(patch).eq("id", id).eq("barbearia_id", barbeariaId).select().maybeSingle();
  }

  async function excluirBarbeiro(id, barbeariaId) {
    if (!window.db) return { error: new Error("Cliente Supabase não inicializado.") };
    if (!id || !barbeariaId) return { error: new Error("Barbearia e registro são obrigatórios.") };
    return await db.from("barbeiros").delete().eq("id", id).eq("barbearia_id", barbeariaId);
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

  function normalizarTelefoneChave(tel) {
    let d = String(tel || "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
    return d;
  }

  async function verificarCadastroExistente(cpfOuCnpj, email, telefone = "") {
    const docLimpo = String(cpfOuCnpj || "").replace(/\D/g, "").slice(0, 14);
    const emailNorm = String(email || "").trim().toLowerCase();
    const telLimpo = normalizarTelefoneChave(telefone);

    if (!docLimpo && !emailNorm && !telLimpo) {
      return { duplicado: false };
    }

    try {
      let rpcRes = await db.rpc("verificar_cadastro_existente", {
        p_cpf: docLimpo,
        p_email: emailNorm,
        p_telefone: telLimpo
      });
      if (rpcRes.error && /could not find the function|parameters/i.test(rpcRes.error.message || "")) {
        rpcRes = await db.rpc("verificar_cadastro_existente", {
          p_cpf: docLimpo,
          p_email: emailNorm
        });
      }
      if (!rpcRes.error && rpcRes.data?.duplicado) {
        return rpcRes.data;
      }
      if (!rpcRes.error && rpcRes.data && !telLimpo) {
        return rpcRes.data;
      }
    } catch (_) {}

    if (telLimpo) {
      try {
        const { data: pubLojas, error: pubErr } = await db
          .from("barbearias_publicas")
          .select("id, telefone, whatsapp");
        if (!pubErr && Array.isArray(pubLojas)) {
          for (const loja of pubLojas) {
            const telLoja = normalizarTelefoneChave(loja.telefone);
            const whatsLoja = normalizarTelefoneChave(loja.whatsapp);
            if ((telLoja && telLoja === telLimpo) || (whatsLoja && whatsLoja === telLimpo)) {
              return {
                duplicado: true,
                campo: "telefone",
                mensagem: "Este telefone / WhatsApp já está vinculado a uma barbearia cadastrada. Informe outro número ou exclua o cadastro anterior."
              };
            }
          }
        }
      } catch (_) {}
    }

    const { data, error } = await db
      .from("barbearias")
      .select("id, nome, slug, cpf, cpf_responsavel, email, email_responsavel, dono_email, telefone, whatsapp");

    if (error || !Array.isArray(data)) {
      return { duplicado: false };
    }

    for (const loja of data) {
      const docLoja = String(loja.cpf || loja.cpf_responsavel || "").replace(/\D/g, "").slice(0, 14);
      const emailLoja = String(loja.email || loja.email_responsavel || loja.dono_email || "").trim().toLowerCase();
      const telLoja = normalizarTelefoneChave(loja.telefone);
      const whatsLoja = normalizarTelefoneChave(loja.whatsapp);

      if (docLimpo && docLoja && docLoja === docLimpo) {
        return {
          duplicado: true,
          campo: "cpf",
          mensagem: "Este CPF/CNPJ já está vinculado a uma barbearia cadastrada. Exclua a barbearia para cadastrar novamente com este documento."
        };
      }

      if (emailNorm && emailLoja && emailLoja === emailNorm) {
        return {
          duplicado: true,
          campo: "email",
          mensagem: "Este e-mail já está vinculado a uma barbearia cadastrada. Cada barbearia precisa usar um e-mail único."
        };
      }

      if (telLimpo && ((telLoja && telLoja === telLimpo) || (whatsLoja && whatsLoja === telLimpo))) {
        return {
          duplicado: true,
          campo: "telefone",
          mensagem: "Este telefone / WhatsApp já está vinculado a uma barbearia cadastrada. Informe outro número ou exclua o cadastro anterior."
        };
      }
    }

    return { duplicado: false };
  }

  async function cadastrarBarbeariaPublica(payload) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    if (payload.owner_id) {
      const rpcRes = await db.rpc("criar_barbearia_cadastro", {
        p_owner_id: payload.owner_id,
        p_nome: payload.nome,
        p_nome_responsavel: payload.nome_responsavel || payload.responsavel_nome || "",
        p_slug: payload.slug,
        p_cpf: payload.cpf || payload.cpf_responsavel || payload.cpf_cnpj || "",
        p_telefone: payload.telefone || "",
        p_whatsapp: payload.whatsapp || "",
        p_telefone_verificado: Boolean(payload.telefone_verificado),
        p_email: payload.email || "",
        p_plano: payload.plano === "basico" ? "basico" : "premium",
        p_status: payload.status || "trial",
        p_trial_inicio: payload.trial_inicio || null,
        p_trial_fim: payload.trial_fim || null,
        p_lgpd_aceite: Boolean(payload.lgpd_aceite),
        p_lgpd_aceite_em: payload.lgpd_aceite_em || null,
        p_lgpd_versao: payload.lgpd_versao || null,
        p_servicos: Array.isArray(payload.servicos) ? payload.servicos : []
      });
      if (rpcRes.error) {
        if (/could not find the function|does not exist/i.test(rpcRes.error.message || "")) {
          return { ok: false, erro: "RPC criar_barbearia_cadastro não instalada no Supabase. Execute o SQL fornecido no projeto." };
        }
        return { ok: false, erro: rpcRes.error.message };
      }
      if (rpcRes.data?.ok) return rpcRes.data;
      return { ok: false, erro: rpcRes.data?.erro || "Falha ao criar a barbearia pelo RPC." };
    }

    try {
      let rpcRes = await db.rpc("cadastrar_barbearia_publica", {
        p_nome: payload.nome,
        p_slug: payload.slug,
        p_cpf: payload.cpf,
        p_telefone: payload.telefone,
        p_whatsapp: payload.whatsapp,
        p_telefone_verificado: Boolean(payload.telefone_verificado),
        p_email: payload.email,
        p_email_autenticado: Boolean(payload.email_autenticado),
        p_servicos: Array.isArray(payload.servicos) ? payload.servicos : [],
        p_plano: payload.plano === "basico" ? "basico" : "premium",
        p_senha: payload.senha || null,
        p_lgpd_aceite: Boolean(payload.lgpd_aceite),
        p_lgpd_aceite_em: payload.lgpd_aceite_em || null,
        p_lgpd_versao: payload.lgpd_versao || null
      });
      if (rpcRes.error && /could not find the function|parameters/i.test(rpcRes.error.message || "")) {
        rpcRes = await db.rpc("cadastrar_barbearia_publica", {
          p_nome: payload.nome,
          p_slug: payload.slug,
          p_cpf: payload.cpf,
          p_telefone: payload.telefone,
          p_whatsapp: payload.whatsapp,
          p_telefone_verificado: Boolean(payload.telefone_verificado),
          p_email: payload.email,
          p_email_autenticado: Boolean(payload.email_autenticado),
          p_servicos: Array.isArray(payload.servicos) ? payload.servicos : []
        });
      }
      if (!rpcRes.error && rpcRes.data) return rpcRes.data;
      if (rpcRes.error && !/could not find the function|does not exist/i.test(rpcRes.error.message)) {
        return { ok: false, erro: rpcRes.error.message };
      }
    } catch (err) {
      if (err?.message && !/could not find the function|does not exist/i.test(err.message)) {
        return { ok: false, erro: err.message };
      }
    }

    const { data: criada, error: errInsert } = await criarBarbearia(payload);
    if (errInsert) return { ok: false, erro: errInsert.message };
    return { ok: true, barbearia: criada };
  }

  async function consultarBarbeariaPorSlugDefinirSenha(slug) {
    if (!window.db || !slug) return { consultada: false, existe: false };
    const { data, error } = await db
      .from("barbearias")
      .select("id, slug, owner_id")
      .eq("slug", slug)
      .maybeSingle();
    if (error) return { consultada: false, existe: false };
    return { consultada: true, existe: Boolean(data), barbearia: data || null };
  }

  async function garantirBarbeariaCadastroDefinirSenha(dados, userId) {
    if (!window.db || !dados?.slug || !userId) {
      return { ok: false, erro: "Dados de cadastro ou usuário autenticado inválidos." };
    }

    const consulta = await consultarBarbeariaPorSlugDefinirSenha(dados.slug);
    if (consulta.existe) {
      const ownerAtual = String(consulta.barbearia?.owner_id || "");
      if (!ownerAtual) {
        const { error } = await db
          .from("barbearias")
          .update({ owner_id: userId })
          .eq("slug", dados.slug);
        if (error) return { ok: false, erro: error.message };
      } else if (ownerAtual !== String(userId)) {
        return { ok: false, erro: "Este slug já está vinculado a outro utilizador." };
      }
      return { ok: true, barbearia: consulta.barbearia };
    }

    const payload = {
      nome: dados.nome || dados.nomeBarbearia,
      nome_responsavel: dados.responsavel || dados.nomeResponsavel,
      responsavel_nome: dados.responsavel || dados.nomeResponsavel,
      slug: dados.slug,
      cpf: dados.cpf || "",
      cpf_responsavel: dados.cpf || "",
      telefone: dados.telefone || dados.whatsapp || "",
      whatsapp: dados.whatsapp || dados.telefone || "",
      telefone_verificado: false,
      email: dados.email || "",
      email_responsavel: dados.email || "",
      dono_email: dados.email || "",
      email_autenticado: true,
      owner_id: userId,
      plano: dados.plano === "basico" ? "basico" : "premium",
      aprovado_master: true,
      precisa_trocar_senha: true,
      lgpd_aceite: dados.lgpdAceito !== false,
      lgpd_aceite_em: dados.lgpdAceiteEm || new Date().toISOString(),
      lgpd_versao: dados.lgpdVersao || "2026-12",
      servicos: Array.isArray(window.SERVICOS_INICIAIS) ? window.SERVICOS_INICIAIS : [],
      status: "trial",
      status_assinatura: "trial",
      status_mensalidade: "trial",
      agendamento_ativo: true
    };
    const resultado = await cadastrarBarbeariaPublica(payload);
    if (!resultado?.ok) return { ok: false, erro: resultado?.erro || "Não foi possível criar a barbearia." };

    const criada = resultado.barbearia || null;
    if (criada?.id && !String(criada.owner_id || "")) {
      const { error } = await db
        .from("barbearias")
        .update({ owner_id: userId })
        .eq("id", criada.id);
      if (error) return { ok: false, erro: error.message };
    }
    return { ok: true, barbearia: criada };
  }

  const criarBarbearia = (dados) => db.from("barbearias").insert([dados]).select().single();

  async function autenticarBarbeariaRpc(slug, email, senha) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    const { data, error } = await db.rpc("autenticar_barbearia", {
      p_slug: String(slug || "").trim(),
      p_email: String(email || "").trim().toLowerCase(),
      p_senha: String(senha || "")
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Resposta inválida do servidor." };
  }

  async function validarSessaoBarbeariaRpc(barbeariaId, token) {
    if (!window.db || !barbeariaId) return { ok: false, erro: "Sessão inválida." };
    const { data, error } = await db.rpc("validar_sessao_barbearia", {
      p_barbearia_id: barbeariaId,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Sessão expirada." };
  }

  async function encerrarSessaoBarbeariaRpc(token) {
    if (!window.db || !token) return;
    try {
      await db.rpc("encerrar_sessao_barbearia", { p_token: token });
    } catch (_) {}
  }

  async function definirNovaSenhaBarbeariaRpc(slug, email, senhaAtual, novaSenha, token = null) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    const { data, error } = await db.rpc("definir_nova_senha_barbearia", {
      p_slug: String(slug || "").trim(),
      p_email: String(email || "").trim().toLowerCase(),
      p_senha_atual: String(senhaAtual || ""),
      p_nova_senha: String(novaSenha || ""),
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao atualizar senha." };
  }

  async function adminCarregarDadosRpc(barbeariaId, token) {
    if (!window.db || !barbeariaId) return { ok: false, erro: "Barbearia não selecionada.", code: "NO_BARBERSHOP", status: null };

    const executarRpc = async (tokenRpc) => {
      try {
        return await db.rpc("admin_carregar_dados", {
          p_barbearia_id: barbeariaId,
          p_token: tokenRpc || null
        });
      } catch (err) {
        return { data: null, error: err };
      }
    };

    try {
      let resultado = await executarRpc(token);
      let data = resultado.data;
      let error = resultado.error;

      if (error && !token) {
        const sbClient = window.db;
        const authSession = typeof sbClient?.auth?.getSession === "function"
          ? await sbClient.auth.getSession().catch(() => ({ data: null, error: null }))
          : { data: null };
        const accessToken = authSession?.data?.session?.access_token || null;
        if (accessToken) {
          resultado = await executarRpc(accessToken);
          data = resultado.data;
          error = resultado.error;
        }
      }

      if (error) {
        console.warn("[admin] admin_carregar_dados falhou", {
          barbeariaId,
          status: error.status ?? null,
          code: error.code ?? null,
          message: error.message || String(error)
        });
        return {
          ok: false,
          erro: error.message || "Falha ao carregar dados da barbearia.",
          status: error.status ?? null,
          code: error.code ?? null,
          message: error.message || "Falha ao carregar dados da barbearia."
        };
      }
      return data || { ok: false, erro: "Falha ao carregar dados da barbearia.", code: "EMPTY_RPC_RESPONSE", status: null };
    } catch (err) {
      console.warn("[admin] admin_carregar_dados lançou exceção", {
        barbeariaId,
        status: err?.status ?? null,
        code: err?.code ?? null,
        message: err?.message || String(err)
      });
      return {
        ok: false,
        erro: err?.message || "Falha ao carregar dados da barbearia.",
        status: err?.status ?? null,
        code: err?.code ?? null,
        message: err?.message || "Falha ao carregar dados da barbearia."
      };
    }
  }

  async function adminSalvarHorariosRpc(barbeariaId, horarios, token) {
    const { data, error } = await db.rpc("admin_salvar_horarios", {
      p_barbearia_id: barbeariaId,
      p_horarios: horarios,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao salvar horários." };
  }

  async function adminSalvarBarbeiroRpc(barbeariaId, barbeiroId, dados, token) {
    let res = await db.rpc("admin_salvar_barbeiro", {
      p_barbearia_id: barbeariaId,
      p_barbeiro_id: barbeiroId || null,
      p_nome: dados.nome,
      p_telefone: dados.telefone || null,
      p_especialidade: dados.especialidade || null,
      p_comissao: Number(dados.comissao_percentual ?? 50),
      p_ativo: dados.ativo !== false,
      p_token: token || null,
      p_horarios_config: dados.horarios_config ?? null
    });
    if (res.error && /could not find the function|parameters/i.test(res.error.message || "")) {
      res = await db.rpc("admin_salvar_barbeiro", {
        p_barbearia_id: barbeariaId,
        p_barbeiro_id: barbeiroId || null,
        p_nome: dados.nome,
        p_telefone: dados.telefone || null,
        p_especialidade: dados.especialidade || null,
        p_comissao: Number(dados.comissao_percentual ?? 50),
        p_ativo: dados.ativo !== false,
        p_token: token || null
      });
    }
    if (res.error) return { ok: false, erro: res.error.message };
    return res.data || { ok: false, erro: "Erro ao salvar barbeiro." };
  }

  async function adminSalvarPerfilBarbeariaRpc(barbeariaId, dados, token) {
    if (!window.db || !barbeariaId) return { ok: false, erro: "Barbearia inválida." };
    const { data, error } = await db.rpc("admin_salvar_perfil_barbearia", {
      p_barbearia_id: barbeariaId,
      p_nome: dados.nome,
      p_telefone: dados.telefone || "",
      p_endereco: dados.endereco || "",
      p_maps_url: dados.maps_url || "",
      p_instagram: dados.instagram || "",
      p_logo_url: dados.logo_url || "",
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao salvar perfil da barbearia." };
  }

  async function adminCriarAgendamentoRpc(barbeariaId, dados, token) {
    if (!window.db || !barbeariaId) return { ok: false, erro: "Barbearia inválida." };
    const { data, error } = await db.rpc("admin_criar_agendamento", {
      p_barbearia_id: barbeariaId,
      p_cliente_nome: dados.cliente_nome,
      p_cliente_telefone: dados.cliente_telefone || "",
      p_servico: dados.servico,
      p_data: dados.data,
      p_hora: dados.hora,
      p_valor_servico: Number(dados.valor_servico ?? 0),
      p_desconto: Number(dados.desconto ?? 0),
      p_barbeiro_id: dados.barbeiro_id || null,
      p_permitir_encaixe: Boolean(dados.permitir_encaixe),
      p_observacao: dados.observacao || null,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao criar agendamento." };
  }

  async function adminExcluirBarbeiroRpc(barbeariaId, barbeiroId, token) {
    const { data, error } = await db.rpc("admin_excluir_barbeiro", {
      p_barbearia_id: barbeariaId,
      p_barbeiro_id: barbeiroId,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao excluir barbeiro." };
  }

  async function adminSalvarServicoRpc(barbeariaId, servicoId, nome, valor, token, duracaoMinutos = 30) {
    const duracao = Math.max(15, Math.min(240, Number(duracaoMinutos || 30)));
    let res = await db.rpc("admin_salvar_servico", {
      p_barbearia_id: barbeariaId,
      p_servico_id: servicoId || null,
      p_nome: nome,
      p_valor: Number(valor || 0),
      p_token: token || null,
      p_duracao_minutos: duracao
    });
    if (res.error && /could not find the function|parameters/i.test(res.error.message || "")) {
      res = await db.rpc("admin_salvar_servico", {
        p_barbearia_id: barbeariaId,
        p_servico_id: servicoId || null,
        p_nome: nome,
        p_valor: Number(valor || 0),
        p_token: token || null
      });
    }
    if (res.error) return { ok: false, erro: res.error.message };
    return res.data || { ok: false, erro: "Erro ao salvar serviço." };
  }

  async function adminExcluirServicoRpc(barbeariaId, servicoId, token) {
    const { data, error } = await db.rpc("admin_excluir_servico", {
      p_barbearia_id: barbeariaId,
      p_servico_id: servicoId,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao excluir serviço." };
  }

  async function adminAtualizarAgendamentoRpc(barbeariaId, agendamentoId, patch, token) {
    const { data, error } = await db.rpc("admin_atualizar_agendamento", {
      p_barbearia_id: barbeariaId,
      p_agendamento_id: agendamentoId,
      p_patch: patch,
      p_token: token || null
    });
    if (error) return { ok: false, erro: error.message };
    return data || { ok: false, erro: "Erro ao atualizar agendamento." };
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
    const duracao = Math.max(15, Number(row.duracao_minutos ?? 30));
    return {
      ...row,
      valor: preco,
      preco,
      duracao_minutos: duracao
    };
  }

  async function buscarServicosCadastrados(slug) {
    if (!slug) return [];
    try {
      let res = await db
        .from("servicos_barbearia")
        .select("nome, valor, duracao_minutos, ativo")
        .eq("barbearia_slug", slug)
        .order("criado_em", { ascending: true });

      if (res.error && /duracao_minutos/i.test(res.error.message || "")) {
        res = await db
          .from("servicos_barbearia")
          .select("nome, valor, ativo")
          .eq("barbearia_slug", slug)
          .order("criado_em", { ascending: true });
      }

      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        return res.data
          .filter((i) => i.ativo !== false)
          .map((i) => ({
            nome: i.nome,
            preco: Number(i.valor ?? 0),
            duracao_minutos: Math.max(15, Number(i.duracao_minutos ?? 30))
          }));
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

  async function atualizarServico(id, patch, barbeariaSlug) {
    if (!id || !barbeariaSlug) return { data: null, error: new Error("Barbearia e registro são obrigatórios.") };
    const payload = { ...patch };
    if (payload.preco !== undefined && payload.valor === undefined) {
      payload.valor = Number(payload.preco);
      delete payload.preco;
    }
    return db.from("servicos_barbearia").update(payload).eq("id", id).eq("barbearia_slug", barbeariaSlug);
  }

  async function excluirServico(id, barbeariaSlug) {
    if (!id || !barbeariaSlug) return { error: new Error("Barbearia e registro são obrigatórios.") };
    return db.from("servicos_barbearia").delete().eq("id", id).eq("barbearia_slug", barbeariaSlug);
  }

  function listarAgendamentos(lojaId, dataIso = null) {
    let q = db.from("agendamentos").select("*").or(`loja_id.eq.${lojaId},barbearia_id.eq.${lojaId}`);
    if (dataIso) q = q.gte("data", dataIso).lt("data", diaSeguinte(dataIso));
    return q;
  }

  async function buscarHorariosOcupados(lojaId, dataIso, barbeiroId = null, duracaoMinutos = 30, barbeariaSlug = "") {
    if (!window.db || !lojaId || !dataIso) return new Set();

    try {
      if (barbeariaSlug) {
        const rpcPublica = await db.rpc("horarios_ocupados", {
          p_barbearia_slug: barbeariaSlug,
          p_data: dataIso
        });
        if (!rpcPublica.error && Array.isArray(rpcPublica.data)) {
          const set = new Set();
          rpcPublica.data.forEach((item) => {
            if (barbeiroId && item.barbeiro_id && String(item.barbeiro_id) !== String(barbeiroId)) return;
            if (barbeiroId && item.profissional_id && String(item.profissional_id) !== String(barbeiroId)) return;
            const hr = String(item.hora || item.hora_inicio || "").slice(0, 5);
            if (hr) set.add(hr);
          });
          return set;
        }
      }

      let rpcRes = await db.rpc("listar_horarios_ocupados_publico", {
        p_barbearia_id: lojaId,
        p_data: dataIso,
        p_barbeiro_id: barbeiroId || null,
        p_duracao_minutos: Math.max(15, Number(duracaoMinutos || 30))
      });
      if (rpcRes.error && /could not find the function|parameters/i.test(rpcRes.error.message || "")) {
        rpcRes = await db.rpc("listar_horarios_ocupados_publico", {
          p_barbearia_id: lojaId,
          p_data: dataIso,
          p_barbeiro_id: barbeiroId || null
        });
      }
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        const set = new Set();
        rpcRes.data.forEach((item) => {
          const hr = String(item?.hora || "").slice(0, 5);
          if (hr) set.add(hr);
        });
        return set;
      }
    } catch (_) {}

    const { data, error } = await listarAgendamentos(lojaId, dataIso);
    if (error) throw new Error(error.message);
    const ocupados = new Set();
    (data || []).forEach((ag) => {
      if (agData(ag) === dataIso && normalizarStatus(ag.status) !== "cancelado" && agHora(ag)) ocupados.add(agHora(ag));
    });
    return ocupados;
  }

  async function buscarHistoricoClientePublico(lojaId, telefone, barbeariaSlug = "") {
    if (!window.db || !lojaId) return { cliente: null, historico: [] };
    try {
      if (barbeariaSlug) {
        const rpcPublica = await db.rpc("historico_cliente", {
          p_barbearia_slug: barbeariaSlug,
          p_telefone: String(telefone || "")
        });
        if (!rpcPublica.error && Array.isArray(rpcPublica.data)) {
          return {
            cliente: null,
            historico: rpcPublica.data
          };
        }
      }

      const { data, error } = await db.rpc("buscar_historico_cliente_publico", {
        p_barbearia_id: lojaId,
        p_telefone: String(telefone || "")
      });
      if (!error && data) {
        return {
          cliente: data.cliente || null,
          historico: Array.isArray(data.historico) ? data.historico : []
        };
      }
    } catch (_) {}

    const telLimpo = limparTelefone(telefone);
    const [{ data: cli }, { data: ags }] = await Promise.all([
      buscarClientePorTelefone(lojaId, telLimpo),
      listarAgendamentos(lojaId)
    ]);
    const historico = (ags || []).filter((ag) =>
      (cli && ag.cliente_id && String(ag.cliente_id) === String(cli.id)) ||
      limparTelefone(agTelefone(ag)) === telLimpo
    );
    return { cliente: cli || null, historico };
  }

  async function criarAgendamentoPublico(payload) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    try {
      const { data, error } = await db.rpc("criar_agendamento_publico", {
        p_barbearia_id: payload.barbearia_id || payload.loja_id,
        p_cliente_nome: payload.cliente_nome,
        p_cliente_telefone: payload.cliente_telefone,
        p_servico: payload.servico,
        p_data: payload.data,
        p_hora: payload.hora,
        p_valor_servico: Number(payload.valor_servico ?? 0),
        p_barbeiro_id: payload.barbeiro_id || null,
        p_lgpd_aceite: Boolean(payload.lgpd_aceite),
        p_lgpd_aceite_em: payload.lgpd_aceite_em || null,
        p_lgpd_versao: payload.lgpd_versao || null
      });
      if (error && /parameters|could not find the function/i.test(error.message || "")) {
        const rpcCompat = await db.rpc("criar_agendamento_publico", {
          p_barbearia_id: payload.barbearia_id || payload.loja_id,
          p_cliente_nome: payload.cliente_nome,
          p_cliente_telefone: payload.cliente_telefone,
          p_servico: payload.servico,
          p_data: payload.data,
          p_hora: payload.hora,
          p_valor_servico: Number(payload.valor_servico ?? 0),
          p_barbeiro_id: payload.barbeiro_id || null
        });
        if (!rpcCompat.error && rpcCompat.data) return rpcCompat.data;
        if (rpcCompat.error) return { ok: false, erro: rpcCompat.error.message };
      }
      if (!error && data) return data;
      if (error) {
        if (error.code === "23505" || /duplicate key|unique constraint/i.test(error.message)) {
          return {
            ok: false,
            codigo: "HORARIO_OCUPADO",
            erro: "Que pena! Outro cliente acabou de reservar esse horário. Escolha outro horário livre."
          };
        }
        return { ok: false, erro: error.message };
      }
    } catch (err) {
      return { ok: false, erro: err?.message || "Erro ao registrar agendamento." };
    }
    return { ok: false, erro: "Não foi possível confirmar o agendamento." };
  }

  const inserirAgendamento = (dados) => db.from("agendamentos").insert([dados]);
  const atualizarAgendamento = (id, patch, barbeariaId) => {
    if (!id || !barbeariaId) return Promise.resolve({ data: null, error: new Error("Barbearia e registro são obrigatórios.") });
    return db.from("agendamentos").update(patch).eq("id", id).or(`loja_id.eq.${barbeariaId},barbearia_id.eq.${barbeariaId}`);
  };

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

  async function cancelarAgendamentoPublico(lojaId, agendamentoId, telefone) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    try {
      const { data, error } = await db.rpc("cancelar_agendamento_publico", {
        p_barbearia_id: lojaId,
        p_agendamento_id: agendamentoId,
        p_telefone: String(telefone || "")
      });
      if (error) return { ok: false, erro: error.message };
      return data || { ok: false, erro: "Não foi possível cancelar o agendamento." };
    } catch (err) {
      return { ok: false, erro: err?.message || "Erro ao cancelar agendamento." };
    }
  }

  async function remarcarAgendamentoPublico(lojaId, agendamentoId, telefone, novaData, novoHora, barbeiroId = null, lgpd = null) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    try {
      const { data, error } = await db.rpc("remarcar_agendamento_publico", {
        p_barbearia_id: lojaId,
        p_agendamento_id: agendamentoId,
        p_telefone: String(telefone || ""),
        p_nova_data: novaData,
        p_novo_hora: novoHora,
        p_barbeiro_id: barbeiroId || null,
        p_lgpd_aceite: Boolean(lgpd?.lgpd_aceite),
        p_lgpd_aceite_em: lgpd?.lgpd_aceite_em || null,
        p_lgpd_versao: lgpd?.lgpd_versao || null
      });
      if (error && /parameters|could not find the function/i.test(error.message || "")) {
        const rpcCompat = await db.rpc("remarcar_agendamento_publico", {
          p_barbearia_id: lojaId,
          p_agendamento_id: agendamentoId,
          p_telefone: String(telefone || ""),
          p_nova_data: novaData,
          p_novo_hora: novoHora,
          p_barbeiro_id: barbeiroId || null
        });
        if (!rpcCompat.error && rpcCompat.data) return rpcCompat.data;
        if (rpcCompat.error) return { ok: false, erro: rpcCompat.error.message };
      }
      if (error) return { ok: false, erro: error.message };
      return data || { ok: false, erro: "Não foi possível remarcar o agendamento." };
    } catch (err) {
      return { ok: false, erro: err?.message || "Erro ao remarcar agendamento." };
    }
  }

  async function solicitarRedefinicaoSenhaBarbeariaRpc(slug, email) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    try {
      const { data, error } = await db.rpc("solicitar_redefinicao_senha_barbearia", {
        p_slug: String(slug || "").trim(),
        p_email: String(email || "").trim().toLowerCase()
      });
      if (error) return { ok: false, erro: error.message };
      return data || { ok: true, mensagem: "Solicitação enviada ao administrador Master." };
    } catch (err) {
      return { ok: false, erro: err?.message || "Falha de conexão ao enviar solicitação." };
    }
  }

  async function masterResetarSenhaBarbeariaRpc(barbeariaId, senhaProvisoria) {
    if (!window.db) return { ok: false, erro: "Cliente Supabase não inicializado." };
    try {
      const { data, error } = await db.rpc("master_resetar_senha_barbearia", {
        p_barbearia_id: barbeariaId,
        p_senha_provisoria: senhaProvisoria
      });
      if (error) return { ok: false, erro: error.message };
      return data || { ok: false, erro: "Não foi possível gerar nova senha." };
    } catch (err) {
      return { ok: false, erro: err?.message || "Falha ao resetar senha." };
    }
  }

  async function masterExcluirBarbeariaRpc(barbeariaId) {
    if (!window.db || !barbeariaId) return { ok: false, erro: "Barbearia inválida." };
    try {
      const { data, error } = await db.rpc("master_excluir_barbearia", {
        p_barbearia_id: barbeariaId
      });
      if (!error && data) return data;
      if (error) {
        if (/could not find the function|does not exist/i.test(error.message || "")) {
          return { ok: false, erro: "RPC master_excluir_barbearia não encontrada no Supabase. Execute o SQL atualizado." };
        }
        return { ok: false, erro: error.message };
      }
    } catch (err) {
      return { ok: false, erro: err?.message || "Falha ao chamar a RPC de exclusão." };
    }
    return { ok: false, erro: "A RPC de exclusão não retornou resultado." };
  }

  async function masterSincronizarVencimentosRpc() {
    if (!window.db) return { ok: false };
    try {
      const { data, error } = await db.rpc("master_sincronizar_vencimentos");
      if (error) return { ok: false, erro: error.message };
      return data || { ok: true };
    } catch (_) {
      return { ok: false };
    }
  }

  async function gerarPixAutomaticoAssinatura(barbeariaId, email, valor = null, planoEscolhido = null) {
    if (!window.db || !barbeariaId) return { ok: false, fallbackManual: true };
    try {
      if (window.db.functions && typeof window.db.functions.invoke === "function") {
        const body = { barbearia_id: barbeariaId, email, valor };
        if (planoEscolhido) body.plano_escolhido = planoEscolhido;
        const { data, error } = await window.db.functions.invoke("criar-pix-assinatura", { body });
        if (!error && data?.ok) return data;
      }
      return { ok: false, fallbackManual: true };
    } catch (_) {
      return { ok: false, fallbackManual: true };
    }
  }

  async function consultarStatusAprovacaoCadastro(barbeariaId) {
    if (!window.db || !barbeariaId) return null;
    try {
      const { data, error } = await db.rpc("consultar_status_aprovacao_cadastro", {
        p_barbearia_id: barbeariaId
      });
      if (!error && data?.ok) return data;
    } catch (_) {}

    try {
      const { data, error } = await db
        .from("barbearias_publicas")
        .select("id, nome, slug, plano, aprovado_master, agendamento_ativo, status_assinatura, status_mensalidade, status, trial_inicio, trial_fim, assinatura_ate")
        .eq("id", barbeariaId)
        .maybeSingle();
      if (!error && data) return { ok: true, ...data };
    } catch (_) {}

    return null;
  }

  function chaveLocalDespesas(barbeariaId) {
    return `barbearia_despesas_v1_${String(barbeariaId || "default")}`;
  }

  function chaveLocalResgates(barbeariaId) {
    return `barbearia_fidelidade_resgates_v1_${String(barbeariaId || "default")}`;
  }

  function erroFuncaoOuTabelaAusente(err) {
    const msg = String(err?.message || err || "");
    const code = String(err?.code || "");
    return code === "42P01" || code === "PGRST205" || code === "PGRST202" ||
      /could not find the function|does not exist|schema cache/i.test(msg);
  }

  function lerResgatesFidelidadeLocais(barbeariaId) {
    try {
      const raw = localStorage.getItem(chaveLocalResgates(barbeariaId));
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function lerDespesasLocais(barbeariaId) {
    try {
      const raw = localStorage.getItem(chaveLocalDespesas(barbeariaId));
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function salvarDespesasLocais(barbeariaId, lista) {
    try {
      localStorage.setItem(chaveLocalDespesas(barbeariaId), JSON.stringify(lista || []));
    } catch (_) {}
  }

  async function adminListarDespesas(barbeariaId, token) {
    if (!barbeariaId) return { ok: true, despesas: [], origem: "local" };
    if (window.db) {
      try {
        const { data, error } = await db.rpc("admin_listar_despesas", {
          p_barbearia_id: barbeariaId,
          p_token: token || null
        });
        if (!error && data?.ok) {
          const lista = Array.isArray(data.despesas) ? data.despesas : [];
          return { ok: true, despesas: lista, origem: "supabase" };
        }
        if (error && !erroFuncaoOuTabelaAusente(error)) {
          return { ok: false, erro: error.message, despesas: [] };
        }
      } catch (err) {
        if (!erroFuncaoOuTabelaAusente(err)) {
          return { ok: false, erro: err?.message || "Erro ao listar despesas.", despesas: [] };
        }
      }
    }
    return { ok: true, despesas: lerDespesasLocais(barbeariaId), origem: "local" };
  }

  async function adminSalvarDespesa(barbeariaId, dados, token) {
    if (!barbeariaId) return { ok: false, erro: "Barbearia não selecionada." };
    const payload = {
      descricao: String(dados?.descricao || "").trim(),
      categoria: String(dados?.categoria || "Operacional").trim() || "Operacional",
      valor: Number(Number(dados?.valor || 0).toFixed(2)),
      data: String(dados?.data || "").slice(0, 10),
      observacao: String(dados?.observacao || "").trim() || null
    };
    if (!payload.descricao || !Number.isFinite(payload.valor) || payload.valor <= 0) {
      return { ok: false, erro: "Informe descrição e valor maior que zero." };
    }

    if (window.db) {
      try {
        const { data, error } = await db.rpc("admin_salvar_despesa", {
          p_barbearia_id: barbeariaId,
          p_descricao: payload.descricao,
          p_categoria: payload.categoria,
          p_valor: payload.valor,
          p_data: payload.data,
          p_observacao: payload.observacao,
          p_token: token || null
        });
        if (!error && data) return { ...data, origem: "supabase" };
        if (error && !erroFuncaoOuTabelaAusente(error)) {
          return { ok: false, erro: error.message };
        }
      } catch (err) {
        if (!erroFuncaoOuTabelaAusente(err)) {
          return { ok: false, erro: err?.message || "Erro ao salvar despesa." };
        }
      }
    }

    const sufixoSeguro = window.crypto?.randomUUID
      ? window.crypto.randomUUID().slice(0, 8)
      : Array.from(window.crypto.getRandomValues(new Uint32Array(1)))[0].toString(36);
    const nova = {
      id: `local-${Date.now()}-${sufixoSeguro}`,
      barbearia_id: barbeariaId,
      ...payload,
      criado_em: new Date().toISOString()
    };
    const atuais = lerDespesasLocais(barbeariaId);
    atuais.unshift(nova);
    salvarDespesasLocais(barbeariaId, atuais);
    return { ok: true, despesa: nova, origem: "local" };
  }

  async function adminExcluirDespesa(barbeariaId, despesaId, token) {
    if (!barbeariaId || !despesaId) return { ok: false, erro: "Despesa inválida." };
    if (window.db && !String(despesaId).startsWith("local-")) {
      try {
        const { data, error } = await db.rpc("admin_excluir_despesa", {
          p_barbearia_id: barbeariaId,
          p_despesa_id: despesaId,
          p_token: token || null
        });
        if (!error && data) return { ...data, origem: "supabase" };
        if (error && !erroFuncaoOuTabelaAusente(error)) {
          return { ok: false, erro: error.message };
        }
      } catch (err) {
        if (!erroFuncaoOuTabelaAusente(err)) {
          return { ok: false, erro: err?.message || "Erro ao excluir despesa." };
        }
      }
    }
    const atuais = lerDespesasLocais(barbeariaId).filter((d) => String(d.id) !== String(despesaId));
    salvarDespesasLocais(barbeariaId, atuais);
    return { ok: true, origem: "local" };
  }

  async function adminResgatarFidelidadeCliente(barbeariaId, telefone, token) {
    if (!barbeariaId) return { ok: false, erro: "Barbearia inválida." };
    const telLimpo = limparTelefone(telefone);
    if (telLimpo.length < 8) return { ok: false, erro: "Telefone inválido para resgate." };

    if (window.db) {
      try {
        const { data, error } = await db.rpc("admin_resgatar_fidelidade_cliente", {
          p_barbearia_id: barbeariaId,
          p_telefone: telLimpo,
          p_token: token || null
        });
        if (!error && data?.ok) {
          const mapa = lerResgatesFidelidadeLocais(barbeariaId);
          mapa[telLimpo] = Number(data.fidelidade_resgates || 0);
          try { localStorage.setItem(chaveLocalResgates(barbeariaId), JSON.stringify(mapa)); } catch (_) {}
          return data;
        }
        if (error && !erroFuncaoOuTabelaAusente(error)) {
          return { ok: false, erro: error.message };
        }
      } catch (err) {
        if (!erroFuncaoOuTabelaAusente(err)) {
          return { ok: false, erro: err?.message || "Erro ao registrar resgate." };
        }
      }
    }

    const mapa = lerResgatesFidelidadeLocais(barbeariaId);
    mapa[telLimpo] = Number(mapa[telLimpo] || 0) + 1;
    try {
      localStorage.setItem(chaveLocalResgates(barbeariaId), JSON.stringify(mapa));
    } catch (_) {}
    return { ok: true, fidelidade_resgates: mapa[telLimpo], origem: "local" };
  }

  Object.assign(window, {
    normalizarLoja,
    listarPlanosConfig,
    salvarPlanoConfigMaster,
    listarBarbeariasPublicas,
    buscarBarbeariaPropriaSupabase,
    buscarLojaPublica,
    listarBarbearias,
    atualizarBarbearia,
    atualizarBarbeariaPorIdentificador,
    registrarAuditoriaVisualizacaoMaster,
    listarAuditoriaVisualizacaoMaster,
    registrarHistoricoVisualizacaoMaster,
    registrarAcessoBarbearia,
    listarHistoricoAtividades,
    listarCentralNotificacoes,
    marcarNotificacaoLida,
    marcarTodasNotificacoesLidas,
    notificarRetornoBarbearia,
    inserirCentralNotificacao,
    usuarioEhSuperAdmin,
    listarBarbeirosPublico,
    listarBarbeiros,
    inserirBarbeiro,
    atualizarBarbeiro,
    excluirBarbeiro,
    listarPagamentosAssinaturas,
    registrarPagamentoAssinatura,
    slugJaExiste,
    gerarSlugUnico,
    verificarCadastroExistente,
    cadastrarBarbeariaPublica,
    consultarBarbeariaPorSlugDefinirSenha,
    garantirBarbeariaCadastroDefinirSenha,
    criarBarbearia,
    autenticarBarbeariaRpc,
    validarSessaoBarbeariaRpc,
    encerrarSessaoBarbeariaRpc,
    definirNovaSenhaBarbeariaRpc,
    adminCarregarDadosRpc,
    adminSalvarHorariosRpc,
    adminSalvarPerfilBarbeariaRpc,
    adminCriarAgendamentoRpc,
    adminSalvarBarbeiroRpc,
    adminExcluirBarbeiroRpc,
    adminSalvarServicoRpc,
    adminExcluirServicoRpc,
    adminAtualizarAgendamentoRpc,
    adminListarDespesas,
    adminSalvarDespesa,
    adminExcluirDespesa,
    adminResgatarFidelidadeCliente,
    lerResgatesFidelidadeLocais,
    resolverBarbeariaIdPorSlug,
    buscarServicosCadastrados,
    listarServicos,
    inserirServico,
    inserirServicos,
    atualizarServico,
    excluirServico,
    listarAgendamentos,
    buscarHorariosOcupados,
    buscarHistoricoClientePublico,
    criarAgendamentoPublico,
    cancelarAgendamentoPublico,
    remarcarAgendamentoPublico,
    solicitarRedefinicaoSenhaBarbeariaRpc,
    masterResetarSenhaBarbeariaRpc,
    masterExcluirBarbeariaRpc,
    masterSincronizarVencimentosRpc,
    gerarPixAutomaticoAssinatura,
    consultarStatusAprovacaoCadastro,
    inserirAgendamento,
    atualizarAgendamento,
    buscarClientePorTelefone,
    listarClientes,
    salvarCliente,
    garantirCadastroCliente
  });
})();
