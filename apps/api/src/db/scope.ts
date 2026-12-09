import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Escopo de família da requisição, aplicado pelo banco (RLS, migração 007).
 *
 * O FamilyGuard define a família depois de validar a pessoa; a partir daí, cada
 * conexão que a requisição pega do pool grava `app.family_id`, e as políticas do
 * PostgreSQL só mostram e só aceitam linhas daquela família. Sem família definida
 * (login, perfil, admin do sistema, tarefas agendadas) não há filtro.
 */
interface ScopeStore {
  familyId?: string;
}

const storage = new AsyncLocalStorage<ScopeStore>();

/** Abre o escopo de uma requisição (middleware global). */
export function runInRequestScope<T>(fn: () => T): T {
  return storage.run({}, fn);
}

/** Restringe as consultas seguintes da requisição a uma família. */
export function setFamilyScope(familyId: string) {
  const store = storage.getStore();
  if (store) store.familyId = familyId;
}

/** Família em vigor no ponto atual, se houver. */
export function currentFamilyScope(): string | undefined {
  return storage.getStore()?.familyId;
}

/**
 * Executa fora do escopo da família. Só para verificações que precisam olhar
 * outras famílias de propósito (ex.: "a pessoa já participa de outra família?").
 */
export function withoutFamilyScope<T>(fn: () => T): T {
  return storage.run({}, fn);
}
