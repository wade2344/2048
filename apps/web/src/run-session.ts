import { shallowRef } from 'vue'
import { createRun, dispatchRun, rngAlgorithm, type AdventureRun, type RunAction } from '@infinite/game-engine'

const slot = '2048-infinite:run-preview-v1'

const schemaVersion = 1
const rulesVersion = 'adventure-progression-preview-v1'
const configVersion = 'six-nodes-preview-v1'

export function useRunSession(generateSeed: () => number) {
  const state = shallowRef<AdventureRun>()
  const notice = shallowRef('')
  let actions: RunAction[] = []
  let previous: string | null = null
  let protectedSlot = false

  function save() {
    if (protectedSlot || !state.value) return
    try {
      if (localStorage.getItem(slot) !== previous) {
        protectedSlot = true
        notice.value = '另一页面已更改冒险进度。刷新可载入该进度。'
        return
      }
      const raw = JSON.stringify({ schemaVersion, rulesVersion, configVersion, rng:rngAlgorithm, seed:state.value.seed, actions, state:state.value })
      localStorage.setItem(slot, raw)
      previous = raw
      notice.value = ''
    } catch {
      notice.value = '冒险进度保存失败，本页仍可继续。'
    }
  }

  function start() {
    actions = []
    state.value = createRun(generateSeed())
    save()
  }

  function open() {
    if (state.value) return
    try {
      previous = localStorage.getItem(slot)
      if (previous !== null) {
        const data = JSON.parse(previous)
        if (data?.schemaVersion !== schemaVersion || data.rulesVersion !== rulesVersion || data.configVersion !== configVersion ||
          data.rng !== rngAlgorithm || !Number.isInteger(data.seed) || !Array.isArray(data.actions)) throw Error()
        let restored: AdventureRun = createRun(data.seed)
        for (const action of data.actions) {
          const result = dispatchRun(restored, action)
          if (!result.accepted) throw Error()
          restored = result.state
        }
        if (JSON.stringify(restored) !== JSON.stringify(data.state)) throw Error()
        state.value = restored
        actions = data.actions
        return
      }
    } catch {
      protectedSlot = true
      notice.value = '冒险存档无法读取，已保留原进度。本页可临时试玩。'
    }
    start()
  }

  function restart() {
    if (protectedSlot) {
      if (!window.confirm('重新开始并替换完整冒险存档？')) return
      try {
        previous = localStorage.getItem(slot)
        protectedSlot = false
      } catch { /* Continue in memory when storage is unavailable. */ }
    }
    start()
  }

  function act(action: RunAction) {
    if (!state.value) return
    const result = dispatchRun(state.value, action)
    if (result.accepted) {
      actions.push(action)
      state.value = result.state
      save()
    }
    return result
  }
  return { state, notice, open, restart, act }
}
