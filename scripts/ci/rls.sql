-- Estado de segurança (RLS) de cada tabela do schema public, em JSON.
-- Só lê o catálogo do Postgres: não toca em dado de ninguém.
select coalesce(json_agg(t order by t.tabela), '[]'::json) from (
  select c.relname as tabela,
         c.relrowsecurity as rls,
         coalesce((select json_agg(json_build_object(
                     'nome', p.policyname, 'cmd', p.cmd, 'roles', p.roles,
                     'qual', p.qual, 'with_check', p.with_check))
                   from pg_policies p
                   where p.schemaname = 'public' and p.tablename = c.relname), '[]'::json) as politicas
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
) t;
