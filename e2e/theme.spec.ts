import { expect, test } from '@playwright/test'

test('a root theme updates live tiles, movement and imported replay tiles', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(crypto, 'getRandomValues', {
    value: (buffer: Uint32Array) => buffer.fill(1),
  }))
  await page.goto('/')
  await page.addStyleTag({ content: `
    html[data-theme="probe"] {
      --panel-background: rgb(18, 52, 86);
      --tile-2: rgb(34, 85, 68);
      --tile-text: rgb(241, 239, 185);
      --tile-shadow: 0 0 2px rgb(51, 102, 119);
      --board-radius: 22px;
      --duration-tile-move: 1.5s;
    }
  ` })
  await page.locator('html').evaluate(root => root.setAttribute('data-theme', 'probe'))
  const board = page.locator('.board')
  const twos = board.locator('[data-value="2"]')
  await expect(board).toHaveCSS('background-color', 'rgb(18, 52, 86)')
  await expect(board).toHaveCSS('border-radius', '22px')
  await expect(twos.first()).toHaveCSS('background-color', 'rgb(34, 85, 68)')
  await expect(twos.first()).toHaveCSS('color', 'rgb(241, 239, 185)')
  await expect(twos.first()).toHaveCSS('box-shadow', 'rgb(51, 102, 119) 0px 0px 2px 0px')
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => board.evaluate(el =>
    el.getAnimations({ subtree: true }).some(animation => animation.effect?.getTiming().duration === 1500),
  )).toBe(true)

  await page.getByRole('button', { name: '冒险首关' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出首关回放' }).click(),
  ])
  await page.getByRole('button', { name: '查看回放' }).click()
  await page.getByLabel('导入回放 JSON').setInputFiles(await download.path())
  await expect(board).toHaveCSS('border-radius', '22px')
  await expect(twos.first()).toHaveCSS('background-color', 'rgb(34, 85, 68)')
})
