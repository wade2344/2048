import { shallowRef } from 'vue'
import { createRun, dispatchRun, type AdventureRun, type RunAction } from '@infinite/game-engine'

import { identity, recordingFields, replayRun, runRecording } from './run-recording'

const slot = '2048-infinite:run-preview-v1'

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
      const raw = JSON.stringify({ ...identity, seed:state.value.seed, actions, state:state.value })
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
        const recording = recordingFields(data)
        let restored: AdventureRun | undefined
        for (const frame of replayRun(recording)) restored = frame.state
        if (JSON.stringify(restored) !== JSON.stringify(data.state)) throw Error()
        state.value = restored
        actions = recording.actions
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
  function recording() {
    if (state.value) return runRecording(state.value.seed,actions)
  }
  return { state, notice, open, restart, act, recording }
}
