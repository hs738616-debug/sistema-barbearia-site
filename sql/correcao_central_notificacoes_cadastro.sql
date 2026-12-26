-- Execute este script no SQL Editor do Supabase.
-- Ele protege central_notificacoes contra chave_evento nula e conflitos de unicidade
-- e adiciona a limpeza segura da propria conta Auth caso o cadastro falhe depois do signUp.

create or replace function public.preencher_chave_evento_central_notificacoes()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  dados jsonb := to_jsonb(new);
  proposta text;
  existe boolean;
begin
  proposta := nullif(btrim(coalesce(new.chave_evento, '')), '');

  if proposta is null then
    proposta := concat_ws('_',
      nullif(lower(coalesce(dados->>'categoria', 'geral')), ''),
      nullif(dados->>'barbearia_id', ''),
      nullif(dados->>'barbearia_nome', ''),
      'evento'
    );
  end if;

  proposta := regexp_replace(proposta, '[^[:alnum:]_.-]+', '_', 'g');
  proposta := left(proposta, 200);

  select exists (
    select 1
    from public.central_notificacoes n
    where n.chave_evento = proposta
  ) into existe;

  if existe then
    proposta := left(proposta, 160) || '_' || replace(gen_random_uuid()::text, '-', '');
  end if;

  new.chave_evento := proposta;
  return new;
end;
$$;

drop trigger if exists trg_preencher_chave_evento_central_notificacoes on public.central_notificacoes;
create trigger trg_preencher_chave_evento_central_notificacoes
before insert on public.central_notificacoes
for each row execute function public.preencher_chave_evento_central_notificacoes();

-- Caso a tabela tenha uma chave estrangeira ou nome de coluna diferente, ajuste antes
-- de executar esta parte. O projeto espera barbearias.owner_id.
create or replace function public.remover_conta_auth_orfa()
returns jsonb
language plpgsql
security definer
set search_path = auth, public
as $$
declare
  uid uuid := auth.uid();
  possui_barbearia boolean;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'erro', 'usuario_nao_autenticado');
  end if;

  execute 'select exists (select 1 from public.barbearias where owner_id = $1)'
  into possui_barbearia
  using uid;

  if possui_barbearia then
    return jsonb_build_object('ok', false, 'erro', 'usuario_possui_barbearia');
  end if;

  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.remover_conta_auth_orfa() from public;
grant execute on function public.remover_conta_auth_orfa() to authenticated;
