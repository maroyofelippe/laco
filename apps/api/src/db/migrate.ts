/**
 * Executor de migrações SQL versionadas (db/migrations/NNN_nome.sql).
 * Registra o que já rodou em schema_migrations com checksum, e recusa
 * migrações já aplicadas que tenham sido alteradas. Cada migração roda em
 * transação (DDL é transacional no PostgreSQL): ou aplica inteira ou nada.
 *   npm run db:migrate            aplica as pendentes
 *   npm run db:migrate -- --reset apaga e recria as tabelas (somente fora de produção)
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { config } from '../config';

function migrationsDir(): string {
  const candidates = [join(__dirname, '../../db/migrations'), join(__dirname, '../db'), join(process.cwd(), 'db/migrations')];
  const found = candidates.find((d) => existsSync(d) && readdirSync(d).some((f) => f.endsWith('.sql')));
  if (!found) throw new Error('Pasta de migrações não encontrada');
  return found;
}

export async function migrate(opts: { reset?: boolean; database?: string; silent?: boolean } = {}) {
  const database = opts.database ?? config.db.database;
  const log = (m: string) => !opts.silent && console.log(m);
  // Migrações usam o papel dono do banco (DDL); a API em execução usa o papel de aplicação (só DML)
  const client = new Client({
    host: config.db.socketPath ?? config.db.host, port: config.db.port,
    user: config.db.migrationUser, password: config.db.migrationPassword,
    database, ssl: config.db.sslOptions, options: '-c timezone=UTC',
  });
  await client.connect().catch((e: { code?: string; message: string }) => {
    throw new Error(`Não foi possível conectar ao PostgreSQL (${config.db.host}) como ${config.db.migrationUser} no banco ${database} (${e.code ?? e.message}). Rode "npm run db:setup" e confira o .env.`);
  });
  try {
    if (opts.reset) {
      if (config.isProd) throw new Error('--reset não é permitido em produção');
      // Apaga tabelas e funções (não o banco): os privilégios padrão do papel de aplicação continuam valendo
      await client.query(`DO $$ DECLARE r record; BEGIN
        FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
          EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.tablename);
        END LOOP;
        FOR r IN SELECT p.oid::regprocedure AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
          EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.fn);
        END LOOP;
      END $$`);
      log(`Tabelas de ${database} removidas`);
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    const { rows } = await client.query<{ version: string; checksum: string }>('SELECT version, checksum FROM schema_migrations');
    const applied = new Map(rows.map((r) => [r.version, r.checksum]));
    const dir = migrationsDir();
    const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    let count = 0;
    for (const file of files) {
      const sql = readFileSync(join(dir, file), 'utf8');
      // Soma calculada sobre LF: a mesma migração com CRLF (cópia no Windows) não conta como alterada
      const lf = sql.replace(/\r\n/g, '\n');
      const hash = (s: string) => createHash('sha256').update(s).digest('hex');
      const checksum = hash(lf);
      const accepted = new Set([checksum, hash(sql), hash(lf.replace(/\n/g, '\r\n'))]);
      const prev = applied.get(file);
      if (prev) {
        if (!accepted.has(prev)) throw new Error(`Migração ${file} foi alterada depois de aplicada`);
        continue;
      }
      log(`Aplicando ${file}...`);
      try {
        await client.query('BEGIN');
        await client.query(sql); // várias instruções num só envio (protocolo simples)
        await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [file, checksum]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      }
      count++;
    }
    log(count ? `${count} migração(ões) aplicada(s)` : 'Banco já está atualizado');
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  migrate({ reset: process.argv.includes('--reset') }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
