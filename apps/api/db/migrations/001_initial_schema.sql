-- 001_initial_schema.sql
-- Esquema do Laço (PostgreSQL 14+). Consolida as antigas migrações MySQL 001 e 002.
-- Identificadores: UUIDv7 em VARCHAR(36) (a comparação é sempre exata e sensível a maiúsculas).
-- Toda tabela de negócio carrega family_id e as FKs entre elas são compostas
-- (family_id, x_id): o banco recusa referências cruzadas entre famílias.
-- Enumerações são VARCHAR + CHECK (mais simples de evoluir que CREATE TYPE).
-- Datas/horas: TIMESTAMPTZ(3), sempre lidas e gravadas em UTC pela API.

-- Mantém updated_at atualizado (equivale ao ON UPDATE CURRENT_TIMESTAMP do MySQL)
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := CURRENT_TIMESTAMP;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- Identidade
CREATE TABLE users (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  email_verified_at TIMESTAMPTZ(3) NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED')),
  failed_logins SMALLINT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ(3) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_users_email UNIQUE (email)
);

CREATE TABLE devices (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  platform VARCHAR(10) NOT NULL DEFAULT 'ANDROID' CHECK (platform IN ('ANDROID','WEB')),
  fcm_token VARCHAR(512) NULL,
  app_version VARCHAR(20) NOT NULL DEFAULT '0',
  last_seen_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_devices_fcm UNIQUE (fcm_token),
  CONSTRAINT fk_dev_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE refresh_tokens (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  chain_id VARCHAR(36) NOT NULL,
  client VARCHAR(10) NOT NULL CHECK (client IN ('ANDROID','WEB')),
  device_id VARCHAR(36) NULL,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  revoked_at TIMESTAMPTZ(3) NULL,
  replaced_by VARCHAR(36) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_rt_hash UNIQUE (token_hash),
  CONSTRAINT fk_rt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX ix_rt_user ON refresh_tokens (user_id, revoked_at);
CREATE INDEX ix_rt_chain ON refresh_tokens (chain_id);

-- ------------------------------------------------------------------- Família
CREATE TABLE families (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'BRL',
  timezone VARCHAR(40) NOT NULL DEFAULT 'America/Sao_Paulo',
  created_by VARCHAR(36) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT fk_fam_creator FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE family_members (
  family_id VARCHAR(36) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  role VARCHAR(10) NOT NULL CHECK (role IN ('OWNER','ADMIN','MEMBER','VIEWER')),
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REMOVED')),
  display_name VARCHAR(60) NULL,
  joined_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (family_id, user_id),
  CONSTRAINT fk_fm_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_fm_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX ix_fm_user ON family_members (user_id, status);

CREATE TABLE family_invitations (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  email VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL CHECK (role IN ('ADMIN','MEMBER','VIEWER')),
  token_hash CHAR(64) NOT NULL,
  invited_by VARCHAR(36) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REVOKED','EXPIRED')),
  expires_at TIMESTAMPTZ(3) NOT NULL,
  accepted_by VARCHAR(36) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_inv_token UNIQUE (token_hash),
  CONSTRAINT fk_inv_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_inv_by FOREIGN KEY (invited_by) REFERENCES users(id)
);
CREATE INDEX ix_inv_family_status ON family_invitations (family_id, status);
CREATE INDEX ix_inv_email ON family_invitations (email, status);

-- Visibilidade por recurso: contas/cartões RESTRICTED
CREATE TABLE member_resource_permissions (
  family_id VARCHAR(36) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  resource_type VARCHAR(10) NOT NULL CHECK (resource_type IN ('ACCOUNT','CARD')),
  resource_id VARCHAR(36) NOT NULL,
  access VARCHAR(10) NOT NULL CHECK (access IN ('VIEW','EDIT')),
  PRIMARY KEY (family_id, user_id, resource_type, resource_id),
  CONSTRAINT fk_mrp_member FOREIGN KEY (family_id, user_id) REFERENCES family_members(family_id, user_id) ON DELETE CASCADE
);

-- ----------------------------------------------------------------- Cadastros
CREATE TABLE categories (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  parent_id VARCHAR(36) NULL,
  parent_key VARCHAR(36) GENERATED ALWAYS AS (COALESCE(parent_id, '')) STORED,
  name VARCHAR(60) NOT NULL,
  kind VARCHAR(10) NOT NULL CHECK (kind IN ('INCOME','EXPENSE','TRANSFER')),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  icon VARCHAR(40) NULL,
  color CHAR(7) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_cat_fid UNIQUE (family_id, id),
  CONSTRAINT uq_cat_name UNIQUE (family_id, kind, parent_key, name),
  CONSTRAINT fk_cat_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_cat_parent FOREIGN KEY (family_id, parent_id) REFERENCES categories(family_id, id)
);
CREATE INDEX ix_cat_sync ON categories (family_id, updated_at);

CREATE TABLE accounts (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  owner_user_id VARCHAR(36) NULL,
  type VARCHAR(10) NOT NULL CHECK (type IN ('CHECKING','SAVINGS','CASH')),
  name VARCHAR(80) NOT NULL,
  bank_code CHAR(3) NULL,
  opening_balance NUMERIC(15,2) NOT NULL DEFAULT 0,
  opening_date DATE NOT NULL,
  visibility VARCHAR(10) NOT NULL DEFAULT 'FAMILY' CHECK (visibility IN ('FAMILY','RESTRICTED')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT uq_acc_fid UNIQUE (family_id, id),
  CONSTRAINT fk_acc_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_acc_owner FOREIGN KEY (family_id, owner_user_id) REFERENCES family_members(family_id, user_id)
);
CREATE INDEX ix_acc_family ON accounts (family_id, deleted_at);
CREATE INDEX ix_acc_sync ON accounts (family_id, updated_at);

CREATE TABLE credit_cards (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  holder_user_id VARCHAR(36) NULL,
  name VARCHAR(80) NOT NULL,
  brand VARCHAR(20) NULL,
  last4 CHAR(4) NULL,
  credit_limit NUMERIC(15,2) NOT NULL,
  closing_day SMALLINT NOT NULL,
  due_day SMALLINT NOT NULL,
  payment_account_id VARCHAR(36) NULL,
  visibility VARCHAR(10) NOT NULL DEFAULT 'FAMILY' CHECK (visibility IN ('FAMILY','RESTRICTED')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT uq_card_fid UNIQUE (family_id, id),
  CONSTRAINT ck_card_days CHECK (closing_day BETWEEN 1 AND 31 AND due_day BETWEEN 1 AND 31),
  CONSTRAINT ck_card_limit CHECK (credit_limit >= 0),
  CONSTRAINT ck_card_last4 CHECK (last4 IS NULL OR last4 ~ '^[0-9]{4}$'),
  CONSTRAINT fk_card_family FOREIGN KEY (family_id) REFERENCES families(id),
  CONSTRAINT fk_card_holder FOREIGN KEY (family_id, holder_user_id) REFERENCES family_members(family_id, user_id),
  CONSTRAINT fk_card_payacc FOREIGN KEY (family_id, payment_account_id) REFERENCES accounts(family_id, id)
);
CREATE INDEX ix_card_family ON credit_cards (family_id, deleted_at);
CREATE INDEX ix_card_sync ON credit_cards (family_id, updated_at);

CREATE TABLE card_statements (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  card_id VARCHAR(36) NOT NULL,
  reference_month CHAR(7) NOT NULL,
  closing_date DATE NOT NULL,
  due_date DATE NOT NULL,
  total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  status VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED','PAID','PARTIAL','OVERDUE')),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_stmt_fid UNIQUE (family_id, id),
  CONSTRAINT uq_stmt_card_month UNIQUE (card_id, reference_month),
  CONSTRAINT fk_stmt_card FOREIGN KEY (family_id, card_id) REFERENCES credit_cards(family_id, id)
);
CREATE INDEX ix_stmt_due ON card_statements (family_id, due_date, status);

-- ------------------------------------------------------------------ Movimento
CREATE TABLE recurrence_rules (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  frequency VARCHAR(10) NOT NULL CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY','YEARLY')),
  interval_n SMALLINT NOT NULL DEFAULT 1,
  day_of_month SMALLINT NULL,
  start_date DATE NOT NULL,
  end_date DATE NULL,
  template JSONB NOT NULL,
  next_run_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by VARCHAR(36) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_rr_fid UNIQUE (family_id, id),
  CONSTRAINT fk_rr_family FOREIGN KEY (family_id) REFERENCES families(id)
);
CREATE INDEX ix_rr_next ON recurrence_rules (is_active, next_run_date);
CREATE INDEX ix_rr_family ON recurrence_rules (family_id, is_active);

CREATE TABLE installment_plans (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  total_amount NUMERIC(15,2) NOT NULL,
  installments_count SMALLINT NOT NULL,
  first_date DATE NOT NULL,
  description VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_ip_fid UNIQUE (family_id, id),
  CONSTRAINT ck_ip_count CHECK (installments_count BETWEEN 2 AND 72),
  CONSTRAINT fk_ip_family FOREIGN KEY (family_id) REFERENCES families(id)
);

CREATE TABLE transactions (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  type VARCHAR(15) NOT NULL CHECK (type IN ('INCOME','EXPENSE','TRANSFER_IN','TRANSFER_OUT','CARD_PAYMENT')),
  amount NUMERIC(15,2) NOT NULL,
  description VARCHAR(200) NOT NULL,
  normalized_description VARCHAR(200) NOT NULL,
  category_id VARCHAR(36) NOT NULL,
  account_id VARCHAR(36) NULL,
  card_id VARCHAR(36) NULL,
  statement_id VARCHAR(36) NULL,
  member_user_id VARCHAR(36) NULL,
  occurred_on DATE NOT NULL,
  posted_on DATE NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'CLEARED' CHECK (status IN ('PENDING','CLEARED')),
  installment_plan_id VARCHAR(36) NULL,
  installment_number SMALLINT NULL,
  recurrence_rule_id VARCHAR(36) NULL,
  transfer_group_id VARCHAR(36) NULL,
  source VARCHAR(15) NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL','PDF_IMPORT','RECEIPT_OCR','RECURRENCE')),
  import_item_id VARCHAR(36) NULL,
  fingerprint CHAR(64) NOT NULL,
  notes TEXT NULL,
  created_by VARCHAR(36) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT uq_tx_fid UNIQUE (family_id, id),
  CONSTRAINT uq_tx_installment UNIQUE (installment_plan_id, installment_number),
  -- Uma ocorrência por regra e data: gerar recorrências várias vezes não duplica.
  -- Ocorrência excluída pelo usuário (deleted_at) também não é recriada.
  CONSTRAINT uq_tx_recurrence UNIQUE (recurrence_rule_id, occurred_on),
  CONSTRAINT ck_tx_amount CHECK (amount > 0),
  CONSTRAINT ck_tx_one_means CHECK ((account_id IS NOT NULL)::int + (card_id IS NOT NULL)::int = 1),
  CONSTRAINT fk_tx_category FOREIGN KEY (family_id, category_id) REFERENCES categories(family_id, id),
  CONSTRAINT fk_tx_account FOREIGN KEY (family_id, account_id) REFERENCES accounts(family_id, id),
  CONSTRAINT fk_tx_card FOREIGN KEY (family_id, card_id) REFERENCES credit_cards(family_id, id),
  CONSTRAINT fk_tx_stmt FOREIGN KEY (family_id, statement_id) REFERENCES card_statements(family_id, id),
  CONSTRAINT fk_tx_plan FOREIGN KEY (family_id, installment_plan_id) REFERENCES installment_plans(family_id, id),
  CONSTRAINT fk_tx_rule FOREIGN KEY (family_id, recurrence_rule_id) REFERENCES recurrence_rules(family_id, id),
  CONSTRAINT fk_tx_member FOREIGN KEY (family_id, member_user_id) REFERENCES family_members(family_id, user_id)
);
CREATE INDEX ix_tx_period ON transactions (family_id, occurred_on, deleted_at);
CREATE INDEX ix_tx_category ON transactions (family_id, category_id, occurred_on);
CREATE INDEX ix_tx_account ON transactions (family_id, account_id, occurred_on);
CREATE INDEX ix_tx_card ON transactions (family_id, card_id, statement_id);
CREATE INDEX ix_tx_member ON transactions (family_id, member_user_id, occurred_on);
CREATE INDEX ix_tx_fingerprint ON transactions (family_id, fingerprint);
CREATE INDEX ix_tx_sync ON transactions (family_id, updated_at);

-- ------------------------------------------------------------------- Controle
CREATE TABLE budgets (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  category_id VARCHAR(36) NOT NULL,
  reference_month CHAR(7) NOT NULL,
  planned_amount NUMERIC(15,2) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_budget UNIQUE (family_id, category_id, reference_month),
  CONSTRAINT ck_budget_amount CHECK (planned_amount >= 0),
  CONSTRAINT fk_budget_cat FOREIGN KEY (family_id, category_id) REFERENCES categories(family_id, id)
);

CREATE TABLE spending_limits (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  name VARCHAR(80) NOT NULL,
  scope_type VARCHAR(10) NOT NULL CHECK (scope_type IN ('FAMILY','CATEGORY','ACCOUNT','CARD','MEMBER')),
  scope_id VARCHAR(36) NULL,
  include_subcategories BOOLEAN NOT NULL DEFAULT TRUE,
  period VARCHAR(12) NOT NULL CHECK (period IN ('WEEKLY','MONTHLY','CARD_CYCLE','CUSTOM')),
  custom_start DATE NULL,
  custom_end DATE NULL,
  amount NUMERIC(15,2) NOT NULL,
  thresholds JSONB NOT NULL,
  notify_roles JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by VARCHAR(36) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_lim_fid UNIQUE (family_id, id),
  CONSTRAINT ck_lim_amount CHECK (amount > 0),
  CONSTRAINT ck_lim_scope CHECK ((scope_type = 'FAMILY') = (scope_id IS NULL)),
  CONSTRAINT ck_lim_custom CHECK (period <> 'CUSTOM' OR (custom_start IS NOT NULL AND custom_end IS NOT NULL AND custom_end >= custom_start)),
  CONSTRAINT fk_lim_family FOREIGN KEY (family_id) REFERENCES families(id)
);
CREATE INDEX ix_lim_scope ON spending_limits (family_id, scope_type, scope_id, is_active);

-- Contador global do cursor incremental de alertas. Fica numa tabela (e não numa SEQUENCE)
-- de propósito: o UPDATE trava a linha até o commit, então seq segue a ordem de commit e o
-- cursor do app nunca "pula" um alerta que ainda não estava visível.
CREATE TABLE sequences (
  name VARCHAR(40) NOT NULL PRIMARY KEY,
  value BIGINT NOT NULL
);
INSERT INTO sequences (name, value) VALUES ('alert_seq', 0);

CREATE TABLE alerts (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  limit_id VARCHAR(36) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  threshold_pct SMALLINT NOT NULL,
  level VARCHAR(10) NOT NULL CHECK (level IN ('WARNING','EXCEEDED')),
  consumed_amount NUMERIC(15,2) NOT NULL,
  limit_amount NUMERIC(15,2) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RESOLVED','DISMISSED')),
  seq BIGINT NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT uq_alert_seq UNIQUE (seq),
  CONSTRAINT uq_alert_dedup UNIQUE (limit_id, period_start, threshold_pct),
  CONSTRAINT fk_alert_limit FOREIGN KEY (family_id, limit_id) REFERENCES spending_limits(family_id, id)
);
CREATE INDEX ix_alert_family ON alerts (family_id, status, created_at);
CREATE INDEX ix_alert_fseq ON alerts (family_id, seq);

CREATE TABLE alert_receipts (
  alert_id VARCHAR(36) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  delivered_at TIMESTAMPTZ(3) NULL,
  push_sent_at TIMESTAMPTZ(3) NULL,
  read_at TIMESTAMPTZ(3) NULL,
  PRIMARY KEY (alert_id, user_id),
  CONSTRAINT fk_ar_alert FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE,
  CONSTRAINT fk_ar_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX ix_ar_user ON alert_receipts (user_id, read_at);

-- Regras aprendidas nas confirmações (descrição normalizada → categoria)
CREATE TABLE category_rules (
  family_id VARCHAR(36) NOT NULL,
  pattern VARCHAR(120) NOT NULL,
  category_id VARCHAR(36) NOT NULL,
  hits INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (family_id, pattern),
  CONSTRAINT fk_cr_category FOREIGN KEY (family_id, category_id) REFERENCES categories(family_id, id) ON DELETE CASCADE
);

-- ---------------------------------------------------- Arquivos e importação
CREATE TABLE files (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  kind VARCHAR(15) NOT NULL CHECK (kind IN ('STATEMENT_PDF','RECEIPT_IMAGE','ATTACHMENT')),
  storage_bucket VARCHAR(63) NOT NULL,
  storage_key VARCHAR(512) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  sha256 CHAR(64) NOT NULL,
  status VARCHAR(15) NOT NULL CHECK (status IN ('PENDING_UPLOAD','STORED','QUARANTINED','DELETED')),
  uploaded_by VARCHAR(36) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  retention_until DATE NULL,
  CONSTRAINT uq_file_fid UNIQUE (family_id, id),
  CONSTRAINT uq_file_key UNIQUE (storage_bucket, storage_key),
  CONSTRAINT ck_file_size CHECK (size_bytes >= 0 AND size_bytes <= 20971520),
  CONSTRAINT fk_file_family FOREIGN KEY (family_id) REFERENCES families(id)
);
CREATE INDEX ix_file_hash ON files (family_id, sha256);

CREATE TABLE import_batches (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  file_id VARCHAR(36) NOT NULL,
  source_type VARCHAR(15) NOT NULL CHECK (source_type IN ('CARD_STATEMENT','CHECKING','SAVINGS')),
  target_account_id VARCHAR(36) NULL,
  target_card_id VARCHAR(36) NULL,
  detected_bank VARCHAR(40) NULL,
  parser_used VARCHAR(60) NULL,
  status VARCHAR(12) NOT NULL CHECK (status IN ('QUEUED','PROCESSING','REVIEW','CONFIRMED','FAILED','CANCELLED')),
  failure_reason VARCHAR(255) NULL,
  stats JSONB NULL,
  created_by VARCHAR(36) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TIMESTAMPTZ(3) NULL,
  CONSTRAINT uq_ib_fid UNIQUE (family_id, id),
  CONSTRAINT fk_ib_file FOREIGN KEY (family_id, file_id) REFERENCES files(family_id, id),
  CONSTRAINT fk_ib_account FOREIGN KEY (family_id, target_account_id) REFERENCES accounts(family_id, id),
  CONSTRAINT fk_ib_card FOREIGN KEY (family_id, target_card_id) REFERENCES credit_cards(family_id, id)
);
CREATE INDEX ix_ib_status ON import_batches (family_id, status);

CREATE TABLE import_items (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  family_id VARCHAR(36) NOT NULL,
  batch_id VARCHAR(36) NOT NULL,
  line_no INT NOT NULL,
  raw_text VARCHAR(500) NOT NULL,
  occurred_on DATE NULL,
  description VARCHAR(200) NULL,
  normalized_description VARCHAR(200) NULL,
  amount NUMERIC(15,2) NULL,
  type VARCHAR(10) NULL CHECK (type IN ('INCOME','EXPENSE')),
  installment_hint VARCHAR(10) NULL,
  suggested_category_id VARCHAR(36) NULL,
  confidence NUMERIC(4,3) NOT NULL,
  duplicate_of_tx_id VARCHAR(36) NULL,
  duplicate_score NUMERIC(4,3) NULL,
  duplicate_reason VARCHAR(20) NULL,
  decision VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING','ACCEPT','SKIP')),
  created_tx_id VARCHAR(36) NULL,
  CONSTRAINT uq_ii_line UNIQUE (batch_id, line_no),
  CONSTRAINT fk_ii_batch FOREIGN KEY (family_id, batch_id) REFERENCES import_batches(family_id, id) ON DELETE CASCADE
);

CREATE TABLE transaction_attachments (
  transaction_id VARCHAR(36) NOT NULL,
  file_id VARCHAR(36) NOT NULL,
  family_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (transaction_id, file_id),
  CONSTRAINT fk_ta_tx FOREIGN KEY (family_id, transaction_id) REFERENCES transactions(family_id, id),
  CONSTRAINT fk_ta_file FOREIGN KEY (family_id, file_id) REFERENCES files(family_id, id)
);

-- ------------------------------------------------------------------ Operação
CREATE TABLE audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id VARCHAR(36) NULL,
  actor_user_id VARCHAR(36) NULL,
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(36) NULL,
  diff JSONB NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  request_id VARCHAR(40) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ix_audit_family ON audit_logs (family_id, created_at);
CREATE INDEX ix_audit_entity ON audit_logs (entity_type, entity_id);

CREATE TABLE idempotency_keys (
  user_id VARCHAR(36) NOT NULL,
  idem_key VARCHAR(64) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_status SMALLINT NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, idem_key)
);
CREATE INDEX ix_idem_created ON idempotency_keys (created_at);

-- ------------------------------------------------------ Triggers de updated_at
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','families','categories','accounts','credit_cards','card_statements',
                           'recurrence_rules','transactions','budgets','spending_limits','category_rules']
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', 'trg_' || t || '_updated_at', t);
  END LOOP;
END $$;
