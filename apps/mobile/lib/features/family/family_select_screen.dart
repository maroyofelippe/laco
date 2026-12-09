import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/data/models.dart';
import '../../core/providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/brand.dart';
import '../../shared/widgets/common.dart';

/// Família da pessoa (cada pessoa participa de uma só) ou aceitar um convite.
/// Famílias são criadas pelo administrador do sistema, no painel web.
class FamilySelectScreen extends ConsumerStatefulWidget {
  const FamilySelectScreen({super.key});

  @override
  ConsumerState<FamilySelectScreen> createState() => _FamilySelectScreenState();
}

class _FamilySelectScreenState extends ConsumerState<FamilySelectScreen> {
  final _invite = TextEditingController();

  @override
  void dispose() {
    _invite.dispose();
    super.dispose();
  }

  /// Aceita o código "inv_...", o link do painel ".../convite?token=inv_..." ou o antigo "laco://convite/inv_...".
  String _token(String raw) {
    final t = raw.trim();
    final q = Uri.tryParse(t)?.queryParameters['token'];
    if (q != null && q.isNotEmpty) return q;
    final i = t.lastIndexOf('/');
    return i >= 0 ? t.substring(i + 1) : t;
  }

  Future<void> _accept() async {
    final t = _token(_invite.text);
    if (t.length < 20) {
      showSnack(context, 'Cole o código ou o link do convite.', error: true);
      return;
    }
    context.go('/convite/$t');
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider).valueOrNull;
    final families = session?.families ?? const <FamilyRef>[];
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () => ref.read(sessionProvider.notifier).refreshFamilies(),
          child: ListView(
            padding: AppTheme.page(context, 20),
            children: [
              const Align(alignment: Alignment.centerLeft, child: LacoLogo(size: 30)),
              const SizedBox(height: 24),
              Text('Olá, ${session?.user?.name ?? ''}', style: Theme.of(context).textTheme.headlineSmall),
              const SizedBox(height: 4),
              Text(
                session?.user?.isAdmin == true
                    ? 'Esta é a conta de administração do sistema. Ela não participa de famílias: use o painel web.'
                    : families.isEmpty
                        ? 'Você ainda não faz parte de uma família. Peça a quem administra a sua família um link de convite.'
                        : 'Sua família no Laço',
                style: TextStyle(color: context.laco.apoio),
              ),
              const SizedBox(height: 20),
              for (final f in families)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: LacoCard(
                    onTap: () async {
                      await ref.read(sessionProvider.notifier).selectFamily(f.id);
                      if (context.mounted) context.go('/inicio');
                    },
                    child: Row(children: [
                      CircleAvatar(backgroundColor: context.laco.enfaseSuave, child: Icon(Icons.house_outlined, color: context.laco.enfase)),
                      const SizedBox(width: 12),
                      Expanded(child: Text(f.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16))),
                      StatusPill(roleLabels[f.role] ?? f.role, tone: PillTone.info),
                    ]),
                  ),
                ),
              if (families.isEmpty && session?.user?.isAdmin != true) ...[
                const SectionTitle('Recebeu um convite?'),
                TextField(controller: _invite, decoration: AppTheme.input('Link ou código do convite', prefix: const Icon(Icons.mail_outline))),
                const SizedBox(height: 10),
                OutlinedButton(onPressed: _accept, child: const Text('Aceitar convite')),
                const SizedBox(height: 8),
                Text('Ainda não tem conta? Abra o link do convite no navegador para criar a conta e depois entre aqui com o mesmo e-mail e senha.', style: TextStyle(color: context.laco.apoio, fontSize: 13)),
              ],
              const SizedBox(height: 24),
              TextButton(onPressed: () => ref.read(sessionProvider.notifier).logout(), child: const Text('Sair da conta')),
            ],
          ),
        ),
      ),
    );
  }
}
