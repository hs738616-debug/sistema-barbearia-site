/* ==========================================================================
   config.js — configuração central do sistema
   Carregue DEPOIS do script do Supabase (CDN) e ANTES dos demais arquivos js/.
   ========================================================================== */
(function () {
  "use strict";

  const SUPABASE_URL = "https://xyvjwgkkjotrireffkel.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_sOpeZBCoMgH4yP2MzHrHog_A59nG6RX";

  const clienteExistente = window.db || window.sb || null;
  const clienteCriado =
    clienteExistente ||
    (window.supabase && typeof window.supabase.createClient === "function"
      ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
      : null);

  window.SUPABASE_URL = SUPABASE_URL;
  window.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
  window.db = clienteCriado;
  window.sb = clienteCriado;

  window.TIME_ZONE_BRASILIA = "America/Sao_Paulo";

  window.GRADE_HORARIOS = [
    "08:00", "08:30", "09:00", "09:30", "10:00", "10:30",
    "11:00", "11:30", "13:00", "13:30", "14:00", "14:30",
    "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
    "18:00", "18:30", "19:00"
  ];

  window.SERVICOS_PADRAO = ["Corte Masculino", "Barba", "Corte + Barba"];

  // Plano e cobrança (usados no Painel Master e no aviso do Painel do Barbeiro)
  window.PLANO = {
    valor: 99.90,
    pixChave: "86981785901",
    pixRecebedor: "HENRIQUE THIAGO"
  };

  // Estado inicial de uma barbearia recém-cadastrada em cadastro.html.
  // Mantém pendente até autorização do Master / confirmação de pagamento.
  window.CADASTRO_ESTADO_INICIAL = {
    status: "pendente",
    status_assinatura: "pendente",
    status_mensalidade: "pendente",
    agendamento_ativo: false
  };

  // Serviços criados automaticamente para toda barbearia nova
  window.SERVICOS_INICIAIS = [
    { nome: "Corte Masculino", valor: 35.00 },
    { nome: "Barba", valor: 25.00 },
    { nome: "Corte + Barba", valor: 55.00 }
  ];
})();
