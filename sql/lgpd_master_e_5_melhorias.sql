-- Adequação LGPD - aceite e anonimização operacional de lojas canceladas.
-- Execute no SQL Editor do Supabase depois de revisar o schema real.

DO $$
BEGIN
  IF to_regclass('public.lojas') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS lgpd_aceite boolean';
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS lgpd_aceite_em timestamptz';
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS lgpd_versao text';
  END IF;

  IF to_regclass('public.barbearias') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS lgpd_aceite boolean';
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS lgpd_aceite_em timestamptz';
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS lgpd_versao text';
  END IF;

  IF to_regclass('public.agendamentos') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS lgpd_aceite boolean';
    EXECUTE 'ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS lgpd_aceite_em timestamptz';
    EXECUTE 'ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS lgpd_versao text';
  END IF;
END
$$;

-- A aplicação envia p_lgpd_aceite, p_lgpd_aceite_em e p_lgpd_versao para
-- criar_agendamento_publico. A assinatura e o corpo da RPC existente devem
-- aceitar esses parâmetros e gravá-los em public.agendamentos. Enquanto a RPC
-- não tiver esses parâmetros, a aplicação usa a assinatura compatível antiga;
-- nesse caso o aceite continua obrigatório na interface, mas o registro de
-- auditoria LGPD não fica disponível no banco.
-- A mesma revisão deve ser aplicada à RPC remarcar_agendamento_publico.

CREATE OR REPLACE FUNCTION public.anonimizar_lojas_canceladas(p_dias integer DEFAULT 90)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total bigint := 0;
  afetadas bigint;
  tabela text;
  coluna_cancelamento text;
  status_coluna text;
  coluna text;
  sql_anon text;
  atribuicoes text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.super_admins sa
    WHERE sa.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'ação restrita a super_admin';
  END IF;

  IF p_dias IS NULL OR p_dias < 0 THEN
    RAISE EXCEPTION 'p_dias inválido';
  END IF;

  FOREACH tabela IN ARRAY ARRAY['barbearias', 'lojas']
  LOOP
    IF to_regclass('public.' || tabela) IS NOT NULL THEN
      status_coluna := NULL;
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='status') THEN
        status_coluna := 'status';
      ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='situacao') THEN
        status_coluna := 'situacao';
      END IF;

      coluna_cancelamento := NULL;
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='cancelada_em') THEN
        coluna_cancelamento := 'cancelada_em';
      ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='atualizado_em') THEN
        coluna_cancelamento := 'atualizado_em';
      ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='updated_at') THEN
        coluna_cancelamento := 'updated_at';
      END IF;

      IF status_coluna IS NOT NULL AND coluna_cancelamento IS NOT NULL THEN
        atribuicoes := 'nome = ''Loja anonimizada''';
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='responsavel_nome') THEN
            atribuicoes := atribuicoes || ', responsavel_nome = ''Anonimizado''';
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name='nome_responsavel') THEN
            atribuicoes := atribuicoes || ', nome_responsavel = ''Anonimizado''';
          END IF;
          FOREACH coluna IN ARRAY ARRAY['cpf_cnpj','cpf','cpf_responsavel','email','telefone','whatsapp']
          LOOP
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=tabela AND column_name=coluna) THEN
              atribuicoes := atribuicoes || format(', %I = NULL', coluna);
            END IF;
          END LOOP;

          sql_anon := format(
            'WITH alvo AS (
               SELECT id FROM public.%I
               WHERE lower(coalesce(%I::text, '''')) = ''cancelada''
                 AND %I < now() - ($1 * interval ''1 day'')
             ), atualiza AS (
               UPDATE public.%I l SET %s WHERE l.id IN (SELECT id FROM alvo) RETURNING l.id
             )
             SELECT count(*) FROM atualiza',
            tabela, status_coluna, coluna_cancelamento, tabela, atribuicoes
          );
          EXECUTE sql_anon INTO afetadas USING p_dias;

        total := total + coalesce(afetadas, 0);
      END IF;
    END IF;
  END LOOP;

  RETURN total;
END;
$$;

REVOKE ALL ON FUNCTION public.anonimizar_lojas_canceladas(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.anonimizar_lojas_canceladas(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.anonimizar_lojas_canceladas(integer) TO authenticated;
