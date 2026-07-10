# Onboarding tour — notas da revisão final

Revisão whole-branch (2026-07-10) da branch `feat/onboarding-tour`. Os achados
abaixo foram **corrigidos** no commit `61acb56`. Registro mantido como histórico e
para a ressalva de verificação.

## ⚠️ Ressalva importante

O comportamento do tour (driver.js) **não é verificável neste ambiente** (sem
navegador). As correções foram feitas por raciocínio contra o código-fonte do
driver.js + `build` + testes unitários. **É necessário um smoke-test manual no
navegador** antes de considerar o tour 100%: primeira visita dispara o tour;
Próximo/Anterior; Pular e Esc/clique fora persistem a conclusão (não reaparece no
próximo login); variantes setup/full; "Rever tour guiado".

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
