import '@fontsource-variable/nunito-sans';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { ThemeToggle } from '@/components/ThemeToggle';
import { parseTheme, THEME_BOOT_SCRIPT, THEME_COOKIE } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Laço', template: '%s · Laço' },
  description: 'Finanças da família, em harmonia. Organizar juntos. Planejar com clareza. Viver melhor.',
  applicationName: 'Laço',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#3b1732' },
    { media: '(prefers-color-scheme: dark)', color: '#160e19' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    // Sem cookie, o script escolhe o tema pelo sistema antes da pintura; por isso o atributo pode divergir do HTML do servidor
    <html lang="pt-BR" data-theme={theme ?? undefined} suppressHydrationWarning>
      <head>{!theme && <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />}</head>
      <body>
        {children}
        <ThemeToggle />
      </body>
    </html>
  );
}
