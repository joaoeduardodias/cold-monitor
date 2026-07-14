# Auth Screens Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refinar visualmente as 3 telas de autenticação do `apps/web` (sign-in, sign-up, forgot-password) mantendo card branco, paleta azul e comportamento intactos.

**Architecture:** Extrai um `AuthCardHeader` compartilhado (logo + wordmark + título + descrição) e um `AuthDivider` ("ou"). O layout de auth ganha grid sutil sobre o gradiente atual. Cada página aplica o header compartilhado e sombra refinada no Card; os forms padronizam inputs/botões em `h-11`. Nenhuma mudança em actions, hooks, rotas ou validação.

**Tech Stack:** Next.js 16 App Router, Tailwind CSS v4, Shadcn UI, lucide-react, Jest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-07-14-auth-screens-redesign-design.md`

## Global Constraints

- Card permanece **branco**; paleta primária **azul** (nada de tema escuro).
- Fundo do layout mantém `bg-linear-to-br from-blue-50 to-indigo-100`.
- Nenhuma alteração em `actions.ts`, `useFormState`, rotas ou textos de erro.
- Testes existentes (`form-sign-in.test.tsx`) devem continuar passando sem mudanças.
- Prettier do repo: 2 espaços, 80 colunas, sem ponto e vírgula extra, aspas simples, ordenação de classes Tailwind.
- Commits com prefixo Conventional Commit e trailer `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: Componente `AuthCardHeader`

**Files:**
- Create: `apps/web/src/components/auth-card-header.tsx`
- Test: `apps/web/src/components/auth-card-header.test.tsx`

**Interfaces:**
- Consumes: `CardDescription`, `CardHeader`, `CardTitle` de `@/components/ui/card`; `Gauge` de `lucide-react`.
- Produces: `AuthCardHeader({ title, description }: { title: string; description: string })` — componente React exportado nomeado, usado pelas Tasks 3–5.

- [ ] **Step 1: Escrever o teste que falha**

```tsx
// apps/web/src/components/auth-card-header.test.tsx
import { render, screen } from '@testing-library/react'

import { AuthCardHeader } from './auth-card-header'

describe('AuthCardHeader', () => {
  it('renders the brand name, title and description', () => {
    render(
      <AuthCardHeader
        title="Entrar no sistema"
        description="Use suas credenciais para acessar o ColdMonitor"
      />,
    )

    expect(screen.getByText('ColdMonitor')).toBeInTheDocument()
    expect(screen.getByText('Entrar no sistema')).toBeInTheDocument()
    expect(
      screen.getByText('Use suas credenciais para acessar o ColdMonitor'),
    ).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `pnpm --filter web test -- auth-card-header`
Expected: FAIL — `Cannot find module './auth-card-header'`

- [ ] **Step 3: Implementar o componente**

```tsx
// apps/web/src/components/auth-card-header.tsx
import { Gauge } from 'lucide-react'

import {
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

interface AuthCardHeaderProps {
  title: string
  description: string
}

export function AuthCardHeader({ title, description }: AuthCardHeaderProps) {
  return (
    <CardHeader className="space-y-1">
      <div className="mb-2 flex flex-col items-center gap-2">
        <div className="rounded-2xl bg-linear-to-br from-blue-600 to-blue-700 p-3 shadow-lg shadow-blue-600/20">
          <Gauge className="h-8 w-8 text-white" />
        </div>
        <span className="text-foreground text-lg font-semibold tracking-tight">
          ColdMonitor
        </span>
      </div>

      <CardTitle className="text-center text-2xl">{title}</CardTitle>

      <CardDescription className="text-center">{description}</CardDescription>
    </CardHeader>
  )
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `pnpm --filter web test -- auth-card-header`
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/auth-card-header.tsx apps/web/src/components/auth-card-header.test.tsx
git commit -m "feat: add shared AuthCardHeader for auth screens

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: Fundo do layout de auth

**Files:**
- Modify: `apps/web/src/app/auth/layout.tsx`

**Interfaces:**
- Consumes: nada novo.
- Produces: layout com grid sutil e `p-4`; filhos renderizados acima do overlay.

- [ ] **Step 1: Substituir o conteúdo do layout**

```tsx
// apps/web/src/app/auth/layout.tsx
import type { ReactNode } from 'react'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-br from-blue-50 to-indigo-100 p-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(37_99_235/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(37_99_235/0.04)_1px,transparent_1px)] bg-[size:32px_32px]"
      />
      <div className="relative z-10 flex w-full justify-center">{children}</div>
    </div>
  )
}
```

- [ ] **Step 2: Validar lint e build**

Run: `pnpm --filter web lint && pnpm --filter web build`
Expected: sem erros.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/auth/layout.tsx
git commit -m "feat: add subtle grid texture to auth layout background

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: Tela de sign-in

**Files:**
- Create: `apps/web/src/components/auth-divider.tsx`
- Modify: `apps/web/src/app/auth/sign-in/page.tsx`
- Modify: `apps/web/src/app/auth/sign-in/components/form-sign-in.tsx`
- Modify: `apps/web/src/components/button-google.tsx`
- Test (existente, deve continuar passando): `apps/web/src/app/auth/sign-in/components/form-sign-in.test.tsx`

**Interfaces:**
- Consumes: `AuthCardHeader` da Task 1.
- Produces: `AuthDivider()` — componente sem props exportado nomeado de `@/components/auth-divider`, reutilizado na Task 4.

- [ ] **Step 1: Criar o `AuthDivider`**

```tsx
// apps/web/src/components/auth-divider.tsx
export function AuthDivider() {
  return (
    <div className="flex w-full items-center gap-3">
      <span className="bg-border h-px flex-1" />
      <span className="text-muted-foreground text-xs uppercase">ou</span>
      <span className="bg-border h-px flex-1" />
    </div>
  )
}
```

- [ ] **Step 2: Atualizar `page.tsx` do sign-in**

Substituir o arquivo inteiro por:

```tsx
// apps/web/src/app/auth/sign-in/page.tsx
import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormSignIn } from './components/form-sign-in'

const googleErrors: Record<string, string> = {
  google_auth_failed: 'Falha ao autenticar com o Google. Tente novamente.',
  google_missing_code: 'Código de autenticação ausente. Tente novamente.',
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  const googleError = error ? (googleErrors[error] ?? null) : null

  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Entrar no sistema"
        description="Use suas credenciais para acessar o ColdMonitor"
      />
      <FormSignIn googleError={googleError} />
    </Card>
  )
}
```

- [ ] **Step 3: Ajustar `form-sign-in.tsx`**

Mudanças pontuais (estrutura e comportamento intactos):

1. Adicionar import: `import { AuthDivider } from '@/components/auth-divider'`
2. Input de email ganha `className="h-11"`:

```tsx
<Input
  id="email"
  type="text"
  name="email"
  placeholder="seu@email.com"
  className="h-11"
/>
```

3. Input de senha ganha `className="h-11"` (demais props inalteradas).
4. Botão submit: `className="h-11 w-full cursor-pointer"`.
5. Inserir `<AuthDivider />` entre o botão submit e `<ButtonGoogle isPending={isPending} />` no `CardFooter`.

- [ ] **Step 4: Ajustar `button-google.tsx`**

Trocar apenas a linha do className:

```tsx
className="h-11 w-full cursor-pointer"
```

- [ ] **Step 5: Rodar os testes existentes do form**

Run: `pnpm --filter web test -- form-sign-in`
Expected: PASS (5 tests) — nenhuma asserção alterada.

- [ ] **Step 6: Validar lint e build**

Run: `pnpm --filter web lint && pnpm --filter web build`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/auth-divider.tsx apps/web/src/app/auth/sign-in/page.tsx apps/web/src/app/auth/sign-in/components/form-sign-in.tsx apps/web/src/components/button-google.tsx
git commit -m "feat: refine sign-in screen with shared header and divider

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: Tela de sign-up

**Files:**
- Modify: `apps/web/src/app/auth/sign-up/page.tsx`
- Modify: `apps/web/src/app/auth/sign-up/components/form-sign-up.tsx`

**Interfaces:**
- Consumes: `AuthCardHeader` (Task 1), `AuthDivider` (Task 3).
- Produces: nada consumido por outras tasks.

- [ ] **Step 1: Atualizar `page.tsx` do sign-up**

Substituir o arquivo inteiro por:

```tsx
// apps/web/src/app/auth/sign-up/page.tsx
import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormSignUp } from './components/form-sign-up'

export default async function SignUpPage() {
  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Criar conta"
        description="Comece a usar o ColdMonitor gratuitamente"
      />
      <FormSignUp />
    </Card>
  )
}
```

- [ ] **Step 2: Ajustar `form-sign-up.tsx`**

Mudanças pontuais:

1. Adicionar import: `import { AuthDivider } from '@/components/auth-divider'`
2. Inputs `name`, `email`, `password` e `confirmPassword` ganham `className="h-11"`.
3. Botão submit: `className="h-11 w-full cursor-pointer"`.
4. Inserir `<AuthDivider />` entre o botão submit e `<ButtonGoogle isPending={isPending} />`.

- [ ] **Step 3: Validar lint, build e testes**

Run: `pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`
Expected: sem erros; todos os testes passam.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/auth/sign-up/page.tsx apps/web/src/app/auth/sign-up/components/form-sign-up.tsx
git commit -m "feat: refine sign-up screen with shared header and divider

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: Tela de forgot-password

**Files:**
- Modify: `apps/web/src/app/auth/forgot-password/page.tsx`
- Modify: `apps/web/src/app/auth/forgot-password/components/form-forgot-password.tsx`

**Interfaces:**
- Consumes: `AuthCardHeader` (Task 1).
- Produces: nada consumido por outras tasks.

- [ ] **Step 1: Atualizar `page.tsx` do forgot-password**

Substituir o arquivo inteiro por:

```tsx
// apps/web/src/app/auth/forgot-password/page.tsx
import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormForgotPassword } from './components/form-forgot-password'

export default async function ForgotPasswordPage() {
  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Recuperar senha"
        description="Enviaremos um link de recuperação para seu email"
      />
      <FormForgotPassword />
    </Card>
  )
}
```

- [ ] **Step 2: Ajustar `form-forgot-password.tsx`**

Mudanças pontuais:

1. Ícone `Mail` centralizado verticalmente (o input fica mais alto):

```tsx
<Mail className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
```

2. Input de email: `className="h-11 pl-10"`.
3. Botão submit do form: `className="h-11 w-full cursor-pointer"`.
4. Botão "Voltar ao login" do estado de sucesso: `className="h-11 w-full"`.

- [ ] **Step 3: Validar lint, build e testes**

Run: `pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`
Expected: sem erros; todos os testes passam.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/auth/forgot-password/page.tsx apps/web/src/app/auth/forgot-password/components/form-forgot-password.tsx
git commit -m "feat: refine forgot-password screen with shared header

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 6: Validação final

**Files:** nenhum novo.

- [ ] **Step 1: Rodar a suíte completa do monorepo**

Run: `pnpm lint && pnpm build && pnpm test`
Expected: todas as tasks do Turbo verdes.

- [ ] **Step 2: Verificação visual**

Run: `pnpm --filter web dev` e abrir `http://localhost:3000/auth/sign-in`, `/auth/sign-up` e `/auth/forgot-password`.
Expected: card branco flutuando sobre gradiente com grid sutil; wordmark "ColdMonitor" visível; inputs/botões alinhados em `h-11`; divisor "ou" antes do botão Google; sem overflow horizontal em viewport de 375px.
