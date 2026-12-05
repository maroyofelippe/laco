import { Injectable, Logger } from '@nestjs/common';
import { InjectDb, type Db } from '../db/database';

/** Janela em que alguém conta como "online": houve requisição autenticada nesse intervalo. */
export const ONLINE_WINDOW_MS = 5 * 60_000;
/** Grava last_seen_at no máximo uma vez por minuto por usuário (evita uma escrita por requisição). */
const WRITE_EVERY_MS = 60_000;

@Injectable()
export class PresenceService {
  private readonly logger = new Logger('Presence');
  private readonly lastWrite = new Map<string, number>();
  constructor(@InjectDb() private readonly db: Db) {}

  /** Registra atividade sem atrasar a requisição; falhas só vão para o log. */
  touch(userId: string) {
    const now = Date.now();
    if (now - (this.lastWrite.get(userId) ?? 0) < WRITE_EVERY_MS) return;
    this.lastWrite.set(userId, now);
    if (this.lastWrite.size > 10_000) this.lastWrite.clear();
    this.db
      .updateTable('users')
      .set({ last_seen_at: new Date(now).toISOString() })
      .where('id', '=', userId)
      .execute()
      .catch((err) => this.logger.warn({ err }, 'Falha ao registrar presença'));
  }
}
