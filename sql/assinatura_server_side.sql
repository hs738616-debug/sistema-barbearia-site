-- Protecao server-side de assinatura para barbearias e lojas.
-- Execute no SQL Editor do Supabase.
-- Esta versao descobre as colunas tenant existentes e cobre barbearias/lojas.

do $$
begin
  if to_regclass('public.barbearias') is null and to_regclass('public.lojas') is null then
    raise exception 'Nenhuma tabela public.barbearias ou public.lojas existe.';
  end if;
  if to_regclass('public.agendamentos') is null then
    raise exception 'Tabela public.agendamentos nao existe.';
  end if;
end;
$$;

create or replace function public.assinatura_interna_autorizada()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  guc text;
  eh_admin boolean := false;
begin
  guc := coalesce(nullif(current_setting('app.assinatura_internal_authorized', true), ''), 'false');
  if lower(guc) in ('true', 'on', '1', 'yes') then
    return true;
  end if;

  if to_regprocedure('public.eh_super_admin()') is not null then
    begin
      execute 'select public.eh_super_admin()' into eh_admin;
    exception when others then
      eh_admin := false;
    end;
  end if;
  return coalesce(eh_admin, false);
end;
$$;

revoke all on function public.assinatura_interna_autorizada() from public;
grant execute on function public.assinatura_interna_autorizada() to anon, authenticated;

create or replace function public.assinatura_resolver_loja(p_tenant text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tabela text;
  loja jsonb;
  clausulas text[];
  where_sql text;
begin
  if p_tenant is null or btrim(p_tenant) = '' then
    return null;
  end if;

  foreach tabela in array array['barbearias', 'lojas']
  loop
    if to_regclass('public.' || tabela) is not null then
      clausulas := array[]::text[];
      if exists (
        select 1 from information_schema.columns
        where table_schema='public' and table_name=tabela and column_name='id'
      ) then
        clausulas := array_append(clausulas, 'b.id::text = $1');
      end if;
      if exists (
        select 1 from information_schema.columns
        where table_schema='public' and table_name=tabela and column_name='slug'
      ) then
        clausulas := array_append(clausulas, 'b.slug::text = $1');
      end if;
      if cardinality(clausulas) > 0 then
        where_sql := array_to_string(clausulas, ' or ');
        execute format('select to_jsonb(b) from public.%I b where %s limit 1', tabela, where_sql)
        into loja using p_tenant;
        if loja is not null then
          return loja;
        end if;
      end if;
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.assinatura_resolver_loja(text) from public;
grant execute on function public.assinatura_resolver_loja(text) to anon, authenticated;

create or replace function public.assinatura_barbearia_liberada(p_tenant text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  loja jsonb;
  status_loja text;
  status_assinatura text;
  status_mensalidade text;
  vencimento text;
  vencimento_data date;
  trial_fim timestamptz;
begin
  loja := public.assinatura_resolver_loja(p_tenant);
  if loja is null then
    return false;
  end if;

  if loja ? 'agendamento_ativo'
     and coalesce((loja ->> 'agendamento_ativo')::boolean, false) = false then
    return false;
  end if;

  status_loja := lower(coalesce(loja ->> 'status', ''));
  status_assinatura := lower(coalesce(loja ->> 'status_assinatura', ''));
  status_mensalidade := lower(coalesce(loja ->> 'status_mensalidade', ''));

  if status_loja in (
    'cancelado','cancelada','bloqueado','bloqueada','suspenso','suspensa',
    'inativo','inativa','expirado','expirada','expired'
  ) or status_assinatura in (
    'cancelado','cancelada','bloqueado','bloqueada','suspenso','suspensa',
    'inativo','inativa','expirado','expirada','expired'
  ) or status_mensalidade in (
    'atrasado','atrasada','bloqueado','bloqueada','pendente','pending'
  ) then
    return false;
  end if;

  if (loja ? 'cancelado_em' and nullif(loja ->> 'cancelado_em', '') is not null)
     or (loja ? 'cancelada_em' and nullif(loja ->> 'cancelada_em', '') is not null) then
    return false;
  end if;

  vencimento := null;
  if loja ? 'assinatura_ate' and nullif(loja ->> 'assinatura_ate', '') is not null then
    vencimento := left(loja ->> 'assinatura_ate', 10);
  elsif loja ? 'data_vencimento' and nullif(loja ->> 'data_vencimento', '') is not null then
    vencimento := left(loja ->> 'data_vencimento', 10);
  elsif loja ? 'vencimento_mensalidade' and nullif(loja ->> 'vencimento_mensalidade', '') is not null then
    vencimento := left(loja ->> 'vencimento_mensalidade', 10);
  end if;

  if status_loja = 'trial' or status_assinatura = 'trial' then
    if not (loja ? 'trial_fim') or nullif(loja ->> 'trial_fim', '') is null then
      return false;
    end if;
    begin
      trial_fim := (loja ->> 'trial_fim')::timestamptz;
    exception when others then
      return false;
    end;
    return trial_fim > now();
  end if;

  if status_loja in ('ativo','ativa') or status_assinatura in ('ativo','ativa','active') then
    if vencimento is not null then
      begin
        vencimento_data := vencimento::date;
      exception when others then
        return false;
      end;
      return vencimento_data >= current_date;
    end if;
    return coalesce((loja ->> 'aprovado_master')::boolean, false);
  end if;

  return false;
end;
$$;

revoke all on function public.assinatura_barbearia_liberada(text) from public;
grant execute on function public.assinatura_barbearia_liberada(text) to anon, authenticated;

create or replace function public.assinatura_tenant_do_registro(p_row jsonb)
returns text
language sql
stable
set search_path = public
as $$
  select coalesce(
    nullif(p_row ->> 'barbearia_id', ''),
    nullif(p_row ->> 'loja_id', ''),
    nullif(p_row ->> 'barbearia_slug', ''),
    nullif(p_row ->> 'loja_slug', ''),
    nullif(p_row ->> 'unidade_id', '')
  );
$$;

revoke all on function public.assinatura_tenant_do_registro(jsonb) from public;

create or replace function public.assinatura_bloquear_escrita()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tenant text;
begin
  if public.assinatura_interna_autorizada() then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    tenant := public.assinatura_tenant_do_registro(to_jsonb(old));
  else
    tenant := public.assinatura_tenant_do_registro(to_jsonb(new));
  end if;
  if tenant is null then
    raise exception 'Tenant da barbearia/loja nao informado';
  end if;
  if not public.assinatura_barbearia_liberada(tenant) then
    raise exception 'Assinatura vencida, bloqueada ou inativa';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Bloqueia escrita em servicos, profissionais/barbeiros e horarios.
do $$
declare
  tabela text;
  possui_tenant boolean;
begin
  foreach tabela in array array[
    'barbeiros','profissionais','servicos','servicos_barbearia','horarios_funcionamento'
  ]
  loop
    if to_regclass('public.' || tabela) is not null then
      select exists (
        select 1 from information_schema.columns
        where table_schema='public' and table_name=tabela
          and column_name in (
            'barbearia_id','loja_id','barbearia_slug','loja_slug','unidade_id'
          )
      ) into possui_tenant;

      if possui_tenant then
        execute format('drop trigger if exists assinatura_guard_escrita on public.%I', tabela);
        execute format(
          'create trigger assinatura_guard_escrita before insert or update or delete '
          || 'on public.%I for each row execute function public.assinatura_bloquear_escrita()',
          tabela
        );
      else
        raise warning 'Tabela public.% nao possui coluna tenant conhecida.', tabela;
      end if;
    end if;
  end loop;
end;
$$;

create or replace function public.assinatura_bloquear_agendamento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tenant text;
  status_novo text;
begin
  if public.assinatura_interna_autorizada() then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    tenant := public.assinatura_tenant_do_registro(to_jsonb(old));
  else
    tenant := public.assinatura_tenant_do_registro(to_jsonb(new));
  end if;
  if tenant is null then
    raise exception 'Tenant da barbearia/loja nao informado';
  end if;

  if tg_op = 'UPDATE' then
    status_novo := lower(coalesce(
      nullif(to_jsonb(new) ->> 'status', ''),
      nullif(to_jsonb(new) ->> 'situacao', ''),
      nullif(to_jsonb(new) ->> 'status_agendamento', ''),
      ''
    ));
    if status_novo in ('cancelado','cancelada','canceled','cancelled') then
      return new;
    end if;
  end if;

  if not public.assinatura_barbearia_liberada(tenant) then
    raise exception 'Assinatura vencida, bloqueada ou inativa';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

do $$
declare
  possui_tenant boolean;
begin
  if to_regclass('public.agendamentos') is not null then
    select exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='agendamentos'
        and column_name in (
          'barbearia_id','loja_id','barbearia_slug','loja_slug','unidade_id'
        )
    ) into possui_tenant;

    if possui_tenant then
      execute 'drop trigger if exists assinatura_guard_agendamento on public.agendamentos';
      execute 'create trigger assinatura_guard_agendamento before insert or update '
        || 'on public.agendamentos for each row '
        || 'execute function public.assinatura_bloquear_agendamento()';
    else
      raise warning 'public.agendamentos nao possui coluna tenant conhecida.';
    end if;
  end if;
end;
$$;

create table if not exists public.assinatura_auditoria (
  id bigint generated always as identity primary key,
  barbearia_id text,
  barbearia_slug text,
  evento text not null,
  status_assinatura text,
  data_vencimento text,
  created_at timestamptz not null default now()
);

alter table public.assinatura_auditoria enable row level security;

create or replace function public.assinatura_auditar_alteracao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  novo_status text := coalesce(to_jsonb(new) ->> 'status_assinatura', '');
  antigo_status text := coalesce(to_jsonb(old) ->> 'status_assinatura', '');
  novo_vencimento text := coalesce(
    to_jsonb(new) ->> 'data_vencimento',
    to_jsonb(new) ->> 'assinatura_ate',
    to_jsonb(new) ->> 'vencimento_mensalidade',
    ''
  );
  antigo_vencimento text := coalesce(
    to_jsonb(old) ->> 'data_vencimento',
    to_jsonb(old) ->> 'assinatura_ate',
    to_jsonb(old) ->> 'vencimento_mensalidade',
    ''
  );
begin
  if novo_status is distinct from antigo_status or novo_vencimento is distinct from antigo_vencimento then
    insert into public.assinatura_auditoria (
      barbearia_id, barbearia_slug, evento, status_assinatura, data_vencimento
    ) values (
      to_jsonb(new) ->> 'id',
      to_jsonb(new) ->> 'slug',
      'assinatura_atualizada',
      novo_status,
      novo_vencimento
    );
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.barbearias') is not null then
    drop trigger if exists assinatura_audit on public.barbearias;
    create trigger assinatura_audit after update on public.barbearias
      for each row execute function public.assinatura_auditar_alteracao();
  end if;
  if to_regclass('public.lojas') is not null then
    drop trigger if exists assinatura_audit on public.lojas;
    create trigger assinatura_audit after update on public.lojas
      for each row execute function public.assinatura_auditar_alteracao();
  end if;
end;
$$;

do $$
begin
  if to_regclass('public.assinatura_auditoria') is not null then
    execute 'drop policy if exists assinatura_auditoria_super_admin_all on public.assinatura_auditoria';
    execute 'drop policy if exists assinatura_auditoria_owner_select on public.assinatura_auditoria';
    if to_regprocedure('public.eh_super_admin()') is not null then
      execute 'create policy assinatura_auditoria_super_admin_all on public.assinatura_auditoria '
        || 'for all to authenticated using (public.eh_super_admin()) '
        || 'with check (public.eh_super_admin())';
    end if;
    if to_regprocedure('public.eh_dono_barbearia(text)') is not null then
      execute 'create policy assinatura_auditoria_owner_select on public.assinatura_auditoria '
        || 'for select to authenticated using ('
        || 'public.eh_dono_barbearia(coalesce(barbearia_id, barbearia_slug, '''')))';
    end if;
  end if;
end;
$$;
