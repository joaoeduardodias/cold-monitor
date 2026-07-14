# Collector Token Exchange Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir a regra de negócio de tokens collector↔API↔web: o WS passa a trocar setup tokens por device tokens (e rotacionar tokens perto de expirar), `/devices/auth/latest` passa a expor apenas setup tokens pendentes com validade, e a web mostra estado/validade e avisa que gerar token desconecta o coletor atual.

**Architecture:** A decisão de troca/rotação vira um util puro testável (`resolveAgentDeviceToken`) injetado no AUTH do WS `/ws/agent` — o `AUTH_OK` devolve o token novo, que o collector já persiste hoje (nenhuma mudança no collector). A rota `/devices/auth/latest` muda de contrato: `latest` só para setup tokens não trocados (com `expiresAt` derivado de `createdAt + 10min`), mais o booleano `activeDeviceExists`. A web consome o novo contrato e renderiza 4 estados (pendente válido / expirado / já utilizado / nenhum).

**Tech Stack:** Fastify 5 + @fastify/jwt + Prisma (API, Vitest 2.x), Next.js 16 + ky (web, Jest + RTL).

## Contexto do bug (para o implementador)

Fluxo pretendido: web gera **setup token** (JWT `scope: 'collector_setup'`, 10 min) via `POST /devices/auth/bootstrap` → collector troca por **device token** (30 dias) via `POST /devices/auth/login` → device token autentica o WS `/ws/agent`. O bug: o bootstrap grava o setup token também na coluna `token`, o AUTH do WS não checa `scope` e ecoa o mesmo token no `AUTH_OK`, e o collector persiste esse eco como token permanente — ficando com um token de 10 min que morre na primeira reconexão.

## Global Constraints

- **Não alterar**: `POST /devices/auth/bootstrap`, `POST /devices/auth/login`, o app collector (`apps/collector`), schema Prisma, mensagens de erro existentes do WS.
- Device token: JWT `{ sub, organizationId }` com `expiresIn: '30d'` (igual ao `/devices/auth/login`).
- Setup token TTL: 10 minutos (o bootstrap usa `expiresIn: '10m'`; `SETUP_TOKEN_TTL_MS = 10 * 60 * 1000` deve casar com isso).
- Rotação: rotacionar device token quando faltar menos de 7 dias para expirar (`ROTATION_THRESHOLD_SECONDS = 7 * 24 * 60 * 60`).
- API testa com Vitest (`pnpm --filter @cold-monitor/api test`); mock de Prisma via `makePrismaMock()` + `vi.mock` ANTES do import do módulo (padrão em `apps/api/src/test/helpers.ts`).
- Web testa com Jest + RTL (`pnpm --filter web test`).
- WS routes: testes end-to-end crasham o type provider — `agent.test.ts` só verifica registro de rota; a lógica nova DEVE morar no util testável.
- TypeScript forte, sem `any`. Prettier: 2 espaços, 80 colunas, aspas simples. ESLint exige imports ordenados.
- Commits: Conventional Commit + trailer `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: Util `resolveAgentDeviceToken` (TDD)

**Files:**
- Create: `apps/api/src/utils/websocket/resolve-agent-device-token.ts`
- Test: `apps/api/src/utils/websocket/resolve-agent-device-token.test.ts`

**Interfaces:**
- Consumes: `prisma` de `@/lib/prisma`; `makePrismaMock` de `@/test/helpers`.
- Produces (Task 2 depende):
  - `resolveAgentDeviceToken(args): Promise<{ token: string; issued: boolean }>` com `args = { decoded: AgentTokenPayload; presentedToken: string; deviceId: string; organizationId: string; signDeviceToken: (payload: { sub: string; organizationId: string }) => Promise<string>; nowSeconds?: number }`
  - `type AgentTokenPayload = { sub: string; organizationId?: string; scope?: string; exp?: number }`
  - `ROTATION_THRESHOLD_SECONDS = 604800`

- [ ] **Step 1: Escrever os testes que falham**

```ts
// apps/api/src/utils/websocket/resolve-agent-device-token.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makePrismaMock } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { ROTATION_THRESHOLD_SECONDS, resolveAgentDeviceToken } = await import(
  './resolve-agent-device-token'
)

const NOW = 1_800_000_000

describe('resolveAgentDeviceToken', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps a device token that is far from expiry', async () => {
    const signDeviceToken = vi.fn()

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', exp: NOW + ROTATION_THRESHOLD_SECONDS + 60 },
      presentedToken: 'device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'device-token', issued: false })
    expect(signDeviceToken).not.toHaveBeenCalled()
    expect(prismaMock.collectorDevice.update).not.toHaveBeenCalled()
  })

  it('exchanges a setup token for a fresh device token', async () => {
    const signDeviceToken = vi.fn().mockResolvedValue('new-device-token')

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', scope: 'collector_setup', exp: NOW + 600 },
      presentedToken: 'setup-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'new-device-token', issued: true })
    expect(signDeviceToken).toHaveBeenCalledWith({
      sub: 'user-1',
      organizationId: 'org-1',
    })
    expect(prismaMock.collectorDevice.update).toHaveBeenCalledWith({
      where: { id: 'dev-1' },
      data: { token: 'new-device-token', setupToken: null },
    })
  })

  it('rotates a device token that is close to expiry', async () => {
    const signDeviceToken = vi.fn().mockResolvedValue('rotated-token')

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', exp: NOW + ROTATION_THRESHOLD_SECONDS - 60 },
      presentedToken: 'old-device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'rotated-token', issued: true })
    expect(prismaMock.collectorDevice.update).toHaveBeenCalledWith({
      where: { id: 'dev-1' },
      data: { token: 'rotated-token', setupToken: null },
    })
  })

  it('does not rotate when exp is absent', async () => {
    const signDeviceToken = vi.fn()

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1' },
      presentedToken: 'device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'device-token', issued: false })
    expect(prismaMock.collectorDevice.update).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `pnpm --filter @cold-monitor/api test -- resolve-agent-device-token`
Expected: FAIL — `Cannot find module './resolve-agent-device-token'` (ou equivalente).

- [ ] **Step 3: Implementar o util**

```ts
// apps/api/src/utils/websocket/resolve-agent-device-token.ts
import { prisma } from '@/lib/prisma'

export const ROTATION_THRESHOLD_SECONDS = 7 * 24 * 60 * 60

export type AgentTokenPayload = {
  sub: string
  organizationId?: string
  scope?: string
  exp?: number
}

type ResolveAgentDeviceTokenArgs = {
  decoded: AgentTokenPayload
  presentedToken: string
  deviceId: string
  organizationId: string
  signDeviceToken: (payload: {
    sub: string
    organizationId: string
  }) => Promise<string>
  nowSeconds?: number
}

/**
 * Decide qual token o AUTH_OK do WS deve devolver ao collector:
 * - setup token (scope collector_setup): troca por device token novo de 30d
 * - device token perto de expirar (< 7 dias): rotaciona
 * - device token saudável: mantém
 * Quando emite token novo, persiste na linha do device e limpa o setupToken.
 */
export async function resolveAgentDeviceToken({
  decoded,
  presentedToken,
  deviceId,
  organizationId,
  signDeviceToken,
  nowSeconds = Math.floor(Date.now() / 1000),
}: ResolveAgentDeviceTokenArgs): Promise<{ token: string; issued: boolean }> {
  const isSetupToken = decoded.scope === 'collector_setup'
  const expiresSoon =
    typeof decoded.exp === 'number' &&
    decoded.exp - nowSeconds < ROTATION_THRESHOLD_SECONDS

  if (!isSetupToken && !expiresSoon) {
    return { token: presentedToken, issued: false }
  }

  const token = await signDeviceToken({
    sub: decoded.sub,
    organizationId,
  })

  await prisma.collectorDevice.update({
    where: { id: deviceId },
    data: { token, setupToken: null },
  })

  return { token, issued: true }
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `pnpm --filter @cold-monitor/api test -- resolve-agent-device-token`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/utils/websocket/resolve-agent-device-token.ts apps/api/src/utils/websocket/resolve-agent-device-token.test.ts
git commit -m "feat: add agent device token exchange and rotation util

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Troca/rotação no AUTH do WS `/ws/agent`

**Files:**
- Modify: `apps/api/src/http/routes/ws/agent.ts`

**Interfaces:**
- Consumes (Task 1): `resolveAgentDeviceToken`, `AgentTokenPayload` de `@/utils/websocket/resolve-agent-device-token`.
- Produces: `AUTH_OK.payload.token` passa a ser o token resolvido (novo quando houve troca/rotação). O collector já persiste esse valor — nenhuma mudança lá.

- [ ] **Step 1: Editar `agent.ts`**

Três edições pontuais:

1. Adicionar o import (junto aos imports de `@/utils/websocket/...`, ordem alfabética):

```ts
import {
  type AgentTokenPayload,
  resolveAgentDeviceToken,
} from '@/utils/websocket/resolve-agent-device-token'
```

2. Trocar a tipagem do decode (hoje `let decoded: { sub: string; organizationId?: string }` seguido de `app.jwt.verify<{ sub: string; organizationId?: string }>(token)`) por:

```ts
            let decoded: AgentTokenPayload
            try {
              decoded = app.jwt.verify<AgentTokenPayload>(token)
```

3. Logo APÓS o bloco que valida `collectorDevice?.stopPassword` (o `if (!collectorDevice?.stopPassword) { ... return }`) e ANTES do bloco `if (authenticatedOrgId && ...)`, inserir:

```ts
              const { token: resolvedToken } = await resolveAgentDeviceToken({
                decoded,
                presentedToken: token,
                deviceId: collectorDevice.id,
                organizationId: organization.id,
                signDeviceToken: async (payload) =>
                  app.jwt.sign(payload, { expiresIn: '30d' }),
              })
```

E no `AUTH_OK` (hoje `payload: { token, organizationId: ..., stopPassword: ... }`), trocar `token` por `token: resolvedToken`:

```ts
              conn.send(JSON.stringify({
                type: 'AUTH_OK',
                payload: {
                  token: resolvedToken,
                  organizationId: organization.id,
                  stopPassword: collectorDevice.stopPassword,
                },
              }))
```

- [ ] **Step 2: Rodar a suíte da API**

Run: `pnpm --filter @cold-monitor/api test`
Expected: todos os testes passam (incluindo `agent.test.ts`, que verifica registro da rota).

- [ ] **Step 3: Lint e build da API**

Run: `pnpm --filter @cold-monitor/api lint && pnpm --filter @cold-monitor/api build`
Expected: sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/http/routes/ws/agent.ts
git commit -m "fix: exchange setup tokens and rotate expiring tokens on agent auth

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Novo contrato de `GET /devices/auth/latest`

**Files:**
- Modify: `apps/api/src/http/routes/devices/auth-login.ts` (apenas a rota `/devices/auth/latest`)
- Modify: `apps/api/src/http/routes/devices/auth-login.test.ts` (apenas o describe `GET /devices/auth/latest`)

**Interfaces:**
- Produces (Task 4 depende) — response 200:

```ts
{
  latest: {
    setupToken: string
    stopPassword: string
    createdAt: Date
    expiresAt: Date
  } | null,
  activeDeviceExists: boolean
}
```

`latest` só é preenchido para setup token PENDENTE (ainda não trocado, `setupToken != null`). `activeDeviceExists` indica que existe device ativo já trocado (`setupToken == null`).

- [ ] **Step 1: Atualizar os testes do describe `GET /devices/auth/latest`**

Substituir os testes `returns null when nothing stored` e `returns latest device token info` por (mantendo o `returns 401 without token` como está):

```ts
  it('returns null latest when nothing stored', async () => {
    prismaMock.member.findFirst.mockResolvedValue({ id: uuid('memb') })
    prismaMock.collectorDevice.findFirst.mockResolvedValue(null)
    const app = await buildTestApp(devicesAuthLoginRoute)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/devices/auth/latest?organizationId=${uuid('org')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      latest: null,
      activeDeviceExists: false,
    })
  })

  it('returns a pending setup token with expiry', async () => {
    const createdAt = new Date('2026-07-14T12:00:00.000Z')
    prismaMock.member.findFirst.mockResolvedValue({ id: uuid('memb') })
    prismaMock.collectorDevice.findFirst
      .mockResolvedValueOnce({
        setupToken: 'setup-1',
        stopPassword: 'pwd',
        createdAt,
      })
      .mockResolvedValueOnce(null)
    const app = await buildTestApp(devicesAuthLoginRoute)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/devices/auth/latest?organizationId=${uuid('org')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.latest.setupToken).toBe('setup-1')
    expect(body.latest.stopPassword).toBe('pwd')
    expect(body.latest.expiresAt).toBe('2026-07-14T12:10:00.000Z')
    expect(body.activeDeviceExists).toBe(false)
  })

  it('returns null latest with activeDeviceExists after exchange', async () => {
    prismaMock.member.findFirst.mockResolvedValue({ id: uuid('memb') })
    prismaMock.collectorDevice.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: uuid('device') })
    const app = await buildTestApp(devicesAuthLoginRoute)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/devices/auth/latest?organizationId=${uuid('org')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      latest: null,
      activeDeviceExists: true,
    })
  })
```

- [ ] **Step 2: Rodar e confirmar que os novos testes falham**

Run: `pnpm --filter @cold-monitor/api test -- auth-login`
Expected: FAIL nos 2 novos casos (schema/handler antigos).

- [ ] **Step 3: Reescrever a rota `/devices/auth/latest`**

Substituir o schema de response e o handler da rota GET por:

```ts
const SETUP_TOKEN_TTL_MS = 10 * 60 * 1000
```

(constante no topo do arquivo, junto de `generateStopPassword`)

Schema:

```ts
        response: {
          200: z.object({
            latest: z.object({
              setupToken: z.string(),
              stopPassword: z.string(),
              createdAt: z.date(),
              expiresAt: z.date(),
            }).nullable(),
            activeDeviceExists: z.boolean(),
          }),
        },
```

Handler (mantendo a checagem de membership exatamente como está; substituir daí para baixo):

```ts
      const pending = await prisma.collectorDevice.findFirst({
        where: {
          organizationId,
          isActive: true,
          setupToken: {
            not: null,
          },
          stopPassword: {
            not: null,
          },
        },
        select: {
          setupToken: true,
          stopPassword: true,
          createdAt: true,
        },
        orderBy: {
          updatedAt: 'desc',
        },
      })

      const activeDevice = await prisma.collectorDevice.findFirst({
        where: {
          organizationId,
          isActive: true,
          setupToken: null,
        },
        select: {
          id: true,
        },
      })

      const latest =
        pending?.setupToken && pending.stopPassword
          ? {
              setupToken: pending.setupToken,
              stopPassword: pending.stopPassword,
              createdAt: pending.createdAt,
              expiresAt: new Date(
                pending.createdAt.getTime() + SETUP_TOKEN_TTL_MS,
              ),
            }
          : null

      return reply.status(200).send({
        latest,
        activeDeviceExists: Boolean(activeDevice),
      })
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `pnpm --filter @cold-monitor/api test -- auth-login`
Expected: PASS (todos os describes do arquivo, incluindo bootstrap e login intactos).

- [ ] **Step 5: Lint + suíte completa da API**

Run: `pnpm --filter @cold-monitor/api lint && pnpm --filter @cold-monitor/api test`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/http/routes/devices/auth-login.ts apps/api/src/http/routes/devices/auth-login.test.ts
git commit -m "fix: expose only pending setup tokens with expiry in devices latest

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Web — estados e aviso no card de download

**Files:**
- Modify: `apps/web/src/app/(home)/org/[slug]/download/download-collector-card.tsx`
- Test (create): `apps/web/src/app/(home)/org/[slug]/download/download-collector-card.test.tsx`

**Interfaces:**
- Consumes (Task 3): novo contrato de `GET devices/auth/latest` (ver Task 3).
- Produces: nada consumido por outras tasks.

- [ ] **Step 1: Escrever os testes que falham**

```tsx
// apps/web/src/app/(home)/org/[slug]/download/download-collector-card.test.tsx
import { render, screen } from '@testing-library/react'

import { api } from '@/http/api'

import { DownloadCollectorCard } from './download-collector-card'

jest.mock('@/http/api', () => ({
  api: { get: jest.fn(), post: jest.fn() },
}))

const mockedGet = api.get as jest.Mock

function mockLatestResponse(body: unknown) {
  mockedGet.mockReturnValue({
    json: () => Promise.resolve(body),
  })
}

describe('DownloadCollectorCard', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('shows a pending setup token with its expiry', async () => {
    mockLatestResponse({
      latest: {
        setupToken: 'setup-abc',
        stopPassword: 'pwd-123',
        createdAt: new Date(Date.now() - 60_000).toISOString(),
        expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(),
      },
      activeDeviceExists: false,
    })

    render(<DownloadCollectorCard organizationId="org-1" />)

    expect(await screen.findByText('setup-abc')).toBeInTheDocument()
    expect(screen.getByText('pwd-123')).toBeInTheDocument()
    expect(screen.getByText(/expira em/i)).toBeInTheDocument()
  })

  it('marks an expired setup token', async () => {
    mockLatestResponse({
      latest: {
        setupToken: 'setup-old',
        stopPassword: 'pwd-123',
        createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        expiresAt: new Date(Date.now() - 10 * 60_000).toISOString(),
      },
      activeDeviceExists: false,
    })

    render(<DownloadCollectorCard organizationId="org-1" />)

    expect(await screen.findByText(/token expirado/i)).toBeInTheDocument()
  })

  it('shows the used state after the collector exchanged the token', async () => {
    mockLatestResponse({
      latest: null,
      activeDeviceExists: true,
    })

    render(<DownloadCollectorCard organizationId="org-1" />)

    expect(
      await screen.findByText(/já foi utilizado pelo coletor/i),
    ).toBeInTheDocument()
  })

  it('shows the empty state when no token was generated', async () => {
    mockLatestResponse({
      latest: null,
      activeDeviceExists: false,
    })

    render(<DownloadCollectorCard organizationId="org-1" />)

    expect(
      await screen.findByText(/nenhum token foi gerado/i),
    ).toBeInTheDocument()
  })

  it('warns that generating a new token disconnects the current collector', async () => {
    mockLatestResponse({ latest: null, activeDeviceExists: false })

    render(<DownloadCollectorCard organizationId="org-1" />)

    expect(
      await screen.findByText(/desconecta o coletor/i),
    ).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `pnpm --filter web test -- download-collector-card`
Expected: FAIL (estados/textos ainda não existem).

- [ ] **Step 3: Atualizar o componente**

Edições em `download-collector-card.tsx`:

1. Tipo da resposta:

```ts
type LatestCollectorResponse = {
  latest: {
    setupToken: string
    stopPassword: string
    createdAt: string
    expiresAt: string
  } | null
  activeDeviceExists: boolean
}
```

2. Estado novo (substituindo `latestToken`/`latestStopPassword` diretos):

```ts
  const [latest, setLatest] = useState<LatestCollectorResponse['latest']>(null)
  const [activeDeviceExists, setActiveDeviceExists] = useState(false)
```

Em `loadLatestCredentials`, após o `.json<LatestCollectorResponse>()`:

```ts
      setLatest(response.latest)
      setActiveDeviceExists(response.activeDeviceExists)
```

3. Aviso fixo logo abaixo dos botões (antes do bloco `{errorMessage && ...}`):

```tsx
      <p className="text-muted-foreground mt-3 text-xs">
        Atenção: gerar um novo token desconecta o coletor atualmente conectado
        nesta organização.
      </p>
```

4. Substituir o bloco "Último token e senha gerados" (o `div.bg-muted` final) por:

```tsx
      <div className="bg-muted mt-4 rounded-md p-4">
        <p className="text-sm font-medium">Último token e senha gerados</p>

        {isLoadingLatest && (
          <p className="text-muted-foreground mt-2 text-xs">Carregando...</p>
        )}

        {latestErrorMessage && (
          <p className="mt-2 text-xs text-red-600">{latestErrorMessage}</p>
        )}

        {!isLoadingLatest && !latestErrorMessage && !latest && (
          <p className="text-muted-foreground mt-2 text-xs">
            {activeDeviceExists
              ? 'O último token gerado já foi utilizado pelo coletor. Gere um novo apenas se precisar reinstalar.'
              : 'Nenhum token foi gerado para esta organização ainda.'}
          </p>
        )}

        {!isLoadingLatest && !latestErrorMessage && latest && (
          <>
            {isLatestExpired ? (
              <p className="mt-2 text-xs font-medium text-red-600">
                Token expirado. Gere um novo token de ativação.
              </p>
            ) : (
              <p className="text-muted-foreground mt-2 text-xs">
                Expira em: {new Date(latest.expiresAt).toLocaleString('pt-BR')}
              </p>
            )}

            <p className="mt-3 text-xs font-medium">Token</p>
            <p className="mt-1 font-mono text-xs break-all">
              {latest.setupToken}
            </p>

            <p className="mt-3 text-xs font-medium">Senha (stopPassword)</p>
            <p className="mt-1 font-mono text-xs break-all">
              {latest.stopPassword}
            </p>
          </>
        )}
      </div>
```

com o derivado (logo após os `useState`):

```ts
  const isLatestExpired = latest
    ? new Date(latest.expiresAt).getTime() < Date.now()
    : false
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `pnpm --filter web test -- download-collector-card`
Expected: PASS (5 tests).

- [ ] **Step 5: Lint + suíte + build do web**

Run: `pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/src/app/(home)/org/[slug]/download/download-collector-card.tsx" "apps/web/src/app/(home)/org/[slug]/download/download-collector-card.test.tsx"
git commit -m "feat: show setup token state and disconnect warning on download page

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Validação final

**Files:** nenhum novo.

- [ ] **Step 1: Suíte completa do monorepo**

Run: `pnpm lint && pnpm build && pnpm test`
Expected: todas as tasks do Turbo verdes.

- [ ] **Step 2: Verificação de fluxo (raciocínio + smoke)**

Conferir no código final que:
1. WS AUTH com setup token → `AUTH_OK.payload.token` é um token NOVO de 30d e a linha do device fica `token = novo, setupToken = null`.
2. `/devices/auth/latest` após a troca → `{ latest: null, activeDeviceExists: true }`.
3. Web renderiza os 4 estados e o aviso de desconexão.
