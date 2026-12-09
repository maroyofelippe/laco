-- 005_perfis.sql
-- Redefinição dos perfis:
--   * o papel OWNER (titular) deixa de existir: vira ADMIN (administrador familiar);
--   * cada pessoa pertence a no máximo UMA família (participação não removida).
-- Regras que dependem de contagem (máximo de 2 administradores por família) ficam na aplicação,
-- com trava na linha da família.

UPDATE family_members SET role = 'ADMIN' WHERE role = 'OWNER';

ALTER TABLE family_members DROP CONSTRAINT IF EXISTS family_members_role_check;
ALTER TABLE family_members ADD CONSTRAINT family_members_role_check CHECK (role IN ('ADMIN','MEMBER','VIEWER'));

-- Limites que avisavam o titular passam a avisar o administrador familiar
UPDATE spending_limits
SET notify_roles = (
  SELECT jsonb_agg(DISTINCT CASE WHEN r = 'OWNER' THEN 'ADMIN' ELSE r END)
  FROM jsonb_array_elements_text(notify_roles) AS r
)
WHERE notify_roles ? 'OWNER';

-- Uma família por pessoa. Falha aqui se alguém já estiver em duas famílias: resolva antes de migrar.
CREATE UNIQUE INDEX ux_family_members_one_family ON family_members (user_id) WHERE status <> 'REMOVED';
