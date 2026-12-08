import { Injectable } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { config } from '../config';
import { InjectDb, type Db } from '../db/database';

export type StorageBucket = 'local' | 'db';

/**
 * Armazenamento de arquivos, sem servir nada diretamente: todo download passa pela API com autorização.
 *
 * Dois destinos (STORAGE_DRIVER, ver config.ts):
 * - 'db'    → tabela file_blobs no PostgreSQL (produção: o disco do Render é apagado a cada deploy);
 * - 'local' → pasta STORAGE_DIR (desenvolvimento e testes).
 *
 * Arquivos NOVOS vão para o destino configurado (`bucket`, gravado em files.storage_bucket).
 * Leitura e remoção usam o bucket gravado em cada arquivo, então trocar de destino não quebra os antigos.
 */
@Injectable()
export class StorageService {
  readonly bucket: StorageBucket = config.storageDriver;
  private readonly root = resolve(config.storageDir);

  constructor(@InjectDb() private readonly db: Db) {}

  private checkKey(key: string) {
    if (!/^[a-z0-9/_.-]+$/i.test(key) || key.includes('..') || key.length > 512) throw new Error('Chave de arquivo inválida');
  }

  private path(key: string) {
    this.checkKey(key);
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('Chave fora do diretório de armazenamento');
    return p;
  }

  /** Grava no destino configurado e devolve o bucket a registrar em files.storage_bucket. */
  async put(key: string, data: Buffer): Promise<StorageBucket> {
    if (this.bucket === 'db') {
      this.checkKey(key);
      await this.db
        .insertInto('file_blobs')
        .values({ storage_key: key, data })
        .onConflict((oc) => oc.column('storage_key').doUpdateSet({ data }))
        .execute();
    } else {
      const p = this.path(key);
      await mkdir(dirname(p), { recursive: true, mode: 0o700 });
      await writeFile(p, data, { mode: 0o600 });
    }
    return this.bucket;
  }

  /** Conteúdo do arquivo, ou null se não existir mais (ex.: arquivo em disco perdido num redeploy). */
  async read(bucket: string, key: string): Promise<Readable | null> {
    if (bucket === 'db') {
      this.checkKey(key);
      const row = await this.db.selectFrom('file_blobs').select('data').where('storage_key', '=', key).executeTakeFirst();
      return row ? Readable.from([row.data]) : null;
    }
    const p = this.path(key);
    return existsSync(p) ? createReadStream(p) : null;
  }

  async remove(bucket: string, key: string) {
    if (bucket === 'db') {
      this.checkKey(key);
      await this.db.deleteFrom('file_blobs').where('storage_key', '=', key).execute();
    } else {
      await rm(this.path(key), { force: true });
    }
  }
}

/** Confere o tipo real pelo conteúdo (magic bytes), sem confiar na extensão nem no Content-Type. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}
