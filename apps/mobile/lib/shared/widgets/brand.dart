import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../../core/theme/app_theme.dart';

/// Símbolo do Laço (casa cuja base forma um laço), nas cores do tema:
/// casa na cor de ênfase (berinjela / lilás) e laço no acento (papaia / neon), como no painel web.
/// Traçado: packages/brand/logo/laco-simbolo.svg.
class LacoSymbol extends StatelessWidget {
  const LacoSymbol({super.key, this.size = 40, this.houseColor});
  final double size;

  /// Troca a cor da casa (ex.: marca d'água discreta sobre um fundo colorido).
  final Color? houseColor;

  static const _house = 'M14 51V28L32 12L50 28V51';
  static const _knot = 'M14 51C23 51 30.5 47 34 41C37.5 35 36.5 26.5 32 26.5C27.5 26.5 26.5 35 30 41C33.5 47 41 51 50 51';

  static String _hex(Color c) => '#${(c.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}';

  @override
  Widget build(BuildContext context) {
    final c = context.laco;
    final stroke = size < 24 ? 6.5 : 5;
    String path(String d, Color color) =>
        '<path d="$d" stroke="${_hex(color)}" stroke-width="$stroke" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
    return SvgPicture.string(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${path(_house, houseColor ?? c.enfase)}${path(_knot, c.acento)}</svg>',
      width: size,
      height: size,
      semanticsLabel: 'Laço',
    );
  }
}

class LacoLogo extends StatelessWidget {
  const LacoLogo({super.key, this.size = 36});
  final double size;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          LacoSymbol(size: size),
          SizedBox(width: size * 0.25),
          Text(
            'Laço',
            style: TextStyle(fontSize: size * 0.72, fontWeight: FontWeight.w800, letterSpacing: -0.5, color: context.laco.enfase),
          ),
        ],
      );
}
