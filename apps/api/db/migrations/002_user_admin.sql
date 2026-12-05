-- 002_user_admin.sql
-- Administração de usuários sem serviço de e-mail:
--   - is_admin: administrador do sistema (cria usuários e gera links de ativação);
--   - must_change_password: força a troca da senha no próximo acesso (senha inicial do admin);
--   - status PENDING: conta criada pelo admin, aguardando o usuário definir a senha pelo link;
--   - user_tokens: tokens de uso único (só o hash SHA-256 é guardado).

ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('ACTIVE','BLOCKED','PENDING'));

CREATE TABLE user_tokens (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('ACTIVATION')),
  token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  used_at TIMESTAMPTZ(3) NULL,
  created_by VARCHAR(36) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_ut_hash UNIQUE (token_hash),
  CONSTRAINT fk_ut_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ut_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX ix_ut_user ON user_tokens (user_id, purpose, used_at);
