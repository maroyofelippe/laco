/** Tema visual do painel. Guardado num cookie para o servidor já renderizar a página no tema certo (sem "piscar"). */
export type Theme = 'claro' | 'escuro';
export const THEME_COOKIE = 'laco_tema';
export const THEME_MAX_AGE = 60 * 60 * 24 * 365;

export function parseTheme(v: string | undefined): Theme | null {
  return v === 'claro' || v === 'escuro' ? v : null;
}

/**
 * Roda antes da primeira pintura quando ainda não há escolha salva: segue a preferência do sistema.
 * Mantido curto e sem dependências porque vai inline no <head>.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;if(!d.dataset.theme){d.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'escuro':'claro'}}catch(e){}})();`;
