import { createApp, defineComponent, h, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { adventureNodes } from '@infinite/game-config'
import { firstNodeRecording, startFirstNode, legalSlides, slideClassic, slideOrdinaryNode, startClassic, type AdventureBoard, type Direction, type OrdinaryNodeState } from '@infinite/game-engine'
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
    const mode = shallowRef<'classic' | 'adventure'>('classic')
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
    function exportReplay() {
      const data = JSON.stringify(firstNodeRecording(adventureSeed, successfulMoves))
      const url = URL.createObjectURL(new Blob([data], {type:'application/json'}))
      const link = document.createElement('a')
      link.href = url
      link.download = '2048-first-node-' + adventureSeed + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    function newAdventure() {
      adventureSeed = newSeed()
      successfulMoves = []
      const state = startFirstNode(adventureSeed)
      persist(state)
      return state
    }
    function changeMode(next: typeof mode.value) {
      clearFeedback()
      if (next === 'adventure') adventure.value ??= resumeOrStart()
      mode.value = next
    }
    function restart() {
      clearFeedback()
      if (mode.value === 'classic') classic.value = startClassic(newSeed())
      else {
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
    function slide(direction: Direction) {
      if (mode.value === 'classic' ? classic.value.ended : adventure.value?.cleared) return
      if (playback) {
        queued ??= direction
        return
      }
      const previous = mode.value === 'adventure' ? adventure.value?.board : classic.value.board
      let events
      if (mode.value === 'adventure' && adventure.value) {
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
      if (viewingReplay.value) return h(ReplayPlayer, { onClose:() => { viewingReplay.value = false } })
      const current = mode.value === 'adventure' ? adventure.value : undefined
      const ended = current ? !current.cleared && legalSlides(current.board).length === 0 : classic.value.ended
      const committedBoard = current?.board ?? classic.value.board
      const board = visualBoard.value ?? committedBoard
      return h('section', { class: 'console' }, [
      h('header', { class: headerClass }, [h('h1', { class: titleClass }, ['2048', h('small', { class: 'mt-[.7em] block text-[.2em] tracking-[.46em] text-accent' }, 'INFINITE')]), h('button', { class: buttonClass,
        onClick: restart,
      }, '重新开始')]),
      h('nav', { class: 'mt-5 flex gap-2', 'aria-label':'游戏模式' }, [
        h('button', { class: buttonClass, 'aria-pressed':mode.value === 'classic', onClick:() => changeMode('classic') }, '经典模式'),
        h('button', { class: buttonClass, 'aria-pressed':!!current, onClick:() => changeMode('adventure') }, '冒险首关'),
      ]),
      h('button', { class: buttonClass, onClick:() => { clearFeedback(); viewingReplay.value = true } }, '查看回放'),
      current && h('button', { class: buttonClass, onClick:exportReplay }, '导出首关回放'),
      current && saveMessage.value && h('p',{class:descriptionClass, role:'alert'},saveMessage.value),
      current && h('h2', {class:'my-4 text-[1.05rem]'}, node.name + ' · 合成 ' + node.goal.target),
      h('section', {class:'stats mt-[1.6rem] mb-[.8rem] flex flex-wrap items-center gap-x-5 gap-y-[.6rem]', 'aria-label':'对局统计'}, [
        h('div',[h('span',{class:statLabelClass},'运算分数'), h('strong', {class:'tabular-nums', id:'score'}, current?.nodeScore ?? classic.value.score)]),
        h('div',[h('span',{class:statLabelClass},'有效移动'), h('strong', {class:'tabular-nums', id:'moves'}, current?.validMoves ?? classic.value.actions.length)]),
        current && h('div',[h('span',{class:statLabelClass},'能量'), h('strong',{class:['tabular-nums', current.energy ? 'text-energy-ready' : 'text-energy-empty'], id:'energy'}, current.energy + '/' + current.energyRules.capacity)]),
      ]),
      h('div', {ref:grid, class:boardClass, role:'table', 'aria-label':current ? '冒险运算矩阵' : '经典运算矩阵',
        onPointerdown:press, onPointerup:release,
        onPointercancel:(e: PointerEvent) => { if (gesture?.id === e.pointerId) gesture = undefined },
      }, [
        ...committedBoard.map((row,r) => h('div', {key:`row-${r}`, role:'row', class:'contents'}, row.map((tile,c) => {
          const label = tile && 'kind' in tile ? '障碍' : tile?.value ?? '空'
          return h('div', {key:c, role:'cell', class:'cell rounded-tile bg-tile-empty', 'data-value':0,
            'aria-label':`第${r+1}行第${c+1}列，${label}`, style:{gridRow:r+1, gridColumn:c+1}})
        }))),
        ...board.flatMap((row,r) => row.flatMap((tile,c) => {
          if (!tile) return []
          const obstacle = 'kind' in tile
          const value = obstacle ? '障碍' : tile.value
          return [h('div', {key:obstacle ? `obstacle-${r}-${c}` : `tile-${tile.id}`,
            class:['tile pointer-events-none z-1', tileClass], 'data-value':value, 'data-tile-id':obstacle ? undefined : tile.id,
            'data-cell':r*4+c, style:{gridRow:r+1, gridColumn:c+1},
            'aria-hidden':true}, value)]
        })),
      ]),
      h('p',{class:descriptionClass, role:'status'},current?.cleared ? '核心启动完成 · 首关已通关' : ended ? '核心崩溃 · 已无可移动方向' : '滑动棋盘或按方向键，合并相同数字。'),
    ])
    }
  },
})).mount('#app')
