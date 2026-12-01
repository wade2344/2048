import { expect, test, type Page } from '@playwright/test'
import { createRun, dispatchRun, moveBoard, type AdventureRun, type Direction } from '@infinite/game-engine'

const directions: Direction[] = ['right','down','left','up']
const key = {left:'ArrowLeft', right:'ArrowRight', up:'ArrowUp', down:'ArrowDown'}
const openRun = {name:'完整冒险'}

async function begin(page:Page, seed:number) {
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.addInitScript(seed => Object.defineProperty(crypto, 'getRandomValues', {
    value:(buffer:Uint32Array) => buffer.fill(seed),
  }),seed)
  await page.goto('/')
  await page.getByRole('button',openRun).click()
}

function bestMove(board: Parameters<typeof moveBoard>[0]) {
  return directions.map(direction => ({direction, move:moveBoard(board,direction)}))
    .filter(option => option.move.changed).sort((a,b) => b.move.score - a.move.score)[0]?.direction
}

test('the adventure prepares, plays, restores its offer, and enters the next node', async ({page}) => {
  const seed = 1
  await begin(page,seed)
  await expect(page.getByRole('heading',{name:'节点 1 / 6 · 核心启动'})).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('button',{name:'进入节点'}).click()
  let run: AdventureRun = dispatchRun(createRun(seed),{type:'ENTER_LEVEL'}).state
  for (let i = 0; i < 100 && run.phase === 'PLAYING'; i++) {
    const direction = bestMove(run.encounter.node.board)
    if (!direction) break
    await page.keyboard.press(key[direction])
    run = dispatchRun(run,{type:'MOVE',direction}).state
  }
  expect(run.phase).toBe('REWARD_SELECTION')
  const offers = page.getByRole('region',{name:'冒险进度'}).getByRole('button')
  await expect(offers).toHaveCount(3)
  const choices = await offers.allTextContents()
  await page.reload()
  await page.getByRole('button',openRun).click()
  await expect(offers).toHaveText(choices)
  await page.getByRole('button',{name:'数据清除', exact:true}).click()
  await expect(page.getByRole('heading',{name:'节点 2 / 6 · 能量聚合'})).toBeVisible()
  await expect(page.getByText('已安装模块：数据清除')).toBeVisible()
  const protocol = await page.getByText(/^环境协议：/).innerText()
  expect(protocol).toBe('环境协议：高级缓存')
  await expect(page.getByText('候选协议：能量富集、扩容协议、高级缓存')).toBeVisible()
  await expect(page.getByText('开局额外生成一个 16 方块')).toBeVisible()
  await expect(page.getByText('数据清除 · 3 EP')).toBeVisible()
  await page.reload()
  await page.getByRole('button',openRun).click()
  await expect(page.getByText(protocol)).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('button',{name:'进入节点'}).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.locator('#moves')).toHaveText('0')
  const target = page.getByRole('combobox',{name:'数据清除目标'})
  const tile = await target.selectOption({index:1})
  await page.getByRole('button',{name:'数据清除 · 3 EP'}).click()
  await expect(page.locator(`[data-tile-id="${tile[0]}"]`)).toHaveCount(0)
  await expect(page.locator('#energy')).toHaveText('1/10')
  await page.reload()
  await page.getByRole('button',openRun).click()
  await expect(page.locator('#energy')).toHaveText('1/10')
  await expect(page.locator(`[data-tile-id="${tile[0]}"]`)).toHaveCount(0)
  await page.getByRole('button',{name:'冒险首关'}).click()
  await expect(page.getByRole('button',{name:'导出首关回放'})).toBeVisible()
})

test('an unreadable adventure slot is preserved while temporary play is available', async ({page}) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('2048-infinite:run-preview-v1','damaged'))
  await page.getByRole('button', openRun).click()
  await expect(page.getByRole('alert')).toContainText('已保留原进度')
  await page.getByRole('button',{name:'进入节点'}).click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('2048-infinite:run-preview-v1'))).toBe('damaged')
})

test('a ready board with a different rules identity is preserved', async ({page}) => {
  await page.goto('/')
  await page.getByRole('button',openRun).click()
  const previous = await page.evaluate(() => {
    const slot = '2048-infinite:run-preview-v1'
    const save = JSON.parse(localStorage.getItem(slot)!)
    save.rulesVersion = 'previous-preview'
    const raw = JSON.stringify(save)
    localStorage.setItem(slot, raw)
    return raw
  })
  await page.reload()
  await page.getByRole('button',openRun).click()
  await expect(page.getByRole('alert')).toContainText('已保留原进度')
  await page.getByRole('button',{name:'进入节点'}).click()
  expect(await page.evaluate(() => localStorage.getItem('2048-infinite:run-preview-v1'))).toBe(previous)
})

for (const [seed, ending] of [[1,'RUN_WON'], [24,'RUN_LOST']] as const) {
  test(`real inputs reach and restore ${ending}`, async ({page}) => {
    await begin(page,seed)
    let run: AdventureRun = createRun(seed)
    let rewards = 0
    for (let i=0; i<600; i++) {
      if (run.phase === 'LEVEL_READY') {
        await expect(page.getByRole('heading',{name:new RegExp('节点 ' + run.levelId + ' / 6')})).toBeVisible()
        await page.getByRole('button',{name:'进入节点'}).click()
        run = dispatchRun(run,{type:'ENTER_LEVEL'}).state
      } else if (run.phase === 'REWARD_SELECTION') {
        const buttons = page.getByRole('region',{name:'冒险进度'}).getByRole('button')
        await expect(buttons).toHaveCount(3)
        await buttons.first().click()
        run = dispatchRun(run,{type:'SELECT_REWARD',skillId:run.offer[0]!}).state
        rewards++
      } else if (run.phase === 'PLAYING') {
        const direction = bestMove(run.encounter.node.board)
        if (!direction) break
        await page.keyboard.press(key[direction])
        run = dispatchRun(run,{type:'MOVE',direction}).state
      } else break
    }
    expect(run.phase).toBe(ending)
    expect(rewards).toBe(ending === 'RUN_WON' ? 5 : run.levelId - 1)
    const result = page.getByRole('status').filter({hasText:ending === 'RUN_WON' ? 'ZERO 已击败' : '本轮冒险结束'})
    await expect(result).toBeVisible()
    await page.reload()
    await page.getByRole('button',openRun).click()
    await expect(result).toBeVisible()
    await expect(page.getByRole('region',{name:'冒险进度'}).getByRole('button')).toHaveCount(0)
  })
}

test('rollback requires enough energy in both the current and restored positions', async ({page}) => {
  await begin(page,2)
  await page.getByRole('button',{name:'进入节点'}).click()
  let run: AdventureRun = dispatchRun(createRun(2),{type:'ENTER_LEVEL'}).state
  while (run.phase === 'PLAYING') {
    const direction = bestMove(run.encounter.node.board)
    if (!direction) throw new Error('No move before reward')
    await page.keyboard.press(key[direction])
    run = dispatchRun(run,{type:'MOVE',direction}).state
  }
  await page.getByRole('button',{name:'状态回滚',exact:true}).click()
  await page.getByRole('button',{name:'进入节点'}).click()
  const rollback = page.getByRole('button',{name:'状态回滚 · 3 EP'})
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await expect(rollback).toBeEnabled()
  await rollback.click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('#energy')).toHaveText('3/10')
  await expect(rollback).toBeDisabled()
})
