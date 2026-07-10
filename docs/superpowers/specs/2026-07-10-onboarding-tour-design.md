# Design: Tour guiado de onboarding

**Data:** 2026-07-10
**Status:** Aprovado (brainstorming) — aguardando revisão do spec

## Objetivo

Quando um usuário acessa o app pela primeira vez, exibir um tour guiado que
ensina a usar a aplicação. O tour é multi-página (dashboard + áreas-chave),
adapta-se ao papel do usuário, trata o caso de organização sem instrumentos, e
só aparece uma vez por usuário (persistido no banco).

## Decisões (fechadas no brainstorming)

| Tema | Decisão |
|------|---------|
| Alcance | Dashboard + páginas-chave (instrumento, configurações, notificações) |
| Persistência | Flag por usuário no banco (`User.onboardingCompletedAt`) |
| Biblioteca | `driver.js` (~5kb, sem deps), orquestrada por store Zustand |
| Papel | Passos adaptados por permissão (ADMIN vê tudo; VIEWER/OPERATOR versão enxuta) |
| Estado vazio | Duas variantes: `setup` (sem instrumentos) e `full` (com instrumentos) |
| Explicação do coletor | Vídeo `.mp4` empacotado no app, na página do coletor; player com placeholder até o vídeo ser gravado |

**Fora de escopo (YAGNI):** analytics do tour, passos configuráveis por admin,
i18n (mantém pt-BR como o resto do app).

## Arquitetura

### 1. Persistência (API)

**Schema (`apps/api/prisma/schema.prisma`)** — adicionar ao model `User`:

```prisma
onboardingCompletedAt DateTime? @map("onboarding_completed_at")
```

Criar migração correspondente.

**`get-profile` (`routes/auth/get-profile.ts`)** — incluir `onboardingCompletedAt`
no `select` e no schema de resposta (`z.date().nullable()`). É a fonte que o web
usa para decidir se o tour está pendente (`onboardingCompletedAt === null`).

**Nova rota `PATCH /profile/onboarding` (`routes/auth/complete-onboarding.ts`)**:

- Plugin Fastify único, autenticado (`register(auth)` + `getCurrentUserId()`).
- Faz `prisma.user.update({ where: { id: userId }, data: { onboardingCompletedAt: new Date() } })`.
- Idempotente (chamar de novo apenas re-carimba a data; aceitável).
- Resposta `204 No Content` (sem corpo).
- Registrar em `server.ts` junto às rotas de `auth`.

### 2. Motor do tour (web)

**Dependência:** `driver.js` em `apps/web`. CSS de tema próprio
(`components/onboarding/driver-theme.css`) alinhado ao design system: cor primária
blue, cantos/spacing Shadcn, suporte a dark-mode via as mesmas variáveis do tema.

**`components/onboarding/tour-steps.ts`** — definição declarativa e ordenada:

```ts
type TourVariant = 'setup' | 'full'

type TourStep = {
  id: string
  route: (slug: string) => string   // rota-alvo do passo
  target: string                    // seletor, ex: '[data-tour="gauges"]'
  title: string
  body: string
  roles?: Role[]                    // se ausente: todos os papeis
  variants: TourVariant[]           // em quais variantes o passo participa
}

export const TOUR_STEPS: TourStep[] = [ /* ... */ ]

export function buildTourSteps(params: {
  variant: TourVariant
  role: Role
}): TourStep[]  // filtra por variante e papel, preservando ordem
```

`buildTourSteps` é função pura — unidade testável isolada.

**`stores/onboarding-store.ts`** (Zustand):

```ts
type OnboardingState = {
  status: 'idle' | 'running' | 'done'
  variant: TourVariant | null
  stepIds: string[]   // ids filtrados, na ordem — cursor global estável
  index: number
  start: (params: { variant: TourVariant; stepIds: string[] }) => void
  next: () => void
  prev: () => void
  finish: () => void  // -> status 'done'
  reset: () => void   // re-abrir (volta a 'running' com os mesmos stepIds)
}
```

O cursor (`index` sobre `stepIds`) é **global** e vive no store, sobrevivendo à
navegação entre páginas (o layout não remonta).

**`components/onboarding/onboarding-provider.tsx`** (client) — o *runner*,
montado uma vez dentro de `(home)/layout` (via wrapper client). Responsabilidades:

- Assina o store + `usePathname()`.
- Enquanto `status === 'running'`: resolve o passo atual (`stepIds[index]` →
  `TOUR_STEPS`). Se `step.route(slug) !== pathname`, aguarda (a navegação está em
  curso). Se a rota bate, usa `waitForElement(step.target)` (retry curto /
  MutationObserver p/ dados assíncronos) e então instancia driver.js com o trecho
  **contíguo** de passos da rota atual, começando em `index`.
- Intercepta avanço/retrocesso (`onNextClick`/`onPrevClick` do driver): ao cruzar
  o limite entre rotas, persiste o novo `index` no store e faz `router.push` para
  a próxima rota. Ao montar a nova rota, o efeito reavalia e retoma o driver.
- Botões: Próximo / Anterior / Pular (×) / Concluir (no último passo).
- Ao **Concluir ou Pular**: chama a server action de conclusão (ver abaixo) e
  `store.finish()`. Se `reset()` (re-abrir) foi a origem, ainda chama a conclusão
  para manter o flag carimbado — reabrir nunca "desmarca" o onboarding.

**`components/onboarding/onboarding-launcher.tsx`** (client) — montado no
dashboard (`org/[slug]/page.tsx`). Recebe do server: `onboardingPending: boolean`,
`role: Role`, `hasInstruments: boolean`, `slug`. Em `useEffect` de montagem:

- Se `onboardingPending && status === 'idle'`: escolhe `variant = hasInstruments ? 'full' : 'setup'`,
  chama `buildTourSteps({ variant, role })`, e `store.start(...)`.
- Se não pendente: não faz nada.

**Conclusão (web):**
- `http/users/complete-onboarding.ts` — cliente `ky` para `PATCH /profile/onboarding`.
- Server action (ex.: `app/(home)/onboarding/actions.ts`) que chama o cliente
  autenticado (token via cookie) e é invocada pelo provider ao concluir/pular.

### 3. Conteúdo dos passos e âncoras `data-tour`

Adicionar atributos `data-tour="..."` estáveis nos elementos-alvo:

| `data-tour` | Local | Variantes | Papel |
|-------------|-------|-----------|-------|
| `brand` | `Header` (logo/nav) | setup, full | todos |
| `org-switcher` | `OrganizationSwitcher` | setup, full | todos |
| `profile` | `ProfileButton` | setup, full | todos |
| `gauges` | primeiro card de instrumento (dashboard) | full | todos |
| `add-instrument` | botão adicionar instrumento | full | ADMIN |
| `setup-download` | CTA Download no `EmptyMonitoringState` | setup | todos |
| `collector-video` | player do vídeo na página do coletor (settings?tab=collector) | setup | todos |
| `settings-nav` | acesso a Configurações | full | ADMIN |
| `notifications` | seção/aba de notificações (settings) | full | ADMIN |

Ordem `full`: brand → org-switcher → gauges → add-instrument (ADMIN) →
settings-nav (ADMIN) → notifications (ADMIN) → profile.
Ordem `setup`: brand → org-switcher → setup-download → **(navega p/ coletor)**
collector-video → (config/notif só ADMIN) → profile.

Textos em pt-BR, curtos e didáticos, alinhados ao tom do app.

**Re-abrir:** item **"Rever tour guiado"** no dropdown do `ProfileButton`. Usa
exatamente a mesma lógica do launcher — deriva a variante por `hasInstruments` e
filtra por papel via `buildTourSteps` — e chama `store.start(...)` de novo. Roda o
tour independentemente do flag; concluir/pular continua carimbando o flag (nunca o
limpa). `store.reset()` cobre o caso em que os `stepIds` já estão no store da
sessão atual.

### 4. Vídeo de configuração do coletor Electron

Componente **`components/onboarding/collector-setup-video.tsx`** (client) exibido
na página do coletor (`settings?tab=collector`, junto ao `DownloadCollectorCard`).

- Player nativo `<video controls poster>` apontando para o asset empacotado.
- **Sinal único:** a env `NEXT_PUBLIC_COLLECTOR_VIDEO_URL` decide o modo. Se
  **definida** → renderiza o `<video>` com essa fonte (ex.:
  `/videos/collector-setup.mp4` servido de `public/`). Se **ausente** → renderiza
  um card placeholder ("Vídeo tutorial em breve") com um resumo textual curto dos
  passos — nunca um `<video>` quebrado.
- **Fluxo de gravação posterior:** o vídeo será gravado depois. Para publicá-lo,
  basta colocar `public/videos/collector-setup.mp4` e definir a env — sem mudança
  de código.
- Acessibilidade: `poster`, `controls`, legenda/`<track>` opcional (quando houver),
  título e descrição textual ao lado para quem não pode assistir.
- O passo `collector-video` do tour (variante `setup`) ancora neste componente
  (`data-tour="collector-video"`), então o tour leva o novato até o vídeo/guia.

Desacopla o envio da feature da gravação do vídeo: a página fica completa e
funcional com o placeholder; a gravação é um drop-in posterior + flag.

### 5. Testes

**API (Vitest):**
- `complete-onboarding.test.ts`: sem token → 401; com token → 2xx e `prisma.user.update`
  chamado com `onboardingCompletedAt`.
- Ajustar `get-profile.test.ts` para o novo campo, se o mock exigir.

**Web (Jest + RTL):**
- `tour-steps.test.ts` (puro): `buildTourSteps` monta a lista correta por
  variante × papel (ADMIN full vê add-instrument/settings; VIEWER não; setup sem gauges).
- `onboarding-store.test.ts`: transições `idle→running→done`, `next/prev` respeitam
  limites, `reset` volta a `running`.
- `onboarding-launcher.test.tsx` (RTL): semeia o store quando `onboardingPending`;
  não semeia quando concluído.
- `collector-setup-video.test.tsx` (RTL): renderiza o placeholder quando
  `NEXT_PUBLIC_COLLECTOR_VIDEO_URL` está ausente; renderiza `<video>` com a fonte
  correta quando a env está definida.

driver.js (posicionamento/DOM) não é testado unitariamente — a lógica de passos e
o store cobrem o comportamento.

## Fluxo de dados

```text
sign-in → dashboard (server: get-profile.onboardingCompletedAt, role, instruments)
   → <OnboardingLauncher pending role hasInstruments slug/>  (client, semeia store)
        → onboarding-store (status: running, stepIds, index=0)
             → <OnboardingProvider/> no layout (runner)
                  ├─ dirige driver.js na rota atual (waitForElement)
                  ├─ no limite de rota: persiste index + router.push
                  └─ concluir/pular → server action PATCH /profile/onboarding
                                          → store.finish() (status: done)
```

## Arquivos (novos / alterados)

**API**
- `prisma/schema.prisma` (+ nova migração)
- `src/http/routes/auth/complete-onboarding.ts` (novo) + `.test.ts`
- `src/http/routes/auth/get-profile.ts` (campo no select + schema)
- `src/http/server.ts` (registrar rota)

**Web**
- `src/http/users/complete-onboarding.ts` (novo)
- `src/app/(home)/onboarding/actions.ts` (novo — server action)
- `src/stores/onboarding-store.ts` (novo) + `.test.ts`
- `src/components/onboarding/tour-steps.ts` (novo) + `.test.ts`
- `src/components/onboarding/onboarding-provider.tsx` (novo)
- `src/components/onboarding/onboarding-launcher.tsx` (novo) + `.test.tsx`
- `src/components/onboarding/collector-setup-video.tsx` (novo) + `.test.tsx`
- `public/videos/collector-setup.mp4` (drop-in posterior — vídeo gravado depois)
- `src/components/onboarding/driver-theme.css` (novo)
- `src/app/(home)/org/[slug]/settings/components/` (montar `collector-setup-video`
  na aba do coletor, com `data-tour="collector-video"`)
- `src/app/(home)/layout.tsx` (montar provider via wrapper client)
- `src/app/(home)/org/[slug]/page.tsx` (montar launcher; passar flag/role/instruments)
- `src/components/header.tsx` / `organization-switcher.tsx` / `profile-button.tsx`
  / `organization-monitoring.tsx` / settings (`data-tour` + item "Rever tour")
- `package.json` (dep `driver.js`)

## Riscos / pontos de atenção

- **Multi-página**: o alvo pode não existir logo após `router.push` (dados
  assíncronos) → `waitForElement` com timeout e fallback (pular passo se o alvo
  não aparecer em N ms, para o tour nunca travar).
- **Papeis sem áreas admin**: garantir que a filtragem remove passos cujo alvo não
  existirá, evitando passos "órfãos".
- **Idempotência**: concluir/pular sempre carimba o flag; reabrir não o limpa.
