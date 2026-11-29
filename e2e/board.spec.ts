import { expect, test, type Page } from '@playwright/test'
import { replayClassic, type Direction } from '@infinite/game-engine'

async function openGame(page: Page) {
  await page.addInitScript(() => Object.defineProperty(crypto, 'getRandomValues', {
    value: (buffer: Uint32Array) => buffer.fill(1),
  }))
  await page.goto('/')
  await expect(page.locator('#moves')).toHaveText('0')
}

function expected(steps: Direction[]) {
  return replayClassic(1, steps).board.flatMap((row, r) => row.flatMap((tile, c) =>
    tile ? [{ id: tile.id, value: String(tile.value), cell: r * 4 + c }] : []))
}

async function rendered(page: Page) {
  return page.locator('.board [data-tile-id]').evaluateAll(nodes => nodes.map(node => ({
    id: (node as HTMLElement).dataset.tileId,
    value: node.textContent,
    cell: Number((node as HTMLElement).dataset.cell),
  })).sort((a, b) => a.cell - b.cell))
}

test('a completed slide never paints its source again during the merge and spawn', async ({ page }) => {
  await openGame(page)
  const staleTiles = await page.evaluate(async () => {
    // Move the third cell into the fourth, then inspect the browser at the phase boundary.
    const source = document.querySelectorAll('.cell')[2]!.getBoundingClientRect()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await new Promise(requestAnimationFrame)
    const slides = document.getAnimations().filter(a => a.effect?.getTiming().duration === 120 && !a.effect.getTiming().delay)
    if (!slides.length) throw new Error('No slide animation started')
    for (const animation of slides) animation.finish()
    await new Promise(requestAnimationFrame)
    return [...document.querySelectorAll<HTMLElement>('.board [data-tile-id]')].filter(node => {
      const bounds = node.getBoundingClientRect()
      return Math.abs(bounds.x - source.x) < 1 && Math.abs(bounds.y - source.y) < 1 && getComputedStyle(node).opacity !== '0'
    }).map(node => node.textContent)
  })
  expect(staleTiles).toEqual([])
  await expect.poll(() => rendered(page)).toEqual(expected(['right']))
})

async function settled(page: Page) {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
}

test('invalid input, parallel slides, two simultaneous merges and spawned tiles follow the engine', async ({ page }) => {
  await openGame(page)
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('#moves')).toHaveText('0')
  expect(await rendered(page)).toEqual(expected([]))
  const original = await page.locator('[data-tile-id="1"]').elementHandle()
  const steps: Direction[] = []
  for (const direction of ['down', 'down', 'left', 'down'] as const) {
    await page.keyboard.press(direction === 'left' ? 'ArrowLeft' : 'ArrowDown')
    steps.push(direction)
    await expect(page.locator('#moves')).toHaveText(String(steps.length))
    await settled(page)
    expect(await rendered(page)).toEqual(expected(steps))
  }
  expect(await original!.evaluate(node => node === document.querySelector('[data-tile-id="1"]'))).toBe(true)
})

test('only the first buffered direction runs during rapid opposite inputs', async ({ page }) => {
  await openGame(page)
  await page.evaluate(() => {
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key }))
    }
  })
  await expect(page.locator('#moves')).toHaveText('2')
  await settled(page)
  expect(await rendered(page)).toEqual(expected(['right', 'left']))
})

for (const action of ['重新开始', '查看回放', '冒险首关']) {
  test(`${action} cancels an active slide and buffered move`, async ({ page }) => {
    await openGame(page)
    await page.evaluate(async name => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      await new Promise(requestAnimationFrame)
      if (!document.getAnimations().length) throw new Error('No active animation')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      ;[...document.querySelectorAll('button')].find(button => button.textContent === name)!.click()
    }, action)
    if (action === '查看回放') await page.getByRole('button', { name: '返回对局' }).click()
    if (action === '冒险首关') await page.getByRole('button', { name: '经典模式' }).click()
    const steps: Direction[] = action === '重新开始' ? [] : ['right']
    await settled(page)
    await expect(page.locator('#moves')).toHaveText(String(steps.length))
    expect(await rendered(page)).toEqual(expected(steps))
  })
}

test('a touch swipe commits once, an adventure save reloads, and its recording replays', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    await openGame(page)
    await page.getByRole('button', { name: '冒险首关' }).tap()
    const board = await page.locator('.board').boundingBox()
    const x = board!.x + 40, y = board!.y + 40
    const cdp = await context.newCDPSession(page)
    for (const [type, offset] of [['touchStart', 0], ['touchMove', 80], ['touchEnd', 80]] as const) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + offset, y }] })
    }
    await expect(page.locator('#moves')).toHaveText('1')
    await settled(page)
    const tiles = await rendered(page)
    const data = await page.evaluate(() => JSON.parse(localStorage.getItem('2048-infinite:first-node-save')!))
    expect(data.recording.actions).toEqual([{ type: 'MOVE', direction: 'right' }])
    await page.reload()
    await page.getByRole('button', { name: '冒险首关' }).tap()
    expect(await rendered(page)).toEqual(tiles)
    await page.getByRole('button', { name: '查看回放' }).tap()
    await page.locator('input[type=file]').setInputFiles({
      name: 'first-node.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data.recording)),
    })
    await page.getByRole('button', { name: '末步' }).tap()
    await expect(page.getByRole('status')).toContainText('第 1 / 1 步')
    const values = await page.locator('.board .cell').allTextContents()
    expect(values.flatMap((value, cell) => value ? [{ cell, value }] : [])).toEqual(tiles.map(({ cell, value }) => ({ cell, value })))
  } finally {
    await context.close()
  }
})

test('rapid touch swipes share the one-direction buffer', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    await openGame(page)
    const board = await page.locator('.board').boundingBox()
    const x = board!.x + 100, y = board!.y + 100
    const cdp = await context.newCDPSession(page)
    async function swipe(dx: number, dy: number) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await swipe(60, 0)
    await page.evaluate(() => {
      const active = document.getAnimations()
      if (!active.length) throw new Error('Expected an active touch slide')
      active.forEach(animation => animation.pause())
    })
    await swipe(-60, 0)
    await swipe(0, 60)
    await expect(page.locator('#moves')).toHaveText('1')
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.play()))
    await expect(page.locator('#moves')).toHaveText('2')
    await settled(page)
    expect(await rendered(page)).toEqual(expected(['right', 'left']))
  } finally {
    await context.close()
  }
})

test('a real navigation cancels live animations on pagehide', async ({ page }) => {
  await openGame(page)
  await page.evaluate(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await new Promise(requestAnimationFrame)
    const animations = document.getAnimations()
    if (!animations.length) throw new Error('Expected an active slide before navigation')
    animations.forEach(animation => animation.pause())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    window.addEventListener('pagehide', () => {
      sessionStorage.setItem('leaving-animation-states', JSON.stringify(animations.map(animation => animation.playState)))
    }, { once: true })
  })
  await page.goto('/?left-game')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('leaving-animation-states')!))).toEqual(['idle'])
})

test('reduced motion commits immediately without starting any animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openGame(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#moves')).toHaveText('1')
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  expect(await rendered(page)).toEqual(expected(['right']))
})

test('assistive technology sees sixteen ordered cells including empty positions', async ({ page }) => {
  await openGame(page)
  const board = page.getByRole('table', { name: '经典运算矩阵' })
  for (const steps of [[], ['right']] as Direction[][]) {
    if (steps.length) await page.keyboard.press('ArrowRight')
    await expect(board.getByRole('row')).toHaveCount(4)
    const values = replayClassic(1, steps).board
    for (const [r, row] of values.entries()) {
      const cells = board.getByRole('row').nth(r).getByRole('cell')
      await expect(cells).toHaveCount(4)
      for (const [c, tile] of row.entries()) {
        await expect(cells.nth(c)).toHaveAccessibleName(`第${r+1}行第${c+1}列，${tile?.value ?? '空'}`)
      }
    }
    await expect(board.locator('.tile:not([aria-hidden="true"])')).toHaveCount(0)
  }
})

for (const fault of ['unavailable', 'throws mid-slide'] as const) {
  test(`an animation API that is ${fault} preserves the board and subsequent inputs`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await openGame(page)
    await page.evaluate(failure => {
      const animate = Element.prototype.animate
      let calls = 0
      Object.defineProperty(Element.prototype, 'animate', {
        value: failure === 'unavailable' ? undefined : function(this: Element, ...args: Parameters<Element['animate']>) {
          if (++calls === 2) throw new Error('Simulated second animation failure')
          return animate.apply(this, args)
        },
      })
      for (const key of ['ArrowDown', 'ArrowLeft']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key }))
      }
    }, fault)
    await expect(page.locator('#moves')).toHaveText('2')
    await settled(page)
    expect(await rendered(page)).toEqual(expected(['down', 'left']))
    expect(errors).toEqual([])
  })
}
