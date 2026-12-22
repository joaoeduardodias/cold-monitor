# Onboarding tour — notas da revisão final

Revisão whole-branch (2026-07-10) da branch `feat/onboarding-tour`. Os achados
abaixo foram **corrigidos** no commit `61acb56`. Registro mantido como histórico e
para a ressalva de verificação.

## ✅ Verificado no navegador (2026-07-13)

A ressalva anterior ("comportamento do driver.js não verificável sem navegador")
está **resolvida**. O tour foi exercitado ponta a ponta com Chromium (Playwright)
contra a stack completa (Postgres + API + web), com o usuário semeado
`johndoe@acme.com` (ADMIN em `acme-admin`, org com instrumentos → variante `full`,
5 passos). Todos os 17 checks passaram:

- primeira visita dispara o tour no passo `brand`; progresso "Passo 1 de 5";
- `Próximo` avança; **`Anterior` volta** (fix #1 confirmado em runtime);
- o passo `notifications` navega para `/settings?tab=notifications` e ancora na
  aba certa; o passo `profile` volta ao dashboard;
- `Concluir`, `Pular` e **`Esc`** (fix #2) persistem `onboarding_completed_at` —
  confirmado no banco — e o tour **não reaparece** após reload;
- "Rever tour guiado" reinicia o tour.

Regressão coberta de forma durável em `apps/web/e2e/onboarding-tour.spec.ts`
(inicia o tour pelo "Rever tour guiado", então não depende de rearmar o flag no
banco). Rodar com a stack de pé:

```bash
E2E_EMAIL=johndoe@acme.com E2E_PASSWORD="$SEED_USER_PASSWORD" E2E_ORG_SLUG=acme-admin \
  pnpm --filter web test:e2e
```

A variante `setup` também foi exercitada em navegador (esvaziando os instrumentos
de uma org no banco de dev): ADMIN recebe 5 passos incluindo `setup-download` e
`collector-video` — este último navega para `/settings?tab=collector` e destaca o
**placeholder do vídeo** —, e nenhum passo de `gauges`. Um VIEWER na mesma org
recebe 4 passos, **sem** `collector-video`, e chega ao fim sem travar (fix #4
confirmado).

## Achados corrigidos

- **#1 (Critical)** Botão "Anterior" morto — provider passou a renderizar botões
  próprios via `onPopoverRender` (contorna o prev-disable do driver.js).
- **#2 (Critical)** Fechar por Esc/overlay não persistia — roteado por
  `onDestroyStarted → skip()` com `dismissedRef` anti-duplo-disparo; teardown
  programático usa `destroy()` (g(false)) que não reentra no hook.
- **#3 (Important)** `settings-nav` apontava p/ elemento oculto — passo e âncora
  removidos (o passo `notifications` já leva às configurações).
- **#4 (Important)** `setup` travava não-admin em `collector-video` — passo gated
  a `roles: ['ADMIN']`.
- **#5 (Important)** "Rever tour" ignorava `hasInstruments` — agora deriva a
  variante (`ProfileButton` busca a contagem de instrumentos e passa a flag).
- **#6 (Minor)** Flicker entre passos — aceito (recriação single-step por passo).
- **#7 (Minor)** Código morto removido (`slug` no launcher, `reset` no store).
- **#8 (Minor)** `completeOnboardingAction` engole erros (intencional; a rota é
  idempotente, então re-tentativa em novo login é inofensiva).
