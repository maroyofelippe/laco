// Gerado por packages/brand/build.mjs a partir de tokens.json — não edite à mão.
import 'package:flutter/material.dart';

/// Paleta do Laço. 60 / 30 / 10. Claro: Lona de Algodão (60%), Tinta Berinjela (30%), Laranja Papaia (10%). Escuro: Preto Ameixa (60%), Lilás Tatuagem (30%), Verde Neon (10%).
///
/// Use pelo tema atual: `context.laco.apoio` (ver app_theme.dart). Os dois temas têm os mesmos papéis.
@immutable
class LacoPalette extends ThemeExtension<LacoPalette> {
  const LacoPalette({
    required this.brightness,
    required this.fundo,
    required this.superficie,
    required this.campo,
    required this.areia,
    required this.borda,
    required this.tinta,
    required this.apoio,
    required this.enfase,
    required this.enfaseSuave,
    required this.enfaseBorda,
    required this.destaque,
    required this.sobreDestaque,
    required this.sobreDestaqueApoio,
    required this.destaqueRotulo,
    required this.acento,
    required this.acentoForte,
    required this.sobreAcento,
    required this.acentoTexto,
    required this.receita,
    required this.despesa,
    required this.receitaClaro,
    required this.despesaClaro,
    required this.alerta,
    required this.alertaClaro,
    required this.alertaTexto,
    required this.chart,
  });

  final Brightness brightness;
  /// 60% · Fundo das telas (Lona de Algodão / Preto Ameixa).
  final Color fundo;
  /// Cartões e painéis.
  final Color superficie;
  /// Fundo dos campos de formulário.
  final Color campo;
  /// Fundos secundários, trilhos de progresso, chips neutros.
  final Color areia;
  /// Bordas e divisórias.
  final Color borda;
  /// Texto principal.
  final Color tinta;
  /// Textos secundários e rótulos (AA sobre fundo e cartão).
  final Color apoio;
  /// 30% · Títulos, ícones, navegação ativa (Tinta Berinjela / Lilás Tatuagem).
  final Color enfase;
  /// Fundo suave da ênfase: chip selecionado, avatar, indicador da barra inferior.
  final Color enfaseSuave;
  /// Borda suave da ênfase.
  final Color enfaseBorda;
  /// Cartão em destaque, preenchido com a cor dos 30%.
  final Color destaque;
  /// Texto sobre o cartão em destaque.
  final Color sobreDestaque;
  /// Texto secundário sobre o cartão em destaque.
  final Color sobreDestaqueApoio;
  /// Rótulo do cartão em destaque (papaia no claro; no escuro o neon não tem contraste sobre o lilás).
  final Color destaqueRotulo;
  /// 10% · Só ação e estado: botão principal, contadores, indicadores (Laranja Papaia / Verde Neon). Preenchimento.
  final Color acento;
  /// Acento pressionado.
  final Color acentoForte;
  /// Texto e ícone sobre o acento.
  final Color sobreAcento;
  /// Acento como texto sobre fundo/cartão (no claro, papaia escurecido para AA).
  final Color acentoTexto;
  /// Valores de entrada / dentro do combinado.
  final Color receita;
  /// Valores de saída e 'acima do combinado'.
  final Color despesa;
  /// Fundo de selo/mensagem de receita ou sucesso.
  final Color receitaClaro;
  /// Fundo de mensagens de erro e 'acima do combinado'.
  final Color despesaClaro;
  /// 'Perto do combinado': barras, bolinhas e bordas de aviso.
  final Color alerta;
  /// Fundo de avisos.
  final Color alertaClaro;
  /// Texto de avisos (AA sobre alertaClaro e sobre o fundo).
  final Color alertaTexto;
  /// Cores de gráfico, em ordem, quando a categoria não tem cor própria.
  final List<Color> chart;

  static const claro = LacoPalette(
    brightness: Brightness.light,
    fundo: Color(0xFFF2ECE1),
    superficie: Color(0xFFFBF8F3),
    campo: Color(0xFFFFFDF9),
    areia: Color(0xFFEBE1D5),
    borda: Color(0xFFE2D4C7),
    tinta: Color(0xFF3B1732),
    apoio: Color(0xFF765A6D),
    enfase: Color(0xFF4A1E3F),
    enfaseSuave: Color(0xFFE8DCDD),
    enfaseBorda: Color(0xFFD8C2CD),
    destaque: Color(0xFF4A1E3F),
    sobreDestaque: Color(0xFFFBEFEA),
    sobreDestaqueApoio: Color(0xFFCDB3C4),
    destaqueRotulo: Color(0xFFF7873A),
    acento: Color(0xFFF7873A),
    acentoForte: Color(0xFFE8721F),
    sobreAcento: Color(0xFF2B0F24),
    acentoTexto: Color(0xFFA3470B),
    receita: Color(0xFF0B6B52),
    despesa: Color(0xFFB3203F),
    receitaClaro: Color(0xFFD5EFE4),
    despesaClaro: Color(0xFFF9D9DF),
    alerta: Color(0xFFE0961F),
    alertaClaro: Color(0xFFFBE3B8),
    alertaTexto: Color(0xFF6E4300),
    chart: <Color>[Color(0xFF4A1E3F), Color(0xFFF7873A), Color(0xFF5B8E7D), Color(0xFFB5643F), Color(0xFF3E6F8E), Color(0xFF8A6FA3), Color(0xFFC98E2B), Color(0xFF7F958C), Color(0xFF9C4E63), Color(0xFF6B8F3E), Color(0xFF2F6F6A), Color(0xFFB08A5A)],
  );

  static const escuro = LacoPalette(
    brightness: Brightness.dark,
    fundo: Color(0xFF1D1320),
    superficie: Color(0xFF271A2B),
    campo: Color(0xFF2F2134),
    areia: Color(0xFF33243A),
    borda: Color(0xFF3D2C46),
    tinta: Color(0xFFEFE6F5),
    apoio: Color(0xFFA991C3),
    enfase: Color(0xFFCBB1EC),
    enfaseSuave: Color(0xFF382942),
    enfaseBorda: Color(0xFF574266),
    destaque: Color(0xFFB89BDB),
    sobreDestaque: Color(0xFF1D1320),
    sobreDestaqueApoio: Color(0xFF42305A),
    destaqueRotulo: Color(0xFF1D1320),
    acento: Color(0xFF39FF14),
    acentoForte: Color(0xFF2EE00F),
    sobreAcento: Color(0xFF10200C),
    acentoTexto: Color(0xFF39FF14),
    receita: Color(0xFF5EE6A8),
    despesa: Color(0xFFFF8FA5),
    receitaClaro: Color(0xFF15362A),
    despesaClaro: Color(0xFF3E1A26),
    alerta: Color(0xFFF2B04A),
    alertaClaro: Color(0xFF3B2B12),
    alertaTexto: Color(0xFFF6CD85),
    chart: <Color>[Color(0xFFCBB1EC), Color(0xFFF7873A), Color(0xFF7FC8B0), Color(0xFFE59A73), Color(0xFF7FB0D1), Color(0xFFE8C15E), Color(0xFFD98BA0), Color(0xFFA9C77A), Color(0xFF6FC2BB), Color(0xFFD9B98C), Color(0xFFAFC2BA), Color(0xFF9FD8FF)],
  );

  @override
  LacoPalette copyWith({
    Brightness? brightness,
    Color? fundo,
    Color? superficie,
    Color? campo,
    Color? areia,
    Color? borda,
    Color? tinta,
    Color? apoio,
    Color? enfase,
    Color? enfaseSuave,
    Color? enfaseBorda,
    Color? destaque,
    Color? sobreDestaque,
    Color? sobreDestaqueApoio,
    Color? destaqueRotulo,
    Color? acento,
    Color? acentoForte,
    Color? sobreAcento,
    Color? acentoTexto,
    Color? receita,
    Color? despesa,
    Color? receitaClaro,
    Color? despesaClaro,
    Color? alerta,
    Color? alertaClaro,
    Color? alertaTexto,
    List<Color>? chart,
  }) =>
      LacoPalette(
        brightness: brightness ?? this.brightness,
        fundo: fundo ?? this.fundo,
        superficie: superficie ?? this.superficie,
        campo: campo ?? this.campo,
        areia: areia ?? this.areia,
        borda: borda ?? this.borda,
        tinta: tinta ?? this.tinta,
        apoio: apoio ?? this.apoio,
        enfase: enfase ?? this.enfase,
        enfaseSuave: enfaseSuave ?? this.enfaseSuave,
        enfaseBorda: enfaseBorda ?? this.enfaseBorda,
        destaque: destaque ?? this.destaque,
        sobreDestaque: sobreDestaque ?? this.sobreDestaque,
        sobreDestaqueApoio: sobreDestaqueApoio ?? this.sobreDestaqueApoio,
        destaqueRotulo: destaqueRotulo ?? this.destaqueRotulo,
        acento: acento ?? this.acento,
        acentoForte: acentoForte ?? this.acentoForte,
        sobreAcento: sobreAcento ?? this.sobreAcento,
        acentoTexto: acentoTexto ?? this.acentoTexto,
        receita: receita ?? this.receita,
        despesa: despesa ?? this.despesa,
        receitaClaro: receitaClaro ?? this.receitaClaro,
        despesaClaro: despesaClaro ?? this.despesaClaro,
        alerta: alerta ?? this.alerta,
        alertaClaro: alertaClaro ?? this.alertaClaro,
        alertaTexto: alertaTexto ?? this.alertaTexto,
        chart: chart ?? this.chart,
      );

  @override
  LacoPalette lerp(LacoPalette? other, double t) {
    if (other == null) return this;
    return LacoPalette(
      brightness: t < 0.5 ? brightness : other.brightness,
      fundo: Color.lerp(fundo, other.fundo, t)!,
      superficie: Color.lerp(superficie, other.superficie, t)!,
      campo: Color.lerp(campo, other.campo, t)!,
      areia: Color.lerp(areia, other.areia, t)!,
      borda: Color.lerp(borda, other.borda, t)!,
      tinta: Color.lerp(tinta, other.tinta, t)!,
      apoio: Color.lerp(apoio, other.apoio, t)!,
      enfase: Color.lerp(enfase, other.enfase, t)!,
      enfaseSuave: Color.lerp(enfaseSuave, other.enfaseSuave, t)!,
      enfaseBorda: Color.lerp(enfaseBorda, other.enfaseBorda, t)!,
      destaque: Color.lerp(destaque, other.destaque, t)!,
      sobreDestaque: Color.lerp(sobreDestaque, other.sobreDestaque, t)!,
      sobreDestaqueApoio: Color.lerp(sobreDestaqueApoio, other.sobreDestaqueApoio, t)!,
      destaqueRotulo: Color.lerp(destaqueRotulo, other.destaqueRotulo, t)!,
      acento: Color.lerp(acento, other.acento, t)!,
      acentoForte: Color.lerp(acentoForte, other.acentoForte, t)!,
      sobreAcento: Color.lerp(sobreAcento, other.sobreAcento, t)!,
      acentoTexto: Color.lerp(acentoTexto, other.acentoTexto, t)!,
      receita: Color.lerp(receita, other.receita, t)!,
      despesa: Color.lerp(despesa, other.despesa, t)!,
      receitaClaro: Color.lerp(receitaClaro, other.receitaClaro, t)!,
      despesaClaro: Color.lerp(despesaClaro, other.despesaClaro, t)!,
      alerta: Color.lerp(alerta, other.alerta, t)!,
      alertaClaro: Color.lerp(alertaClaro, other.alertaClaro, t)!,
      alertaTexto: Color.lerp(alertaTexto, other.alertaTexto, t)!,
      chart: t < 0.5 ? chart : other.chart,
    );
  }
}

abstract final class LacoBrand {
  static const name = 'Laço';
  static const tagline = 'Finanças da família, em harmonia.';
  static const promise = 'Organizar juntos. Planejar com clareza. Viver melhor.';
}
