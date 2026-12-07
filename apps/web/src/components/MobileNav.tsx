'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Barra do topo + menu hambúrguer para telas menores que `lg`.
 * A gaveta recebe o mesmo conteúdo do menu lateral (renderizado no servidor) e:
 * fecha ao navegar, ao tocar fora, com Esc ou no X; prende o foco enquanto aberta e trava a rolagem da página.
 */
export function MobileNav({ title, children }: { title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const openBtn = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) openBtn.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    closeBtn.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') return setOpen(false);
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    // Volta para o menu lateral fixo ao girar o tablet / alargar a janela
    const wide = matchMedia('(min-width: 64rem)');
    const onWide = () => wide.matches && setOpen(false);

    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  return (
    <>
      {/* pr-24 deixa livre o canto direito, onde fica o botão de tema */}
      <header className="moldura sticky top-0 z-40 flex h-14 items-center gap-1 border-b border-borda pl-1.5 pr-24 lg:hidden">
        <button
          ref={openBtn}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={open}
          aria-controls="menu-principal"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-enfase transition hover:bg-areia"
        >
          <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="min-w-0 flex-1">{title}</div>
      </header>

      <div className={`fixed inset-0 z-[60] lg:hidden ${open ? '' : 'pointer-events-none'}`}>
        <div
          onClick={() => setOpen(false)}
          aria-hidden="true"
          className={`absolute inset-0 bg-black/55 transition-opacity duration-200 motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0'}`}
        />
        <div
          ref={panel}
          id="menu-principal"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          inert={!open}
          // Tocar num link fecha a gaveta mesmo quando ele aponta para a página atual
          onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(false)}
          className={`moldura absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col overflow-y-auto border-r border-borda p-4 shadow-2xl transition-transform duration-200 ease-out motion-reduce:transition-none ${open ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <button
            ref={closeBtn}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar menu"
            className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-apoio transition hover:bg-areia hover:text-tinta"
          >
            <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          {children}
        </div>
      </div>
    </>
  );
}
