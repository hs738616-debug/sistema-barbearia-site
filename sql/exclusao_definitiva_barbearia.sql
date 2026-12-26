-- Exclusão definitiva de uma barbearia e dos registros vinculados.
-- Execute este arquivo no SQL Editor do projeto Supabase.

create or replace function public.master_excluir_barbearia(p_barbearia_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_barbearia_id text;
  v_slug text;
  v_owner_id text;
  v_tabela text;
  v_coluna text;
begin
  if not public.eh_super_admin() then
    raise exception 'Acesso negado';
  end if;

  select b.id::text,
         coalesce(to_jsonb(b) ->> 'slug', ''),
         coalesce(to_jsonb(b) ->> 'owner_id', '')
    into v_barbearia_id, v_slug, v_owner_id
  from public.barbearias b
  where b.id::text = p_barbearia_id;

  if v_barbearia_id is null then
    return jsonb_build_object('ok', true);
  end if;

  if to_regclass('public.super_admins') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'super_admins'
         and column_name = 'user_id'
     )
     and coalesce(v_owner_id, '') <> ''
     and exists (
       select 1
       from public.super_admins sa
       where sa.user_id::text = v_owner_id
     )
  then
    raise exception 'O usuário desta barbearia consta em super_admins e não pode ser excluído';
  end if;

  -- Remove dependências públicas antes da barbearia, inclusive central_notificacoes
  -- e historico_atividades quando possuírem alguma coluna de vínculo conhecida.
  for v_tabela, v_coluna in
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema
     and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.table_name not in ('barbearias', 'super_admins')
      and c.column_name in (
        'barbearia_id', 'loja_id', 'unidade_id',
        'barbearia_slug', 'loja_slug'
      )
  loop
    if v_coluna in ('barbearia_id', 'loja_id', 'unidade_id') then
      execute format('delete from public.%I where %I::text = $1', v_tabela, v_coluna)
        using v_barbearia_id;
    elsif coalesce(v_slug, '') <> '' then
      execute format('delete from public.%I where %I::text = $1', v_tabela, v_coluna)
        using v_slug;
    end if;
  end loop;

  delete from public.barbearias b
  where b.id::text = v_barbearia_id;

  if coalesce(v_owner_id, '') <> ''
     and to_regclass('auth.users') is not null
  then
    if to_regclass('public.super_admins') is null
       or not exists (
         select 1
         from information_schema.columns
         where table_schema = 'public'
           and table_name = 'super_admins'
           and column_name = 'user_id'
       )
       or not exists (
         select 1
         from public.super_admins sa
         where sa.user_id::text = v_owner_id
       )
    then
      execute 'delete from auth.users where id::text = $1'
        using v_owner_id;
    end if;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.master_excluir_barbearia(text) from public;
grant execute on function public.master_excluir_barbearia(text) to authenticated;
