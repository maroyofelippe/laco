import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

/** Localiza pg_dump/psql no PATH, em PG_BIN_DIR ou nas pastas padrão de instalação. */
export function findTool(name: 'psql' | 'pg_dump'): string {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const dirs = [process.env.PG_BIN_DIR].filter(Boolean) as string[];
  for (const d of dirs) if (existsSync(join(d, exe))) return join(d, exe);
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [exe], { encoding: 'utf8' });
  if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.split(/\r?\n/)[0].trim();
  const candidates = [
    ...[18, 17, 16, 15, 14].map((v) => `C:\\Program Files\\PostgreSQL\\${v}\\bin\\${exe}`),
    ...[18, 17, 16, 15, 14].map((v) => `/usr/lib/postgresql/${v}/bin/${name}`),
    `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`,
  ];
  const found = candidates.find((c) => existsSync(c));
  if (found) return found;
  throw new Error(`"${name}" não encontrado. Adicione a pasta bin do PostgreSQL ao PATH ou defina PG_BIN_DIR no .env.`);
}

export interface PgConn { user: string; password: string; database: string; host?: string; port?: number; socket?: string; ssl?: boolean; sslCa?: string }

/**
 * Variáveis de ambiente libpq + arquivo de senhas temporário (0600): a senha não aparece na
 * linha de comando nem na lista de processos. O arquivo é removido ao final.
 */
export async function withPgEnv<T>(c: PgConn, fn: (env: NodeJS.ProcessEnv) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'laco-'));
  const passfile = join(dir, 'pgpass');
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
  const host = c.socket ?? c.host ?? '127.0.0.1';
  writeFileSync(passfile, `${esc(host)}:${c.port ?? 5432}:${esc(c.database)}:${esc(c.user)}:${esc(c.password)}\n`, { mode: 0o600 });
  const env: NodeJS.ProcessEnv = {
    ...process.env, PGHOST: host, PGPORT: String(c.port ?? 5432), PGUSER: c.user, PGDATABASE: c.database,
    PGPASSFILE: passfile, PGCLIENTENCODING: 'UTF8',
  };
  delete env.PGPASSWORD;
  if (c.ssl && !c.socket) {
    env.PGSSLMODE = c.sslCa ? 'verify-full' : 'require';
    if (c.sslCa) env.PGSSLROOTCERT = c.sslCa;
  }
  try {
    return await fn(env); // aguarda o processo terminar antes de apagar o arquivo
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
