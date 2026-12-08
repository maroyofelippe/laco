-- 004_file_blobs.sql
-- Conteúdo dos arquivos enviados (fotos de nota, PDFs de extrato) guardado no próprio PostgreSQL.
-- Motivo: no Render o disco é apagado a cada deploy/reinício; no banco os arquivos persistem
-- e entram no mesmo backup dos dados. Os metadados continuam em `files` (storage_bucket = 'db').
-- Tabela separada para que consultas em `files` nunca carreguem os bytes.

CREATE TABLE file_blobs (
  storage_key VARCHAR(512) NOT NULL PRIMARY KEY,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- JPEG/PNG/WebP/PDF já são comprimidos: guarda fora da linha (TOAST) sem tentar comprimir de novo
ALTER TABLE file_blobs ALTER COLUMN data SET STORAGE EXTERNAL;
