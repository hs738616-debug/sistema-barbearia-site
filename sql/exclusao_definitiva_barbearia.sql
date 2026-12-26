-- Exclusão definitiva de uma barbearia e dos registros vinculados.
-- Execute este arquivo no SQL Editor do projeto Supabase.

create or replace function public.master_excluir_barbearia(p_barbearia_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_owner_id text;
  v_tabela text;
  v_coluna text;
begin
  if not public.eh_super_admin() then
    raise exception 'Acesso negado';
  end if;

  select coalesce(to_jsonb(b) ->> 'slug', ''),
         coalesce(to_jsonb(b) ->> 'owner_id', '')
    into v_slug, v_owner_id
  from public.barbearias b
  where b.id::text = p_barbearia_id;

  if coalesce(v_slug, '') = '' and coalesce(v_owner_id, '') = '' then
    if not exists (select 1 from public.barbearias b where b.id::text = p_barbearia_id) then
      return jsonb_build_object('ok', true);
    end if;
  end if;

  for v_tabela, v_coluna in
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema
     and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.table_name <> 'barbearias'
      and c.column_name in (
        'barbearia_id', 'loja_id', 'unidade_id',
        'barbearia_slug', 'loja_slug'
      )
  loop
    if v_coluna in ('barbearia_id', 'loja_id', 'unidade_id') then
      execute format('delete from public.%I where %I::text = $1', v_tabela, v_coluna)
        using p_barbearia_id;
    elsif coalesce(v_slug, '') <> '' then
      execute format('delete from public.%I where %I::text = $1', v_tabela, v_coluna)
        using v_slug;
    end if;
  end loop;

  delete from public.barbearias b
  where b.id::text = p_barbearia_id;

  if coalesce(v_owner_id, '') <> ''
     and to_regclass('auth.users') is not null
  then
    execute 'delete from auth.users where id::text = $1'
      using v_owner_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.master_excluir_barbearia(text) from public;
grant execute on function public.master_excluir_barbearia(text) to authenticated;
