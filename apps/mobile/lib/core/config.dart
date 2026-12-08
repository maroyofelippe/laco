import 'package:flutter/foundation.dart';

/// Configuração de ambiente, passada na compilação.
///
/// Prefira os arquivos de ambiente em `env/`:
///
///   flutter run --dart-define-from-file=env/dev.json                 # API local (emulador)
///   flutter run --dart-define-from-file=env/prod.json                # API no Render
///   flutter build apk --release --dart-define-from-file=env/prod.json
///
/// 10.0.2.2 é o "localhost" do computador visto de dentro do emulador Android.
abstract final class AppConfig {
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:3001/api/v1');

  /// Endpoint público e leve que também confere o banco. Usado para "acordar" a API no Render.
  static String get healthUrl => '$apiUrl/health';

  /// Push via Firebase é opcional. Sem estas chaves o app funciona e verifica alertas
  /// periodicamente (WorkManager) e sempre que é aberto.
  static const firebaseApiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const firebaseAppId = String.fromEnvironment('FIREBASE_APP_ID');
  static const firebaseSenderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const firebaseProjectId = String.fromEnvironment('FIREBASE_PROJECT_ID');

  static bool get pushConfigured =>
      firebaseApiKey.isNotEmpty && firebaseAppId.isNotEmpty && firebaseSenderId.isNotEmpty && firebaseProjectId.isNotEmpty;

  /// Erro de configuração que impede o app de funcionar, ou null se estiver tudo certo.
  /// Evita gerar um APK de release que aponta para a máquina de desenvolvimento ou para o exemplo.
  static String? get problem {
    final uri = Uri.tryParse(apiUrl);
    if (uri == null || !uri.hasAuthority) return 'API_URL inválida: "$apiUrl".';
    if (!uri.path.replaceAll(RegExp(r'/+$'), '').endsWith('/api/v1')) {
      return 'API_URL precisa terminar em /api/v1 (ex.: https://servico.onrender.com/api/v1). Atual: $apiUrl';
    }
    if (apiUrl.contains('SEU-SERVICO')) return 'API_URL ainda é o exemplo. Coloque o endereço do serviço no Render em env/prod.json.';
    if (kReleaseMode && uri.scheme != 'https') return 'A versão de instalação só fala com a API por HTTPS. API_URL atual: $apiUrl';
    return null;
  }
}

/// Tempos limite das chamadas à API.
///
/// No plano gratuito, o Render desliga a API depois de ~15 min sem uso. A primeira chamada a "acorda",
/// o que leva de 30 a 60 s. A conexão é aceita na hora pelo proxy do Render; quem espera é a resposta,
/// por isso o tempo de resposta é o mais folgado.
abstract final class ApiTimeouts {
  static const connect = Duration(seconds: 30);
  static const receive = Duration(seconds: 75);
  static const send = Duration(seconds: 120); // envio de PDF/foto em rede móvel
}
