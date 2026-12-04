/**
 * Diagnóstico do PostgreSQL local: conexão, versão, codificação, fuso, privilégios mínimos e migrações.
 *   npm run db:doctor
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { config } from '../src/config';
import { fail, ok, warn } from './lib/env-file';

let problems = 0;
const bad = (m: string) => { problems++; fail(m); };
const target = config.db.socketPath ? `socket ${config.db.socketPath}` : `${config.db.host}:${config.db.port}`;

async function connect(user: string, password: string, database: string): Promise<Client | null> {
  const client = new Client({ host: config.db.socketPath ?? config.db.host, port: config.db.port, user, password, database, ssl: config.db.sslOptions });
  try {
    await client.connect();
    return client;
  } catch (e) {
    const err = e as { code?: string; message: string };
    bad(`${user} não conectou em ${target}/${database}: ${err.code ?? err.message}`);
    if (err.code === 'ECONNREFUSED') warn('Serviço do PostgreSQL parado ou em outra porta (DB_PORT).');
    if (err.code === '28P01') warn('Senha diferente da do .env? Rode novamente: npm run db:setup');
    if (err.code === '3D000') warn('Banco inexistente. Rode: npm run db:setup && npm run db:migrate');
    return null;
  }
}

async function main() {
  console.log(`\nLaço · diagnóstico do PostgreSQL local (${target})\n`);
  const app = await connect(config.db.user, config.db.password, config.db.database);
  if (app) {
    const { rows: [s] } = await app.query<{ v: string; n: number; enc: string; tz: string; ssl: string }>(
      `SELECT version() v, current_setting('server_version_num')::int n, pg_encoding_to_char(d.encoding) enc, current_setting('TimeZone') tz, current_setting('ssl') ssl
         FROM pg_database d WHERE d.datname = current_database()`);
    s.n >= 140000 ? ok(s.v.split(' on ')[0]) : bad(`${s.v}: requer 14+`);
    ok(`API conecta como ${config.db.user} no banco ${config.db.database}`);
    s.enc === 'UTF8' ? ok('Banco em UTF8') : bad(`Banco em ${s.enc}: recrie com UTF8`);
    ok(`Fuso do servidor: ${s.tz} — a API força UTC na sessão`);
    if (config.db.ssl && s.ssl !== 'on') warn('DB_SSL=true, mas o servidor não anuncia ssl=on');

    // Privilégio mínimo: o papel da API NÃO pode alterar estrutura
    try {
      await app.query('CREATE TABLE __doctor_probe (id INT)');
      await app.query('DROP TABLE __doctor_probe');
      bad(`${config.db.user} consegue criar tabelas: restrinja a SELECT/INSERT/UPDATE/DELETE (npm run db:setup corrige)`);
    } catch (e) {
      (e as { code?: string }).code === '42501' ? ok(`${config.db.user} sem permissão de DDL (privilégio mínimo)`) : bad(`Teste de DDL falhou de forma inesperada: ${(e as Error).message}`);
    }

    const files = readdirSync(join(__dirname, '..', 'db', 'migrations')).filter((f) => f.endsWith('.sql'));
    const rows = await app.query<{ version: string }>('SELECT version FROM schema_migrations').then((r) => r.rows).catch(() => [] as { version: string }[]);
    const applied = new Set(rows.map((r) => r.version));
    const pending = files.filter((f) => !applied.has(f));
    pending.length ? bad(`Migrações pendentes: ${pending.join(', ')} → npm run db:migrate`) : ok(`Migrações em dia (${files.length})`);
    if (!pending.length) {
      const { rows: [c] } = await app.query<{ u: number; f: number; t: number }>('SELECT (SELECT COUNT(*) FROM users) u, (SELECT COUNT(*) FROM families) f, (SELECT COUNT(*) FROM transactions) t');
      ok(`Dados: ${c.u} usuário(s), ${c.f} família(s), ${c.t} lançamento(s)${Number(c.u) === 0 ? ' — rode npm run db:seed para dados de demonstração' : ''}`);
    }
    await app.end();
  }

  const mig = await connect(config.db.migrationUser, config.db.migrationPassword, config.db.database);
  if (mig) {
    ok(`Migrações conectam como ${config.db.migrationUser}`);
    await mig.end();
  }
  const test = await connect(config.db.migrationUser, config.db.migrationPassword, config.db.testDatabase);
  if (test) {
    ok(`Banco de testes ${config.db.testDatabase} disponível`);
    await test.end();
  } else {
    warn(`Banco de testes ${config.db.testDatabase} indisponível (npm run db:setup)`);
    problems--; // o aviso acima já cobre; a falha de conexão não conta em dobro
  }

  console.log(problems ? `\n${problems} problema(s) encontrado(s).\n` : '\nTudo certo.\n');
  process.exit(problems ? 1 : 0);
}

main();
