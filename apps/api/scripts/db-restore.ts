/**
 * Restaura um backup gerado por db:backup no PostgreSQL local. SUBSTITUI os dados atuais.
 *   npm run db:restore -- backups/laco-20261026-190000.sql.gz --yes
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { config } from '../src/config';
import { findTool, withPgEnv } from './lib/pg-tools';

async function main() {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file || !existsSync(file)) throw new Error('Informe o arquivo: npm run db:restore -- <arquivo.sql.gz> --yes');
  if (!process.argv.includes('--yes')) throw new Error(`Isto substitui os dados de "${config.db.database}". Repita com --yes para confirmar.`);
  if (config.isProd && !process.argv.includes('--force')) throw new Error('Em produção, use --force além de --yes.');
  const psql = findTool('psql');

  await withPgEnv(
    { user: config.db.migrationUser, password: config.db.migrationPassword, database: config.db.database, host: config.db.host, port: config.db.port, socket: config.db.socketPath, ssl: config.db.ssl, sslCa: config.db.sslCaPath },
    async (env) => {
      // Tudo numa transação (-1) e aborta no primeiro erro: ou restaura por inteiro ou nada muda.
      const child = spawn(psql, ['--quiet', '--no-psqlrc', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '-'], { env });
      let stderr = '';
      child.stderr.on('data', (d) => (stderr += d));
      const done = new Promise<number>((res) => child.on('close', res));
      const input = file.endsWith('.gz') ? [createReadStream(file), createGunzip()] : [createReadStream(file)];
      await pipeline([...input, child.stdin] as never);
      const code = await done;
      if (code !== 0) throw new Error(`psql falhou (código ${code}): ${stderr.trim()}`);
    },
  );
  console.log(`Backup restaurado em ${config.db.database}. Rode "npm run db:doctor" para conferir.`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
