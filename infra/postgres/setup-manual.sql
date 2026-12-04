-- Alternativa MANUAL ao `npm run db:setup` (psql ou pgAdmin com Query Tool no modo psql).
-- 1) Troque as duas senhas abaixo; 2) execute como administrador: sudo -u postgres psql -v ON_ERROR_STOP=1 -f setup-manual.sql
-- 3) copie as senhas para apps/api/.env (DB_PASSWORD e DB_MIGRATION_PASSWORD).
-- Os comandos \gexec e \connect são do psql; no pgAdmin, rode CREATE DATABASE e os GRANTs de cada banco separadamente.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'laco_migrator') THEN CREATE ROLE laco_migrator LOGIN PASSWORD 'TROQUE_SENHA_MIGRATOR';
  ELSE ALTER ROLE laco_migrator LOGIN PASSWORD 'TROQUE_SENHA_MIGRATOR'; END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'laco_app') THEN CREATE ROLE laco_app LOGIN PASSWORD 'TROQUE_SENHA_APP';
  ELSE ALTER ROLE laco_app LOGIN PASSWORD 'TROQUE_SENHA_APP'; END IF;
END $$;
SELECT 'CREATE DATABASE laco OWNER laco_migrator' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'laco')\gexec
ALTER DATABASE laco OWNER TO laco_migrator;
REVOKE ALL ON DATABASE laco FROM PUBLIC;
GRANT CONNECT ON DATABASE laco TO laco_app;
SELECT 'CREATE DATABASE laco_test OWNER laco_migrator' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'laco_test')\gexec
ALTER DATABASE laco_test OWNER TO laco_migrator;
REVOKE ALL ON DATABASE laco_test FROM PUBLIC;
GRANT CONNECT ON DATABASE laco_test TO laco_app;
\connect laco
GRANT USAGE ON SCHEMA public TO laco_app;
ALTER DEFAULT PRIVILEGES FOR ROLE laco_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO laco_app;
ALTER DEFAULT PRIVILEGES FOR ROLE laco_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO laco_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO laco_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO laco_app;
\connect laco_test
GRANT USAGE ON SCHEMA public TO laco_app;
ALTER DEFAULT PRIVILEGES FOR ROLE laco_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO laco_app;
ALTER DEFAULT PRIVILEGES FOR ROLE laco_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO laco_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO laco_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO laco_app;
