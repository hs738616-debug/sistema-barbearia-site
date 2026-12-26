-- Execute no SQL Editor do Supabase.
-- Cria barbearia + notificacao inicial em uma transacao, com owner_id validado em auth.users.

create or replace function public.criar_barbearia_cadastro(
  p_owner_id uuid,
  p_nome text,
  p_nome_responsavel text default '',
  p_slug text default '',
  p_cpf text default '',
  p_telefone text default '',
  p_whatsapp text default '',
  p_telefone_verificado boolean default false,
  p_email text default '',
  p_plano text default 'premium',
  p_status text default 'trial',
  p_trial_inicio timestamptz default null,
  p_trial_fim timestamptz default null,
  p_lgpd_aceite boolean default false,
  p_lgpd_aceite_em timestamptz default null,
  p_lgpd_versao text default null,
  p_servicos jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_barbearia public.barbearias%rowtype;
begin
  if p_owner_id is null then
    raise exception 'p_owner_id nao pode ser nulo';
  end if;

  if v_uid is not null and v_uid <> p_owner_id then
    raise exception 'p_owner_id nao corresponde ao usuario autenticado';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_owner_id) then
    raise exception 'p_owner_id nao existe em auth.users';
  end if;

  insert into public.barbearias (
    nome,
    nome_responsavel,
    responsavel_nome,
    slug,
    cpf,
    cpf_responsavel,
    cpf_cnpj,
    telefone,
    whatsapp,
    telefone_verificado,
    email,
    email_responsavel,
    dono_email,
    email_autenticado,
    owner_id,
    plano,
    aprovado_master,
    precisa_trocar_senha,
    status,
    status_assinatura,
    status_mensalidade,
    trial_inicio,
    trial_fim,
    agendamento_ativo,
    lgpd_aceite,
    lgpd_aceite_em,
    lgpd_versao,
    servicos
  )
  values (
    p_nome,
    p_nome_responsavel,
    p_nome_responsavel,
    p_slug,
    nullif(p_cpf, ''),
    nullif(p_cpf, ''),
    nullif(p_cpf, ''),
    p_telefone,
    p_whatsapp,
    p_telefone_verificado,
    p_email,
    p_email,
    p_email,
    true,
    p_owner_id,
    p_plano,
    true,
    false,
    p_status,
    p_status,
    p_status,
    p_trial_inicio,
    p_trial_fim,
    true,
    p_lgpd_aceite,
    p_lgpd_aceite_em,
    p_lgpd_versao,
    p_servicos
  )
  returning * into v_barbearia;

  insert into public.central_notificacoes (
    chave_evento,
    categoria,
    barbearia_id,
    barbearia_nome,
    titulo,
    descricao,
    lida,
    criado_em
  )
  values (
    'novo_cadastro_' || v_barbearia.id::text,
    'cadastro',
    v_barbearia.id,
    v_barbearia.nome,
    'Nova barbearia cadastrada',
    'A barbearia "' || v_barbearia.nome || '" concluiu o cadastro e iniciou o trial.',
    false,
    now()
  );

  return jsonb_build_object(
    'ok', true,
    'barbearia', to_jsonb(v_barbearia)
  );
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'erro', 'Cadastro ja existente.');
  when others then
    return jsonb_build_object('ok', false, 'erro', SQLERRM);
end;
$$;

create or replace function public.remover_cadastro_orfa(p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_owner_id is null then
    return jsonb_build_object('ok', false, 'erro', 'p_owner_id nao pode ser nulo');
  end if;
  if v_uid is not null and v_uid <> p_owner_id then
    return jsonb_build_object('ok', false, 'erro', 'usuario nao corresponde');
  end if;

  delete from public.central_notificacoes n
  using public.barbearias b
  where b.owner_id = p_owner_id
    and n.barbearia_id = b.id;

  delete from public.barbearias b where b.owner_id = p_owner_id;

  delete from auth.users u where u.id = p_owner_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.criar_barbearia_cadastro(uuid,text,text,text,text,text,text,boolean,text,text,text,timestamptz,timestamptz,boolean,timestamptz,text,jsonb) from public;
grant execute on function public.criar_barbearia_cadastro(uuid,text,text,text,text,text,text,boolean,text,text,text,timestamptz,timestamptz,boolean,timestamptz,text,jsonb) to anon, authenticated;

revoke all on function public.remover_cadastro_orfa(uuid) from public;
grant execute on function public.remover_cadastro_orfa(uuid) to authenticated;
