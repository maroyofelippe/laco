-- 003_user_presence.sql
-- Painel de usuários do admin:
--   - last_login_at: último login com senha (ou ativação de conta);
--   - last_seen_at: última requisição autenticada (gravada no máximo 1x/min por usuário) → "online agora";
--   - deleted_at: remoção lógica de contas com histórico (lançamentos e auditoria continuam íntegros).

ALTER TABLE users ADD COLUMN last_login_at TIMESTAMPTZ(3) NULL;
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ(3) NULL;
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ(3) NULL;
