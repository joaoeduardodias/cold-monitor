import { expect, test } from '@playwright/test'

/**
 * Critical navigation. Verifies guests are pushed to the auth flow and can
 * reach account-creation from the sign-in screen.
 */
test.describe('navigation', () => {
  test('redirects unauthenticated users away from protected routes', async ({
    page,
  }) => {
    await page.goto('/select-organization')

    await expect(page).toHaveURL(/\/auth\/sign-in/)
  })

  test('navigates from sign-in to sign-up', async ({ page }) => {
    await page.goto('/auth/sign-in')

    await page.getByRole('link', { name: 'Criar conta' }).click()

    await expect(page).toHaveURL(/\/auth\/sign-up/)
  })

  test('signs out stale sessions instead of crashing', async ({
    page,
    context,
    baseURL,
  }) => {
    // Cookie presente mas inválido (token expirado ou usuário removido): a API
    // responde 401 e a página deve encerrar a sessão, não estourar um erro 500.
    await context.addCookies([
      { name: 'token', value: 'stale.invalid.token', url: baseURL! },
    ])

    await page.goto('/select-organization')

    await expect(page).toHaveURL(/\/auth\/sign-in/)
  })
})
