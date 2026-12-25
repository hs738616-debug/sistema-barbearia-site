-- Validacao pos-migracao da protecao de assinatura.
-- Execute no SQL Editor do ambiente de staging.

do $$
begin
  if to_regprocedure('public.assinatura_barbearia_liberada(text)') is null then
    raise exception 'RPC assinatura_barbearia_liberada nao encontrada.';
  end if;
  if to_regprocedure('public.assinatura_bloquear_agendamento()') is null then
    raise exception 'Funcao assinatura_bloquear_agendamento nao encontrada.';
  end if;
  if to_regclass('public.agendamentos') is null then
    raise exception 'Tabela public.agendamentos nao encontrada.';
  end if;
  if to_regclass('public.assinatura_auditoria') is null then
    raise exception 'Tabela public.assinatura_auditoria nao encontrada.';
  end if;
end;
$$;

-- Colunas tenant reais encontradas em cada tabela operacional.
select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'agendamentos','barbearias','lojas','barbeiros','profissionais',
    'servicos','servicos_barbearia','horarios_funcionamento'
  )
  and column_name in (
    'id','slug','barbearia_id','loja_id','barbearia_slug','loja_slug','unidade_id',
    'status','status_assinatura','status_mensalidade','data_vencimento',
    'vencimento_mensalidade','assinatura_ate','trial_fim','agendamento_ativo'
  )
order by table_name,
  case column_name
    when 'barbearia_id' then 1
    when 'loja_id' then 2
    when 'barbearia_slug' then 3
    when 'loja_slug' then 4
    when 'unidade_id' then 5
    else 10
  end,
  column_name;

-- Resultado esperado: 1 para agendamentos e para cada tabela operacional com tenant.
select
  c.relname as tabela,
  t.tgname as trigger,
  t.tgenabled,
  pg_get_triggerdef(t.oid) as definicao
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and not t.tgisinternal
  and (
    t.tgname = 'assinatura_guard_agendamento'
    or t.tgname = 'assinatura_guard_escrita'
    or t.tgname = 'assinatura_audit'
  )
order by c.relname, t.tgname;

select
  'agendamentos' as tabela,
  count(*) filter (
    where tgname = 'assinatura_guard_agendamento' and not tgisinternal
  ) as trigger_assinatura
from pg_trigger
where tgrelid = 'public.agendamentos'::regclass

union all

select tabela, count(*)::bigint
from (
  select 'barbeiros' as tabela, tgname, tgisinternal
  from pg_trigger where tgrelid = to_regclass('public.barbeiros')
  union all
  select 'profissionais', tgname, tgisinternal
  from pg_trigger where tgrelid = to_regclass('public.profissionais')
  union all
  select 'servicos', tgname, tgisinternal
  from pg_trigger where tgrelid = to_regclass('public.servicos')
  union all
  select 'servicos_barbearia', tgname, tgisinternal
  from pg_trigger where tgrelid = to_regclass('public.servicos_barbearia')
  union all
  select 'horarios_funcionamento', tgname, tgisinternal
  from pg_trigger where tgrelid = to_regclass('public.horarios_funcionamento')
) x
where tgname = 'assinatura_guard_escrita' and not tgisinternal
group by tabela;

select
  to_regclass('public.assinatura_auditoria') as auditoria,
  to_regprocedure('public.assinatura_barbearia_liberada(text)') as rpc_assinatura,
  to_regprocedure('public.assinatura_bloquear_agendamento()') as trigger_function_agendamentos,
  (
    select count(*)
    from pg_trigger
    where tgrelid = 'public.agendamentos'::regclass
      and tgname = 'assinatura_guard_agendamento'
      and not tgisinternal
  ) as trigger_agendamentos;

select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename = 'assinatura_auditoria'
order by policyname;
