# Laço — app Android (Flutter)

> Finanças da família, em harmonia.

App Android do Laço. Ele fala **somente com a API** (`/api/v1`): não guarda credencial de banco e nunca acessa o PostgreSQL. Funciona sem internet para lançar e consultar o que já foi baixado, e sincroniza quando a conexão volta.

> Validado com Flutter 3.50.1: `flutter analyze` sem erros e `flutter test` passando. O `pubspec.lock` é versionado para todo build usar as mesmas dependências.

## Requisitos

- Flutter **3.50** (testado no 3.50.1), Android SDK com **NDK 28.2.13676358** (o build instala ou use `sdkmanager "ndk;28.2.13676358"`).
- JDK do Android Studio (JBR, Java 25). O `android/` usa Gradle 9.5.0, AGP 9.3.1 e Kotlin 2.4.20, os mesmos do modelo do Flutter 3.50.
- Celular ou emulador com Android 6.0+ (API 23). O ML Kit (leitura da nota) roda no próprio aparelho.
- API do Laço rodando (veja o README da raiz).

## Primeira execução

```bash
cd apps/mobile

# 1) Completa o que não vai no repositório (gradle-wrapper.jar, local.properties).
#    Não sobrescreve os arquivos existentes de lib/ nem do android/ já configurado.
flutter create . --platforms=android --org br.app --project-name laco

# 2) Dependências
flutter pub get

# 3) Validação
flutter analyze
flutter test

# 4) Rodar no emulador contra a API local (10.0.2.2 = "localhost" do computador visto pelo emulador)
flutter run --dart-define-from-file=env/dev.json

# 5) Rodar contra a API no Render
flutter run --dart-define-from-file=env/prod.json
```

**Celular físico na mesma rede Wi-Fi contra a API local**: crie um `env/lan.json` com o IP do computador (ex.: `{"API_URL": "http://192.168.0.10:3001/api/v1"}`) e inclua esse IP em `android/app/src/debug/res/xml/network_security_config.xml`. Esse arquivo só vale no build de debug; o APK de release aceita **somente HTTPS**.

## Ambientes e API no Render

| Arquivo | `API_URL` | Uso |
| --- | --- | --- |
| `env/dev.json` | `http://10.0.2.2:3001/api/v1` | emulador + API local |
| `env/prod.json` | `https://<servico>.onrender.com/api/v1` | API no Render; é o usado para gerar o APK |

Proteções contra build errado: se o `API_URL` ainda for o exemplo (`SEU-SERVICO`) ou, num build de release, não for HTTPS, o app abre uma tela explicando o problema em vez de ficar sem carregar nada.

**API dormindo (plano gratuito do Render)**: depois de ~15 min sem uso o Render desliga a API, e a primeira chamada leva de 30 a 60 s para acordá-la. O app lida com isso assim:

- ao abrir e ao voltar para o app, chama `GET /health` em segundo plano para já ir acordando a API enquanto a pessoa vê a abertura ou digita a senha;
- espera até 75 s pela resposta (`ApiTimeouts` em `lib/core/config.dart`);
- se a abertura ou o login passam de alguns segundos, mostra "Conectando ao servidor…" com a explicação;
- leituras (GET) que recebem 502/503/504 (API reiniciando) são repetidas até 2 vezes. Sem rede, o app não espera: mostra direto os dados guardados.

Escritas não são repetidas pelo cliente HTTP: as do modo offline já passam pela fila com `Idempotency-Key`.

Contas de demonstração: as mesmas do `npm run db:seed` da API (ver README da raiz).

### Se o build do Android falhar por versão do Gradle/Kotlin

O `android/` usa AGP 9.3.1, Kotlin 2.4.20 e Gradle 9.5.0 (modelo do Flutter 3.50, compatível com o Java 25 do Android Studio). Se a sua versão do Flutter pedir outras:

1. Renomeie `android/` para `android_laco/` e rode `flutter create . --platforms=android --org br.app --project-name laco`.
2. Copie de volta de `android_laco/`: `app/src/main/AndroidManifest.xml`, `app/src/main/res/` (ícones, cores, splash, `xml/network_security_config.xml`) e `MainActivity.kt`.
3. No `android/app/build.gradle.kts` novo: `namespace`/`applicationId = "br.app.laco"`, `minSdk = 23`, `isCoreLibraryDesugaringEnabled = true` e a dependência `coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")` (exigida pelo `flutter_local_notifications`).

## Gerar o APK de release

O release é assinado com uma chave própria; sem ela, o build de release **falha** (não sai assinado com a chave de debug).

**Arquivos da chave (fora do git):**

| Arquivo | O que é |
| --- | --- |
| `C:\Users\<você>\.laco\laco-release.jks` | chave de assinatura (PKCS12, alias `laco`, RSA 4096, validade ~27 anos) |
| `android/key.properties` | senhas e caminho do `.jks` (ignorado pelo git) |

```properties
storePassword=...
keyPassword=...
keyAlias=laco
storeFile=C:/Users/<você>/.laco/laco-release.jks
```

> **Guarde uma cópia do `.jks` e das senhas fora deste computador** (gerenciador de senhas ou pendrive).
> Sem essa chave não dá para gerar uma atualização que instale por cima do app: o Android recusa
> APKs com assinatura diferente, e a única saída seria desinstalar (perdendo o que estiver só no aparelho).

**Gerar:**

1. Suba `version` no `pubspec.yaml` (ex.: `0.3.0+3` → `0.3.1+4`). O número depois do `+` precisa crescer a cada APK distribuído.
2. Na pasta `apps/mobile`:

   ```bash
   flutter build apk --release --split-per-abi --dart-define-from-file=env/prod.json
   ```

3. Saem em `build/app/outputs/flutter-apk/`:
   - `app-arm64-v8a-release.apk`: **o que serve para quase todo celular atual**;
   - `app-armeabi-v7a-release.apk`: celulares antigos de 32 bits;
   - `app-x86_64-release.apk`: emulador.

   O Android recebe o build somado a 1000 × arquitetura (ex.: 2002 no arm64); em Mais → Sobre aparece só o build do pubspec.

**Instalar no celular:** envie o `app-arm64-v8a-release.apk` (Drive, cabo USB, mensagem para si mesmo), abra no
celular e permita "instalar apps desta fonte". Se já houver uma versão de **debug** instalada, desinstale-a antes:
a assinatura é outra e o Android não instala por cima. Com o cabo: `adb install -r app-arm64-v8a-release.apk`.

**Conferir a assinatura:** `apksigner verify --print-certs app-arm64-v8a-release.apk` (em `Android/sdk/build-tools/<versão>/`).
A impressão digital SHA-256 do certificado precisa ser a mesma em todas as versões.

## Configuração por `--dart-define`

| Chave | Padrão | Para quê |
| --- | --- | --- |
| `API_URL` | `http://10.0.2.2:3001/api/v1` | Endereço da API (prefira os arquivos `env/*.json` com `--dart-define-from-file`) |
| `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_SENDER_ID`, `FIREBASE_PROJECT_ID` | vazio | Push pelo FCM (opcional) |

Sem as chaves do Firebase o app não usa FCM: os alertas chegam pela verificação periódica (WorkManager a cada 15 min, só com internet) e sempre que o app volta ao primeiro plano. Com elas, o app registra o token em `POST /me/devices` e passa a receber push. Não é preciso `google-services.json`: o Firebase é inicializado pelas opções acima.

## Estrutura

```
lib/
├─ main.dart, app.dart, router.dart     inicialização, deep link de convite, rotas (go_router)
├─ core/
│  ├─ api/          Dio + renovação de token com uma única requisição por vez; erros Problem Details
│  ├─ auth/         sessão, tokens no Keystore (flutter_secure_storage)
│  ├─ db/           SQLite local: lançamentos, fila de envio (outbox) e cache
│  ├─ sync/         outbox com Idempotency-Key + GET /sync/changes incremental
│  ├─ data/         modelos e repositórios
│  ├─ notifications/ avisos locais, verificação periódica, FCM opcional
│  ├─ theme/        tokens da marca (gerados de packages/brand) e tema Material 3
│  └─ util/         dinheiro em centavos inteiros, datas, texto
├─ shared/widgets/  logo, cartões, valores, estados vazios, barra de limite
└─ features/        início, lançamentos, contas e faturas, orçamento, limites, alertas,
                    relatórios, importação de PDF, nota fiscal, família, ajustes
```

Sem geração de código (sem build_runner): Riverpod com provedores comuns.

## Como funciona offline

1. Um lançamento novo ganha um id UUIDv7 no celular, entra no banco local como **pendente** e vai para a fila de envio com `Idempotency-Key` igual ao id da entrada da fila. Se a conexão cair no meio do envio, o reenvio não duplica nada.
2. A fila é enviada **na ordem** sempre que há conexão, depois de cada escrita e quando o app volta ao primeiro plano.
3. Recusas definitivas (dados inválidos, sem permissão, conflito de edição) ficam em **Mais → Sincronização** com o motivo, para tentar de novo ou descartar. O celular volta a mostrar o que está no servidor.
4. O download usa um cursor (`GET /families/:id/sync/changes?since=`), inclui exclusões e não sobrescreve edições locais ainda não enviadas.
5. Painel, faturas, orçamento, limites e relatórios mostram a última resposta guardada quando não há conexão.
6. Ao sair da conta, o banco local é apagado (o app avisa se ainda há algo não enviado).

## Permissões do Android

| Permissão | Quando é pedida | Por quê |
| --- | --- | --- |
| `INTERNET` | instalação (sem diálogo) | Falar com a API |
| `POST_NOTIFICATIONS` (Android 13+) | só quando a pessoa toca em **Ativar** (Início ou **Mais → Avisos de limites**), depois de uma explicação | Avisar quando um limite chega perto ou passa do combinado |

O app **não** pede câmera, galeria, arquivos ou localização:

- **Foto da nota**: abre o app de câmera do sistema (`ACTION_IMAGE_CAPTURE`) ou o seletor de fotos do Android. A leitura (texto e QR Code) é feita no aparelho pelo ML Kit; a foto só é enviada se a pessoa marcar "anexar ao lançamento".
- **PDF do extrato**: seletor de documentos do sistema (Storage Access Framework), que dá acesso só ao arquivo escolhido.
- `allowBackup=false`: tokens e dados locais não vão para o backup automático do Google.
- Tráfego sem HTTPS liberado apenas no build de debug, para `10.0.2.2`, `localhost` e `127.0.0.1` (`src/debug/res/xml/network_security_config.xml`). O release é só HTTPS.

## Telas

- **Abertura, entrar, família e convite.** Não há cadastro nem criação de família pelo app: famílias são criadas pelo administrador do sistema, e a pessoa convidada cria a conta pelo link do convite no navegador (`<painel>/convite?token=...`). Quem já tem conta e ainda não tem família cola esse link (ou o código `inv_...`) na tela de família do app.
- **Perfis no app:** leitores não entram (a API recusa o login com `VIEWER_WEB_ONLY` e o app mostra o aviso); o administrador do sistema vê só um aviso para usar o painel web; membros editam e excluem só os próprios lançamentos e lançam sempre em nome próprio.
- **Reset de dados:** quando o administrador do sistema reseta a família, a sincronização devolve `reset: true` e o app descarta os lançamentos guardados no aparelho antes de recarregar.
- **Criar sua senha**: conta criada com senha provisória cai nesta tela logo depois de entrar e só segue para o app depois da troca (`POST /me/password`).
- **Início**: "Como está o mês da família?", entradas × saídas, limites combinados, vencimentos, atalhos.
- **Lançamentos**: busca, filtros, pendentes de envio; formulário com categoria obrigatória, parcelado, recorrente, membro, conta ou cartão; detalhe com anexos; edição com escopo para parcelas.
- **Contas e cartões**, faturas e pagamento de fatura.
- **Orçamento** (planejado × realizado). Quem administra toca numa categoria para definir o planejado e pode marcar **Despesa de todo mês**, que repete o valor nos próximos 1 a 24 meses (`repeatMonths`).
- **Limites**, **Alertas** (ativos e histórico).
- **Relatórios**: por categoria, série mensal e gastos por pessoa (nome em cima, valor e parcela do total, barra abaixo — igual ao painel web).
- **Importar extrato/fatura (PDF)**: envio, senha do PDF, revisão item a item (duplicados marcados para pular, categoria sugerida), confirmação atômica. PDF escaneado ou ilegível → caminho para lançar à mão.
- **Nota fiscal**: QR Code da NFC-e + leitura do texto; a pessoa confere valor, data e estabelecimento e segue para o formulário já preenchido.
- **Mais**: família ativa, atalhos, aparência (tema), avisos, sincronização, sobre e sair.

## Temas claro e escuro

As cores vêm de `packages/brand/tokens.json`, a mesma fonte do painel web. Depois de mudar o arquivo, rode `node packages/brand/build.mjs` na raiz: ele gera `tokens.css` (web) e `lib/core/theme/laco_tokens.dart` (`LacoPalette`, um `ThemeExtension` com os dois temas).

- **Claro**: Lona de Algodão (fundo, 60%), Tinta Berinjela (30%) e Laranja Papaia (destaque, 10%).
- **Escuro**: Preto Ameixa (60%), Lilás Tatuagem (30%) e Verde Neon (10%).
- Nas telas, use `context.laco.<papel>` (ex.: `context.laco.enfase`); nunca cores fixas.
- A pessoa troca o tema pelo botão no canto superior direito (entrar, início) ou em **Mais → Aparência** (Sistema/Claro/Escuro). A escolha fica salva no aparelho.
- A splash nativa segue o modo do sistema (`values-night*`); o ícone do app é fixo.
- `flutter test` confere o contraste AA (4,5:1) dos pares de texto nos dois temas.

## Tipografia

O tema usa Nunito Sans via `google_fonts`, que baixa a fonte na primeira execução e guarda em cache. Para não depender da internet, coloque `NunitoSans-*.ttf` em `assets/google_fonts/` (ver `LEIA-ME.txt` na pasta).

## Riscos conhecidos

- As dependências usam faixas de versão. Se o `pub get` escolher uma versão com mudança de API, fixe a versão anterior no `pubspec.yaml` e envie o erro.
- `applicationId` `br.app.laco` é provisório. Trocar depois de instalado exige desinstalar o app (outro identificador = outro app).
- Os logos são provisórios (mesmos de `packages/brand/logo`).
