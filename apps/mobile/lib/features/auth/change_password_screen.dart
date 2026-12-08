import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/theme_mode.dart';
import '../../shared/widgets/brand.dart';

/// Troca obrigatória da senha provisória (conta criada pelo administrador com senha inicial).
/// Enquanto ela não é feita, a API recusa as outras chamadas e o roteador mantém a pessoa aqui.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // Sucesso: a sessão nova chega sem a marca de senha provisória e o roteador segue para o app
      await ref.read(sessionProvider.notifier).changePassword(_current.text, _next.text);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.userMessage);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(sessionProvider).valueOrNull?.user;
    final eye = IconButton(
      tooltip: _hide ? 'Mostrar senhas' : 'Ocultar senhas',
      onPressed: () => setState(() => _hide = !_hide),
      icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
    );
    return Scaffold(
      body: SafeArea(
        child: Stack(children: [
          Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: AutofillGroup(
                  child: Form(
                    key: _form,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      const Center(child: LacoSymbol(size: 56)),
                      const SizedBox(height: 16),
                      Text('Crie sua senha', textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
                      const SizedBox(height: 8),
                      Text(
                        'Você entrou com uma senha provisória. Defina uma senha só sua para continuar.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: context.laco.apoio),
                      ),
                      if (user != null) ...[
                        const SizedBox(height: 4),
                        Text(user.email, textAlign: TextAlign.center, style: TextStyle(color: context.laco.apoio, fontSize: 13)),
                      ],
                      const SizedBox(height: 28),
                      if (_error != null)
                        Container(
                          margin: const EdgeInsets.only(bottom: 16),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(color: context.laco.despesaClaro, borderRadius: BorderRadius.circular(10)),
                          child: Text(_error!, style: TextStyle(color: context.laco.despesa)),
                        ),
                      TextFormField(
                        controller: _current,
                        obscureText: _hide,
                        autofillHints: const [AutofillHints.password],
                        textInputAction: TextInputAction.next,
                        decoration: AppTheme.input('Senha provisória', prefix: const Icon(Icons.key_outlined), suffix: eye),
                        validator: (v) => v == null || v.isEmpty ? 'Informe a senha provisória' : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _next,
                        obscureText: _hide,
                        autofillHints: const [AutofillHints.newPassword],
                        textInputAction: TextInputAction.next,
                        decoration: AppTheme.input('Nova senha', prefix: const Icon(Icons.lock_outline), helper: 'Pelo menos 8 caracteres.'),
                        validator: (v) {
                          if (v == null || v.length < 8) return 'Use pelo menos 8 caracteres';
                          if (v == _current.text) return 'A nova senha precisa ser diferente da provisória';
                          return null;
                        },
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _confirm,
                        obscureText: _hide,
                        autofillHints: const [AutofillHints.newPassword],
                        textInputAction: TextInputAction.done,
                        onFieldSubmitted: (_) => _busy ? null : _submit(),
                        decoration: AppTheme.input('Confirme a nova senha', prefix: const Icon(Icons.lock_outline)),
                        validator: (v) => v != _next.text ? 'As senhas não são iguais' : null,
                      ),
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _busy ? null : _submit,
                        child: _busy
                            ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: context.laco.sobreAcento))
                            : const Text('Salvar nova senha'),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: _busy ? null : () => ref.read(sessionProvider.notifier).logout(),
                        child: const Text('Sair'),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          ),
          const Positioned(top: 4, right: 4, child: ThemeToggleButton()),
        ]),
      ),
    );
  }
}
