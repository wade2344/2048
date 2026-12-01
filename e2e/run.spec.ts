import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createRun, dispatchRun, moveBoard, type AdventureRun, type Direction, type RunAction } from '@infinite/game-engine'

function replayExport(data:{seed:number; actions:RunAction[]}) {
  let run: AdventureRun = createRun(data.seed)
  for (const action of data.actions) {
    const result = dispatchRun(run,action)
    expect(result.accepted).toBe(true)
    run = result.state
  }
  return run
}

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
    const slot = () => page.evaluate(() => localStorage.getItem('2048-infinite:run-preview-v1'))
    const before = await slot()
    const download = page.waitForEvent('download')
    await page.getByRole('button',{name:'导出冒险回放'}).click()
    const file = await (await download).path()
    const data = JSON.parse(await readFile(file,'utf8'))
    expect(replayExport(data)).toEqual(run)
    await page.getByRole('button',{name:'查看回放'}).click()
    const uploader = page.getByLabel('导入回放 JSON')
    await uploader.setInputFiles(file)
    await page.getByRole('button',{name:'末步'}).click()
    await expect(page.getByRole('heading',{name:/节点.*(冒险通关|核心崩溃)/})).toBeVisible()
    if (run.phase !== 'RUN_WON' && run.phase !== 'RUN_LOST') throw Error('Expected terminal run')
    const expectedBoard = run.encounter.node.board.flat().map(cell => cell && 'kind' in cell ? '障碍' : String(cell?.value ?? ''))
    await expect(page.locator('.board .cell')).toHaveText(expectedBoard)
    await page.getByLabel('跳转节点').selectOption('2')
    await expect(page.getByRole('heading',{name:'节点 2 · 能量聚合 · 准备'})).toBeVisible()
    await page.getByRole('button',{name:'首步'}).click()
    await page.getByRole('button',{name:'下一步'}).click()
    await page.getByRole('button',{name:'上一步'}).click()
    await page.clock.install()
    await page.getByLabel('播放速度').selectOption('4')
    await page.getByRole('button',{name:'播放'}).click()
    await page.clock.runFor(300)
    await page.getByRole('button',{name:'暂停'}).click()
    const paused = await page.getByRole('status').innerText()
    await page.clock.runFor(1500)
    await expect(page.getByRole('status')).toHaveText(paused)
    expect(paused).not.toContain('第 0 /')
    const range = page.getByRole('slider')
    await range.fill('3')
    await expect(page.getByRole('status')).toContainText('第 3 /')
    await page.getByText('导出问题复现').click()
    await page.getByLabel('预期表现').fill('方块应合并')
    await page.getByLabel('实际表现').fill('观察第 3 步')
    const report = page.waitForEvent('download')
    await page.getByRole('button',{name:'导出复现 JSON'}).click()
    await page.getByRole('button',{name:'首步'}).click()
    await uploader.setInputFiles(await (await report).path())
    await expect(page.getByRole('status')).toContainText('第 3 /')
    await expect(page.getByLabel('实际表现')).toHaveValue('观察第 3 步')
    expect(await slot()).toBe(before)
    await page.getByRole('button',{name:'返回对局'}).click()
    await expect(result).toBeVisible()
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
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'导出冒险回放'}).click()
  const data = JSON.parse(await readFile(await (await download).path(),'utf8'))
  const recording: {seed:number; actions:RunAction[]} = data
  const rollbackIndex = recording.actions.findIndex(action => action.type === 'USE_SKILL' && action.skillId === 'state-rollback')
  expect(rollbackIndex).toBeGreaterThan(0)
  expect(recording.actions[rollbackIndex-1]?.type).toBe('MOVE')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('2048-infinite:run-preview-v1')!))
  expect(replayExport(recording)).toEqual(saved.state)
})

test('bad replay identities, malformed actions, rejected steps and oversized files preserve the current replay and save', async ({page}) => {
  await begin(page,1)
  await page.getByRole('button',{name:'进入节点'}).click()
  const before = await page.evaluate(() => localStorage.getItem('2048-infinite:run-preview-v1'))
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'导出冒险回放'}).click()
  const data = JSON.parse(await readFile(await (await download).path(),'utf8'))
  await page.getByRole('button',{name:'查看回放'}).click()
  await page.getByRole('button',{name:'末步'}).click()
  const uploader = page.getByLabel('导入回放 JSON')
  const cases = [
    [JSON.stringify({...data,rulesVersion:'old'}),'版本不匹配'],
    [JSON.stringify({...data,actions:[...data.actions,{type:'MOVE',direction:'invalid'}]}),'第 2 步：动作格式无效'],
    [JSON.stringify({...data,actions:[...data.actions,{type:'ENTER_LEVEL'}]}),'第 2 步：节点 1'],
    [JSON.stringify({...data,actions:Array(10_001).fill({type:'ENTER_LEVEL'})}),'最多支持 10000 步'],
    [' '.repeat(2*1024*1024+1),'超过 2 MiB'],
  ] as const
  for (const [content,error] of cases) {
    await uploader.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(content)})
    await expect(page.getByRole('alert')).toContainText(error)
    await expect(page.getByRole('status')).toContainText('第 1 / 1 步')
  }
  expect(await page.evaluate(() => localStorage.getItem('2048-infinite:run-preview-v1'))).toBe(before)
})

test('a successful import stops playback restarted while the file is loading', async ({page}) => {
  await begin(page,1)
  await page.getByRole('button',{name:'进入节点'}).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'导出冒险回放'}).click()
  const data = JSON.parse(await readFile(await (await download).path(),'utf8'))
  await page.getByRole('button',{name:'查看回放'}).click()
  await page.clock.install()
  await page.evaluate(() => {
    const read = File.prototype.text
    File.prototype.text = async function() {
      await new Promise(resolve => window.addEventListener('resume-test-read',resolve,{once:true}))
      return read.call(this)
    }
  })
  await page.getByLabel('导入回放 JSON').setInputFiles({
    name:'zero.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...data,actions:[]})),
  })
  await page.getByRole('button',{name:'播放'}).click()
  await page.evaluate(() => window.dispatchEvent(new Event('resume-test-read')))
  await expect(page.getByRole('status')).toContainText('第 0 / 0 步')
  await page.clock.runFor(1000)
  await expect(page.getByRole('status')).toContainText('第 0 / 0 步')
  await expect(page.getByRole('button',{name:'播放'})).toBeDisabled()
})

test('an oversized UTF-8 bug report gives feedback and can be shortened for export', async ({page}) => {
  await begin(page,1)
  await page.getByRole('button',{name:'查看回放'}).click()
  await page.getByText('导出问题复现').click()
  await page.getByLabel('预期表现').fill('预期')
  await page.getByLabel('实际表现').fill('测'.repeat(700000))
  let downloads = 0
  page.on('download',() => {downloads++})
  await page.getByRole('button',{name:'导出复现 JSON'}).click()
  await expect(page.getByRole('alert')).toContainText('超过 2 MiB')
  expect(downloads).toBe(0)
  await page.getByLabel('实际表现').fill('测试')
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'导出复现 JSON'}).click()
  await page.getByLabel('导入回放 JSON').setInputFiles(await (await download).path())
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByLabel('实际表现')).toHaveValue('测试')
})
