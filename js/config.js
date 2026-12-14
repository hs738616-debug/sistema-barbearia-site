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

  // Planos e cobrança (valores oficiais carregados de public.planos_config quando disponíveis)
  window.PLANOS_CONFIG_PADRAO = {
    basico: {
      codigo: "basico",
      nome: "Plano Básico",
      preco_mensal: 59.90,
      limite_barbeiros: 2,
      destaque: false,
      descricao: "Agenda online 24h com link exclusivo (?loja=slug), até 2 barbeiros cadastrados, controle de serviços e horários, histórico básico de clientes e confirmação via WhatsApp."
    },
    premium: {
      codigo: "premium",
      nome: "Plano Premium",
      preco_mensal: 89.90,
      limite_barbeiros: null,
      destaque: true,
      descricao: "Tudo do Plano Básico + Barbeiros ilimitados, Relatório financeiro avançado e comissões automáticas, Encaixe manual rápido, Escala e pausa individual por barbeiro, Destaque prioritário no Diretório, Perfil completo (Logo, Maps e Instagram), Exportação .ics e Alertas inteligentes."
    }
  };

  window.PLANO = {
    valor: 89.90,
    valorBasico: 59.90,
    valorPremium: 89.90,
    pixChave: "86981785901",
    pixRecebedor: "HENRIQUE THIAGO"
  };

  // Estado inicial de uma barbearia recém-cadastrada em cadastro.html (7 dias grátis).
  window.CADASTRO_ESTADO_INICIAL = {
    status: "trial",
    status_assinatura: "trial",
    status_mensalidade: "trial",
    agendamento_ativo: true
  };

  // Serviços criados automaticamente para toda barbearia nova
  window.SERVICOS_INICIAIS = [
    { nome: "Corte Masculino", valor: 35.00 },
    { nome: "Barba", valor: 25.00 },
    { nome: "Corte + Barba", valor: 55.00 }
  ];
})();
