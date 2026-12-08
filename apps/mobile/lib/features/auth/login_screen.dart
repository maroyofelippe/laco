import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/theme_mode.dart';
import '../../shared/widgets/brand.dart';
import 'splash_screen.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _slow = false;
  Timer? _slowTimer;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _slowTimer?.cancel();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _slow = false;
      _error = null;
    });
    _slowTimer = Timer(const Duration(seconds: 5), () {
      if (mounted) setState(() => _slow = true);
    });
    try {
      await ref.read(sessionProvider.notifier).login(_email.text, _password.text);
    } on ApiException catch (e) {
      setState(() => _error = e.userMessage);
    } finally {
      _slowTimer?.cancel();
      if (mounted) setState(() => _busy = _slow = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Stack(children: [
          Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Center(child: LacoSymbol(size: 64)),
                    const SizedBox(height: 16),
                    Text('Finanças da família, em harmonia.', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
                    const SizedBox(height: 8),
                    Text('Entre para acompanhar o mês da família.', textAlign: TextAlign.center, style: TextStyle(color: context.laco.apoio)),
                    const SizedBox(height: 32),
                    if (_error != null)
                      Container(
                        margin: const EdgeInsets.only(bottom: 16),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(color: context.laco.despesaClaro, borderRadius: BorderRadius.circular(10)),
                        child: Text(_error!, style: TextStyle(color: context.laco.despesa)),
                      ),
                    TextFormField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: const [AutofillHints.username, AutofillHints.email],
                      textInputAction: TextInputAction.next,
                      decoration: AppTheme.input('E-mail', prefix: const Icon(Icons.mail_outline)),
                      validator: (v) {
                        final email = v?.trim() ?? '';
                        if (email.isEmpty) return 'Informe seu e-mail';
                        if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) return 'Confira o e-mail: algo como nome@exemplo.com';
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _password,
                      obscureText: _hide,
                      autofillHints: const [AutofillHints.password],
                      onFieldSubmitted: (_) => _submit(),
                      decoration: AppTheme.input(
                        'Senha',
                        prefix: const Icon(Icons.lock_outline),
                        suffix: IconButton(tooltip: _hide ? 'Mostrar senha' : 'Ocultar senha', onPressed: () => setState(() => _hide = !_hide), icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined)),
                      ),
                      validator: (v) => v == null || v.isEmpty ? 'Informe sua senha' : null,
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      child: _busy ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: context.laco.sobreAcento)) : const Text('Entrar'),
                    ),
                    if (_busy && _slow) const Padding(padding: EdgeInsets.only(top: 16), child: SlowServerHint()),
                    const SizedBox(height: 12),
                    // Contas são criadas pelo administrador no painel web, com link de ativação
                    Text('Ainda não tem acesso? Peça a quem administra a família para criar sua conta.',
                        textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: context.laco.apoio)),
                  ],
                ),
              ),
            ),
          ),
        ),
          // Botão de tema no canto superior direito, como nas outras telas e no painel web
          const Positioned(top: 4, right: 4, child: ThemeToggleButton()),
        ]),
      ),
    );
  }
}
