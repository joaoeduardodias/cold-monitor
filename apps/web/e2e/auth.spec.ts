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
    expect(session?.httpOnly).toBe(true)
    expect(session?.path).toBe('/')
    expect(session?.expires).toBeGreaterThan(Date.now() / 1000 + 6 * 86400)
  })

  test('keeps the organization picker stable until a company is selected', async ({
    page,
  }) => {
    const {
      E2E_EMAIL: email,
      E2E_PASSWORD: password,
      E2E_ORG_SLUG: slug,
    } = process.env
    if (!email || !password || !slug) {
      test.skip(true, 'Requires a seeded organization')
      return
    }

    await page.goto('/auth/sign-in')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Senha').fill(password)
    const unexpectedRequests: string[] = []
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (
        path === '/placeholder.svg' ||
        (path === '/select-organization' && request.isNavigationRequest())
      ) {
        unexpectedRequests.push(path)
      }
    })
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.waitForURL('/select-organization')
    await expect(
      page.getByRole('heading', { name: 'Selecione uma empresa' }),
    ).toBeVisible()
    const company = page.locator(`main a[href="/org/${slug}"]`)
    await company.hover()
    await expect(company).toBeVisible()
    await company.click()
    await page.waitForURL((url) => url.pathname === `/org/${slug}`)
    expect(unexpectedRequests).toEqual([])
  })
})

test.describe('native authentication forms', () => {
  test.use({ javaScriptEnabled: false })

  for (const route of ['sign-in', 'sign-up', 'forgot-password']) {
    test(`keeps ${route} data out of the URL without JavaScript`, async ({
      page,
    }) => {
      const path = `/auth/${route}`
      await page.goto(path)
      await page.locator('input[name="email"]').fill('test@example.com')
      if (route !== 'forgot-password') {
        await page.locator('input[name="password"]').fill('dummy-password')
      }

      const submission = page.waitForRequest((request) =>
        request.isNavigationRequest(),
      )
      await page.route('**/auth/**', (route) => route.fulfill({ status: 204 }))
      await expect(page.locator('button[type="submit"]')).toBeDisabled()
      await page
        .locator('form')
        .evaluate((form: HTMLFormElement) => form.submit())
      const request = await submission
      expect(new URL(request.url()).search).toBe('')
      expect(request.method()).toBe('POST')
      expect(request.postData()).toContain('email=test%40example.com')
    })
  }
})
