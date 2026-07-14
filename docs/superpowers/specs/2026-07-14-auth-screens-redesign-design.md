# Design: Refinamento visual das telas de autenticação (web)

**Data:** 2026-07-14
**Escopo:** `apps/web` — telas de sign-in, sign-up e forgot-password
**Direção aprovada:** card branco centralizado, refinado; sem redefinição de paleta

## Objetivo

Melhorar o acabamento visual das telas de autenticação mantendo o layout
atual (card centralizado sobre fundo claro) e a paleta existente (azul
primário, card branco). Nenhuma mudança de comportamento, rotas, ações ou
validação.

## O que muda

### Fundo — `apps/web/src/app/auth/layout.tsx`

- Mantém o gradiente claro atual (`from-blue-50 to-indigo-100`).
- Adiciona textura de grid sutil por cima do gradiente (linhas azuis com
  ~4% de opacidade, feitas com `background-image` CSS puro —
  `linear-gradient` repetido; sem imagens externas).
- Adiciona `p-4` para o card nunca encostar nas bordas em telas pequenas.

### Card (compartilhado pelas 3 telas)

- Continua o componente `Card` do Shadcn, fundo branco.
- Sombra mais difusa (`shadow-xl` com leve tom azulado via
  `shadow-blue-950/10`) e borda quase invisível para o card "flutuar".
- Bloco de logo no header:
  - Mantém o ícone `Gauge` no quadrado com gradiente azul.
  - Acrescenta o nome **ColdMonitor** em tipografia forte
    (`font-semibold`, `tracking-tight`), hoje ausente da tela.
- Hierarquia do texto: título mais forte; descrição em
  `text-muted-foreground`.

### Formulários (sign-in, sign-up, forgot-password)

- Estrutura, ações, validação, mensagens de erro e acessibilidade
  permanecem como estão.
- Inputs com `h-11` e anel de foco azul consistente.
- Botão primário com a mesma altura dos inputs (`h-11`).
- Divisor "ou" (linha + texto) entre o botão primário e o botão Google
  (telas que têm Google).
- Links (Esqueceu a senha? / Criar conta / Fazer login) mantêm azul com
  hover consistente.

## O que NÃO muda

- Paleta de cores (card branco, azul primário).
- `actions.ts`, hooks (`useFormState`), rotas, cookies, fluxo Google.
- Textos existentes (exceto a adição do nome "ColdMonitor" no header).
- Testes de comportamento: `form-sign-in.test.tsx` deve continuar
  passando sem alterações de asserção de comportamento (ajustes só se
  alguma query depender de estrutura de DOM alterada).

## Arquivos afetados

- `apps/web/src/app/auth/layout.tsx`
- `apps/web/src/app/auth/sign-in/page.tsx`
- `apps/web/src/app/auth/sign-in/components/form-sign-in.tsx`
- `apps/web/src/app/auth/sign-up/page.tsx`
- `apps/web/src/app/auth/sign-up/components/form-sign-up.tsx`
- `apps/web/src/app/auth/forgot-password/page.tsx`
- `apps/web/src/app/auth/forgot-password/components/form-forgot-password.tsx`

Possível extração: um componente `AuthCardHeader` (logo + título +
descrição) reutilizado pelas 3 telas, para evitar duplicação.

## Critérios de aceite

- As 3 telas compartilham o mesmo header de marca e o mesmo estilo de
  card/inputs.
- Nenhuma regressão em `pnpm lint`, `pnpm build`, `pnpm --filter web test`.
- Responsivo: card com `max-w-md`, sem overflow horizontal em mobile.
- Acessibilidade preservada (labels, foco visível, contraste AA).

## Testes

- Testes existentes do form de sign-in continuam passando.
- Se `AuthCardHeader` for criado, teste de renderização simples (Jest +
  RTL) cobrindo logo, título e descrição.
