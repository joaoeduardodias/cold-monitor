# Cold Monitor Collector

## Seguranca e ativacao

- Credenciais sensiveis do coletor sao persistidas com protecao do sistema operacional quando disponivel.
- O `setupToken` e usado apenas no primeiro login bem-sucedido e depois e removido do armazenamento local.
- Em producao, o app procura `config.json` nestes locais:
  1. pasta `userData` do app
  2. pasta do executavel
  3. pasta `resources`
  4. pasta pai de `resources`
  5. diretorio atual

Campos aceitos em `config.json`:

- `setupToken`
- `token` ou `deviceToken`
- `organizationId`, `organization_id`, `orgId` ou `organization.id`
- `stopPassword`

## Desinstalacao

- A desinstalacao deve ser feita pelo Windows em `Aplicativos instalados` / `appwiz.cpl`.
- O instalador agora remove tambem entradas de inicializacao automatica e atalhos residuais no processo de uninstall.

## .env

O app agora carrega variaveis de ambiente em tempo de execucao pelos arquivos abaixo, nessa ordem:

1. `.env`
2. `.env.local`
3. `.env` ao lado do executavel
4. `.env.local` ao lado do executavel
5. `.env` em `resources`
6. `.env.local` em `resources`

Variaveis suportadas:

- `COLLECTOR_API_BASE_URL`
- `COLLECTOR_WS_URL`

Exemplo para desenvolvimento:

```env
COLLECTOR_API_BASE_URL=http://localhost:3333
COLLECTOR_WS_URL=ws://localhost:3333/ws/agent
```

Exemplo para producao:

```env
COLLECTOR_API_BASE_URL=https://api-cold-monitor.onrender.com
COLLECTOR_WS_URL=wss://api-cold-monitor.onrender.com/ws/agent
```

Se nenhum `.env` existir, o app usa `localhost` em desenvolvimento e `onrender` em producao.

## Read-only Sitrad pilot

Use Node 22.12+ and pnpm from the repository root. Set SITRAD_API_URL,
SITRAD_API_USERNAME and SITRAD_API_PASSWORD in the ignored root .env for local
development. Use a read-only account. For a self-signed server, verify the
certificate independently and set SITRAD_CERT_DER (base64 DER) and the matching
SITRAD_API_URL in apps/collector/.env.local. Keep this file local. The packaged
app can load .env.local alongside its executable.

```sh
node --env-file=.env --env-file-if-exists=apps/collector/.env.local --import tsx apps/collector/scripts/sitrad-pilot.ts
```

The probe only reads instruments and values. It does not send commands or
upload measurements. Deploy the database migration and the updated API before
switching collectors. Provision online once. The collector stores unacknowledged
batches under its Electron userData directory by organization. Preserve this
directory during updates and monitor free disk space. The API acknowledges
committed batches and suppresses live notifications for replays over 30 seconds
old. After a restart, start the collector to resume synchronization.

Run `pnpm test:integration` only against a migrated disposable PostgreSQL
database named monitor_test on 127.0.0.1, with DATABASE_URL set explicitly.
