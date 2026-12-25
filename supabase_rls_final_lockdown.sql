-- Fechamento RLS final das tabelas administrativas.
-- Execute em staging depois de confirmar eh_dono_barbearia(text),
-- eh_super_admin() e o tenant de cada tabela.

do $$
declare
  r record;
begin
  if to_regprocedure('public.eh_dono_barbearia(text)') is null then
    raise exception 'Crie public.eh_dono_barbearia(text) antes desta migration.';
  end if;
  if to_regprocedure('public.eh_super_admin()') is null then
    raise exception 'Crie public.eh_super_admin() antes desta migration.';
  end if;

  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'horarios_funcionamento','servicos','servicos_barbearia',
        'agendamentos'
      )
      and (
        policyname in (
          'dono_gerencia_horarios','Permitir gerenciar servicos',
          'dono_gerencia_servicos','Admin atualiza agendamentos',
          'dono_gerencia_agendamentos'
        )
        or (
          coalesce(roles::text, '') like '%public%'
          and (
            lower(coalesce(qual, '')) in ('true', '(true)')
          )
        )
      )
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end;
$$;

do $$
declare
  tabela text;
  tenant_col text;
  policy_expr text;
begin
  foreach tabela in array array['horarios_funcionamento','servicos','servicos_barbearia','agendamentos']
  loop
    if to_regclass('public.' || tabela) is not null then
      execute format('alter table public.%I enable row level security', tabela);

      select column_name into tenant_col
      from information_schema.columns
      where table_schema='public' and table_name=tabela
        and column_name in ('barbearia_id','loja_id','barbearia_slug')
      order by case column_name
        when 'barbearia_id' then 1
        when 'loja_id' then 2
        else 3
      end
      limit 1;

      if tenant_col is not null then
        execute format('drop policy if exists %I on public.%I',
          tabela || '_dono_all', tabela);
        execute format('drop policy if exists %I on public.%I',
          tabela || '_super_admin_all', tabela);

        policy_expr := format('public.eh_dono_barbearia(%I::text)', tenant_col);
        execute format(
          'create policy %I on public.%I for all to authenticated '
          || 'using (%s) with check (%s)',
          tabela || '_dono_all', tabela, policy_expr, policy_expr
        );
        execute format(
          'create policy %I on public.%I for all to authenticated '
          || 'using (public.eh_super_admin()) with check (public.eh_super_admin())',
          tabela || '_super_admin_all', tabela
        );
      else
        raise warning 'Nenhum tenant conhecido em public.%; policies dono nao recriadas.', tabela;
      end if;
    end if;
  end loop;
end;
$$;

-- Agendamentos publicos continuam pela RPC SECURITY DEFINER, nao por policy direta.
