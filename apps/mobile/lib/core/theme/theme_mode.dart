import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers.dart';

/// Tema escolhido pela pessoa: segue o sistema (padrão), claro ou escuro. Guardado no aparelho.
class ThemeModeController extends Notifier<ThemeMode> {
  static const _key = 'app.tema';

  @override
  ThemeMode build() => switch (ref.read(prefsProvider).getString(_key)) {
        'claro' => ThemeMode.light,
        'escuro' => ThemeMode.dark,
        _ => ThemeMode.system,
      };

  Future<void> set(ThemeMode mode) async {
    state = mode;
    final prefs = ref.read(prefsProvider);
    switch (mode) {
      case ThemeMode.light:
        await prefs.setString(_key, 'claro');
      case ThemeMode.dark:
        await prefs.setString(_key, 'escuro');
      case ThemeMode.system:
        await prefs.remove(_key);
    }
  }

  /// Alterna a partir do que está na tela agora (inclusive quando vem do sistema).
  Future<void> toggle(Brightness current) => set(current == Brightness.dark ? ThemeMode.light : ThemeMode.dark);
}

final themeModeProvider = NotifierProvider<ThemeModeController, ThemeMode>(ThemeModeController.new);

/// Botão claro/escuro, sempre no canto superior direito (como no painel web).
/// Mostra o tema para o qual vai mudar: lua no claro, sol no escuro.
class ThemeToggleButton extends ConsumerWidget {
  const ThemeToggleButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return IconButton(
      tooltip: dark ? 'Mudar para o tema claro' : 'Mudar para o tema escuro',
      onPressed: () => ref.read(themeModeProvider.notifier).toggle(Theme.of(context).brightness),
      icon: AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        transitionBuilder: (child, anim) => RotationTransition(turns: Tween(begin: 0.75, end: 1.0).animate(anim), child: FadeTransition(opacity: anim, child: child)),
        child: Icon(dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined, key: ValueKey(dark)),
      ),
    );
  }
}
