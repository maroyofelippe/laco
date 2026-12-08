import 'package:package_info_plus/package_info_plus.dart';

/// Versão do app, lida do pubspec.yaml no build (version: x.y.z+build).
abstract final class AppInfo {
  static String version = '';
  static String build = '';

  /// "0.2.0 (3)"
  static String get label => build.isEmpty ? version : '$version ($build)';

  static Future<void> load() async {
    try {
      final info = await PackageInfo.fromPlatform();
      version = info.version;
      // Com --split-per-abi o Android recebe build + 1000 × arquitetura (2002 = build 2 no arm64);
      // na tela mostramos só o build do pubspec
      final n = int.tryParse(info.buildNumber);
      build = n == null ? info.buildNumber : '${n % 1000}';
    } catch (_) {
      // Sem a informação da plataforma (ex.: testes): segue sem versão
    }
  }
}
