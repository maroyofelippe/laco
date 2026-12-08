import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:laco/core/theme/laco_tokens.dart';

/// Contraste WCAG entre duas cores (1 a 21).
double contrast(Color a, Color b) {
  double lum(Color c) {
    double ch(double v) => v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  final la = lum(a), lb = lum(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  test('tokens da marca estão definidos', () {
    expect(LacoBrand.name, 'Laço');
    expect(LacoPalette.claro.chart, isNotEmpty);
    expect(LacoPalette.escuro.chart.length, LacoPalette.claro.chart.length);
  });

  test('temas usam as cores pedidas (60/30/10)', () {
    expect(LacoPalette.claro.fundo, const Color(0xFFF2ECE1)); // Lona de Algodão
    expect(LacoPalette.claro.enfase, const Color(0xFF4A1E3F)); // Tinta Berinjela
    expect(LacoPalette.claro.acento, const Color(0xFFF7873A)); // Laranja Papaia
    expect(LacoPalette.escuro.fundo, const Color(0xFF1D1320)); // Preto Ameixa
    expect(LacoPalette.escuro.destaque, const Color(0xFFB89BDB)); // Lilás Tatuagem
    expect(LacoPalette.escuro.acento, const Color(0xFF39FF14)); // Verde Neon
  });

  for (final (nome, c) in [('claro', LacoPalette.claro), ('escuro', LacoPalette.escuro)]) {
    test('tema $nome: textos com contraste AA (4,5:1)', () {
      final pares = <String, (Color, Color)>{
        'tinta/fundo': (c.tinta, c.fundo),
        'tinta/superficie': (c.tinta, c.superficie),
        'apoio/fundo': (c.apoio, c.fundo),
        'apoio/superficie': (c.apoio, c.superficie),
        'apoio/enfaseSuave': (c.apoio, c.enfaseSuave),
        'enfase/fundo': (c.enfase, c.fundo),
        'enfase/enfaseSuave': (c.enfase, c.enfaseSuave),
        'receita/superficie': (c.receita, c.superficie),
        'despesa/superficie': (c.despesa, c.superficie),
        'receita/receitaClaro': (c.receita, c.receitaClaro),
        'despesa/despesaClaro': (c.despesa, c.despesaClaro),
        'alertaTexto/alertaClaro': (c.alertaTexto, c.alertaClaro),
        'acentoTexto/superficie': (c.acentoTexto, c.superficie),
        'sobreAcento/acento': (c.sobreAcento, c.acento),
        'sobreDestaque/destaque': (c.sobreDestaque, c.destaque),
        'sobreDestaqueApoio/destaque': (c.sobreDestaqueApoio, c.destaque),
        'destaqueRotulo/destaque': (c.destaqueRotulo, c.destaque),
      };
      for (final e in pares.entries) {
        expect(contrast(e.value.$1, e.value.$2), greaterThanOrEqualTo(4.5), reason: '${e.key} no tema $nome');
      }
    });
  }
}
