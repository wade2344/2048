import { skills } from '@infinite/game-config'
import { createRun, dispatchRun, rngAlgorithm, type AdventureRun, type RunAction } from '@infinite/game-engine'

export const identity = {
  schemaVersion:1, rulesVersion:'adventure-progression-preview-v1', configVersion:'six-nodes-preview-v1', rng:rngAlgorithm,
} as const
export const runFormat = 'adventure-recording-preview-v1'
export const importBytes = 2 * 1024 * 1024
export const importActions = 10_000

export function runRecording(seed:number, actions:readonly RunAction[]) {
  return { format:runFormat, ...identity, seed, actions:[...actions] }
}
export type RunRecording = ReturnType<typeof runRecording>

function record(value:unknown): value is Record<string,unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isAction(value:unknown): value is RunAction {
  if (!record(value)) return false
  const fields = Object.keys(value).length
  switch (value.type) {
    case 'ENTER_LEVEL': return fields === 1
    case 'MOVE': return fields === 2 && ['left','right','up','down'].some(dir => dir === value.direction)
    case 'SELECT_REWARD': return fields === 2 && skills.some(skill => skill.id === value.skillId)
    case 'USE_SKILL': return fields === 3 && skills.some(skill => skill.id === value.skillId && skill.kind === 'active')
      && Array.isArray(value.targets) && value.targets.every(target => typeof target === 'string')
    default: return false
  }
}

export function recordingFields(data:unknown) {
  if (!record(data) || !Object.entries(identity).every(([key,value]) => data[key] === value))
    throw Error('冒险结构、规则、配置或随机算法版本不匹配')
  if (typeof data.seed !== 'number' || !Number.isInteger(data.seed) || data.seed < 0 || data.seed > 0xffffffff)
    throw Error('种子必须是 32 位无符号整数')
  if (!Array.isArray(data.actions)) throw Error('缺少冒险操作记录')
  const actions = data.actions.map((action:unknown,i:number) => {
    if (!isAction(action)) throw Error(`第 ${i+1} 步：动作格式无效`)
    return action
  })
  return {seed:data.seed, actions}
}

export function* replayRun(recording:Pick<RunRecording,'seed'|'actions'>) {
  let state: AdventureRun = createRun(recording.seed)
  yield {state, events:[] as ReturnType<typeof dispatchRun>['events']}
  for (const [i,action] of recording.actions.entries()) {
    const result = dispatchRun(state,action)
    if (!result.accepted) throw Error(`第 ${i+1} 步：节点 ${state.levelId} 在 ${state.phase} 阶段拒绝 ${action.type}`)
    state = result.state
    yield {state, events:result.events}
  }
}

export function checkTransferSize(bytes:number) {
  if (bytes > importBytes) throw Error('回放文件超过 2 MiB')
}

export function checkTransferActions(count:number) {
  if (count > importActions) throw Error(`回放最多支持 ${importActions} 步`)
}

export function downloadJSON(data:unknown, filename:string) {
  const recording = record(data) && 'recording' in data ? data.recording : data
  if (record(recording) && Array.isArray(recording.actions)) checkTransferActions(recording.actions.length)
  const blob = new Blob([JSON.stringify(data)],{type:'application/json'})
  checkTransferSize(blob.size)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}
