/**
 * Prepara um PostgreSQL 14+ INSTALADO LOCALMENTE (sem Docker) para o Laço.
 * Idempotente: pode rodar de novo a qualquer momento.
 *
 *   npm run db:setup                  conecta como administrador (pede a senha) e cria tudo
 *   npm run db:setup -- --print-sql   só imprime o SQL (para rodar com `sudo -u postgres psql -f setup.sql`)
 *
 * Cria:
 *   - papel laco_migrator  dono dos bancos laco e laco_test (DDL) → usado só por migrações/testes/backup
 *   - papel laco_app       SELECT, INSERT, UPDATE, DELETE nas tabelas → usado pela API
 *   - bancos laco e laco_test (UTF8)
 * As senhas são geradas e gravadas no .env se estiverem vazias.
 *
 * Variáveis opcionais (ambiente ou .env): PG_ADMIN_USER (padrão postgres), PG_ADMIN_PASSWORD, PG_ADMIN_SOCKET.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline';
import { Client } from 'pg';
import { envFile, fail, ok, warn } from './lib/env-file';

const IDENT = /^[A-Za-z0-9_]{1,32}$/;
const lit = (v: string) => `'${v.replace(/'/g, "''")}'`; // standard_conforming_strings = on (padrão)

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    out._writeToOutput = (s: string) => {
      if (s.includes(question)) out.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

interface Plan { db: string; testDb: string; appUser: string; appPw: string; migUser: string; migPw: string }

/** Passos no nível do servidor (executados conectado ao banco de manutenção). */
function serverSql(c: Plan, existingDbs: Set<string> | null): string[] {
  for (const v of [c.db, c.testDb, c.appUser, c.migUser]) if (!IDENT.test(v)) throw new Error(`Nome inválido: ${v}`);
  const sql: string[] = [];
  for (const [user, pw] of [[c.migUser, c.migPw], [c.appUser, c.appPw]]) {
    sql.push(`DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = ${lit(user)}) THEN CREATE ROLE ${user} LOGIN PASSWORD ${lit(pw)};
  ELSE ALTER ROLE ${user} LOGIN PASSWORD ${lit(pw)}; END IF;
END $$;`);
  }
  // Admin não superusuário (Aiven, RDS etc.): em PG16+ só cria/transfere bancos para um dono do qual seja membro.
  // Superusuário local não precisa disso, então o GRANT só acontece quando necessário.
  sql.push(`DO $$ BEGIN
  IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AND NOT pg_has_role(current_user, ${lit(c.migUser)}, 'MEMBER') THEN
    EXECUTE format('GRANT %I TO %I', ${lit(c.migUser)}, current_user);
  END IF;
END $$;`);
  for (const db of [c.db, c.testDb]) {
    if (existingDbs === null) sql.push(`SELECT 'CREATE DATABASE ${db} OWNER ${c.migUser}' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = ${lit(db)})\\gexec`);
    else if (!existingDbs.has(db)) sql.push(`CREATE DATABASE ${db} OWNER ${c.migUser};`);
    sql.push(`ALTER DATABASE ${db} OWNER TO ${c.migUser};`);
    sql.push(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC;`);
    sql.push(`GRANT CONNECT ON DATABASE ${db} TO ${c.appUser};`);
  }
  return sql;
}

/** Passos dentro de cada banco (privilégios das tabelas, atuais e futuras). */
function databaseSql(c: Plan): string[] {
  return [
    `GRANT USAGE ON SCHEMA public TO ${c.appUser};`,
    // Tabelas criadas depois pelo migrador já nascem com o acesso certo para a API
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${c.migUser} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${c.appUser};`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${c.migUser} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${c.appUser};`,
    // Tabelas que já existem (re-execução do setup)
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${c.appUser};`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${c.appUser};`,
  ];
}

function loadCa(v?: string): string | undefined {
  if (!v) return undefined;
  if (v.includes('BEGIN CERTIFICATE')) return v.replace(/\\n/g, '\n');
  const path = [resolvePath(v), resolvePath(__dirname, '..', v), resolvePath(__dirname, '../../..', v)].find((p) => existsSync(p));
  if (!path) throw new Error(`DB_SSL_CA aponta para um arquivo inexistente: ${v}`);
  return readFileSync(path, 'utf8');
}

async function main() {
  const printOnly = process.argv.includes('--print-sql');
  const env = envFile();
  const gen = () => randomBytes(18).toString('base64url');

  const c: Plan = {
    db: env.get('DB_NAME') || 'laco',
    testDb: env.get('DB_TEST_NAME') || 'laco_test',
    appUser: env.get('DB_USER') || 'laco_app',
    appPw: env.get('DB_PASSWORD') || '',
    migUser: env.get('DB_MIGRATION_USER') || 'laco_migrator',
    migPw: env.get('DB_MIGRATION_PASSWORD') || '',
  };
  let changed = false;
  if (!c.appPw) { c.appPw = gen(); env.set('DB_PASSWORD', c.appPw); changed = true; }
  if (!c.migPw) { c.migPw = gen(); env.set('DB_MIGRATION_PASSWORD', c.migPw); changed = true; }
  if (changed) env.save();

  if (printOnly) {
    const out = [`-- Laço: preparação do PostgreSQL local (gerado por npm run db:setup -- --print-sql)`,
      `-- Rode como administrador, ex.: sudo -u postgres psql -v ON_ERROR_STOP=1 -f setup.sql`, ...serverSql(c, null)];
    for (const db of [c.db, c.testDb]) out.push(`\\connect ${db}`, ...databaseSql(c));
    console.log(out.join('\n'));
    if (changed) console.error('Senhas novas gravadas no .env.');
    return;
  }

  console.log('\nLaço · preparação do PostgreSQL\n');
  const host = process.env.PG_ADMIN_SOCKET || env.get('DB_SOCKET') || env.get('DB_HOST') || '127.0.0.1';
  const port = Number(env.get('DB_PORT') || 5432);
  const adminUser = process.env.PG_ADMIN_USER || env.get('PG_ADMIN_USER') || 'postgres';
  let adminPw = process.env.PG_ADMIN_PASSWORD ?? env.get('PG_ADMIN_PASSWORD');
  if (adminPw === undefined && process.stdin.isTTY) adminPw = await promptHidden(`Senha do administrador "${adminUser}" do PostgreSQL: `);
  const ssl = env.get('DB_SSL') === 'true' ? { rejectUnauthorized: true, ca: loadCa(env.get('DB_SSL_CA')) } : undefined;
  const connect = async (database: string) => {
    const client = new Client({ host, port, user: adminUser, password: adminPw || undefined, database, ssl });
    await client.connect();
    return client;
  };

  // Banco de manutenção: "postgres" no servidor local; serviços gerenciados (Aiven) usam "defaultdb".
  const adminDbs = [process.env.PG_ADMIN_DB || env.get('PG_ADMIN_DB') || 'postgres', 'defaultdb'];
  let admin: Client | undefined;
  for (const db of adminDbs) {
    try {
      admin = await connect(db);
      break;
    } catch (e) {
      const err = e as { code?: string; message: string };
      if (err.code === '3D000' && db !== adminDbs[adminDbs.length - 1]) continue; // banco não existe: tenta o próximo
      fail(`Não conectou como ${adminUser} em ${host}:${port}/${db}: ${err.code ?? err.message}`);
      const local = ['127.0.0.1', 'localhost', '::1'].includes(host) || host.startsWith('/');
      if (err.code === 'ECONNREFUSED') warn('O serviço do PostgreSQL está parado? Linux: sudo systemctl start postgresql');
      if (err.code === '28P01' || err.code === '28000') {
        warn(`Senha de "${adminUser}" recusada. Confira PG_ADMIN_PASSWORD no .env.`);
        if (local) warn('No Ubuntu/Debian o "postgres" usa autenticação por socket. Use: npm run db:setup -- --print-sql > setup.sql && sudo -u postgres psql -v ON_ERROR_STOP=1 -f setup.sql');
      }
      process.exit(1);
    }
  }
  if (!admin) process.exit(1);
  const { rows: [v] } = await admin.query<{ v: string; n: number; enc: string }>(`SELECT version() AS v, current_setting('server_version_num')::int AS n, pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = current_database()`);
  if (v.n < 140000) {
    fail(`PostgreSQL ${v.n} encontrado; é necessário 14 ou superior.`);
    process.exit(1);
  }
  ok(`Conectado: ${v.v.split(' on ')[0]}`);
  const existing = new Set((await admin.query<{ datname: string }>('SELECT datname FROM pg_database')).rows.map((r) => r.datname));
  for (const stmt of serverSql(c, existing)) await admin.query(stmt);
  await admin.end();
  for (const db of [c.db, c.testDb]) {
    const conn = await connect(db);
    for (const stmt of databaseSql(c)) await conn.query(stmt);
    await conn.end();
  }
  ok(`Bancos: ${c.db}, ${c.testDb}`);
  ok(`Papel da API: ${c.appUser} (somente leitura/escrita de dados)`);
  ok(`Papel de migrações: ${c.migUser} (dono dos bancos)`);
  if (changed) ok('Senhas geradas e gravadas no .env (não versionado)');
  if (v.enc !== 'UTF8') warn(`Codificação padrão do servidor = ${v.enc}. Os bancos novos herdam isso; prefira UTF8 (ver infra/postgres/README.md).`);
  console.log('\nPróximos passos: npm run db:migrate && npm run db:seed && npm run db:doctor\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
