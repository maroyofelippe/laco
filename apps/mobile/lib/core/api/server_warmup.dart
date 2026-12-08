import 'package:dio/dio.dart';

import '../config.dart';

/// "Acorda" a API no Render antes que a pessoa precise dela.
///
/// Chamado ao abrir o app e ao voltar para ele: enquanto a pessoa vê a abertura ou digita a senha,
/// o servidor já está subindo. Várias chamadas ao mesmo tempo compartilham a mesma requisição,
/// e uma resposta recente dispensa nova verificação.
abstract final class ServerWarmup {
  static const _fresh = Duration(minutes: 5);
  static Future<bool>? _inFlight;
  static DateTime? _lastOk;

  static Future<bool> ping() {
    final last = _lastOk;
    if (last != null && DateTime.now().difference(last) < _fresh) return Future.value(true);
    return _inFlight ??= _ping().whenComplete(() => _inFlight = null);
  }

  static Future<bool> _ping() async {
    try {
      final dio = Dio(BaseOptions(connectTimeout: ApiTimeouts.connect, receiveTimeout: ApiTimeouts.receive));
      await dio.get<dynamic>(AppConfig.healthUrl);
      _lastOk = DateTime.now();
      return true;
    } catch (_) {
      return false; // sem rede ou servidor fora: o app segue offline com o que tem guardado
    }
  }
}
