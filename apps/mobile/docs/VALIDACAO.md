# Validação do app antes do APK (Fase 4)

Roteiro para conferir o app num celular Android de verdade, com a API no Render.
Marque cada item. Se algo falhar, anote a tela, o que fez e o que apareceu.

**Legenda:** ✅ conferido no emulador (Android 17, API 37) em 08/12/2026 · ⬜ falta conferir no celular

> **Antes de começar:** a API no Render (plano gratuito) dorme após 15 minutos sem uso. A primeira
> abertura pode levar até um minuto e mostra "Conectando ao servidor…". Isso é esperado.

## 1. Instalação e abertura

- ✅ Splash nativa no tema do celular (clara: fundo Lona de Algodão; escura: Preto Ameixa).
- ✅ Com o servidor dormindo, aparece o aviso de demora e depois a tela segue sozinha.
- ⬜ Ícone do app na tela inicial e na gaveta de apps (berinjela com laço laranja).
- ⬜ Instalar o APK por cima de uma versão anterior mantém a sessão.

## 2. Entrar e conta

- ✅ E-mail inválido mostra "Confira o e-mail: algo como nome@exemplo.com"; senha vazia mostra "Informe sua senha".
- ✅ Entrar com e-mail e senha certos leva ao Início da família.
- ✅ Não há link de cadastro; o texto orienta pedir a conta a quem administra.
- ⬜ Senha errada mostra a mensagem da API; após 5 erros seguidos a conta fica bloqueada por um tempo (mensagem clara).
- ⬜ **Senha provisória:** conta criada pelo administrador com senha inicial cai em "Crie sua senha", não sai dela sem trocar (nem pelo botão Voltar) e, depois de trocar, entra no app. *Precisa de uma conta nova criada no painel web.*
- ⬜ Conta bloqueada no painel: mensagem "Seu acesso está bloqueado. Fale com quem administra a família para liberar."
- ⬜ Sair (Mais → Sair) volta para a tela de entrar.

## 3. Temas

- ✅ Botão no canto superior direito (entrar, início, criar senha) alterna claro/escuro.
- ✅ Mais → Aparência: Sistema / Claro / Escuro; a escolha fica salva ao fechar e abrir o app.
- ✅ Cores dos dois temas: claro Lona de Algodão / Tinta Berinjela / Laranja Papaia; escuro Preto Ameixa / Lilás Tatuagem / Verde Neon.
- ⬜ "Sistema" acompanha a troca de modo escuro do celular com o app aberto.
- ⬜ Observar: numa rodada no emulador a escolha "Claro" voltou para "Escuro" depois de reabrir. Não se repetiu em 3 tentativas. Se acontecer no celular, anotar o caminho exato.

## 4. Consulta (online)

- ✅ Início: receitas, despesas, resultado, saldo, atalhos, limites, vencimentos.
- ✅ Lançamentos do mês com busca, entradas × saídas e agendados.
- ✅ Relatórios: por categoria, série de 12 meses (despesa na cor do tema), gastos por pessoa com % do total.
- ✅ Orçamento, Contas e cartões, Limites, Alertas, Sincronização.
- ⬜ Faturas de cartão e detalhe da fatura (a conta de teste não vê cartões).
- ⬜ Trocar de família (se a pessoa tiver mais de uma).

## 5. Sem internet

- ✅ Com o modo avião ligado, o app abre direto na sessão guardada e mostra "Sem conexão" no topo.
- ✅ Início, Lançamentos, Relatórios, Orçamento e Contas abrem com os últimos dados baixados.
- ✅ O formulário de lançamento abre (categorias e contas ficam no aparelho).
- ✅ Ao voltar a internet, o aviso some sozinho.
- ✅ Lançar uma despesa offline: fica como "Aguardando envio"; ao voltar a internet é enviada sozinha (≈4 s) e os totais do servidor mudam.

## 6. Lançar e editar (grava dados na família)

> Testes de 08/12/2026 feitos na Família Royo com lançamentos "TESTE … - excluir", todos excluídos no fim
> (despesas e saldo voltaram aos valores de antes).


- ✅ Nova despesa: aparece na lista e os totais do Início (vindos do servidor) mudam no mesmo valor.
- ⬜ Nova receita.
- ✅ Parcelado 2×: parcela 1/2 no mês e 2/2 no mês seguinte como agendada.
- ⬜ Repetir (ex.: por 11 meses) gera os lançamentos futuros como agendados.
- ✅ Editar valor e descrição: detalhe e totais do servidor atualizados, fila vazia.
- ✅ Excluir lançamento simples (pede confirmação) e parcelado ("Todas as parcelas" remove também a do mês seguinte).
- ⬜ Excluir/editar parcela com "Só esta parcela" e "Esta e as próximas".
- ⬜ Anexar foto ao lançamento e abrir o anexo depois. **Depois de um novo deploy no Render o anexo continua abrindo** (arquivos ficam no PostgreSQL desde a Fase 2).
- ⬜ **Orçamento (administrador):** tocar numa categoria, definir valor, marcar "Despesa de todo mês" por N meses; conferir nos meses seguintes no app e no painel web. Campo vazio remove o orçamento. *Precisa de uma conta de administrador.*

## 7. Recursos do aparelho

- ⬜ Nota fiscal: ler o QR Code de uma NFC-e e/ou o texto; o formulário vem preenchido.
- ⬜ Importar extrato/fatura em PDF (inclusive com senha); revisão, duplicados marcados, confirmação.
- ⬜ Avisos de limites: pedir permissão de notificação (explicação antes do pedido do sistema); com um limite passando do combinado, chega a notificação e o toque abre Alertas.
- ⬜ Convite por link `laco://convite/<token>` abre o app na tela de aceitar convite.

## 8. Telas e acessibilidade

- ✅ Botões do fim das telas (ex.: Salvar) ficam acima da barra de gestos do Android.
- ✅ Ao escolher categoria, conta, data ou pessoa, o teclado não reabre ao voltar para o formulário.
- ⬜ Fonte do sistema em tamanho grande: textos não cortam nos cartões do Início e dos Relatórios.
- ⬜ Celular pequeno (≈5"): formulário de lançamento e orçamento rolam sem esconder o botão.
- ⬜ Leitor de tela (TalkBack): botões de ícone anunciam o nome (Alertas, Mudar tema, Filtros).

## Decisões tomadas

- **Saldo no Início:** o cartão passou a se chamar "Saldo previsto no fim do mês" (inclui agendados);
  Contas e cartões continua mostrando o saldo de hoje. O painel web já indica a data ("em 31/12/2026").
