-- 006_family_reset.sql
-- Momento do último reset de dados da família (pelo administrador do sistema).
-- A sincronização do app usa esta data para descartar o cache local e recarregar tudo.
ALTER TABLE families ADD COLUMN data_reset_at TIMESTAMPTZ(3) NULL;
