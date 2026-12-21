# Cold Monitor Collector

## Windows collector (.NET 8)

The native solution is in `native/Collector.sln`. Run from the repository root on Windows with the .NET 8 SDK (or a compatible newer SDK), pnpm and NSIS 3 on PATH.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the web app, API and native collector together on Windows or WSL |
| `pnpm dev:collector` | Run the Windows Forms app alone against localhost:3333 by default |
| `pnpm test:collector` | Run core, loopback HTTP/WebSocket and Windows tests |
| `pnpm dist:collector` | Create the self-contained win-x64 installer in `apps/collector/native/dist/coldmonitor-collector-setup.exe` |
| `dotnet test apps/collector/native/Tests` | Run portable tests on Linux or Windows |

Run `pnpm dev` at the repository root to coordinate ports. It checks the API and web ports (3333 and 3000 by default), tries the next available ports and prints both URLs. Local HTTP, WebSocket, CORS and the local Google callback use those URLs for this session. Google sign-in requires the selected redirect URI to be registered with Google. In WSL, install the .NET SDK on Windows and make `dotnet.exe` available on PATH. On other non-Windows platforms only the API and web app run.

The regular Turbo test and build tasks still cover Electron and the other apps. Run the native tests separately. Distribute only `coldmonitor-collector-setup.exe`. Interactive setup closes automatically and opens the collector after installation. Silent setup (`/S`) skips the immediate launch. Both register the app at user login. Collection always starts manually. Exiting during collection requires the stop password. An uninstall retains settings and pending batches.

### Switching collectors

1. Verify Electron has delivered all pending JSON batches in its userData readings directory. Stop and exit Electron, keep its data and disable its login entry. Do not uninstall it while pending data exists. The old uninstaller can delete its data.
2. Install the native app under the Windows account that will operate it. Enter the Sitrad URL and credentials again and test connectivity. Use a fresh setup token from the organization download page. First activation requires network access. Credential replacement can invalidate an older device token.
3. Start sending. Check the organization, instrument names, zero readings, offline recovery and acknowledgement in a pilot installation. Verify stop authentication before broad deployment. Never run two agents for the same organization.
4. For rollback, drain and stop the native app first. Use `pnpm dev:collector:electron` or `pnpm dist:collector:electron` for the legacy app and reactivate it if necessary. Neither app imports the other's credentials or queue automatically.

The native app protects settings using Windows DPAPI for the current user under `%LOCALAPPDATA%\ColdMonitor`. Pending batches are stored in `readings/<organization UUID>` there. Restrict access to this directory and monitor disk space. A malformed batch stops delivery and remains on disk for investigation.

Release defaults to `https://api-cold-monitor.onrender.com`. The native app accepts the environment variables described below, then overrides them with `.env` and `.env.local` beside the executable, in that order. Only loopback supports cleartext HTTP/WS. Bind a verified Sitrad DER certificate to the exact configured Sitrad URL for self-signed deployments. An optional `config.json` beside the executable can provision the device. Remove plaintext provisioning files after successful activation. Do not package credentials. The installer does not publish to the web download route.

## Legacy Electron collector

### Seguranca e ativacao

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
