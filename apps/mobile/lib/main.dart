import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api/server_warmup.dart';
import 'core/app_info.dart';
import 'core/config.dart';
import 'core/db/local_db.dart';
import 'core/notifications/background.dart';
import 'core/notifications/notification_service.dart';
import 'core/providers.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final problem = AppConfig.problem;
  if (problem != null) {
    runApp(_ConfigErrorApp(problem));
    return;
  }
  // Começa a acordar a API (Render) enquanto o resto do app inicia
  unawaited(ServerWarmup.ping());
  await AppInfo.load();
  await initializeDateFormatting('pt_BR');
  Intl.defaultLocale = 'pt_BR';

  final prefs = await SharedPreferences.getInstance();
  final db = await LocalDb.open();
  await NotificationService.init();
  try {
    await BackgroundAlerts.init();
  } catch (e) {
    debugPrint('WorkManager indisponível: $e');
  }

  runApp(ProviderScope(
    overrides: [prefsProvider.overrideWithValue(prefs), localDbProvider.overrideWithValue(db)],
    child: const LacoApp(),
  ));
}

/// Build gerado com configuração errada (ex.: APK de release apontando para HTTP ou para o exemplo).
/// Melhor avisar na hora do que deixar a pessoa sem saber por que nada carrega.
class _ConfigErrorApp extends StatelessWidget {
  const _ConfigErrorApp(this.message);
  final String message;

  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false,
        home: Scaffold(
          body: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Configuração do app incompleta', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                Text(message),
                const SizedBox(height: 12),
                const Text('Gere o app de novo com --dart-define-from-file=env/prod.json (ver apps/mobile/README.md).'),
              ]),
            ),
          ),
        ),
      );
}
