-- Auditoria e endurecimento RLS multi-tenant.
-- Idempotente: pode ser executado varias vezes.
-- Ajuste nomes/colunas apenas depois de validar o schema real no Supabase.

create or replace function public.eh_super_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or to_regclass('public.super_admins') is null then
    return false;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'super_admins' and column_name = 'user_id'
  ) then
    return false;
  end if;
  return exists (
    select 1
    from public.super_admins
    where user_id::text = auth.uid()::text
  );
end;
$$;

revoke all on function public.eh_super_admin() from public;
grant execute on function public.eh_super_admin() to authenticated;

create or replace function public.barbearia_existe(p_tenant text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_tenant is null or to_regclass('public.barbearias') is null then
    return false;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='barbearias' and column_name='id'
  ) then
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='barbearias' and column_name='slug')
       and exists (select 1 from public.barbearias where id::text=p_tenant or slug::text=p_tenant) then
      return true;
    end if;
    if exists (select 1 from public.barbearias where id::text=p_tenant) then
      return true;
    end if;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='barbearias' and column_name='slug'
  ) then
    if exists (select 1 from public.barbearias where slug::text=p_tenant) then
      return true;
    end if;
  end if;
  return false;
end;
$$;

revoke all on function public.barbearia_existe(text) from public;
grant execute on function public.barbearia_existe(text) to anon, authenticated;

create or replace function public.eh_dono_barbearia(p_tenant text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_tenant is null or to_regclass('public.barbearias') is null then
    return false;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='barbearias' and column_name='owner_id'
  ) then
    return false;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='barbearias' and column_name='slug'
  ) then
    return exists (
      select 1 from public.barbearias
      where owner_id::text=auth.uid()::text
        and (id::text=p_tenant or slug::text=p_tenant)
    );
  end if;
  return exists (
    select 1 from public.barbearias
    where owner_id::text=auth.uid()::text and id::text=p_tenant
  );
end;
$$;

revoke all on function public.eh_dono_barbearia(text) from public;
grant execute on function public.eh_dono_barbearia(text) to authenticated;

-- barbearias: leitura publica para o diretorio; escrita somente pelo dono ou super_admin.
do $$
declare r record;
begin
  if to_regclass('public.barbearias') is not null then
    execute 'alter table public.barbearias enable row level security';
    execute 'drop policy if exists barbearias_public_select on public.barbearias';
    execute 'drop policy if exists barbearias_owner_all on public.barbearias';
    execute 'drop policy if exists barbearias_super_admin_all on public.barbearias';
    execute 'create policy barbearias_public_select on public.barbearias for select to public using (true)';

    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='barbearias' and column_name='owner_id') then
      execute 'create policy barbearias_owner_all on public.barbearias for all to authenticated using (owner_id::text = auth.uid()::text) with check (owner_id::text = auth.uid()::text)';
    end if;
    execute 'create policy barbearias_super_admin_all on public.barbearias for all to authenticated using (public.eh_super_admin()) with check (public.eh_super_admin())';
  end if;
end;
$$;

-- barbeiros, servicos e suas variantes: dono/super_admin gerenciam; leitura publica opcional.
do $$
declare
  tabela text;
  tenant_col text;
  policy_expr text;
  slug_col text;
begin
  foreach tabela in array array['barbeiros','servicos','servicos_barbearia'] loop
    if to_regclass('public.' || tabela) is not null then
      execute format('alter table public.%I enable row level security', tabela);
      execute format('drop policy if exists %I on public.%I', tabela || '_public_select', tabela);
      execute format('drop policy if exists %I on public.%I', tabela || '_owner_all', tabela);
      execute format('drop policy if exists %I on public.%I', tabela || '_super_admin_all', tabela);

      select column_name into tenant_col
      from information_schema.columns
      where table_schema='public' and table_name=tabela
        and column_name in ('barbearia_id','loja_id','barbearia_slug')
      order by case column_name when 'barbearia_id' then 1 when 'loja_id' then 2 else 3 end
      limit 1;

      if exists (select 1 from information_schema.columns where table_schema='public' and table_name=tabela and column_name='ativo') then
        execute format('create policy %I on public.%I for select to public using (ativo is true)', tabela || '_public_select', tabela);
      else
        execute format('create policy %I on public.%I for select to public using (true)', tabela || '_public_select', tabela);
      end if;

      if tenant_col is not null then
        policy_expr := format('public.eh_dono_barbearia(%I::text)', tenant_col);
        execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)',
          tabela || '_owner_all', tabela, policy_expr, policy_expr);
      end if;
      execute format('create policy %I on public.%I for all to authenticated using (public.eh_super_admin()) with check (public.eh_super_admin())',
        tabela || '_super_admin_all', tabela);
    end if;
  end loop;
end;
$$;

-- agendamentos: publico pode inserir reserva em barbearia existente; somente dono/super_admin leem/alteram.
do $$
declare tenant_col text;
begin
  if to_regclass('public.agendamentos') is not null then
    execute 'alter table public.agendamentos enable row level security';
    execute 'drop policy if exists agendamentos_public_insert on public.agendamentos';
    execute 'drop policy if exists agendamentos_owner_all on public.agendamentos';
    execute 'drop policy if exists agendamentos_super_admin_all on public.agendamentos';

    select column_name into tenant_col
    from information_schema.columns
    where table_schema='public' and table_name='agendamentos'
      and column_name in ('barbearia_id','loja_id')
    order by case column_name when 'barbearia_id' then 1 else 2 end
    limit 1;

    if tenant_col is not null then
      execute format('create policy agendamentos_public_insert on public.agendamentos for insert to public with check (%I::text is not null and public.barbearia_existe(%I::text))',
        tenant_col, tenant_col);
      execute format('create policy agendamentos_owner_all on public.agendamentos for all to authenticated using (public.eh_dono_barbearia(%I::text)) with check (public.eh_dono_barbearia(%I::text))',
        tenant_col, tenant_col);
    end if;
    execute 'create policy agendamentos_super_admin_all on public.agendamentos for all to authenticated using (public.eh_super_admin()) with check (public.eh_super_admin())';
  end if;
end;
$$;

-- clientes: nao sao publicos; dono/super_admin apenas.
do $$
declare tenant_col text;
begin
  if to_regclass('public.clientes_barbearia') is not null then
    execute 'alter table public.clientes_barbearia enable row level security';
    execute 'drop policy if exists clientes_barbearia_owner_all on public.clientes_barbearia';
    execute 'drop policy if exists clientes_barbearia_super_admin_all on public.clientes_barbearia';

    select column_name into tenant_col
    from information_schema.columns
    where table_schema='public' and table_name='clientes_barbearia'
      and column_name in ('barbearia_id','loja_id','barbearia_slug')
    limit 1;

    if tenant_col is not null then
      execute format('create policy clientes_barbearia_owner_all on public.clientes_barbearia for all to authenticated using (public.eh_dono_barbearia(%I::text)) with check (public.eh_dono_barbearia(%I::text))',
        tenant_col, tenant_col);
    end if;
    execute 'create policy clientes_barbearia_super_admin_all on public.clientes_barbearia for all to authenticated using (public.eh_super_admin()) with check (public.eh_super_admin())';
  end if;
end;
$$;

-- super_admins: somente super_admin pode consultar/alterar.
do $$
begin
  if to_regclass('public.super_admins') is not null then
    execute 'alter table public.super_admins enable row level security';
    execute 'drop policy if exists super_admins_super_admin_all on public.super_admins';
    execute 'create policy super_admins_super_admin_all on public.super_admins for all to authenticated using (public.eh_super_admin()) with check (public.eh_super_admin())';
  end if;
end;
$$;
