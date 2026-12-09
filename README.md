# Laço — API, banco local, painel web e app Android

> **Finanças da família, em harmonia.** Organizar juntos. Planejar com clareza. Viver melhor.

Código do documento de arquitetura: **API NestJS**, **banco PostgreSQL instalado localmente** (sem Docker) com migrações, dados de demonstração e backup, **painel web Next.js** e **app Android em Flutter** (offline com sincronização, importação de extrato em PDF e leitura de nota fiscal). Todos falam só com a API; o PostgreSQL fica acessível apenas a ela.

```
laco/
├─ packages/brand/           identidade Laço: tokens (cores, tipografia), logos SVG e guia de marca
├─ infra/postgres/
│  ├─ postgresql.conf.example configuração recomendada do servidor PostgreSQL local
│  └─ setup-manual.sql       alternativa manual ao db:setup (pgAdmin / psql)
├─ apps/api/                 NestJS + Kysely + PostgreSQL
│  ├─ db/migrations/         SQL versionado (001 = modelo completo; cada migração roda em transação)
│  ├─ scripts/               db-setup, db-doctor, db-backup, db-restore, chaves JWT
│  ├─ src/                   módulos da API
│  ├─ test/                  25 testes e2e (isolamento, permissões, lançamentos, alertas, PDF, sync)
│  └─ openapi.json           contrato gerado (61 caminhos, 85 operações)
├─ apps/web/                 Next.js 15 (BFF): painel administrativo
└─ apps/mobile/              Flutter (Android): app da família — ver apps/mobile/README.md
```

## 1. Instalar o PostgreSQL na máquina (uma vez)

Use o PostgreSQL 14 ou superior (testado no 19).

| Sistema | Instalação | Iniciar o serviço |
| --- | --- | --- |
| Windows | `winget install PostgreSQL.PostgreSQL.17` ou o [instalador oficial](https://www.postgresql.org/download/windows/). Anote a senha do usuário `postgres` e adicione a pasta `bin` ao PATH. | Já sobe como serviço (services.msc) |
| macOS | `brew install postgresql@17` | `brew services start postgresql@17` |
| Ubuntu/Debian | `sudo apt install postgresql` | `sudo systemctl enable --now postgresql` |

Opcional, mas recomendado: aplique as configurações de `infra/postgres/postgresql.conf.example` (só conexões locais, UTC, SCRAM) e reinicie o serviço.

## 2. Preparar o banco do projeto

Pré-requisito: Node.js 22+.

```bash
cd apps/api
npm install
npm run keys        # cria o .env e gera as chaves JWT ES256
npm run db:setup    # pede a senha do admin (postgres); cria bancos e papéis; grava as senhas no .env
npm run db:migrate  # cria as tabelas
npm run db:seed     # família de demonstração com 6 meses de dados
npm run db:doctor   # confere conexão, versão, codificação, privilégios e migrações
```

O `db:setup` é idempotente e cria:

| Item | Uso | Privilégios |
| --- | --- | --- |
| banco `laco` | dados da aplicação | — |
| banco `laco_test` | suíte de testes (recriada a cada `npm test`) | — |
| papel `laco_app` | a API em execução | só `SELECT, INSERT, UPDATE, DELETE` nas tabelas |
| papel `laco_migrator` | migrações, testes e backup | dono dos dois bancos (DDL) |

Com o `listen_addresses = 'localhost'` recomendado, o banco não aceita esses logins de outra máquina. As senhas são geradas aleatoriamente e ficam apenas no `apps/api/.env` (fora do Git).

**Ubuntu/Debian**: o `postgres` entra por socket do sistema, sem senha de rede. Nesse caso:

```bash
npm run db:setup -- --print-sql > setup.sql && sudo -u postgres psql -v ON_ERROR_STOP=1 -f setup.sql && rm setup.sql
```

**Sem terminal / com pgAdmin**: execute `infra/postgres/setup-manual.sql` (trocando as duas senhas) e copie as senhas para `DB_PASSWORD` e `DB_MIGRATION_PASSWORD` no `.env`.

**Linux/macOS via socket**: preencha `DB_SOCKET` no `.env` com a pasta do socket (ex.: `/var/run/postgresql`) para conectar sem TCP.

## 3. Rodar a API e o painel

```bash
# API: http://localhost:3001/api/v1 · Swagger em http://localhost:3001/api/docs
cd apps/api && npm run dev

# Painel: http://localhost:3000
cd apps/web
npm install
cp .env.example .env.local      # troque SESSION_SECRET (openssl rand -base64 32)
npm run dev
```

Logins de demonstração (senha `Demo@1234`):

| E-mail | Papel | Para testar |
| --- | --- | --- |
| marco@laco.example | OWNER | tudo, inclusive membros e auditoria |
| ana@laco.example | ADMIN | administração sem poderes de titular |
| leo@laco.example | MEMBER | não vê menu de membros; vê a conta restrita do Marco só para leitura |
| carla@outra.laco.example | OWNER de outra família | isolamento: a Família Demo devolve 404 |

### Comandos do banco (em `apps/api`)

| Comando | O que faz |
| --- | --- |
| `npm run db:setup` | cria/atualiza bancos e papéis no PostgreSQL local |
| `npm run db:migrate` | aplica migrações pendentes (recusa migração já aplicada que foi alterada) |
| `npm run db:seed` | dados de demonstração |
| `npm run db:reset` | apaga as tabelas, recria e repopula (bloqueado em produção) |
| `npm run db:doctor` | diagnóstico: conexão, versão, UTF8, fuso, privilégio mínimo, migrações |
| `npm run db:backup` | `pg_dump` consistente e compactado em `apps/api/backups/` (mantém os 14 mais recentes) |
| `npm run db:restore -- <arquivo> --yes` | restaura um backup (substitui os dados atuais) |
| `npm test` | 25 testes e2e no banco `laco_test` |

Backup e restauração usam os utilitários `pg_dump` e `psql` que vêm com o PostgreSQL (a restauração roda numa transação: ou volta inteira ou nada muda). Se não estiverem no PATH, informe a pasta em `PG_BIN_DIR`. As credenciais vão num arquivo temporário com permissão restrita, não na linha de comando. Para backup diário, agende `npm run db:backup` (Agendador de Tarefas no Windows, cron/launchd no Linux/macOS).

### Problemas comuns

| Mensagem do `db:doctor` / `db:setup` | Solução |
| --- | --- |
| `ECONNREFUSED` | o serviço do PostgreSQL está parado ou em outra porta (`DB_PORT`) |
| `fe_sendauth` / `28P01` no setup | senha do `postgres` errada ou ausente; no Ubuntu use o caminho `--print-sql` + `sudo -u postgres psql` |
| `28P01` no doctor | senha do `.env` diferente da do banco: rode `npm run db:setup` de novo |
| `Migrações pendentes` | `npm run db:migrate` |
| `consegue criar tabelas` | o papel da API tem privilégio demais: `npm run db:setup` corrige os GRANTs |

## 4. API no Render (produção)

A API roda como **Web Service** no Render; o PostgreSQL fica no **Aiven** (TLS com a CA em `apps/api/db/ssl/ca.pem`). O app Android e o painel falam só com a API.

| Campo do serviço | Valor |
| --- | --- |
| Root Directory | `apps/api` |
| Build Command | `npm ci && npm run build` |
| Start Command | `npm run start:prod` (aplica as migrações pendentes e sobe a API) |
| Health Check Path | `/api/v1/health` |

O plano gratuito não tem "pre-deploy command", por isso as migrações rodam no início do `start:prod`. Sem migração pendente, isso é uma única consulta; com alguma, ela é aplicada numa transação antes de a API aceitar requisições.

Variáveis de ambiente no Render:

| Variável | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | dados do serviço no Aiven |
| `DB_USER`, `DB_PASSWORD` | papel da API (só DML) |
| `DB_MIGRATION_USER`, `DB_MIGRATION_PASSWORD` | papel das migrações (necessário pelo `start:prod`) |
| `DB_SSL` / `DB_SSL_CA` | `true` / `db/ssl/ca.pem` |
| `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `JWT_ISSUER`, `JWT_AUDIENCE` | as mesmas chaves do ambiente atual (trocar desconecta todos) |
| `CORS_ORIGINS`, `WEB_URL` | endereço público do painel web |
| `STORAGE_DRIVER` | `db` (padrão em produção; ver abaixo) |

**Arquivos enviados** (fotos de nota, PDFs de extrato): em produção ficam no próprio PostgreSQL (tabela `file_blobs`, migração 004), porque o disco do Render é apagado a cada deploy ou reinício. Entram no backup do banco. Em desenvolvimento continuam em `STORAGE_DIR`.

**API dormindo** (plano gratuito): depois de ~15 min sem uso o Render desliga a API e a próxima requisição leva de 30 a 60 s. O app Android já lida com isso (ver `apps/mobile/README.md`). O agendador de recorrências roda 5 s depois de cada subida e gera tudo o que estiver pendente (a geração é idempotente), então nenhuma recorrência se perde enquanto a API dorme: elas aparecem assim que alguém volta a usar.

## O que está implementado

**API** (`/api/v1`, erros em Problem Details RFC 9457, valores como string decimal, datas ISO 8601 UTC)

- Auth: cadastro, login com bloqueio após 5 falhas, access token JWT ES256 de 15 min, refresh token opaco rotativo com detecção de reuso (revoga a cadeia), logout.
- Famílias, membros, papéis (OWNER > ADMIN > MEMBER > VIEWER), convites por e-mail com validade de 7 dias, permissões por conta/cartão restritos, garantia de sempre haver um OWNER.
- Categorias (dois níveis, padrão criadas com a família, desativação preserva histórico), contas com saldo, cartões com faturas calculadas pelo dia de fechamento, pagamento de fatura.
- Lançamentos: categoria obrigatória e compatível, busca e filtros, paginação por cursor com totais, parcelados (centavos na 1ª parcela), transferências, edição com `If-Match` (concorrência otimista) e escopo para parcelas, exclusão lógica, impressão digital para detectar duplicatas, `Idempotency-Key` para reenvios do app offline.
- Orçamentos mensais e orçado × realizado.
- Limites (família, categoria, conta, cartão, membro; semanal, mensal, ciclo da fatura, personalizado) e alertas: um por limite+período+faixa (chave única no banco), histerese de 5 p.p., cursor incremental `GET /alerts?since=`, recibos de leitura por usuário, só o alerta mais grave vira push, limite anti-excesso de push.
- Dashboards: resumo, por categoria, por membro, série mensal, limites × realizado, orçado × realizado, vencimentos.
- **Importação de extrato/fatura em PDF** (`POST /families/:id/imports`, multipart): leitura do texto com pdf.js (sem executar código do PDF), PDF com senha, detecção de PDF escaneado, parser genérico de bancos brasileiros (datas, valores, parcelas "03/10"), duplicados exatos e prováveis (Jaro-Winkler) marcados para pular, categoria sugerida por regras aprendidas da família e por palavras-chave. Nada é gravado até `POST …/imports/:importId/confirm`, que cria todos os lançamentos numa transação e aprende as categorias escolhidas.
- **Recorrências** (`/families/:id/recurrences`): diária, semanal, mensal, anual; geração idempotente (chave única regra+data) por um agendador interno de hora em hora e por `POST /recurrences/run`.
- **Sincronização do app** (`GET /families/:id/sync/changes?since=`): lançamentos alterados e excluídos desde o cursor, mais categorias, contas com saldo, cartões e membros.
- **Anexos** (`/transactions/:id/attachments`, `GET /files/:fileId/content`): foto da nota até 8 MB, tipo conferido pelos bytes do arquivo, download só para quem pode ver o lançamento. Arquivos ficam no PostgreSQL em produção (`file_blobs`) e em `STORAGE_DIR` (padrão `apps/api/storage/`, fora do git) em desenvolvimento.
- Auditoria de todas as escritas relevantes, logs estruturados (pino) com `requestId`, rate limit (300/min geral, 10/min no login), helmet, CORS restrito.

**Isolamento por família em quatro camadas**: `FamilyGuard` (membro ativo, senão 404), filtro por `family_id` em todas as consultas, chaves estrangeiras compostas `(family_id, id)` no PostgreSQL — o banco recusa um lançamento que aponte para a categoria de outra família (há teste para isso) — e row-level security (migração 007): nas rotas `/families/:familyId` a API grava a família em `app.family_id` na conexão, e as políticas só mostram e só aceitam linhas dela, mesmo que uma consulta esqueça o filtro. Login, perfil, convites e `/admin` rodam sem família definida. Para uma verificação que precisa olhar outras famílias de propósito dentro de uma rota de família, use `withoutFamilyScope()` (`src/db/scope.ts`).

**Painel web**: login, escolha de família, dashboard com filtros na URL (período, categoria, membro, conta, cartão), lançamentos (filtros, busca, criação, parcelado, exclusão), contas e cartões com faturas, orçamentos editáveis, limites com consumo, alertas ativos e histórico, categorias, membros e convites, auditoria.

Como o painel consome a API e protege o acesso:

1. O navegador só fala com o servidor Next.js. A API e o PostgreSQL não são expostos a ele.
2. No login, o servidor Next chama a API e guarda access e refresh token **criptografados** num cookie `httpOnly`, `SameSite=Strict` (o JavaScript da página não consegue ler o token; verificado no teste com Playwright).
3. O `middleware.ts` renova o access token antes de expirar (rotação do refresh) e encerra a sessão após 30 min de inatividade.
4. Páginas são Server Components que chamam a API com `Authorization: Bearer`; mutações são Server Actions (proteção nativa contra CSRF por verificação de origem).
5. A autorização real fica na API: o painel só esconde o que o papel não permite.

**App Android** (`apps/mobile`, Flutter): lançamentos offline com fila de envio e `Idempotency-Key`, sincronização incremental, início com limites e vencimentos, contas e faturas, orçamento, limites, alertas (verificação periódica e push FCM opcional), relatórios, importação de PDF com revisão, leitura de NFC-e (QR Code + ML Kit no aparelho) e convites por link. Pede só `INTERNET` e, com explicação, `POST_NOTIFICATIONS`: câmera, fotos e arquivos passam pelos seletores do sistema. Instruções e roteiro de validação em [`apps/mobile/README.md`](apps/mobile/README.md). **O código do app não foi compilado no ambiente em que foi gerado** (sem SDK Flutter): rode `flutter analyze` e `flutter test` primeiro.

## Identidade visual e tom de voz

A identidade do Laço vive em `packages/brand/` e é a fonte única para o painel e o futuro app Flutter. O guia completo, com contrastes verificados, está em [`packages/brand/BRAND.md`](packages/brand/BRAND.md).

- **Cores**: verde profundo `#174B43` (principal), dourado suave `#E5A94D` (metas e progresso, só em preenchimentos), fundo `#F7F5EF`, verde acinzentado `#526A62` (texto de apoio). Para valores: `#1E7A5A` em receitas e terracota `#A8462F` em despesas e "acima do combinado", no lugar de um vermelho de alarme.
- **Tokens**: edite `tokens.json` e rode `node packages/brand/build.mjs`. Isso gera `tokens.css`, que o Tailwind do painel consome com nomes semânticos (`bg-verde`, `text-apoio`, `text-despesa`), e `apps/mobile/lib/core/theme/laco_tokens.dart` para o Flutter.
- **Logo**: símbolo (casa cuja base forma um laço), versão monocromática, negativo, ícone de app e logo horizontal. Os arquivos são **provisórios**: foram desenhados a partir da descrição da proposta e devem ser trocados pelo SVG oficial mantendo os nomes.
- **Tipografia**: Nunito Sans, servida pelo próprio painel (`@fontsource-variable/nunito-sans`), sem requisição a terceiros.
- **Tom de voz**: "Como está o mês da família?", "Limites combinados", "Perto do combinado", "Acima do combinado", "Ainda livre". As mensagens da API também explicam o próximo passo em vez de expor códigos internos.

### Vindo da versão FinFamília

O banco, os usuários e os tokens mudaram de nome (`laco`, `laco_app`, `laco_migrator`, emissor JWT `laco-api`). No ambiente local:

```bash
cd apps/api
# no .env, troque finfamilia → laco em DB_NAME, DB_TEST_NAME, DB_USER, DB_MIGRATION_USER, JWT_ISSUER (laco-api) e JWT_AUDIENCE (laco)
npm run db:setup && npm run db:migrate && npm run db:seed
```

Opcionalmente, apague o banco e os usuários antigos no MySQL (se ainda existirem) (`DROP DATABASE finfamilia; DROP DATABASE finfamilia_test; DROP USER 'finfamilia_app'@'localhost', …`). As sessões abertas no painel expiram e é preciso entrar de novo. A migração `001_initial_schema.sql` mantém o nome antigo num comentário de propósito: migrações já aplicadas são imutáveis (o migrador confere o checksum).

## Diferenças em relação ao documento (decisões desta fase)

| Documento | Aqui | Motivo |
| --- | --- | --- |
| Prisma ORM | **Kysely** (query builder tipado) + migrações SQL | O Prisma não representa bem FKs compostas com colunas opcionais `(family_id, account_id)`, que são o coração do isolamento no banco. Com SQL versionado o DDL do documento vale como está. |
| IDs `BINARY(16)` | `VARCHAR(36)` | Mais legível durante testes e depuração. Migração para o tipo `uuid` nativo é mecânica quando o volume justificar. |
| PostgreSQL gerenciado na nuvem (RDS) | PostgreSQL instalado localmente, papéis separados para API e migrações | Fase de testes local; a separação de privilégios já é a mesma prevista para produção. |
| BullMQ + Redis para avaliar limites | Avaliação síncrona após cada escrita, com `SELECT … FOR UPDATE` no limite | Um serviço a menos para rodar localmente; o `LimitsService` já está isolado para ir para uma fila. |
| Fila para PDF/OCR e S3/MinIO | PDF processado na requisição; arquivos em disco local (`STORAGE_DIR`); OCR da nota no próprio celular | Extratos têm poucas páginas; o `StorageService` é o ponto para trocar por S3. O OCR no aparelho evita enviar a foto. |
| Drift no app | sqflite com SQL simples | Sem geração de código, o que facilita validar o app sem `build_runner`. |
| Push FCM | Simulado (log) com a regra anti-excesso real | Requer projeto Firebase; o ponto de integração é `PushService`. |
| Proxy `/api/bff/*` | Server Components + Server Actions | Mesmo efeito (tokens só no servidor) com menos superfície. |

## Próximas etapas sugeridas

1. Validar o app num aparelho real (`flutter analyze`, `flutter test`, build) e ajustar o que aparecer.
2. Parsers específicos para os bancos mais usados pela família (o registro de parsers já aceita novos).
3. FCM real na API (hoje simulado), e-mail transacional para convites, 2FA para OWNER, CSP com nonce no painel.
4. Armazenamento de arquivos em S3/MinIO e fila para importações grandes.

![Login](docs/login.png)

![Visão geral](docs/dashboard.png)
