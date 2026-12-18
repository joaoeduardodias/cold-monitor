import { expect, test } from '@playwright/test'

/**
 * Login flow. Set E2E_EMAIL / E2E_PASSWORD to a seeded account to exercise the
 * full authenticated redirect; otherwise the credential test is skipped.
 */
test.describe('authentication', () => {
  test('renders the sign-in form', async ({ page }) => {
    await page.goto('/auth/sign-in')

    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Senha')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Entrar', exact: true }),
    ).toBeVisible()
  })

  test('shows an error for invalid credentials', async ({ page }) => {
    await page.goto('/auth/sign-in')

    await page.getByLabel('Email').fill('nobody@example.com')
    await page.getByLabel('Senha').fill('wrong-password')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()

    await expect(page.getByText('Falha no login')).toBeVisible()
  })

  test('logs in with valid credentials', async ({ page }) => {
    const email = process.env.E2E_EMAIL
    const password = process.env.E2E_PASSWORD
    test.skip(!email || !password, 'E2E_EMAIL / E2E_PASSWORD not provided')

    await page.goto('/auth/sign-in')
    await page.getByLabel('Email').fill(email!)
    await page.getByLabel('Senha').fill(password!)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()

    await expect(page).toHaveURL(/\/select-organization/)
    const cookies = await page.context().cookies()
    const session = cookies.find((cookie) => cookie.name === 'token')
    expect(session?.sameSite).toBe('Lax')
    expect(session?.path).toBe('/')
    expect(session?.expires).toBeGreaterThan(Date.now() / 1000 + 6 * 86400)
  })
})
