-- Fecha a API pública do Supabase (PostgREST/GraphQL) para o schema public.
--
-- Contexto: o PanelAp não lê nem grava tabelas pela API do Supabase. Todo acesso a dados
-- passa pelo backend (Prisma, papel postgres, que é dono das tabelas e tem BYPASSRLS).
-- Os papéis anon (chave pública) e authenticated (qualquer usuário logado, inclusive
-- músicos) herdaram privilégios totais por causa dos privilégios padrão do Supabase:
--   * _prisma_migrations ficou sem RLS (criada pelo Prisma, fora da migration de RLS):
--     leitura e escrita para anônimos — alerta rls_disabled_in_public.
--   * As políticas "own_band" valem para qualquer usuário logado da banda, sem olhar o
--     perfil: um músico poderia ler finanças/leads e alterar registros, inclusive o próprio
--     perfil em "User".
--
-- Esta migration só mexe em PERMISSÕES. Não altera, apaga nem cria nenhum registro.
-- As políticas existentes são mantidas como segunda camada de proteção.

-- 1. RLS na tabela de controle do Prisma (sem políticas = nenhum acesso pela API).
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- 2. Retira da API todo acesso às tabelas, sequências e funções do schema public.
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.auth_band_id() FROM PUBLIC, anon, authenticated;

-- 3. Tabelas, sequências e funções criadas no futuro pelo postgres (migrations do Prisma)
--    também não ficam expostas por padrão.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES    FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
