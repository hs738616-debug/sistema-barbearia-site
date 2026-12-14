// Supabase Edge Function: criar-pix-assinatura
// Gera PIX dinâmico (QR Code + Copia e Cola) via Mercado Pago com fallback manual transparente.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, erro: "Método não permitido." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const mpToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN") ?? "";

    if (!mpToken || !supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ ok: false, fallbackManual: true });
    }

    const body = await req.json().catch(() => ({}));
    const barbeariaId = String(body?.barbearia_id ?? "").trim();
    const emailEntrada = String(body?.email ?? "").trim().toLowerCase();

    if (!barbeariaId) {
      return jsonResponse({ ok: false, erro: "barbearia_id obrigatório." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: loja, error: errLoja } = await admin
      .from("barbearias")
      .select("id, nome, slug, dono_email, email_responsavel, email, plano, plano_nome, ciclo_cobranca, valor_mensalidade")
      .eq("id", barbeariaId)
      .maybeSingle();

    if (errLoja || !loja) {
      return jsonResponse({ ok: false, erro: "Barbearia não encontrada." }, 404);
    }

    const planoBruto = String(body?.plano_escolhido ?? loja.plano ?? "basico").trim().toLowerCase();
    const planoEscolhido = planoBruto === "premium" ? "premium" : "basico";

    const { data: planoCfg } = await admin
      .from("planos_config")
      .select("codigo, nome, preco_mensal")
      .eq("codigo", planoEscolhido)
      .maybeSingle();

    const valorPadrao = planoEscolhido === "premium" ? 89.9 : 59.9;
    const planoNomeFinal = String(planoCfg?.nome || (planoEscolhido === "premium" ? "Plano Premium" : "Plano Básico"));
    const valorConfig = Number(planoCfg?.preco_mensal ?? valorPadrao);
    const valorFinal = Number.isFinite(valorConfig) && valorConfig > 0 ? Number(valorConfig.toFixed(2)) : valorPadrao;

    const payerEmail = emailEntrada || loja.dono_email || loja.email_responsavel || loja.email || "pagamento@agendabarbearia.app";
    const limiteReusoIso = new Date(Date.now() - 25 * 60 * 1000).toISOString();

    const { data: pixPendente } = await admin
      .from("pagamentos_assinaturas")
      .select("pix_txid, valor_pago, plano_escolhido, plano_nome, pix_copia_cola, pix_qr_base64, criado_em")
      .eq("barbearia_id", loja.id)
      .eq("status_pagamento", "pendente")
      .not("pix_copia_cola", "is", null)
      .gte("criado_em", limiteReusoIso)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    const planoPendente = String(pixPendente?.plano_escolhido || "").toLowerCase().trim();
    if (
      pixPendente?.pix_txid &&
      pixPendente?.pix_copia_cola &&
      planoPendente === planoEscolhido &&
      Math.abs(Number(pixPendente.valor_pago ?? 0) - valorFinal) <= 0.01
    ) {
      return jsonResponse({
        ok: true,
        reused: true,
        txid: String(pixPendente.pix_txid),
        plano_escolhido: planoEscolhido,
        plano_nome: String(pixPendente.plano_nome || planoNomeFinal),
        valor: valorFinal,
        copia_e_cola: String(pixPendente.pix_copia_cola),
        qr_code_base64: String(pixPendente.pix_qr_base64 ?? "")
      });
    }

    const webhookUrl = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/pix-webhook`;
    const idempotencyKey = `pix-${loja.id}-${planoEscolhido}-${Math.floor(Date.now() / 60000)}`;

    const mpResp = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mpToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({
        transaction_amount: valorFinal,
        description: `Assinatura ${loja.nome} (${planoNomeFinal})`,
        payment_method_id: "pix",
        external_reference: String(loja.id),
        notification_url: webhookUrl,
        metadata: {
          barbearia_id: String(loja.id),
          plano_escolhido: planoEscolhido,
          plano_nome: planoNomeFinal
        },
        payer: {
          email: payerEmail
        }
      })
    });

    const mpData = await mpResp.json().catch(() => null);
    if (!mpResp.ok || !mpData?.id) {
      return jsonResponse({
        ok: false,
        fallbackManual: true,
        erro: mpData?.message || "Falha ao gerar cobrança PIX no provedor."
      });
    }

    const txid = String(mpData.id);
    const txData = mpData?.point_of_interaction?.transaction_data ?? {};
    const copiaECola = String(txData?.qr_code ?? "");
    const qrBase64 = String(txData?.qr_code_base64 ?? "");
    const hojeIso = new Date().toISOString().slice(0, 10);

    await admin.from("pagamentos_assinaturas").insert({
      barbearia_id: loja.id,
      plano_escolhido: planoEscolhido,
      plano_nome: planoNomeFinal,
      ciclo_cobranca: loja.ciclo_cobranca || "mensal",
      valor_pago: valorFinal,
      metodo_pagamento: "PIX Automático",
      status_pagamento: "pendente",
      data_pagamento: hojeIso,
      pix_txid: txid,
      pix_copia_cola: copiaECola || null,
      pix_qr_base64: qrBase64 || null,
      observacao: `Cobrança PIX automática #${txid} (${planoNomeFinal})`
    });

    return jsonResponse({
      ok: true,
      txid,
      plano_escolhido: planoEscolhido,
      plano_nome: planoNomeFinal,
      valor: valorFinal,
      copia_e_cola: copiaECola,
      qr_code_base64: qrBase64
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      fallbackManual: true,
      erro: err instanceof Error ? err.message : "Erro interno ao gerar PIX."
    });
  }
});
