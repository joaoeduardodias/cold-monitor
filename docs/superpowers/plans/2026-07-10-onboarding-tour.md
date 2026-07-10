# Onboarding Guided Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar um tour guiado, multi-página e adaptado por papel, na primeira vez que o usuário acessa o app, incluindo um vídeo (com placeholder) de como configurar o coletor Electron.

**Architecture:** Flag por usuário no banco (`User.onboardingCompletedAt`) decide se o tour dispara. O `driver.js` renderiza os passos; um store Zustand mantém o cursor global (sobrevive à navegação). Um provider montado no layout `(home)` orquestra a passagem entre rotas; um launcher no dashboard semeia o store.

**Tech Stack:** Fastify 5 + Prisma 7 (API); Next 16 App Router + React 19 + Zustand + driver.js + Jest/RTL (web).

## Global Constraints

- Prettier: 2 espaços, 80 colunas, ponto-e-vírgula ausente (no-semi), aspas simples, imports ordenados (`simple-import-sort`). Rode `pnpm --filter web exec eslint <arquivos> --fix` após criar arquivos web.
- Testes API: Vitest, mock de Prisma **antes** do import da rota (`vi.mock('@/lib/prisma', ...)` + top-level `await import(...)`). Use helpers `buildTestApp`, `signToken`, `authHeaders`, `uuid`.
- Testes web: Jest + RTL (`pnpm --filter web exec jest`).
- Papéis: `ADMIN | EDITOR | OPERATOR | VIEWER` (de `@cold-monitor/auth`). Só `ADMIN` tem `manage all`.
- Textos do tour em pt-BR.
- `NEXT_PUBLIC_*` opcionais são lidos direto de `process.env` (padrão do `NEXT_PUBLIC_COLLECTOR_DOWNLOAD_URL`), **não** via `@cold-monitor/env`.
- Commits: Conventional Commits; terminar corpo com `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

## Desvios do spec (decididos na fundamentação do plano)

- **`add-instrument` removido:** o web não tem criação manual de instrumentos (são criados pelo coletor via WS `INSTRUMENT_CREATE`). O passo não tem elemento-alvo, então sai. Ordem `full` fica: brand → org-switcher → gauges → settings-nav (ADMIN) → notifications (ADMIN) → profile.
- Âncora `gauges` fica no `<div className="flex-1">` que envolve `InstrumentGridContent` em `organization-monitoring.tsx` (sempre presente no estado com instrumentos).
- Âncora `settings-nav` fica no item "Configurações" do dropdown de `ProfileButton` (só renderiza para quem tem `manage all`).

---

## Task 1: API — persistência do flag de onboarding

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (model `User`)
- Create (migração): `apps/api/prisma/migrations/<timestamp>_add_onboarding_completed_at/migration.sql` (gerada pelo Prisma)
- Modify: `apps/api/src/http/routes/auth/get-profile.ts`
- Modify: `apps/api/src/http/routes/auth/get-profile.test.ts`
- Create: `apps/api/src/http/routes/auth/complete-onboarding.ts`
- Test: `apps/api/src/http/routes/auth/complete-onboarding.test.ts`
- Modify: `apps/api/src/http/server.ts`

**Interfaces:**
- Produces: rota `PATCH /profile/onboarding` (auth) → `204`; `get-profile` passa a retornar `user.onboardingCompletedAt: Date | null`.

- [ ] **Step 1: Adicionar o campo ao schema Prisma**

Em `apps/api/prisma/schema.prisma`, no `model User`, adicionar após `updatedAt`:

```prisma
  onboardingCompletedAt DateTime? @map("onboarding_completed_at")
```

- [ ] **Step 2: Subir o banco e gerar a migração**

```bash
docker compose up -d
pnpm --filter @cold-monitor/api db:migrate --name add_onboarding_completed_at
```
Expected: cria a migração e aplica; `prisma generate` roda automaticamente.

- [ ] **Step 3: Escrever o teste da nova rota (falha)**

Create `apps/api/src/http/routes/auth/complete-onboarding.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  authHeaders,
  buildTestApp,
  makePrismaMock,
  signToken,
  uuid,
} from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { completeOnboarding } = await import('./complete-onboarding')

describe('PATCH /profile/onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(completeOnboarding)
    const response = await app.inject({
      method: 'PATCH',
      url: '/profile/onboarding',
    })
    expect(response.statusCode).toBe(401)
  })

  it('marks onboarding as completed for the current user', async () => {
    prismaMock.user.update.mockResolvedValue({ id: uuid('user') })
    const app = await buildTestApp(completeOnboarding)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'PATCH',
      url: '/profile/onboarding',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(204)
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: uuid('user') },
        data: expect.objectContaining({
          onboardingCompletedAt: expect.any(Date),
        }),
      }),
    )
  })
})
```

- [ ] **Step 4: Rodar o teste (deve falhar)**

Run: `pnpm --filter @cold-monitor/api exec vitest run src/http/routes/auth/complete-onboarding.test.ts`
Expected: FAIL — módulo `./complete-onboarding` não existe.

- [ ] **Step 5: Implementar a rota**

Create `apps/api/src/http/routes/auth/complete-onboarding.ts`:

```ts
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'

export async function completeOnboarding(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/profile/onboarding',
      {
        schema: {
          tags: ['Auth'],
          summary: 'Mark the authenticated user onboarding as completed.',
          operationId: 'completeOnboarding',
          security: [{ bearerAuth: [] }],
          response: {
            204: {
              type: 'null',
              description: 'Onboarding marked as completed.',
            },
          },
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()

        await prisma.user.update({
          where: { id: userId },
          data: { onboardingCompletedAt: new Date() },
        })

        return reply.status(204).send()
      },
    )
}
```

- [ ] **Step 6: Rodar o teste (deve passar)**

Run: `pnpm --filter @cold-monitor/api exec vitest run src/http/routes/auth/complete-onboarding.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 7: Expor o campo em get-profile**

Em `apps/api/src/http/routes/auth/get-profile.ts`:

No objeto de resposta `200 → user`, adicionar após `updatedAt: z.date(),`:
```ts
                onboardingCompletedAt: z.date().nullable(),
```
No `select` do `prisma.user.findUnique`, adicionar após `updatedAt: true,`:
```ts
            onboardingCompletedAt: true,
```
No objeto retornado em `reply.send`, adicionar após `updatedAt: user.updatedAt,`:
```ts
            onboardingCompletedAt: user.onboardingCompletedAt,
```

- [ ] **Step 8: Ajustar o mock do teste de get-profile**

Em `apps/api/src/http/routes/auth/get-profile.test.ts`, em cada objeto passado a `prismaMock.user.findUnique.mockResolvedValue({...})`, adicionar a propriedade:
```ts
    onboardingCompletedAt: null,
```
(garante que o schema de resposta `.nullable()` valide).

- [ ] **Step 9: Registrar a rota no servidor**

Em `apps/api/src/http/server.ts`:
Adicionar o import junto aos demais de `./routes/auth/...`:
```ts
import { completeOnboarding } from './routes/auth/complete-onboarding'
```
Adicionar o registro junto aos `app.register(...)` de auth (após `app.register(updateProfile)`):
```ts
app.register(completeOnboarding)
```

- [ ] **Step 10: Rodar a suíte completa da API**

Run: `pnpm --filter @cold-monitor/api test`
Expected: PASS (todos, incluindo `complete-onboarding` e `get-profile`).

- [ ] **Step 11: Commit**

```bash
git add apps/api/prisma apps/api/src/http/routes/auth/complete-onboarding.ts apps/api/src/http/routes/auth/complete-onboarding.test.ts apps/api/src/http/routes/auth/get-profile.ts apps/api/src/http/routes/auth/get-profile.test.ts apps/api/src/http/server.ts
git commit -m "feat: add onboarding completion flag and endpoint"
```

---

## Task 2: Web — modelo declarativo dos passos do tour

**Files:**
- Create: `apps/web/src/components/onboarding/tour-steps.ts`
- Test: `apps/web/src/components/onboarding/tour-steps.test.ts`

**Interfaces:**
- Produces:
  - `type TourVariant = 'setup' | 'full'`
  - `type TourStep = { id: string; path: (slug: string) => string; href?: (slug: string) => string; target: string; title: string; body: string; roles?: Role[]; variants: TourVariant[] }`
  - `const TOUR_STEPS: TourStep[]`
  - `function buildTourSteps(params: { variant: TourVariant; role: Role }): TourStep[]`

- [ ] **Step 1: Escrever o teste (falha)**

Create `apps/web/src/components/onboarding/tour-steps.test.ts`:

```ts
import { buildTourSteps } from './tour-steps'

describe('buildTourSteps', () => {
  it('inclui passos de admin (settings/notifications) para ADMIN na variante full', () => {
    const ids = buildTourSteps({ variant: 'full', role: 'ADMIN' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual([
      'brand',
      'org-switcher',
      'gauges',
      'settings-nav',
      'notifications',
      'profile',
    ])
  })

  it('remove passos de admin para VIEWER na variante full', () => {
    const ids = buildTourSteps({ variant: 'full', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual(['brand', 'org-switcher', 'gauges', 'profile'])
  })

  it('usa passos de setup (download + vídeo) quando não há instrumentos', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'ADMIN' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual([
      'brand',
      'org-switcher',
      'setup-download',
      'collector-video',
      'profile',
    ])
  })

  it('não inclui o passo de gauges na variante setup', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).not.toContain('gauges')
  })
})
```

- [ ] **Step 2: Rodar o teste (deve falhar)**

Run: `pnpm --filter web exec jest src/components/onboarding/tour-steps.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar as definições**

Create `apps/web/src/components/onboarding/tour-steps.ts`:

```ts
import type { Role } from '@cold-monitor/auth'

export type TourVariant = 'setup' | 'full'

export type TourStep = {
  id: string
  /** pathname (sem query) que o passo espera — usado para casar com usePathname */
  path: (slug: string) => string
  /** destino de navegação (com query, se diferente do path) */
  href?: (slug: string) => string
  target: string
  title: string
  body: string
  /** se ausente, o passo vale para todos os papéis */
  roles?: Role[]
  variants: TourVariant[]
}

const orgPath = (slug: string) => `/org/${slug}`
const settingsPath = (slug: string) => `/org/${slug}/settings`

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'brand',
    path: orgPath,
    target: '[data-tour="brand"]',
    title: 'Bem-vindo ao ColdMonitor',
    body: 'Este é o painel de monitoramento das suas câmaras frias. Vamos dar uma volta rápida.',
    variants: ['setup', 'full'],
  },
  {
    id: 'org-switcher',
    path: orgPath,
    target: '[data-tour="org-switcher"]',
    title: 'Suas organizações',
    body: 'Troque entre organizações por aqui. Cada uma tem seus próprios instrumentos e alertas.',
    variants: ['setup', 'full'],
  },
  {
    id: 'gauges',
    path: orgPath,
    target: '[data-tour="gauges"]',
    title: 'Leituras em tempo real',
    body: 'Cada medidor mostra a leitura atual do instrumento. A cor indica se está normal, em alerta ou crítico.',
    variants: ['full'],
  },
  {
    id: 'setup-download',
    path: orgPath,
    target: '[data-tour="setup-download"]',
    title: 'Instale o coletor',
    body: 'Você ainda não tem instrumentos. Baixe o app coletor para começar a receber leituras.',
    variants: ['setup'],
  },
  {
    id: 'collector-video',
    path: settingsPath,
    href: (slug) => `/org/${slug}/settings?tab=collector`,
    target: '[data-tour="collector-video"]',
    title: 'Como configurar o coletor',
    body: 'Assista ao passo a passo para instalar e ativar o coletor no computador da unidade.',
    variants: ['setup'],
  },
  {
    id: 'settings-nav',
    path: orgPath,
    target: '[data-tour="settings-nav"]',
    title: 'Configurações',
    body: 'Gerencie organização, usuários, coletor e notificações nas configurações.',
    roles: ['ADMIN'],
    variants: ['full'],
  },
  {
    id: 'notifications',
    path: settingsPath,
    href: (slug) => `/org/${slug}/settings?tab=notifications`,
    target: '[data-tour="notifications"]',
    title: 'Alertas por e-mail',
    body: 'Defina quem recebe alertas e com qual frequência quando um limite é ultrapassado.',
    roles: ['ADMIN'],
    variants: ['full'],
  },
  {
    id: 'profile',
    path: orgPath,
    target: '[data-tour="profile"]',
    title: 'Seu perfil',
    body: 'Aqui você acessa seu perfil, configurações e pode rever este tour quando quiser.',
    variants: ['setup', 'full'],
  },
]

export function buildTourSteps(params: {
  variant: TourVariant
  role: Role
}): TourStep[] {
  const { variant, role } = params

  return TOUR_STEPS.filter((step) => {
    if (!step.variants.includes(variant)) return false
    if (step.roles && !step.roles.includes(role)) return false
    return true
  })
}
```

- [ ] **Step 4: Rodar o teste (deve passar)**

Run: `pnpm --filter web exec jest src/components/onboarding/tour-steps.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Lint + commit**

```bash
pnpm --filter web exec eslint src/components/onboarding/tour-steps.ts src/components/onboarding/tour-steps.test.ts --fix
git add apps/web/src/components/onboarding/tour-steps.ts apps/web/src/components/onboarding/tour-steps.test.ts
git commit -m "feat: add onboarding tour step model"
```

---

## Task 3: Web — store do onboarding (Zustand)

**Files:**
- Create: `apps/web/src/stores/onboarding-store.ts`
- Test: `apps/web/src/stores/onboarding-store.test.ts`

**Interfaces:**
- Consumes: `TourVariant` de `tour-steps`.
- Produces: `useOnboardingStore` com estado `{ status: 'idle'|'running'|'done', variant, stepIds, index }` e ações `start`, `next`, `prev`, `finish`, `reset`.

- [ ] **Step 1: Escrever o teste (falha)**

Create `apps/web/src/stores/onboarding-store.test.ts`:

```ts
import { useOnboardingStore } from './onboarding-store'

const reset = () =>
  useOnboardingStore.setState({
    status: 'idle',
    variant: null,
    stepIds: [],
    index: 0,
  })

describe('onboarding-store', () => {
  beforeEach(reset)

  it('começa em idle', () => {
    expect(useOnboardingStore.getState().status).toBe('idle')
  })

  it('start coloca em running no índice 0', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a', 'b'] })
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.index).toBe(0)
    expect(s.stepIds).toEqual(['a', 'b'])
  })

  it('next avança sem passar do último índice', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    expect(useOnboardingStore.getState().index).toBe(1)
    useOnboardingStore.getState().next()
    expect(useOnboardingStore.getState().index).toBe(1)
  })

  it('prev volta sem passar de 0', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    useOnboardingStore.getState().prev()
    expect(useOnboardingStore.getState().index).toBe(0)
    useOnboardingStore.getState().prev()
    expect(useOnboardingStore.getState().index).toBe(0)
  })

  it('finish marca done', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a'] })
    useOnboardingStore.getState().finish()
    expect(useOnboardingStore.getState().status).toBe('done')
  })

  it('reset volta a running no índice 0', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    useOnboardingStore.getState().finish()
    useOnboardingStore.getState().reset()
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.index).toBe(0)
  })
})
```

- [ ] **Step 2: Rodar o teste (deve falhar)**

Run: `pnpm --filter web exec jest src/stores/onboarding-store.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar o store**

Create `apps/web/src/stores/onboarding-store.ts`:

```ts
'use client'

import { create } from 'zustand'

import type { TourVariant } from '@/components/onboarding/tour-steps'

type OnboardingStatus = 'idle' | 'running' | 'done'

type OnboardingStore = {
  status: OnboardingStatus
  variant: TourVariant | null
  stepIds: string[]
  index: number
  start: (params: { variant: TourVariant; stepIds: string[] }) => void
  next: () => void
  prev: () => void
  finish: () => void
  reset: () => void
}

export const useOnboardingStore = create<OnboardingStore>((set) => ({
  status: 'idle',
  variant: null,
  stepIds: [],
  index: 0,
  start: ({ variant, stepIds }) =>
    set({ status: 'running', variant, stepIds, index: 0 }),
  next: () =>
    set((state) => ({
      index: Math.min(state.index + 1, state.stepIds.length - 1),
    })),
  prev: () => set((state) => ({ index: Math.max(state.index - 1, 0) })),
  finish: () => set({ status: 'done' }),
  reset: () => set({ status: 'running', index: 0 }),
}))
```

- [ ] **Step 4: Rodar o teste (deve passar)**

Run: `pnpm --filter web exec jest src/stores/onboarding-store.test.ts`
Expected: PASS (6 testes).

- [ ] **Step 5: Lint + commit**

```bash
pnpm --filter web exec eslint src/stores/onboarding-store.ts src/stores/onboarding-store.test.ts --fix
git add apps/web/src/stores/onboarding-store.ts apps/web/src/stores/onboarding-store.test.ts
git commit -m "feat: add onboarding store"
```

---

## Task 4: Web — componente do vídeo do coletor (com placeholder)

**Files:**
- Create: `apps/web/src/components/onboarding/collector-setup-video.tsx`
- Test: `apps/web/src/components/onboarding/collector-setup-video.test.tsx`
- Modify: `apps/web/src/app/(home)/org/[slug]/settings/page.tsx` (montar na aba collector)

**Interfaces:**
- Produces: `<CollectorSetupVideo />` — sem props; lê `process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL`.

- [ ] **Step 1: Escrever o teste (falha)**

Create `apps/web/src/components/onboarding/collector-setup-video.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'

import { CollectorSetupVideo } from './collector-setup-video'

describe('CollectorSetupVideo', () => {
  const original = process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL

  afterEach(() => {
    process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL = original
  })

  it('mostra o placeholder quando não há URL de vídeo', () => {
    delete process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL
    render(<CollectorSetupVideo />)
    expect(screen.getByText(/vídeo tutorial em breve/i)).toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
  })

  it('renderiza o player com a fonte quando há URL', () => {
    process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL = '/videos/collector-setup.mp4'
    render(<CollectorSetupVideo />)
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.querySelector('source')?.getAttribute('src')).toBe(
      '/videos/collector-setup.mp4',
    )
  })
})
```

- [ ] **Step 2: Rodar o teste (deve falhar)**

Run: `pnpm --filter web exec jest src/components/onboarding/collector-setup-video.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar o componente**

Create `apps/web/src/components/onboarding/collector-setup-video.tsx`:

```tsx
import { PlayCircle } from 'lucide-react'

export function CollectorSetupVideo() {
  const videoUrl = process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL

  return (
    <section
      data-tour="collector-video"
      className="border-border bg-card rounded-xl border p-6"
    >
      <h2 className="text-xl font-semibold">Como configurar o coletor</h2>
      <p className="text-muted-foreground mt-2 text-sm">
        Passo a passo em vídeo para instalar e ativar o coletor no computador da
        unidade.
      </p>

      <div className="mt-4">
        {videoUrl ? (
          <video
            controls
            className="aspect-video w-full rounded-lg border"
            poster="/videos/collector-setup-poster.jpg"
          >
            <source src={videoUrl} type="video/mp4" />
            Seu navegador não suporta a reprodução de vídeo.
          </video>
        ) : (
          <div className="bg-muted/40 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
            <PlayCircle className="text-muted-foreground size-10" />
            <p className="text-sm font-medium">Vídeo tutorial em breve</p>
            <p className="text-muted-foreground max-w-md text-xs">
              Enquanto o vídeo não chega: baixe o coletor, gere o token de
              ativação na aba do coletor, instale no Windows da unidade e cole o
              token na primeira execução.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
```

- [ ] **Step 4: Rodar o teste (deve passar)**

Run: `pnpm --filter web exec jest src/components/onboarding/collector-setup-video.test.tsx`
Expected: PASS (2 testes).

- [ ] **Step 5: Montar na aba do coletor**

Em `apps/web/src/app/(home)/org/[slug]/settings/page.tsx`:
Adicionar o import junto aos outros de componentes:
```ts
import { CollectorSetupVideo } from '@/components/onboarding/collector-setup-video'
```
Dentro do `<TabsContent value="collector">`, imediatamente antes do `<DownloadCollectorCard ... />`, adicionar:
```tsx
            <CollectorSetupVideo />
```
(Se o `TabsContent` do coletor tiver um wrapper com `space-y-*`, o vídeo fica acima do card de download.)

- [ ] **Step 6: Lint + commit**

```bash
pnpm --filter web exec eslint src/components/onboarding/collector-setup-video.tsx src/components/onboarding/collector-setup-video.test.tsx "src/app/(home)/org/[slug]/settings/page.tsx" --fix
git add apps/web/src/components/onboarding/collector-setup-video.tsx apps/web/src/components/onboarding/collector-setup-video.test.tsx "apps/web/src/app/(home)/org/[slug]/settings/page.tsx"
git commit -m "feat: add collector setup video with placeholder"
```

---

## Task 5: Web — motor do tour (provider + driver.js + conclusão)

**Files:**
- Create: `apps/web/src/components/onboarding/wait-for-element.ts`
- Test: `apps/web/src/components/onboarding/wait-for-element.test.ts`
- Create: `apps/web/src/http/users/complete-onboarding.ts`
- Create: `apps/web/src/app/(home)/onboarding/actions.ts`
- Create: `apps/web/src/components/onboarding/onboarding-provider.tsx`
- Modify: `apps/web/src/app/(home)/layout.tsx`
- Modify: `apps/web/package.json` (dep `driver.js`)

**Interfaces:**
- Consumes: `useOnboardingStore`, `TOUR_STEPS`, `TourStep`.
- Produces: `<OnboardingProvider />` (montado no layout); `completeOnboardingAction()`; `waitForElement(selector, timeoutMs)`.

- [ ] **Step 1: Instalar o driver.js**

```bash
pnpm --filter web add driver.js
```
Expected: `driver.js` adicionado às dependencies.

- [ ] **Step 2: Escrever o teste do waitForElement (falha)**

Create `apps/web/src/components/onboarding/wait-for-element.test.ts`:

```ts
import { waitForElement } from './wait-for-element'

describe('waitForElement', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('resolve imediatamente quando o elemento já existe', async () => {
    document.body.innerHTML = '<div data-tour="x"></div>'
    const el = await waitForElement('[data-tour="x"]', 1000)
    expect(el).not.toBeNull()
  })

  it('resolve quando o elemento aparece depois', async () => {
    const promise = waitForElement('[data-tour="late"]', 1000)
    setTimeout(() => {
      document.body.innerHTML = '<div data-tour="late"></div>'
    }, 20)
    const el = await promise
    expect(el).not.toBeNull()
  })

  it('resolve null quando estoura o timeout', async () => {
    const el = await waitForElement('[data-tour="never"]', 30)
    expect(el).toBeNull()
  })
})
```

- [ ] **Step 3: Rodar o teste (deve falhar)**

Run: `pnpm --filter web exec jest src/components/onboarding/wait-for-element.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 4: Implementar waitForElement**

Create `apps/web/src/components/onboarding/wait-for-element.ts`:

```ts
export function waitForElement(
  selector: string,
  timeoutMs: number,
): Promise<Element | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector(selector)
    if (existing) {
      resolve(existing)
      return
    }

    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector)
      if (el) {
        observer.disconnect()
        clearTimeout(timer)
        resolve(el)
      }
    })

    observer.observe(document.body, { childList: true, subtree: true })

    const timer = setTimeout(() => {
      observer.disconnect()
      resolve(null)
    }, timeoutMs)
  })
}
```

- [ ] **Step 5: Rodar o teste (deve passar)**

Run: `pnpm --filter web exec jest src/components/onboarding/wait-for-element.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 6: Criar o cliente HTTP de conclusão**

Create `apps/web/src/http/users/complete-onboarding.ts`:

```ts
import { api } from '../api'

export async function completeOnboarding() {
  await api.patch('profile/onboarding')
}
```

- [ ] **Step 7: Criar a server action**

Create `apps/web/src/app/(home)/onboarding/actions.ts`:

```ts
'use server'

import { completeOnboarding } from '@/http/users/complete-onboarding'

export async function completeOnboardingAction() {
  try {
    await completeOnboarding()
  } catch {
    // silencioso: não bloquear o usuário se a marcação falhar
  }
}
```

- [ ] **Step 8: Implementar o provider (runner)**

Create `apps/web/src/components/onboarding/onboarding-provider.tsx`:

```tsx
'use client'

import 'driver.js/dist/driver.css'

import { driver, type Driver } from 'driver.js'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { useOnboardingStore } from '@/stores/onboarding-store'

import { TOUR_STEPS } from './tour-steps'
import { waitForElement } from './wait-for-element'

import { completeOnboardingAction } from '@/app/(home)/onboarding/actions'

function slugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/org\/([^/]+)/)
  return match?.[1] ?? null
}

export function OnboardingProvider() {
  const status = useOnboardingStore((s) => s.status)
  const stepIds = useOnboardingStore((s) => s.stepIds)
  const index = useOnboardingStore((s) => s.index)
  const next = useOnboardingStore((s) => s.next)
  const prev = useOnboardingStore((s) => s.prev)
  const finish = useOnboardingStore((s) => s.finish)

  const pathname = usePathname()
  const router = useRouter()
  const driverRef = useRef<Driver | null>(null)

  useEffect(() => {
    if (status !== 'running') {
      driverRef.current?.destroy()
      driverRef.current = null
      return
    }

    const slug = slugFromPath(pathname)
    const step = TOUR_STEPS.find((s) => s.id === stepIds[index])
    if (!slug || !step) return

    // Passo de outra rota: aguardando navegação — não faz nada aqui.
    if (step.path(slug) !== pathname) return

    const total = stepIds.length
    let cancelled = false

    const goNext = () => {
      const nextStep = TOUR_STEPS.find((s) => s.id === stepIds[index + 1])
      if (index >= total - 1 || !nextStep) {
        finish()
        void completeOnboardingAction()
        return
      }
      next()
      if (nextStep.path(slug) !== pathname) {
        router.push(nextStep.href ? nextStep.href(slug) : nextStep.path(slug))
      }
    }

    const goPrev = () => {
      const prevStep = TOUR_STEPS.find((s) => s.id === stepIds[index - 1])
      if (index <= 0 || !prevStep) return
      prev()
      if (prevStep.path(slug) !== pathname) {
        router.push(prevStep.href ? prevStep.href(slug) : prevStep.path(slug))
      }
    }

    const skip = () => {
      finish()
      void completeOnboardingAction()
    }

    waitForElement(step.target, 4000).then((el) => {
      if (cancelled) return
      if (!el) {
        // Alvo não apareceu: pula o passo para o tour nunca travar.
        goNext()
        return
      }

      const instance = driver({
        allowClose: true,
        overlayColor: 'rgba(15, 23, 42, 0.55)',
        steps: [
          {
            element: step.target,
            popover: {
              title: step.title,
              description: step.body,
              showButtons: ['next', 'previous', 'close'],
              nextBtnText: index === total - 1 ? 'Concluir' : 'Próximo',
              prevBtnText: 'Anterior',
              progressText: `Passo ${index + 1} de ${total}`,
            },
          },
        ],
        onNextClick: goNext,
        onPrevClick: goPrev,
        onCloseClick: skip,
      })

      driverRef.current = instance
      instance.drive()
    })

    return () => {
      cancelled = true
      driverRef.current?.destroy()
      driverRef.current = null
    }
  }, [status, stepIds, index, pathname, router, next, prev, finish])

  return null
}
```

- [ ] **Step 9: Montar o provider no layout**

Em `apps/web/src/app/(home)/layout.tsx`:
Adicionar o import:
```ts
import { OnboardingProvider } from '@/components/onboarding/onboarding-provider'
```
Trocar o retorno `return <div>{children}</div>` por:
```tsx
  return (
    <div>
      <OnboardingProvider />
      {children}
    </div>
  )
```

- [ ] **Step 10: Verificar build + lint (o runner do driver.js não é testável em unidade)**

```bash
pnpm --filter web exec eslint src/components/onboarding "src/app/(home)/onboarding/actions.ts" src/http/users/complete-onboarding.ts "src/app/(home)/layout.tsx" --fix
pnpm --filter web build
```
Expected: lint limpo; build passa.

Verificação manual (documentar no PR): com a stack rodando, um usuário novo (sem `onboardingCompletedAt`) vê o tour ao entrar no dashboard; "Próximo/Anterior" navegam; ao concluir/pular, o `PATCH /profile/onboarding` é chamado e o tour não reaparece.

- [ ] **Step 11: Commit**

```bash
git add apps/web/src/components/onboarding apps/web/src/http/users/complete-onboarding.ts "apps/web/src/app/(home)/onboarding/actions.ts" "apps/web/src/app/(home)/layout.tsx" apps/web/package.json pnpm-lock.yaml
git commit -m "feat: add onboarding tour engine (driver.js provider)"
```

---

## Task 6: Web — launcher, âncoras data-tour e "Rever tour"

**Files:**
- Create: `apps/web/src/components/onboarding/onboarding-launcher.tsx`
- Test: `apps/web/src/components/onboarding/onboarding-launcher.test.tsx`
- Create: `apps/web/src/components/onboarding/replay-tour-menu-item.tsx`
- Modify: `apps/web/src/http/users/get-profile.ts` (tipo)
- Modify: `apps/web/src/app/(home)/org/[slug]/page.tsx` (montar launcher)
- Modify: `apps/web/src/components/header.tsx` (âncoras brand)
- Modify: `apps/web/src/components/organization-switcher.tsx` (âncora org-switcher)
- Modify: `apps/web/src/components/organization-monitoring.tsx` (âncoras gauges + setup-download)
- Modify: `apps/web/src/components/profile-button.tsx` (âncora profile + settings-nav + "Rever tour")
- Modify: `apps/web/src/app/(home)/org/[slug]/settings/page.tsx` (âncora notifications)

**Interfaces:**
- Consumes: `useOnboardingStore`, `buildTourSteps`.
- Produces: `<OnboardingLauncher pending role hasInstruments />`; `<ReplayTourMenuItem role />`.

- [ ] **Step 1: Adicionar o campo ao tipo web de get-profile**

Em `apps/web/src/http/users/get-profile.ts`, no `interface GetProfileResponse → user`, adicionar após `updatedAt: string`:
```ts
    onboardingCompletedAt: string | null
```

- [ ] **Step 2: Escrever o teste do launcher (falha)**

Create `apps/web/src/components/onboarding/onboarding-launcher.test.tsx`:

```tsx
import { render } from '@testing-library/react'

import { useOnboardingStore } from '@/stores/onboarding-store'

import { OnboardingLauncher } from './onboarding-launcher'

const resetStore = () =>
  useOnboardingStore.setState({
    status: 'idle',
    variant: null,
    stepIds: [],
    index: 0,
  })

describe('OnboardingLauncher', () => {
  beforeEach(resetStore)

  it('semeia o store com a variante full quando pendente e há instrumentos', () => {
    render(
      <OnboardingLauncher pending role="ADMIN" hasInstruments slug="acme" />,
    )
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.variant).toBe('full')
    expect(s.stepIds).toContain('gauges')
  })

  it('usa a variante setup quando não há instrumentos', () => {
    render(
      <OnboardingLauncher
        pending
        role="ADMIN"
        hasInstruments={false}
        slug="acme"
      />,
    )
    expect(useOnboardingStore.getState().variant).toBe('setup')
  })

  it('não faz nada quando não está pendente', () => {
    render(
      <OnboardingLauncher
        pending={false}
        role="ADMIN"
        hasInstruments
        slug="acme"
      />,
    )
    expect(useOnboardingStore.getState().status).toBe('idle')
  })
})
```

- [ ] **Step 3: Rodar o teste (deve falhar)**

Run: `pnpm --filter web exec jest src/components/onboarding/onboarding-launcher.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 4: Implementar o launcher**

Create `apps/web/src/components/onboarding/onboarding-launcher.tsx`:

```tsx
'use client'

import type { Role } from '@cold-monitor/auth'
import { useEffect } from 'react'

import { useOnboardingStore } from '@/stores/onboarding-store'

import { buildTourSteps } from './tour-steps'

type OnboardingLauncherProps = {
  pending: boolean
  role: Role
  hasInstruments: boolean
  slug: string
}

export function OnboardingLauncher({
  pending,
  role,
  hasInstruments,
}: OnboardingLauncherProps) {
  useEffect(() => {
    if (!pending) return
    const store = useOnboardingStore.getState()
    if (store.status !== 'idle') return

    const variant = hasInstruments ? 'full' : 'setup'
    const steps = buildTourSteps({ variant, role })
    store.start({ variant, stepIds: steps.map((step) => step.id) })
  }, [pending, role, hasInstruments])

  return null
}
```

- [ ] **Step 5: Rodar o teste (deve passar)**

Run: `pnpm --filter web exec jest src/components/onboarding/onboarding-launcher.test.tsx`
Expected: PASS (3 testes).

- [ ] **Step 6: Implementar o item "Rever tour"**

Create `apps/web/src/components/onboarding/replay-tour-menu-item.tsx`:

```tsx
'use client'

import type { Role } from '@cold-monitor/auth'
import { LifeBuoy } from 'lucide-react'

import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useOnboardingStore } from '@/stores/onboarding-store'

import { buildTourSteps } from './tour-steps'

export function ReplayTourMenuItem({ role }: { role: Role }) {
  return (
    <DropdownMenuItem
      className="cursor-pointer"
      onSelect={() => {
        const steps = buildTourSteps({ variant: 'full', role })
        useOnboardingStore
          .getState()
          .start({ variant: 'full', stepIds: steps.map((step) => step.id) })
      }}
    >
      <LifeBuoy className="mr-2 size-4" />
      <span>Rever tour guiado</span>
    </DropdownMenuItem>
  )
}
```

- [ ] **Step 7: Ancorar brand no Header**

Em `apps/web/src/components/header.tsx`, no `<div className="flex items-center gap-2">` que envolve o ícone `Gauge` e o `<h1>ColdMonitor</h1>`, adicionar `data-tour="brand"`:
```tsx
          <div className="flex items-center gap-2" data-tour="brand">
```

- [ ] **Step 8: Ancorar org-switcher**

Em `apps/web/src/components/header.tsx`, envolver `<OrganizationSwitcher />` com um span âncora:
```tsx
          <span data-tour="org-switcher">
            <OrganizationSwitcher />
          </span>
```

- [ ] **Step 9: Ancorar gauges e setup-download**

Em `apps/web/src/components/organization-monitoring.tsx`:

No `EmptyMonitoringState`, no primeiro `<Button asChild size="lg" ...>` (o "Baixar app coletor"), envolver com um span âncora (o botão só existe quando `canManageOrganization`, mas a variante `setup` também roda para não-admin; por isso ancoramos no bloco de instruções sempre presente). Trocar o wrapper do CTA para incluir a âncora no container que sempre existe — adicionar `data-tour="setup-download"` no `<div className="max-w-2xl">`:
```tsx
          <div className="max-w-2xl" data-tour="setup-download">
```

Na função `OrganizationMonitoring`, no bloco com instrumentos, adicionar `data-tour="gauges"` ao `<div className="flex-1">`:
```tsx
      <div className="flex-1" data-tour="gauges">
```

- [ ] **Step 10: Ancorar profile + settings-nav + "Rever tour" no ProfileButton**

Em `apps/web/src/components/profile-button.tsx`:

Adicionar imports:
```ts
import { getCurrentMembership } from '@/auth/auth'
import { ReplayTourMenuItem } from './onboarding/replay-tour-menu-item'
```
Após `const currentOrg = await getCurrentOrg()`, obter o papel atual:
```ts
  const membership = currentOrg ? await getCurrentMembership(currentOrg) : null
  const role = membership?.role ?? 'VIEWER'
```
No `<DropdownMenuTrigger className="flex items-center space-x-2">`, adicionar `data-tour="profile"`:
```tsx
      <DropdownMenuTrigger
        className="flex items-center space-x-2"
        data-tour="profile"
      >
```
No item "Configurações" (`<DropdownMenuItem asChild>` que contém o `Link` de settings), adicionar `data-tour="settings-nav"` ao `<Link>`:
```tsx
            <Link
              href={`/org/${currentOrg}/settings`}
              className="cursor-pointer"
              data-tour="settings-nav"
            >
```
Antes do `<DropdownMenuSeparator />` que precede o item "Sair", adicionar o item de rever tour:
```tsx
        <ReplayTourMenuItem role={role} />
```

- [ ] **Step 11: Ancorar notifications na página de settings**

Em `apps/web/src/app/(home)/org/[slug]/settings/page.tsx`, no `<TabsTrigger value="notifications">`, adicionar `data-tour="notifications"`:
```tsx
            <TabsTrigger value="notifications" data-tour="notifications">
```
(Se o `TabsTrigger` de notifications estiver escrito em múltiplas linhas com ícone, adicione o atributo na tag de abertura.)

- [ ] **Step 12: Montar o launcher no dashboard**

Em `apps/web/src/app/(home)/org/[slug]/page.tsx`:
Adicionar imports:
```ts
import { getCurrentMembership } from '@/auth/auth'
import { OnboardingLauncher } from '@/components/onboarding/onboarding-launcher'
import { getProfile } from '@/http/users/get-profile'
```
Dentro do componente, após `const canManageOrganization = ...`, obter perfil e papel:
```ts
  const { user } = await getProfile()
  const membership = await getCurrentMembership(slug)
  const role = membership?.role ?? 'VIEWER'
  const onboardingPending = user.onboardingCompletedAt === null
```
Logo após `<Header />`, montar o launcher:
```tsx
      <OnboardingLauncher
        pending={onboardingPending}
        role={role}
        hasInstruments={hasInstruments}
        slug={slug}
      />
```

- [ ] **Step 13: Lint + testes + build**

```bash
pnpm --filter web exec eslint src/components/onboarding src/components/header.tsx src/components/organization-switcher.tsx src/components/organization-monitoring.tsx src/components/profile-button.tsx "src/app/(home)/org/[slug]/page.tsx" "src/app/(home)/org/[slug]/settings/page.tsx" src/http/users/get-profile.ts --fix
pnpm --filter web exec jest
pnpm --filter web build
```
Expected: lint limpo; todos os testes Jest passam; build passa.

- [ ] **Step 14: Commit**

```bash
git add apps/web/src
git commit -m "feat: wire onboarding tour launcher, anchors and replay"
```

---

## Verificação final

- [ ] `pnpm --filter @cold-monitor/api test` — verde
- [ ] `pnpm --filter web exec jest` — verde
- [ ] `pnpm --filter web build` — passa
- [ ] Verificação manual com a stack rodando: usuário novo vê o tour (variante correta por instrumentos/papel); navegação entre passos funciona; concluir/pular carimba o flag; "Rever tour" re-executa; aba do coletor mostra o placeholder do vídeo.

## Notas de execução do vídeo (pós-implementação, quando gravado)

1. Colocar `apps/web/public/videos/collector-setup.mp4` (e opcionalmente `collector-setup-poster.jpg`).
2. Definir `NEXT_PUBLIC_COLLECTOR_VIDEO_URL=/videos/collector-setup.mp4` no `.env`.
3. Sem passos de código; o componente passa a renderizar o player.
