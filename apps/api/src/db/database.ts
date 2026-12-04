import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool, types, type PoolConfig } from 'pg';
import { config } from '../config';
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

export function createDb(overrides: Partial<PoolConfig> = {}): Db {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: new Pool(poolOptions(overrides)) }) });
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
