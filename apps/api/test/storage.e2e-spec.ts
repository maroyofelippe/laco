import './storage-db.env';
import type { INestApplication } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { today } from '../src/common/util';
import { config } from '../src/config';
import { DB, type Db } from '../src/db/database';
import { makeStatementPdf } from './fixtures/make-pdf';
import { api, bootApp, register, setupFamily } from './helpers';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c40000000049454e44ae426082', 'hex');

describe('Produção no Render: arquivos no PostgreSQL e mensagens em português', () => {
  let app: INestApplication;
  let db: Db;
  beforeAll(async () => {
    app = await bootApp();
    db = app.get<Db>(DB);
  });
  afterAll(async () => {
    await app.close();
    // As suítes rodam no mesmo processo (--runInBand): não deixa o driver vazar para as próximas
    delete process.env.STORAGE_DRIVER;
  });

  it('usa o PostgreSQL como armazenamento quando STORAGE_DRIVER=db', () => {
    expect(config.storageDriver).toBe('db');
  });

  it('grava a foto da nota no banco (não no disco), baixa os mesmos bytes e apaga ao remover', async () => {
    const s = await register(app, 'Blob');
    const f = await setupFamily(app, s);
    const t = (await api(app, s).post(`/families/${f.familyId}/transactions`).send({ type: 'EXPENSE', amount: '42.00', description: 'Padaria', categoryId: f.cat('Mercado'), accountId: f.accountId, occurredOn: today() }).expect(201)).body;
    const up = (await api(app, s).post(`/families/${f.familyId}/transactions/${t.id}/attachments`).attach('file', PNG, 'nota.png').expect(201)).body;

    const file = await db.selectFrom('files').select(['storage_bucket', 'storage_key', 'status']).where('id', '=', up.id).executeTakeFirstOrThrow();
    expect(file.storage_bucket).toBe('db');
    const blob = await db.selectFrom('file_blobs').select('data').where('storage_key', '=', file.storage_key).executeTakeFirstOrThrow();
    expect(Buffer.compare(blob.data, PNG)).toBe(0);
    expect(existsSync(join(config.storageDir, file.storage_key))).toBe(false);

    const dl = await api(app, s).get(`/families/${f.familyId}/files/${up.id}/content`).expect(200);
    expect(dl.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(dl.body as Buffer, PNG)).toBe(0);

    await api(app, s).delete(`/families/${f.familyId}/transactions/${t.id}/attachments/${up.id}`).expect(204);
    expect(await db.selectFrom('file_blobs').select('storage_key').where('storage_key', '=', file.storage_key).executeTakeFirst()).toBeUndefined();
    await api(app, s).get(`/families/${f.familyId}/files/${up.id}/content`).expect(404);
  });

  it('guarda o PDF do extrato importado no banco', async () => {
    const s = await register(app, 'BlobPdf');
    const f = await setupFamily(app, s);
    const pdf = await makeStatementPdf([`05/10|IFOOD *RESTAURANTE|R$ 58,90`, `07/10|UBER TRIP|23,45`], { header: ['Fatura Cartão Exemplo', `Vencimento: 10/11/2026`] });
    const imp = (await api(app, s).post(`/families/${f.familyId}/imports`).field('sourceType', 'CARD_STATEMENT').field('targetCardId', f.cardId).attach('file', pdf, 'fatura.pdf').expect(201)).body;
    const row = await db
      .selectFrom('import_batches as b')
      .innerJoin('files as fl', 'fl.id', 'b.file_id')
      .select(['fl.storage_bucket', 'fl.storage_key', 'fl.size_bytes'])
      .where('b.id', '=', imp.id)
      .executeTakeFirstOrThrow();
    expect(row.storage_bucket).toBe('db');
    const blob = await db.selectFrom('file_blobs').select('data').where('storage_key', '=', row.storage_key).executeTakeFirstOrThrow();
    expect(blob.data.length).toBe(row.size_bytes);
  });

  it('responde 404 (não erro 500) quando o conteúdo de um arquivo antigo se perdeu', async () => {
    const s = await register(app, 'Perdido');
    const f = await setupFamily(app, s);
    const t = (await api(app, s).post(`/families/${f.familyId}/transactions`).send({ type: 'EXPENSE', amount: '10.00', description: 'Café', categoryId: f.cat('Mercado'), accountId: f.accountId, occurredOn: today() }).expect(201)).body;
    const up = (await api(app, s).post(`/families/${f.familyId}/transactions/${t.id}/attachments`).attach('file', PNG, 'nota.png').expect(201)).body;
    // Simula um arquivo gravado no disco do Render antes desta mudança e apagado num redeploy
    await db.updateTable('files').set({ storage_bucket: 'local', storage_key: `families/${f.familyId}/receipts/sumiu.png` }).where('id', '=', up.id).execute();
    await api(app, s).get(`/families/${f.familyId}/files/${up.id}/content`).expect(404);
  });

  it('devolve as mensagens de validação em português, mantendo as mensagens próprias dos DTOs', async () => {
    const r = await api(app).post('/auth/register').send({ name: 'X', email: 'invalido', password: '123', extra: 1 }).expect(400);
    const msg = (field: string) => r.body.errors.find((e: { field: string }) => e.field === field)?.message;
    expect(msg('email')).toBe('deve ser um e-mail válido');
    expect(msg('extra')).toBe('não é um campo aceito');
    expect(msg('password')).toMatch(/^deve ter pelo menos \d+ caracteres$/);
    expect(JSON.stringify(r.body.errors)).not.toMatch(/must|should/);

    const s = await register(app, 'Valida');
    const f = await setupFamily(app, s);
    const bad = await api(app, s).post(`/families/${f.familyId}/transactions`).send({ type: 'EXPENSE', amount: 'abc', categoryId: f.cat('Mercado'), accountId: f.accountId, occurredOn: today() }).expect(400);
    const amount = bad.body.errors.find((e: { field: string }) => e.field === 'amount')?.message as string;
    expect(amount.startsWith('amount ')).toBe(true); // mensagem própria do DTO, não traduzida
  });
});
