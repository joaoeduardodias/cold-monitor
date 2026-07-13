import { expect, type Page, test } from '@playwright/test'

/**
 * Tour guiado de onboarding (driver.js).
 *
 * O gatilho de primeira visita depende do flag `onboardingCompletedAt` no banco,
 * que só pode ser rearmado fora do app. Por isso estes testes iniciam o tour pelo
 * item "Rever tour guiado" — mesmo motor, mesmos passos, sem depender do estado
 * do banco.
 *
 * Requer a stack completa e uma conta semeada:
 *   E2E_EMAIL / E2E_PASSWORD / E2E_ORG_SLUG
 */
const email = process.env.E2E_EMAIL
const password = process.env.E2E_PASSWORD
const orgSlug = process.env.E2E_ORG_SLUG

const popover = (page: Page) => page.locator('.driver-popover').first()
const popoverTitle = (page: Page) =>
  popover(page).locator('.driver-popover-title')

async function signIn(page: Page) {
  await page.goto('/auth/sign-in')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Senha').fill(password!)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForURL(/\/select-organization|\/org\//)
}

async function startTourFromMenu(page: Page) {
  await page.goto(`/org/${orgSlug}`)
  await page.locator('[data-tour="profile"]').click()
  await page.getByText('Rever tour guiado').click()
  await expect(popoverTitle(page)).toHaveText('Bem-vindo ao ColdMonitor')
}

test.describe('onboarding tour', () => {
  test.skip(
    !email || !password || !orgSlug,
    'E2E_EMAIL / E2E_PASSWORD / E2E_ORG_SLUG not provided',
  )

  test('percorre os passos e conclui', async ({ page }) => {
    await signIn(page)
    await startTourFromMenu(page)

    // Avança e volta: o botão "Anterior" precisa estar vivo (regressão conhecida).
    await page.getByRole('button', { name: 'Próximo' }).click()
    await expect(popoverTitle(page)).not.toHaveText('Bem-vindo ao ColdMonitor')

    await page.getByRole('button', { name: 'Anterior' }).click()
    await expect(popoverTitle(page)).toHaveText('Bem-vindo ao ColdMonitor')

    // Segue até o último passo (o tour nunca deve travar num passo intermediário,
    // mesmo quando um passo vive em outra rota).
    const finish = page.getByRole('button', { name: 'Concluir' })
    for (let i = 0; i < 8 && !(await finish.isVisible()); i++) {
      await page.getByRole('button', { name: 'Próximo' }).click()
      await expect(popover(page)).toBeVisible()
    }

    await expect(finish).toBeVisible()
    await finish.click()

    await expect(popover(page)).toBeHidden()
  })

  test('fecha ao pressionar Esc', async ({ page }) => {
    await signIn(page)
    await startTourFromMenu(page)

    await page.keyboard.press('Escape')

    await expect(popover(page)).toBeHidden()
  })
})
