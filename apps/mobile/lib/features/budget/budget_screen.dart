import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_exception.dart';
import '../../core/data/remote_cache.dart';
import '../../core/providers.dart';
import '../../core/theme/app_theme.dart';
import '../../core/util/dates.dart';
import '../../core/util/money.dart';
import '../../core/util/color.dart';
import '../../shared/widgets/common.dart';

final _budgetMonthProvider = StateProvider.autoDispose<DateTime>((ref) => DateTime.now());

final _budgetProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final fam = ref.watch(currentFamilyProvider)!;
  final m = ref.watch(_budgetMonthProvider);
  final ym = Dates.iso(m).substring(0, 7);
  return asMap(await fetchWithCache(ref, 'budget:${fam.id}:$ym', '/families/${fam.id}/budgets', query: {'month': ym}));
});

/// Planejado × realizado do mês. Quem administra toca numa categoria para definir o planejado
/// (com a opção "despesa de todo mês", que repete o valor nos meses seguintes).
class BudgetScreen extends ConsumerWidget {
  const BudgetScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final month = ref.watch(_budgetMonthProvider);
    final data = ref.watch(_budgetProvider);
    final admin = ref.watch(currentFamilyProvider)?.isAdmin ?? false;
    return Scaffold(
      appBar: AppBar(title: const Text('Orçamento'), backgroundColor: context.laco.fundo),
      body: Column(children: [
        MonthSelector(month: month, onChanged: (m) => ref.read(_budgetMonthProvider.notifier).state = m),
        Expanded(
          child: AsyncBody<Map<String, dynamic>>(
            value: data,
            onRetry: () => ref.invalidate(_budgetProvider),
            builder: (b) {
              final totals = asMap(b['totals']);
              // Quem administra vê todas as categorias de despesa, para poder planejar as que ainda estão vazias
              final items = asList(b['items']).where((i) => admin || Money.toCents('${i['planned']}') > 0 || Money.toCents('${i['actual']}') > 0).toList();
              return ListView(padding: const EdgeInsets.all(16), children: [
                LacoCard(
                  child: Row(children: [
                    _Total('Planejado', '${totals['planned']}', context.laco.tinta),
                    _Total('Já usado', '${totals['actual']}', context.laco.despesa),
                    _Total('Ainda livre', '${totals['remaining']}', '${totals['remaining']}'.startsWith('-') ? context.laco.despesa : context.laco.receita),
                  ]),
                ),
                const SizedBox(height: 12),
                if (admin && items.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text('Toque numa categoria para definir o planejado.', style: TextStyle(color: context.laco.apoio, fontSize: 13)),
                  ),
                if (items.isEmpty)
                  EmptyState(
                    icon: Icons.savings_outlined,
                    title: 'Sem orçamento neste mês',
                    message: admin ? 'Cadastre categorias de despesa para planejar o mês.' : 'Quem administra a família define o planejado.',
                  ),
                for (final i in items)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: LacoCard(
                      onTap: admin ? () => _editBudget(context, ref, month, i) : null,
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          CircleAvatar(radius: 5, backgroundColor: hexColor(i['color'] as String?)),
                          const SizedBox(width: 8),
                          Expanded(child: Text('${i['name']}', style: const TextStyle(fontWeight: FontWeight.w700))),
                          Text(i['usedPct'] == null ? 'não planejado' : '${(i['usedPct'] as num).round()}%', style: TextStyle(color: context.laco.apoio, fontSize: 12)),
                          if (admin) ...[const SizedBox(width: 4), Icon(Icons.edit_outlined, size: 16, color: context.laco.apoio)],
                        ]),
                        if (i['usedPct'] != null) ...[const SizedBox(height: 8), LimitBar(pct: i['usedPct'] as num, warnAt: 90)],
                        const SizedBox(height: 6),
                        Text('${Money.format('${i['actual']}')} de ${Money.format('${i['planned']}')}', style: TextStyle(fontSize: 12, color: context.laco.apoio)),
                      ]),
                    ),
                  ),
              ]);
            },
          ),
        ),
      ]),
    );
  }
}

Future<void> _editBudget(BuildContext context, WidgetRef ref, DateTime month, Map<String, dynamic> item) async {
  final saved = await showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => _BudgetEditSheet(familyId: ref.read(currentFamilyProvider)!.id, month: month, item: item),
  );
  if (saved == null) return;
  ref.invalidate(_budgetProvider);
  if (context.mounted) showSnack(context, saved);
}

/// Folha de edição do planejado de uma categoria. Campo vazio ou zero remove o orçamento dela.
class _BudgetEditSheet extends ConsumerStatefulWidget {
  const _BudgetEditSheet({required this.familyId, required this.month, required this.item});
  final String familyId;
  final DateTime month;
  final Map<String, dynamic> item;

  @override
  ConsumerState<_BudgetEditSheet> createState() => _BudgetEditSheetState();
}

class _BudgetEditSheetState extends ConsumerState<_BudgetEditSheet> {
  late final _amount = TextEditingController(text: Money.toCents('${widget.item['planned']}') > 0 ? Money.toInput('${widget.item['planned']}') : '');
  bool _repeat = false;
  int _months = 11;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  DateTime _plus(int n) => DateTime(widget.month.year, widget.month.month + n);

  Future<void> _save() async {
    final text = _amount.text.trim();
    final zero = text.isEmpty || RegExp(r'^[R$\s0.,]*$').hasMatch(text);
    final planned = zero ? '0' : Money.parseInput(text);
    if (planned == null) {
      setState(() => _error = 'Confira o valor: algo como 1.200,00');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ym = Dates.iso(widget.month).substring(0, 7);
      await ref.read(apiClientProvider).put<dynamic>(
        '/families/${widget.familyId}/budgets',
        query: {'month': ym},
        body: {
          'items': [
            {'categoryId': widget.item['categoryId'], 'plannedAmount': planned, if (_repeat) 'repeatMonths': _months},
          ],
        },
      );
      final until = _repeat ? ' até ${Dates.month(_plus(_months))}' : '';
      if (mounted) Navigator.pop(context, zero ? 'Orçamento removido$until' : 'Orçamento salvo$until');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.userMessage);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.laco;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          CircleAvatar(radius: 6, backgroundColor: hexColor(widget.item['color'] as String?)),
          const SizedBox(width: 10),
          Expanded(child: Text('${widget.item['name']}', style: Theme.of(context).textTheme.titleLarge)),
        ]),
        Text('Planejado para ${Dates.month(widget.month)}', style: TextStyle(color: c.apoio)),
        const SizedBox(height: 16),
        TextField(
          controller: _amount,
          autofocus: true,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _busy ? null : _save(),
          decoration: AppTheme.input('Valor planejado (R\$)', hint: '0,00', prefix: const Icon(Icons.savings_outlined), helper: 'Deixe vazio para tirar o orçamento desta categoria.'),
        ),
        const SizedBox(height: 8),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: _repeat,
          onChanged: _busy ? null : (v) => setState(() => _repeat = v),
          title: const Text('Despesa de todo mês', style: TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('Repete o mesmo valor nos meses seguintes.', style: TextStyle(color: c.apoio)),
        ),
        if (_repeat)
          Row(children: [
            Expanded(child: Text('Por mais $_months ${_months == 1 ? 'mês' : 'meses'}, até ${Dates.month(_plus(_months))}', style: TextStyle(color: c.tinta))),
            IconButton.outlined(tooltip: 'Menos um mês', onPressed: _months > 1 ? () => setState(() => _months--) : null, icon: const Icon(Icons.remove)),
            const SizedBox(width: 8),
            IconButton.outlined(tooltip: 'Mais um mês', onPressed: _months < 24 ? () => setState(() => _months++) : null, icon: const Icon(Icons.add)),
          ]),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: c.despesaClaro, borderRadius: BorderRadius.circular(10)),
            child: Text(_error!, style: TextStyle(color: c.despesa)),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: _busy ? SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: c.sobreAcento)) : const Text('Salvar'),
        ),
      ]),
    );
  }
}

class _Total extends StatelessWidget {
  const _Total(this.label, this.value, this.color);
  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          Text(label, style: TextStyle(fontSize: 12, color: context.laco.apoio, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          FittedBox(child: Text(Money.format(value), style: TextStyle(fontWeight: FontWeight.w800, color: color))),
        ]),
      );
}
