import 'package:flutter/painting.dart';

/// Cor neutra para categoria sem cor: lilás acinzentado, visível sobre a lona e sobre o ameixa.
const semCor = Color(0xFF9A8AA6);

/// "#5B8E7D" → Color. Cor ausente/inválida usa [fallback].
Color hexColor(String? hex, {Color fallback = semCor}) {
  if (hex == null) return fallback;
  final h = hex.replaceAll('#', '');
  if (h.length != 6) return fallback;
  final v = int.tryParse(h, radix: 16);
  return v == null ? fallback : Color(0xFF000000 | v);
}
