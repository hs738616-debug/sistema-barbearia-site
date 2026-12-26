// Supabase Edge Function: pix-webhook
// Recebe webhook do Mercado Pago e ativa a barbearia automaticamente após pagamento aprovado.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS"
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function gerarSenhaProvisoria(tamanho = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#";
  const bytes = new Uint32Array(tamanho);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < tamanho; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function validarAssinaturaMercadoPago(
  req: Request,
  dataIdUrl: string,
  secret: string
): Promise<boolean> {
  if (!secret) return true;
  const sigHeader = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  if (!sigHeader) return false;

  const partes: Record<string, string> = {};
  for (const item of sigHeader.split(",")) {
    const [k, ...rest] = item.split("=");
    if (k && rest.length) {
      partes[k.trim().toLowerCase()] = rest.join("=").trim();
    }
  }

  const ts = partes.ts ?? "";
  const v1 = (partes.v1 ?? "").toLowerCase();
  if (!ts || !v1) return false;

  const segmentos: string[] = [];
  if (dataIdUrl) segmentos.push(`id:${dataIdUrl.toLowerCase()}`);
  if (requestId) segmentos.push(`request-id:${requestId}`);
  segmentos.push(`ts:${ts}`);
  const manifest = `${segmentos.join(";")};`;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const hex = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return constantTimeEqual(hex, v1);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const mpToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN") ?? "";
    const mpWebhookSecret = Deno.env.get("MERCADOPAGO_WEBHOOK_SECRET") ?? "";

    if (!supabaseUrl || !serviceRoleKey || !mpToken) {
      return jsonResponse({ ok: false, erro: "Variáveis de ambiente ausentes." }, 500);
    }

    const url = new URL(req.url);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const dataIdUrl = String(url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "").trim();
    const paymentId = String(body?.data?.id ?? dataIdUrl ?? "").trim();

    if (!paymentId) {
      return jsonResponse({ ok: true, ignored: true });
    }

    const assinaturaValida = await validarAssinaturaMercadoPago(req, dataIdUrl || paymentId, mpWebhookSecret);
    if (!assinaturaValida) {
      return jsonResponse({ ok: false, erro: "Assinatura do webhook inválida." }, 401);
    }

    const mpResp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${mpToken}` }
    });
    const mpData = await mpResp.json().catch(() => null);

    if (!mpResp.ok || !mpData) {
      return jsonResponse({ ok: false, erro: "Não foi possível consultar pagamento no Mercado Pago." }, 400);
    }

    if (String(mpData.status || "").toLowerCase() !== "approved") {
      return jsonResponse({ ok: true, status: mpData.status || "pending" });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const txid = String(mpData.id);

    const { data: pgExistente } = await admin
      .from("pagamentos_assinaturas")
      .select("id, barbearia_id, status_pagamento, valor_pago, plano_escolhido, plano_nome")
      .eq("pix_txid", txid)
      .maybeSingle();

    const barbeariaId = String(pgExistente?.barbearia_id || mpData.external_reference || "").trim();
    if (!barbeariaId) {
      return jsonResponse({ ok: false, erro: "Barbearia de referência não localizada." }, 404);
    }

    if (mpData.external_reference && String(mpData.external_reference).trim() !== barbeariaId) {
      return jsonResponse({ ok: false, erro: "Referência externa diverge da cobrança." }, 400);
    }

    if (pgExistente?.status_pagamento === "pago") {
      return jsonResponse({ ok: true, alreadyProcessed: true });
    }

    const { data: loja } = await admin
      .from("barbearias")
      .select("id, nome, slug, plano, plano_nome, ciclo_cobranca, valor_mensalidade, senha_hash, senha_provisoria, data_vencimento, vencimento_mensalidade, assinatura_ate, ativado_em")
      .eq("id", barbeariaId)
      .maybeSingle();

    if (!loja) {
      return jsonResponse({ ok: false, erro: "Barbearia não encontrada." }, 404);
    }

    const metaPlano = String(pgExistente?.plano_escolhido ?? mpData?.metadata?.plano_escolhido ?? loja.plano ?? "basico").trim().toLowerCase();
    const planoAtivado = metaPlano === "premium" ? "premium" : "basico";

    const { data: planoCfg } = await admin
      .from("planos_config")
      .select("codigo, nome, preco_mensal")
      .eq("codigo", planoAtivado)
      .maybeSingle();

    const planoNomeFinal = String(
      pgExistente?.plano_nome || planoCfg?.nome || (planoAtivado === "premium" ? "Plano Premium" : "Plano Básico")
    );
    const valorPlanoCfg = Number(planoCfg?.preco_mensal ?? (planoAtivado === "premium" ? 89.9 : 59.9));
    const valorPago = Number(mpData.transaction_amount ?? 0);
    const valorEsperado = Number(pgExistente?.valor_pago ?? valorPlanoCfg ?? loja.valor_mensalidade ?? 59.9);
    if (!Number.isFinite(valorPago) || valorPago <= 0 || valorPago + 0.01 < valorEsperado) {
      return jsonResponse({
        ok: false,
        erro: `Valor pago (R$ ${valorPago.toFixed(2)}) menor que o valor da assinatura (R$ ${valorEsperado.toFixed(2)}).`
      }, 400);
    }

    const agora = new Date();
    const hojeIso = agora.toISOString().slice(0, 10);
    const ateAtualMs = loja.assinatura_ate ? new Date(loja.assinatura_ate).getTime() : 0;
    const vencAtual = String(loja.data_vencimento || loja.vencimento_mensalidade || "");
    const vencMs = vencAtual >= hojeIso ? new Date(`${vencAtual.slice(0, 10)}T23:59:59Z`).getTime() : 0;
    const baseMs = Math.max(agora.getTime(), Number.isFinite(ateAtualMs) ? ateAtualMs : 0, Number.isFinite(vencMs) ? vencMs : 0);
    const assinaturaAteDate = new Date(baseMs + 30 * 24 * 60 * 60 * 1000);
    const assinaturaAteIso = assinaturaAteDate.toISOString();
    const novoVenc = assinaturaAteIso.slice(0, 10);

    if (pgExistente?.id) {
      await admin
        .from("pagamentos_assinaturas")
        .update({
          status_pagamento: "pago",
          plano_escolhido: planoAtivado,
          plano_nome: planoNomeFinal,
          data_pagamento: hojeIso,
          referencia_vencimento: novoVenc,
          valor_pago: valorPago,
          observacao: `PIX #${txid} confirmado automaticamente (${planoNomeFinal})`
        })
        .eq("id", pgExistente.id);
    } else {
      await admin.from("pagamentos_assinaturas").insert({
        barbearia_id: loja.id,
        plano_escolhido: planoAtivado,
        plano_nome: planoNomeFinal,
        ciclo_cobranca: loja.ciclo_cobranca || "mensal",
        valor_pago: valorPago,
        metodo_pagamento: "PIX Automático",
        status_pagamento: "pago",
        data_pagamento: hojeIso,
        referencia_vencimento: novoVenc,
        pix_txid: txid,
        observacao: `PIX #${txid} confirmado automaticamente (${planoNomeFinal})`
      });
    }

    const patchLoja: Record<string, unknown> = {
      status_assinatura: "ativo",
      status: "ativo",
      status_mensalidade: "em_dia",
      agendamento_ativo: true,
      aprovado_master: true,
      plano: planoAtivado,
      plano_nome: planoNomeFinal,
      valor_mensalidade: Number.isFinite(valorPlanoCfg) && valorPlanoCfg > 0 ? valorPlanoCfg : valorPago,
      cancelado_em: null,
      assinatura_ate: assinaturaAteIso,
      data_vencimento: novoVenc,
      vencimento_mensalidade: novoVenc,
      ativado_em: loja.ativado_em || agora.toISOString(),
      ultimo_pagamento_em: agora.toISOString(),
      ultimo_valor_pago: valorPago
    };

    if (!loja.senha_hash && !loja.senha_provisoria) {
      patchLoja.senha_provisoria = gerarSenhaProvisoria(10);
      patchLoja.precisa_trocar_senha = true;
    }

    await admin.from("barbearias").update(patchLoja).eq("id", loja.id);

    await admin.from("central_notificacoes").insert({
      chave_evento: `pix_confirmado_${loja.id}_${txid}`,
      categoria: "pagamentos",
      barbearia_nome: loja.nome,
      titulo: "PIX automático confirmado",
      descricao: `Pagamento PIX #${txid} (${planoNomeFinal} — R$ ${valorPago.toFixed(2)}) aprovado para "${loja.nome}". Assinatura ativa até ${novoVenc}.`,
      lida: false
    });

    return jsonResponse({
      ok: true,
      barbearia_id: loja.id,
      plano: planoAtivado,
      assinatura_ate: assinaturaAteIso,
      novo_vencimento: novoVenc
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      erro: err instanceof Error ? err.message : "Erro ao processar webhook PIX."
    }, 500);
  }
});
