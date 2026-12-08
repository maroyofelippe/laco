import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../shared/widgets/brand.dart';

/// Abertura enquanto a sessão é carregada. Se demorar (API acordando no Render),
/// explica o motivo em vez de deixar só o indicador girando.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  Timer? _timer;
  bool _slow = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(seconds: 4), () => setState(() => _slow = true));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const LacoSymbol(size: 72),
              const SizedBox(height: 24),
              const CircularProgressIndicator(),
              AnimatedOpacity(
                opacity: _slow ? 1 : 0,
                duration: const Duration(milliseconds: 300),
                child: const Padding(padding: EdgeInsets.only(top: 20), child: SlowServerHint()),
              ),
            ]),
          ),
        ),
      );
}

/// Aviso usado na abertura e no login quando a API demora a responder.
class SlowServerHint extends StatelessWidget {
  const SlowServerHint({super.key});

  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('Conectando ao servidor…', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text('Na primeira abertura depois de um tempo parado, isso pode levar até um minuto.',
            textAlign: TextAlign.center, style: TextStyle(color: context.laco.apoio, fontSize: 13)),
      ]);
}
