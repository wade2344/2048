import { createApp, defineComponent, h, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { adventureNodes, defaultEnergy } from '@infinite/game-config'
import { firstNodeRecording, startFirstNode, legalSlides, slideClassic, slideOrdinaryNode, startClassic, type AdventureBoard, type Direction, type OrdinaryNodeState } from '@infinite/game-engine'
import { downloadJSON } from './run-recording'
import { useRunSession } from './run-session'
import { runPanel } from './run-panel'
import { type RunAction } from '@infinite/game-engine'
import './style.css'
import { boardClass, buttonClass, descriptionClass, headerClass, statLabelClass, tileClass, titleClass } from './ui-classes'
import { firstNodeSlot, encodeFirstNodeSave, decodeFirstNodeSave } from './adventure-save'
import { ReplayPlayer } from './replay-player'
import { playFeedback } from './feedback'

const keys: Record<string, Direction> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
}

function newSeed() {
  const seed = new Uint32Array(1)
  crypto.getRandomValues(seed)
  return seed[0]!
}

createApp(defineComponent({
  setup() {
    const classic = shallowRef(startClassic(newSeed()))
    const node = adventureNodes[0]
    const adventure = shallowRef<OrdinaryNodeState>()
    const mode = shallowRef<'classic' | 'adventure' | 'run'>('classic')
    const session = useRunSession(newSeed)
    const actionNotice = shallowRef('')
    const viewingReplay = shallowRef(false)
    let adventureSeed = 0
    let successfulMoves: Direction[] = []
    const saveMessage = shallowRef('')
    let previousSave: string | null = null
    let preserveSlot = false
    function persist(state: OrdinaryNodeState) {
      if (preserveSlot) return
      try {
        if (localStorage.getItem(firstNodeSlot) !== previousSave) {
          preserveSlot = true
          saveMessage.value = '存档已在其他页面更改。刷新可载入该进度，本页仍可导出回放。'
          return
        }
        const raw = encodeFirstNodeSave(state, adventureSeed, successfulMoves)
        localStorage.setItem(firstNodeSlot,raw)
        previousSave = raw
        saveMessage.value = ''
      } catch {
        saveMessage.value = '自动保存失败。可以继续本局并导出回放。'
      }
    }
    function resumeOrStart() {
      try {
        previousSave = localStorage.getItem(firstNodeSlot)
        if (previousSave !== null) {
          const saved = decodeFirstNodeSave(previousSave)
          adventureSeed = saved.seed
          successfulMoves = saved.moves
          return saved.state
        }
      } catch {
        preserveSlot = true
        saveMessage.value = '无法读取首关存档，已保留原存档。本次试玩可导出回放。'
      }
      return newAdventure()
    }
    const exportMessage = shallowRef('')
    function exportReplay() {
      const recording = mode.value === 'run' ? session.recording() : firstNodeRecording(adventureSeed, successfulMoves)
      if (!recording) return
      try {
        downloadJSON(recording, `2048-${mode.value === 'run' ? 'adventure' : 'first-node'}-${recording.seed}.json`)
        exportMessage.value = ''
      } catch (cause) {
        exportMessage.value = '无法导出回放 · ' + (cause instanceof Error ? cause.message : String(cause))
      }
    }
    function newAdventure() {
      adventureSeed = newSeed()
      successfulMoves = []
      const state = startFirstNode(adventureSeed)
      persist(state)
      return state
    }
    function changeMode(next: typeof mode.value) {
      exportMessage.value = ''
      clearFeedback()
      if (next === 'adventure') adventure.value ??= resumeOrStart()
      if (next === 'run') session.open()
      mode.value = next
    }
    function restart() {
      exportMessage.value = ''
      clearFeedback()
      if (mode.value === 'classic') classic.value = startClassic(newSeed())
      else if (mode.value === 'run') {
        actionNotice.value = ''
        session.restart()
      } else {
        if (preserveSlot) {
          if (!window.confirm('重新开始并替换当前首关存档？')) return
          try { previousSave = localStorage.getItem(firstNodeSlot); preserveSlot = false } catch { /* Keep temporary play available. */ }
        }
        adventure.value = newAdventure()
      }
    }
    let gesture: { id: number; x: number; y: number } | undefined

    const grid = shallowRef<HTMLElement>()
    const visualBoard = shallowRef<AdventureBoard>()
    let playback: ReturnType<typeof playFeedback> | undefined
    let queued: Direction | undefined
    function clearFeedback() {
      queued = undefined
      visualBoard.value = undefined
      playback?.cancel()
      playback = undefined
      gesture = undefined
    }
    function runAction(action: RunAction) {
      const result = session.act(action)
      actionNotice.value = result?.pendingDecision ? '该操作涉及待确认的规则（' + result.pendingDecision + '），可以尝试其他操作。'
        : result?.accepted ? '' : '当前无法执行该操作。'
      return result
    }
    function slide(direction: Direction) {
      const run = session.state.value
      if (mode.value === 'run' && run?.phase !== 'PLAYING') return
      if (mode.value === 'classic' && classic.value.ended || mode.value === 'adventure' && adventure.value?.cleared) return
      if (playback) {
        queued ??= direction
        return
      }
      const previous = mode.value === 'run' && run?.phase === 'PLAYING' ? run.encounter.node.board
        : mode.value === 'adventure' ? adventure.value?.board : classic.value.board
      let events
      if (mode.value === 'run') {
        const move = runAction({type:'MOVE', direction})
        if (!move?.accepted) return
        events = move.events.filter(event => event.type === 'TILE_MOVED' || event.type === 'TILE_MERGED' || event.type === 'TILE_SPAWNED')
      } else if (mode.value === 'adventure' && adventure.value) {
        const move = slideOrdinaryNode(adventure.value, direction)
        if (!move.accepted) return
        successfulMoves.push(direction)
        adventure.value = move.state
        persist(move.state)
        events = move.events
      } else {
        const move = slideClassic(classic.value, direction)
        if (!move.accepted) return
        classic.value = move.state
        events = move.events
      }
      if (!grid.value || typeof grid.value.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      visualBoard.value = previous
      const active = playFeedback(grid.value, events, () => { visualBoard.value = undefined })
      playback = active
      void active.finished.then(() => {
        if (playback !== active) return
        playback = undefined
        const direction = queued
        queued = undefined
        if (direction) slide(direction)
      })
    }
    function keydown(event: KeyboardEvent) {
      if (viewingReplay.value) return
      const direction = keys[event.key]
      if (event.target instanceof HTMLSelectElement) return
      if (!direction || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      slide(direction)
    }
    function press(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY }
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    }
    function release(event: PointerEvent) {
      if (!gesture || gesture.id !== event.pointerId) return
      const dx = event.clientX - gesture.x
      const dy = event.clientY - gesture.y
      gesture = undefined
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return
      slide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'))
    }
    onMounted(() => {
      window.addEventListener('keydown', keydown)
      window.addEventListener('pagehide', clearFeedback)
    })
    onBeforeUnmount(() => {
      clearFeedback()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('pagehide', clearFeedback)
    })
    return () => {
      if (viewingReplay.value) return h(ReplayPlayer, { initial:mode.value === 'run' ? session.recording() : undefined, onClose:() => { viewingReplay.value = false } })
      const run = mode.value === 'run' ? session.state.value : undefined
      const legacy = mode.value === 'adventure' ? adventure.value : undefined
      const current = run && run.phase !== 'LEVEL_READY' ? run.encounter.node : legacy
      const ended = legacy ? !legacy.cleared && legalSlides(legacy.board).length === 0 : classic.value.ended
      const committedBoard = current?.board ?? classic.value.board
      const boss = current && 'hp' in current ? current : undefined
      const warning = boss?.warning
      const board = visualBoard.value ?? committedBoard
      return h('section', { class: 'console' }, [
      h('header', { class: headerClass }, [h('h1', { class: titleClass }, ['2048', h('small', { class: 'mt-[.7em] block text-[.2em] tracking-[.46em] text-accent' }, 'INFINITE')]), h('button', { class: buttonClass,
        onClick: restart,
      }, '重新开始')]),
      h('nav', { class: 'mt-5 flex flex-wrap gap-2', 'aria-label':'游戏模式' }, [
        h('button', { class: buttonClass, 'aria-pressed':mode.value === 'classic', onClick:() => changeMode('classic') }, '经典模式'),
        h('button', { class: buttonClass, 'aria-pressed':!!legacy, onClick:() => changeMode('adventure') }, '冒险首关'),
        h('button', { class:buttonClass, 'aria-pressed':!!run, onClick:() => changeMode('run') }, '完整冒险'),
      ]),
      run && runPanel(run, action => { clearFeedback(); runAction(action) }),
      run && session.notice.value && h('p', {class:descriptionClass, role:'alert'}, session.notice.value),
      run && actionNotice.value && h('p', {class:descriptionClass, role:'status'}, actionNotice.value),
      h('button', { class: buttonClass, onClick:() => { clearFeedback(); viewingReplay.value = true } }, '查看回放'),
      run && h('button', {class:buttonClass, onClick:exportReplay}, '导出冒险回放'),
      legacy && h('button', { class: buttonClass, onClick:exportReplay }, '导出首关回放'),
      exportMessage.value && h('p',{class:descriptionClass,role:'alert'},exportMessage.value),
      legacy && saveMessage.value && h('p',{class:descriptionClass, role:'alert'},saveMessage.value),
      legacy && h('h2', {class:'my-4 text-[1.05rem]'}, node.name + ' · 合成 ' + node.goal.target),
      (!run || current) && h('section', {class:'stats mt-[1.6rem] mb-[.8rem] flex flex-wrap items-center gap-x-5 gap-y-[.6rem]', 'aria-label':'对局统计'}, [
        h('div',[h('span',{class:statLabelClass},'运算分数'), h('strong', {class:'tabular-nums', id:'score'}, current?.nodeScore ?? classic.value.score)]),
        h('div',[h('span',{class:statLabelClass},'有效移动'), h('strong', {class:'tabular-nums', id:'moves'}, current?.validMoves ?? classic.value.actions.length)]),
        current && h('div',[h('span',{class:statLabelClass},'能量'), h('strong',{class:['tabular-nums', current.energy ? 'text-energy-ready' : 'text-energy-empty'], id:'energy'}, current.energy + '/' + ('energyRules' in current ? current.energyRules.capacity : defaultEnergy.capacity))]),
      ]),
      current && 'hp' in current && h('p', {class:descriptionClass}, 'ZERO HP · ' + current.hp),
      warning && h('p', {role:'status'}, `封锁预告：第${warning[0]+1}行第${warning[1]+1}列`),
      boss?.lock && h('p', {role:'status'}, '方块已锁定 · 剩余 ' + boss.lock.remainingMoves + ' 次有效移动'),
      (!run || current) && h('div', {ref:grid, class:boardClass, role:'table', 'aria-label':current ? '冒险运算矩阵' : '经典运算矩阵',
        onPointerdown:press, onPointerup:release,
        onPointercancel:(e: PointerEvent) => { if (gesture?.id === e.pointerId) gesture = undefined },
      }, [
        warning && h('span', {'aria-hidden':true, class:'pointer-events-none z-2 rounded-tile border-2 border-dashed border-accent',
          style:{gridRow:warning[0]+1,gridColumn:warning[1]+1}}),
        ...committedBoard.map((row,r) => h('div', {key:`row-${r}`, role:'row', class:'contents'}, row.map((tile,c) => {
          const warningHere = warning?.[0] === r && warning[1] === c
          const locked = !!boss?.lock && tile && 'id' in tile && tile.id === boss.lock.tileId
          const label = String(tile && 'kind' in tile ? '障碍' : tile?.value ?? '空') + (locked ? '，已锁定' : '') + (warningHere ? '，锁定预告' : '')
          return h('div', {key:c, role:'cell', class:'cell rounded-tile bg-tile-empty', 'data-value':0,
            'aria-label':`第${r+1}行第${c+1}列，${label}`, style:{gridRow:r+1, gridColumn:c+1}})
        }))),
        ...board.flatMap((row,r) => row.flatMap((tile,c) => {
          if (!tile) return []
          const obstacle = 'kind' in tile
          const value = obstacle ? '障碍' : tile.value
          return [h('div', {key:obstacle ? `obstacle-${r}-${c}` : `tile-${tile.id}`,
            class:['tile pointer-events-none z-1', tileClass, !obstacle && boss?.lock?.tileId === tile.id && 'outline-3 outline-solid outline-primary'], 'data-value':value, 'data-tile-id':obstacle ? undefined : tile.id,
            'data-cell':r*4+c, style:{gridRow:r+1, gridColumn:c+1},
            'aria-hidden':true}, value)]
        })),
      ]),
      (!run || run.phase === 'PLAYING') && h('p',{class:descriptionClass, role:'status'},legacy?.cleared ? '核心启动完成 · 首关已通关' : !run && ended ? '核心崩溃 · 已无可移动方向' : '滑动棋盘或按方向键，合并相同数字。'),
    ])
    }
  },
})).mount('#app')
