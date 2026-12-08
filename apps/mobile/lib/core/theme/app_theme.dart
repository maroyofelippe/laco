import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';

import 'laco_tokens.dart';

/// Paleta do tema atual: `context.laco.apoio`, `context.laco.enfase`...
extension LacoThemeContext on BuildContext {
  LacoPalette get laco => Theme.of(this).extension<LacoPalette>() ?? LacoPalette.claro;
}

/// Temas do app a partir dos tokens da marca (packages/brand/tokens.json), regra 60 / 30 / 10:
///   claro  → Lona de Algodão (fundo), Tinta Berinjela (títulos, ícones, destaque), Laranja Papaia (ação);
///   escuro → Preto Ameixa (fundo), Lilás Tatuagem (títulos, ícones, destaque), Verde Neon (ação).
/// O acento (papaia / neon) é só preenchimento de ação e estado; como texto, use `acentoTexto`.
abstract final class AppTheme {
  static ThemeData light() => _build(LacoPalette.claro);
  static ThemeData dark() => _build(LacoPalette.escuro);

  static ThemeData _build(LacoPalette c) {
    final dark = c.brightness == Brightness.dark;
    final scheme = ColorScheme(
      brightness: c.brightness,
      primary: c.enfase,
      onPrimary: c.fundo,
      primaryContainer: c.enfaseSuave,
      onPrimaryContainer: c.enfase,
      secondary: c.acento,
      onSecondary: c.sobreAcento,
      secondaryContainer: c.enfaseSuave,
      onSecondaryContainer: c.enfase,
      tertiary: c.receita,
      onTertiary: c.superficie,
      error: c.despesa,
      onError: c.superficie,
      errorContainer: c.despesaClaro,
      onErrorContainer: c.despesa,
      surface: c.superficie,
      onSurface: c.tinta,
      onSurfaceVariant: c.apoio,
      surfaceContainerLowest: c.campo,
      surfaceContainerLow: c.superficie,
      surfaceContainer: c.superficie,
      surfaceContainerHigh: c.superficie,
      surfaceContainerHighest: c.areia,
      outline: c.borda,
      outlineVariant: c.areia,
      inverseSurface: c.tinta,
      onInverseSurface: c.fundo,
    );

    final base = ThemeData(useMaterial3: true, colorScheme: scheme, scaffoldBackgroundColor: c.fundo, extensions: [c]);
    final text = GoogleFonts.nunitoSansTextTheme(base.textTheme).apply(bodyColor: c.tinta, displayColor: c.enfase);
    OutlineInputBorder border(Color color, [double w = 1]) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: color, width: w));
    final overlay = (dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: c.superficie,
      systemNavigationBarIconBrightness: dark ? Brightness.light : Brightness.dark,
    );

    return base.copyWith(
      textTheme: text.copyWith(
        headlineSmall: text.headlineSmall?.copyWith(fontWeight: FontWeight.w700, color: c.enfase),
        titleLarge: text.titleLarge?.copyWith(fontWeight: FontWeight.w700, color: c.enfase),
        titleMedium: text.titleMedium?.copyWith(fontWeight: FontWeight.w700),
        labelLarge: text.labelLarge?.copyWith(fontWeight: FontWeight.w700),
      ),
      dividerColor: c.borda,
      appBarTheme: AppBarTheme(
        backgroundColor: c.fundo,
        foregroundColor: c.enfase,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        systemOverlayStyle: overlay,
      ),
      // Ação principal: o único acento grande da tela (igual ao botão principal do painel web)
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: c.acento,
          foregroundColor: c.sobreAcento,
          disabledBackgroundColor: c.areia,
          disabledForegroundColor: c.apoio,
          minimumSize: const Size(64, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: text.labelLarge?.copyWith(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: c.enfase,
          minimumSize: const Size(64, 48),
          side: BorderSide(color: c.borda),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: text.labelLarge?.copyWith(fontWeight: FontWeight.w700),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: c.enfase, textStyle: text.labelLarge?.copyWith(fontWeight: FontWeight.w700)),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: c.campo,
        labelStyle: TextStyle(color: c.apoio),
        floatingLabelStyle: TextStyle(color: c.enfase),
        hintStyle: TextStyle(color: c.apoio),
        helperStyle: TextStyle(color: c.apoio),
        prefixIconColor: c.apoio,
        suffixIconColor: c.apoio,
        border: border(c.borda),
        enabledBorder: border(c.borda),
        focusedBorder: border(c.enfase, 2),
        errorBorder: border(c.despesa),
        focusedErrorBorder: border(c.despesa, 2),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: c.superficie,
        selectedColor: c.enfaseSuave,
        side: BorderSide(color: c.borda),
        labelStyle: TextStyle(color: c.tinta, fontWeight: FontWeight.w600),
        checkmarkColor: c.enfase,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.superficie,
        indicatorColor: c.enfaseSuave,
        surfaceTintColor: Colors.transparent,
        height: 68,
        iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? c.enfase : c.apoio)),
        labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
              fontSize: 12,
              fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
              color: s.contains(WidgetState.selected) ? c.enfase : c.apoio,
            )),
      ),
      tabBarTheme: TabBarThemeData(labelColor: c.enfase, unselectedLabelColor: c.apoio, indicatorColor: c.acento, dividerColor: c.borda),
      floatingActionButtonTheme: FloatingActionButtonThemeData(backgroundColor: c.acento, foregroundColor: c.sobreAcento),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: c.enfase, linearTrackColor: c.areia),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.sobreAcento : c.apoio),
        trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.acento : c.areia),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.enfase : null),
        checkColor: WidgetStatePropertyAll(c.fundo),
      ),
      dialogTheme: DialogThemeData(backgroundColor: c.superficie, surfaceTintColor: Colors.transparent),
      bottomSheetTheme: BottomSheetThemeData(backgroundColor: c.superficie, surfaceTintColor: Colors.transparent),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.tinta,
        contentTextStyle: TextStyle(color: c.fundo),
        actionTextColor: dark ? c.fundo : c.acento,
      ),
    );
  }

  /// Campos de formulário. As cores vêm do inputDecorationTheme acima, então valem para os dois temas.
  /// Padding de telas roláveis abertas por cima (sem a barra de navegação do app): soma a área da
  /// barra de gestos do Android, que com o desenho de borda a borda (Android 15+) cobre o fim da lista.
  static EdgeInsets page(BuildContext context, [double all = 16, double top = -1]) =>
      EdgeInsets.fromLTRB(all, top < 0 ? all : top, all, all + MediaQuery.paddingOf(context).bottom);

  static InputDecoration input(String label, {String? hint, Widget? prefix, Widget? suffix, String? helper}) =>
      InputDecoration(labelText: label, hintText: hint, helperText: helper, prefixIcon: prefix, suffixIcon: suffix);
}
