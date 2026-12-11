/* ==========================================================================
   config.js — configuração central do sistema
   Carregue DEPOIS do script do Supabase (CDN) e ANTES dos demais arquivos js/.
   ========================================================================== */

// A chave "publishable" pode ficar no front-end, MAS só é segura com RLS
// (Row Level Security) bem configurado no Supabase.
const SUPABASE_URL = "https://xyvjwgkkjotrireffkel.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_sOpeZBCoMgH4yP2MzHrHog_A59nG6RX";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TIME_ZONE_BRASILIA = "America/Sao_Paulo";

const GRADE_HORARIOS = [
  "08:00", "08:30", "09:00", "09:30", "10:00", "10:30",
  "11:00", "11:30", "13:00", "13:30", "14:00", "14:30",
  "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00"
];

const SERVICOS_PADRAO = ["Corte Masculino", "Barba", "Corte + Barba"];

// Plano e cobrança (usados no Painel Master e no aviso do Painel do Barbeiro)
const PLANO = {
  valor: 99.90,
  pixChave: "86981785901",
  pixRecebedor: "HENRIQUE THIAGO"
};

// Estado inicial de uma barbearia recém-cadastrada em cadastro.html.
// Hoje ela já nasce ATIVA. Quando quiser exigir o pagamento antes de liberar, troque por:
//   { status: "pendente", status_assinatura: "pendente", status_mensalidade: "pendente", agendamento_ativo: false }
// (o botão "Ativar / Renovar" do Painel Master libera a barbearia).
const CADASTRO_ESTADO_INICIAL = {
  status: "ativa",
  status_assinatura: "ativo",
  status_mensalidade: "em_dia",
  agendamento_ativo: true
};

// Serviços criados automaticamente para toda barbearia nova
const SERVICOS_INICIAIS = [
  { nome: "Corte Masculino", valor: 35.00 },
  { nome: "Barba", valor: 25.00 },
  { nome: "Corte + Barba", valor: 55.00 }
];
