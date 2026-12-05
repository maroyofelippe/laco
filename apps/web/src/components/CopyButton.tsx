'use client';
import { useState } from 'react';

/** Copia um texto para a área de transferência (com alternativa para navegadores sem a API). */
export function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button type="button" onClick={copy} className="btn shrink-0" aria-live="polite">
      {copied ? 'Copiado!' : label}
    </button>
  );
}
