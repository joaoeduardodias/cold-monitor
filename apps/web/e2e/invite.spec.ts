import { expect, test } from '@playwright/test'

/**
 * Convite inexistente ou revogado. A API responde 404 e o `ky` lança: sem
 * tratamento, a página inteira quebra ("A server error occurred") em vez de
 * mostrar o estado de convite não encontrado.
 */
test.describe('invite', () => {
  test('mostra "convite não encontrado" para um link inválido', async ({
    page,
  }) => {
    await page.goto('/invite/00000000-0000-4000-8000-000000000000')

    await expect(
      page.getByRole('heading', { name: /convite nao encontrado/i }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: /voltar para o login/i }),
    ).toBeVisible()
  })
})
