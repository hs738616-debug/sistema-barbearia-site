-- Migração LGPD para os campos do cadastro de barbeiros/parceiros.
-- Execute no SQL Editor do Supabase após conferir o schema.
-- A aplicação atual usa a tabela `barbearias`; `lojas` também é contemplada
-- caso exista no projeto, sem criar nenhuma tabela ou função que não exista.

DO $$
BEGIN
  IF to_regclass('public.barbearias') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS nome_responsavel text';
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS cpf_cnpj text';
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS telefone text';
    EXECUTE 'ALTER TABLE public.barbearias ADD COLUMN IF NOT EXISTS email text';
  END IF;

  IF to_regclass('public.lojas') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS nome_responsavel text';
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS cpf_cnpj text';
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS telefone text';
    EXECUTE 'ALTER TABLE public.lojas ADD COLUMN IF NOT EXISTS email text';
  END IF;
END
$$;

-- Impede o role público/anônimo de ler CPF/CNPJ e e-mail diretamente nas
-- tabelas base, caso as colunas já existam ou tenham sido criadas acima.
-- Os usuários autenticados continuam sujeitos às políticas RLS do projeto.
DO $$
DECLARE
  tabela text;
  coluna text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['barbearias', 'lojas']
  LOOP
    IF to_regclass('public.' || tabela) IS NOT NULL THEN
      FOREACH coluna IN ARRAY ARRAY['cpf_cnpj', 'email']
      LOOP
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = tabela
            AND column_name = coluna
        ) THEN
          EXECUTE format('REVOKE SELECT (%I) ON TABLE public.%I FROM anon', coluna, tabela);
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END
$$;

-- Salvaguarda de consultas públicas: verifique a definição das views públicas
-- e das funções/RPC públicas usadas pelo index.html. Elas devem selecionar/
-- retornar somente campos públicos e nunca cpf_cnpj ou email.
-- Não recriamos assinaturas de funções ou views automaticamente porque isso
-- poderia quebrar parâmetros, dependências e políticas já configuradas.
DO $$
DECLARE
  definicao text;
BEGIN
  SELECT COALESCE(string_agg(pg_get_viewdef(c.oid, true), E'\n'), '')
    INTO definicao
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'v'
    AND c.relname IN ('barbearias_publicas', 'lojas_publicas');

  IF definicao ~* '(cpf_cnpj|email)' THEN
    RAISE EXCEPTION 'Uma view pública contém cpf_cnpj/email. Remova esses campos da view pública antes de publicar.';
  END IF;
END
$$;

-- Consulte funções públicas relevantes e confirme manualmente seus retornos:
--   SELECT pg_get_functiondef(p.oid)
--   FROM pg_proc p
--   JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public'
--     AND p.proname IN ('listar_barbearias_publicas', 'cadastrar_barbearia_publica');
--
-- A RPC cadastrar_barbearia_publica deve gravar os campos privados nas tabelas
-- autorizadas (incluindo nome_responsavel/cpf_cnpj quando houver migração da
-- assinatura) e não retornar cpf_cnpj/email em seu JSON público.
-- Se a função atual estiver definida com p_cpf e não tiver parâmetros para os
-- novos campos, preserve sua assinatura conhecida e atualize o corpo dela
-- manualmente para mapear p_cpf também para cpf_cnpj, ou revise o cadastro
-- antes de publicar. Não alteramos CREATE/REPLACE automaticamente neste arquivo.
