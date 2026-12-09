import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { CompiledQuery, Kysely, PostgresDialect, type DatabaseConnection, type Driver, type QueryCompiler, type TransactionSettings } from 'kysely';
import { Pool, types, type PoolConfig } from 'pg';
import { config } from '../config';
import { currentFamilyScope } from './scope';
import type { Database } from './types';

export const DB = Symbol('DB');
export const InjectDb = () => Inject(DB);
export type Db = Kysely<Database>;

// Convenções de leitura (o resto do código depende delas; ver types.ts):
types.setTypeParser(types.builtins.DATE, (v) => v); // DATE como 'YYYY-MM-DD', sem deslocamento de fuso
types.setTypeParser(types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString()); // '2026-10-26T14:02:11.000Z'
types.setTypeParser(types.builtins.TIMESTAMP, (v) => new Date(`${v.replace(' ', 'T')}Z`).toISOString());
types.setTypeParser(types.builtins.INT8, (v) => Number(v)); // COUNT(*), seq (BIGINT): cabem em number
// NUMERIC continua como string: sem perda de precisão em valores monetários

export function poolOptions(overrides: Partial<PoolConfig> = {}): PoolConfig {
  return {
    // Com socket Unix, o pg recebe a pasta no campo host
    host: config.db.socketPath ?? config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    max: 10,
    ssl: config.db.sslOptions,
    // Sessão em UTC: CURRENT_TIMESTAMP e as datas gravadas pela aplicação ficam no mesmo fuso
    options: '-c timezone=UTC',
    ...overrides,
  };
}

/**
 * Antes de entregar uma conexão do pool, grava nela a família da requisição
 * (`app.family_id`, lido pelas políticas de RLS; vazio = sem filtro). Fica fora de
 * transação, então vale para a sessão; cada conexão lembra o último valor gravado
 * e só refaz o set_config quando ele muda.
 */
class FamilyScopedDriver implements Driver {
  private readonly applied = new WeakMap<DatabaseConnection, string>();

  constructor(private readonly inner: Driver) {}

  init() {
    return this.inner.init();
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    const want = currentFamilyScope() ?? '';
    const conn = await this.inner.acquireConnection();
    if (this.applied.get(conn) !== want) {
      try {
        await conn.executeQuery(CompiledQuery.raw("SELECT set_config('app.family_id', $1, false)", [want]));
      } catch (e) {
        this.applied.delete(conn);
        await this.inner.releaseConnection(conn);
        throw e;
      }
      this.applied.set(conn, want);
    }
    return conn;
  }

  beginTransaction(conn: DatabaseConnection, settings: TransactionSettings) {
    return this.inner.beginTransaction(conn, settings);
  }
  commitTransaction(conn: DatabaseConnection) {
    return this.inner.commitTransaction(conn);
  }
  rollbackTransaction(conn: DatabaseConnection) {
    return this.inner.rollbackTransaction(conn);
  }
  async savepoint(conn: DatabaseConnection, name: string, compile: QueryCompiler['compileQuery']) {
    await this.inner.savepoint!(conn, name, compile);
  }
  async rollbackToSavepoint(conn: DatabaseConnection, name: string, compile: QueryCompiler['compileQuery']) {
    await this.inner.rollbackToSavepoint!(conn, name, compile);
  }
  async releaseSavepoint(conn: DatabaseConnection, name: string, compile: QueryCompiler['compileQuery']) {
    await this.inner.releaseSavepoint!(conn, name, compile);
  }
  releaseConnection(conn: DatabaseConnection) {
    return this.inner.releaseConnection(conn);
  }
  destroy() {
    return this.inner.destroy();
  }
}

class FamilyScopedPostgresDialect extends PostgresDialect {
  override createDriver(): Driver {
    return new FamilyScopedDriver(super.createDriver());
  }
}

export function createDb(overrides: Partial<PoolConfig> = {}): Db {
  return new Kysely<Database>({ dialect: new FamilyScopedPostgresDialect({ pool: new Pool(poolOptions(overrides)) }) });
}

@Global()
@Module({
  providers: [{ provide: DB, useFactory: () => createDb() }],
  exports: [DB],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DB) private readonly db: Db) {}
  async onModuleDestroy() {
    await this.db.destroy();
  }
}
