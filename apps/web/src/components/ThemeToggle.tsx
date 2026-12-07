'use client';
import { useEffect, useState } from 'react';
import { THEME_COOKIE, THEME_MAX_AGE, type Theme } from '@/lib/theme';

/**
 * Interruptor claro/escuro, fixo no canto superior direito de todas as telas.
 * O botão tem fundo próprio para ficar legível sobre qualquer área (lona, berinjela, ameixa).
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'escuro' ? 'escuro' : 'claro');
  }, []);

  function toggle() {
    const next: Theme = theme === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_MAX_AGE}; samesite=lax`;
    setTheme(next);
  }

  const dark = theme === 'escuro';
  const label = dark ? 'Mudar para o tema claro' : 'Mudar para o tema escuro';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Tema escuro"
      title={label}
      onClick={toggle}
      // Antes de montar ainda não sabemos o tema escolhido pelo script: esconde o botão para não mostrar o estado errado
      className={`fixed right-3 top-2 z-50 inline-flex h-10 w-[4.5rem] items-center rounded-full border border-borda bg-superficie p-1 shadow-[0_2px_10px_rgb(0_0_0/0.18)] transition-opacity ${theme ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Trilho com os dois ícones; o botão deslizante (acento, os 10%) cobre o ícone do tema atual */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-1 flex items-center justify-between px-[7px] text-apoio">
        <SunIcon />
        <MoonIcon />
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-acento text-sobre-acento shadow-sm transition-transform duration-200 motion-reduce:transition-none ${dark ? 'translate-x-[30px]' : 'translate-x-0'}`}
      >
        {dark ? <MoonIcon /> : <SunIcon />}
      </span>
    </button>
  );
}

function SunIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  );
}
