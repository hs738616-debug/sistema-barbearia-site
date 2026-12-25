-- RPCs publicas de leitura para a pagina de agendamento.
-- SECURITY DEFINER permite consultas controladas sem expor linhas completas.

create or replace function public.horarios_ocupados(
  p_barbearia_slug text,
  p_data date
)
returns table (
  hora text,
  hora_inicio time,
  hora_fim time,
  duracao_minutos integer,
  barbeiro_id uuid,
  profissional_id uuid,
  status text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.hora,
    a.hora_inicio,
    a.hora_fim,
    a.duracao_minutos,
    a.barbeiro_id,
    a.profissional_id,
    a.status
  from public.agendamentos a
  where
    (
      a.barbearia_id = (select b.id from public.barbearias b where b.slug = p_barbearia_slug limit 1)
      or a.loja_id = (select b.id from public.barbearias b where b.slug = p_barbearia_slug limit 1)
    )
    and coalesce(a.data, a.data_agendamento) = p_data
    and lower(coalesce(a.status, '')) not in (
      'cancelado', 'cancelada', 'recusado', 'faltou'
    );
$$;

revoke all on function public.horarios_ocupados(text, date) from public;
grant execute on function public.horarios_ocupados(text, date) to anon, authenticated;

create or replace function public.historico_cliente(
  p_barbearia_slug text,
  p_telefone text
)
returns table (
  id uuid,
  data date,
  data_agendamento date,
  hora text,
  hora_inicio time,
  servico text,
  barbeiro_nome text,
  status text,
  valor_final numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.data,
    a.data_agendamento,
    a.hora,
    a.hora_inicio,
    a.servico,
    a.barbeiro_nome,
    a.status,
    a.valor_final
  from public.agendamentos a
  where
    (
      a.barbearia_id = (select b.id from public.barbearias b where b.slug = p_barbearia_slug limit 1)
      or a.loja_id = (select b.id from public.barbearias b where b.slug = p_barbearia_slug limit 1)
    )
    and (
      regexp_replace(coalesce(a.cliente_whatsapp, ''), '[^0-9]', '', 'g')
        = regexp_replace(coalesce(p_telefone, ''), '[^0-9]', '', 'g')
      or regexp_replace(coalesce(a.cliente_telefone, ''), '[^0-9]', '', 'g')
        = regexp_replace(coalesce(p_telefone, ''), '[^0-9]', '', 'g')
    )
$$;

revoke all on function public.historico_cliente(text, text) from public;
grant execute on function public.historico_cliente(text, text) to anon, authenticated;
