-- Fase 8: isolamento das famílias também no banco (row-level security).
--
-- A API grava em cada conexão a família da requisição (app.family_id). Com ela
-- definida, as políticas abaixo só mostram, alteram e aceitam linhas daquela
-- família, mesmo que uma consulta esqueça o filtro. Vazia (login, perfil, admin
-- do sistema, tarefas agendadas), não há filtro: as regras da aplicação valem.
--
-- As políticas valem para laco_app. O dono das tabelas (laco_migrator, usado nas
-- migrações) não é afetado, porque RLS não se aplica ao dono sem FORCE.

CREATE FUNCTION app_family_scope() RETURNS VARCHAR
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.family_id', true), '') $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'family_members', 'family_invitations', 'member_resource_permissions',
    'categories', 'accounts', 'credit_cards', 'card_statements',
    'recurrence_rules', 'installment_plans', 'transactions', 'budgets',
    'spending_limits', 'alerts', 'category_rules', 'files',
    'import_batches', 'import_items', 'transaction_attachments'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY family_scope ON %I USING (app_family_scope() IS NULL OR family_id = app_family_scope())', t);
  END LOOP;
END $$;

ALTER TABLE families ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_scope ON families
  USING (app_family_scope() IS NULL OR id = app_family_scope());

-- Auditoria: eventos sem família (ex.: da conta da pessoa) podem ser gravados em qualquer escopo
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_scope ON audit_logs
  USING (app_family_scope() IS NULL OR family_id = app_family_scope())
  WITH CHECK (app_family_scope() IS NULL OR family_id IS NULL OR family_id = app_family_scope());
