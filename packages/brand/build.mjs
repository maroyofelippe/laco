// Gera tokens.css e laco_tokens.dart (Flutter) a partir de tokens.json.
// Dois temas (claro / escuro) com os mesmos papéis de cor: o app troca de tema sem mudar o código das telas.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('.', import.meta.url);
const t = JSON.parse(readFileSync(new URL('tokens.json', dir), 'utf8'));
const header = 'Gerado por packages/brand/build.mjs a partir de tokens.json — não edite à mão.';
const roles = Object.keys(t.roles);
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const dartColor = (hex) => `Color(0xFF${hex.slice(1).toUpperCase()})`;

for (const theme of Object.keys(t.themes)) {
  const missing = roles.filter((r) => !t.themes[theme][r]);
  if (missing.length) throw new Error(`Tema ${theme} sem as cores: ${missing.join(', ')}`);
}

// ---------- CSS (referência; o painel web mantém os valores em globals.css) ----------
const cssBlock = (sel, theme) => [
  `${sel} {`,
  ...roles.map((r) => `  --laco-${kebab(r)}: ${t.themes[theme][r]};`),
  ...t.chart[theme].map((c, i) => `  --laco-chart-${i + 1}: ${c};`),
  '}',
];
const css = [
  `/* ${header} */`,
  ...cssBlock(':root,\n[data-theme="claro"]', 'claro'),
  '',
  ...cssBlock('[data-theme="escuro"]', 'escuro'),
  '',
  ':root {',
  `  --laco-font: ${t.font.family};`,
  ...Object.entries(t.radius).map(([k, v]) => `  --laco-radius-${k}: ${v};`),
  '}',
  '',
].join('\n');
writeFileSync(new URL('tokens.css', dir), css);

// ---------- Dart ----------
const instance = (name, theme, brightness) => [
  `  static const ${name} = LacoPalette(`,
  `    brightness: Brightness.${brightness},`,
  ...roles.map((r) => `    ${r}: ${dartColor(t.themes[theme][r])},`),
  `    chart: <Color>[${t.chart[theme].map(dartColor).join(', ')}],`,
  '  );',
];
const dart = [
  `// ${header}`,
  "import 'package:flutter/material.dart';",
  '',
  `/// Paleta do Laço. ${t.rule}`,
  '///',
  '/// Use pelo tema atual: `context.laco.apoio` (ver app_theme.dart). Os dois temas têm os mesmos papéis.',
  '@immutable',
  'class LacoPalette extends ThemeExtension<LacoPalette> {',
  '  const LacoPalette({',
  '    required this.brightness,',
  ...roles.map((r) => `    required this.${r},`),
  '    required this.chart,',
  '  });',
  '',
  '  final Brightness brightness;',
  ...roles.flatMap((r) => [`  /// ${t.roles[r]}`, `  final Color ${r};`]),
  '  /// Cores de gráfico, em ordem, quando a categoria não tem cor própria.',
  '  final List<Color> chart;',
  '',
  ...instance('claro', 'claro', 'light'),
  '',
  ...instance('escuro', 'escuro', 'dark'),
  '',
  '  @override',
  '  LacoPalette copyWith({',
  '    Brightness? brightness,',
  ...roles.map((r) => `    Color? ${r},`),
  '    List<Color>? chart,',
  '  }) =>',
  '      LacoPalette(',
  '        brightness: brightness ?? this.brightness,',
  ...roles.map((r) => `        ${r}: ${r} ?? this.${r},`),
  '        chart: chart ?? this.chart,',
  '      );',
  '',
  '  @override',
  '  LacoPalette lerp(LacoPalette? other, double t) {',
  '    if (other == null) return this;',
  '    return LacoPalette(',
  '      brightness: t < 0.5 ? brightness : other.brightness,',
  ...roles.map((r) => `      ${r}: Color.lerp(${r}, other.${r}, t)!,`),
  '      chart: t < 0.5 ? chart : other.chart,',
  '    );',
  '  }',
  '}',
  '',
  'abstract final class LacoBrand {',
  `  static const name = '${t.brand.name}';`,
  `  static const tagline = '${t.brand.tagline}';`,
  `  static const promise = '${t.brand.promise}';`,
  '}',
  '',
].join('\n');
// Usado pelo app Flutter (apps/mobile); não gerar em packages/brand, que não é um pacote Dart
writeFileSync(new URL('../../apps/mobile/lib/core/theme/laco_tokens.dart', dir), dart);
console.log('tokens.css e apps/mobile/lib/core/theme/laco_tokens.dart gerados');
