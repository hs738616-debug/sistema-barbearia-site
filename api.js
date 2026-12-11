/* ==========================================================================
   api.js — TODAS as chamadas ao Supabase ficam aqui.
   As páginas não chamam `db.from(...)` diretamente; usam estas funções.
   (Quando migrar para RPC / Supabase Auth, só este arquivo precisa mudar.)
   ========================================================================== */

/* ---------- Barbearias ---------- */
function normalizarLoja(row) {
  if (!row) return null;
  // Só fica ativa se o flag não estiver desligado E a assinatura/mensalidade estiverem em dia.
  const ativo = row.agendamento_ativo !== false && assinaturaLiberada(row);
  return {
    id: row.id,
    nome: row.nome || row.name || row.slug || "Barbearia",
    slug: row.slug || row.id,
    status: row.status || null,
    servicos: row.servicos || null,
    agendamento_ativo: ativo
  };
}

const COLUNAS_LOJA = "id, nome, slug, status, status_mensalidade, status_assinatura";

/** Busca a barbearia exibida na página pública (por slug, id ou a primeira, se não houver slug). */
async function buscarLojaPublica(slug) {
  if (slug) {
    const { data: rpcData, error: rpcErr } = await db.rpc("info_publica_barbearia", { p_slug: slug });
    if (!rpcErr && Array.isArray(rpcData) && rpcData.length > 0) return normalizarLoja(rpcData[0]);

    const porSlug = await db.from("barbearias").select(COLUNAS_LOJA).eq("slug", slug).maybeSingle();
    if (porSlug.data) return normalizarLoja(porSlug.data);

    const lojasSlug = await db.from("lojas").select(`${COLUNAS_LOJA}, name`).eq("slug", slug).maybeSingle();
    if (lojasSlug.data) return normalizarLoja(lojasSlug.data);

    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
      const porId = await db.from("barbearias").select(COLUNAS_LOJA).eq("id", slug).maybeSingle();
      if (porId.data) return normalizarLoja(porId.data);
    }
    return null;
  }

  const { data: rpcPadrao, error: rpcPadraoErr } = await db.rpc("info_publica_barbearia", { p_slug: null });
  if (!rpcPadraoErr && Array.isArray(rpcPadrao) && rpcPadrao.length > 0) return normalizarLoja(rpcPadrao[0]);

  const resBarb = await db.from("barbearias").select(COLUNAS_LOJA).order("nome", { ascending: true }).limit(1);
  if (!resBarb.error && resBarb.data?.length) return normalizarLoja(resBarb.data[0]);

  const resLojas = await db.from("lojas").select(`${COLUNAS_LOJA}, name`).limit(1);
  return (!resLojas.error && resLojas.data?.length) ? normalizarLoja(resLojas.data[0]) : null;
}

const listarBarbearias = (colunaOrdem, crescente) =>
  db.from("barbearias").select("*").order(colunaOrdem, { ascending: crescente });

const atualizarBarbearia = (id, patch) => db.from("barbearias").update(patch).eq("id", id);

async function slugJaExiste(slug) {
  const { data } = await db.from("barbearias").select("id").eq("slug", slug).maybeSingle();
  return Boolean(data);
}

/** Gera um slug que ainda não existe (acrescenta sufixo numérico se necessário). */
async function gerarSlugUnico(baseSlug) {
  let candidato = baseSlug;
  for (let i = 0; i < 20; i++) {
    if (!(await slugJaExiste(candidato))) return candidato;
    candidato = `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`;
  }
  return `${baseSlug}-${Date.now().toString().slice(-4)}`;
}

const criarBarbearia = (dados) => db.from("barbearias").insert([dados]).select().single();

/* ---------- Serviços ---------- */
/** Serviços ativos (usado na página pública). */
async function buscarServicosCadastrados(slug) {
  if (!slug) return [];
  try {
    const { data, error } = await db
      .from("servicos_barbearia")
      .select("nome, valor, ativo")
      .eq("barbearia_slug", slug)
      .order("criado_em", { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.filter((i) => i.ativo !== false).map((i) => ({ nome: i.nome, preco: Number(i.valor ?? 0) }));
    }
  } catch (e) {
    console.warn("Falha ao consultar servicos_barbearia:", e);
  }
  return [];
}

const listarServicos = (slug) =>
  db.from("servicos_barbearia").select("*").eq("barbearia_slug", slug).order("criado_em", { ascending: true });

const inserirServico = (slug, nome, valor) =>
  db.from("servicos_barbearia").insert([{ barbearia_slug: slug, nome, valor, ativo: true }]);

const inserirServicos = (slug, lista) =>
  db.from("servicos_barbearia").insert(lista.map((s) => ({ barbearia_slug: slug, nome: s.nome, valor: s.valor, ativo: true })));

const atualizarServico = (id, patch) => db.from("servicos_barbearia").update(patch).eq("id", id);
const excluirServico = (id) => db.from("servicos_barbearia").delete().eq("id", id);

/* ---------- Agendamentos ---------- */
/** Agendamentos da loja. Com `dataIso`, o banco já devolve só aquele dia. */
function listarAgendamentos(lojaId, dataIso = null) {
  let q = db.from("agendamentos").select("*").or(`loja_id.eq.${lojaId},barbearia_id.eq.${lojaId}`);
  if (dataIso) q = q.gte("data", dataIso).lt("data", diaSeguinte(dataIso));
  return q.order("criado_em", { ascending: false });
}

/** Horários (HH:MM) já ocupados na data (agendamentos não cancelados). */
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

/* ---------- Clientes ---------- */
const buscarClientePorTelefone = (lojaId, telLimpo) =>
  db.from("clientes_barbearia").select("*").eq("loja_id", lojaId).eq("telefone_limpo", telLimpo).maybeSingle();

const listarClientes = (lojaId) =>
  db.from("clientes_barbearia").select("*").eq("loja_id", lojaId).order("nome", { ascending: true });

const salvarCliente = (lojaId, nome, telefone, telLimpo) =>
  db.from("clientes_barbearia").upsert([{
    loja_id: lojaId, nome, telefone, telefone_limpo: telLimpo, atualizado_em: new Date().toISOString()
  }], { onConflict: "loja_id,telefone_limpo" });

/** Cria (ou atualiza o nome de) o cliente quando ele agenda. Nunca interrompe o agendamento. */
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
