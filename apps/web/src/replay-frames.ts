import { adventureNodes, protocolGroups, skills, type SkillId } from '@infinite/game-config'
import { replayFirstNode, type AdventureBoard, type AdventureRun, type Direction, type RunAction } from '@infinite/game-engine'
import { importActions, recordingFields, replayRun, runFormat, runRecording, type RunRecording } from './run-recording'

const phases = {
  LEVEL_READY:'准备', PLAYING:'进行中', REWARD_SELECTION:'选择奖励', RUN_WON:'冒险通关', RUN_LOST:'核心崩溃',
}
const directionName: Record<Direction,string> = {left:'左',right:'右',up:'上',down:'下'}
const protocols = {...protocolGroups.beneficial,...protocolGroups.restrictive,...protocolGroups.mixed}
const name = (id:SkillId) => skills.find(skill => skill.id === id)!.name
export const reportFormat = 'adventure-bug-preview-v1'
export interface ReplayFrame {
  levelId:number
  heading:string
  board?:AdventureBoard
  score?:number
  moves?:number
  energy?:number
  detail?:string
  action?:string
}

function actionLabel(action:RunAction | undefined) {
  switch (action?.type) {
    case 'ENTER_LEVEL': return '进入节点'
    case 'MOVE': return '向' + directionName[action.direction] + '滑动'
    case 'SELECT_REWARD': return '安装' + name(action.skillId)
    case 'USE_SKILL': return '使用' + name(action.skillId) + (action.targets.length ? ' · 方块 ' + action.targets.join('、') : '')
  }
}

function frame(state:AdventureRun, action:RunAction | undefined):ReplayFrame {
  const level = adventureNodes[state.levelId-1]!
  const node = state.phase === 'LEVEL_READY' ? undefined : state.encounter.node
  const owned = state.phase === 'LEVEL_READY' ? state.owned : state.encounter.node.owned
  const detail = [
    state.protocol && '协议：' + protocols[state.protocol].name,
    owned.length && '已安装：' + owned.map(name).join('、'),
    state.phase === 'REWARD_SELECTION' && '候选：' + state.offer.map(name).join('、'),
    node && 'hp' in node && 'ZERO HP ' + node.hp,
    node && 'lock' in node && node.lock && '锁定方块 ' + node.lock.tileId,
    node && 'warning' in node && node.warning && `封锁预告：第${node.warning[0]+1}行第${node.warning[1]+1}列`,
  ].filter(Boolean).join(' · ')
  return {levelId:level.id, heading:`节点 ${level.id} · ${level.name} · ${phases[state.phase]}`,
    board:node?.board, score:node?.nodeScore, energy:node?.energy, moves:node?.validMoves, detail, action:actionLabel(action)}
}

export function adventureFrames(recording:RunRecording) {
  const frames:ReplayFrame[] = []
  const jumps:{step:number; level:number}[] = []
  for (const {state,events} of replayRun(recording)) {
    const step = frames.length
    const current = frame(state,recording.actions[step-1])
    const effects = events.flatMap(event => {
      switch (event.type) {
        case 'EMERGENCY_RESTART': return ['触发紧急重启']
        case 'GARBAGE_COLLECTED': return ['触发垃圾回收']
        case 'PROTOCOL_SHUFFLED': return ['环境协议重排棋盘']
        case 'BOSS_DAMAGED': return ['ZERO HP ' + event.before + ' → ' + event.after]
        default: return []
      }
    })
    if (effects.length) current.action = [current.action,...effects].filter(Boolean).join(' · ')
    if (frames[step-1]?.levelId !== state.levelId) jumps.push({step,level:state.levelId})
    frames.push(current)
  }
  return {frames,jumps,recording}
}

export function readReplay(data:unknown) {
  if (!data || typeof data !== 'object') throw Error('回放必须是 JSON 对象')
  const report = 'format' in data && data.format === reportFormat ? data : null
  const input = report && 'recording' in report ? report.recording : data
  if (!input || typeof input !== 'object') throw Error('缺少回放记录')
  if ('actions' in input && Array.isArray(input.actions) && input.actions.length > importActions)
    throw Error(`导入最多支持 ${importActions} 步`)
  if ('format' in input || report) {
    if (!('format' in input) || input.format !== runFormat) throw Error('冒险回放格式不兼容')
    const {seed,actions} = recordingFields(input)
    const result = adventureFrames(runRecording(seed,actions))
    if (report) {
      if (!('step' in report) || typeof report.step !== 'number' || !Number.isInteger(report.step)
        || report.step < 0 || report.step >= result.frames.length || !('expected' in report) || typeof report.expected !== 'string'
        || !('actual' in report) || typeof report.actual !== 'string') throw Error('复现步号或问题描述无效')
      return {...result,step:report.step,expected:report.expected,actual:report.actual}
    }
    return {...result,step:0,expected:'',actual:''}
  }
  const frames = Array.from(replayFirstNode(input),node => ({
    levelId:1, heading:'首关回放', board:node.board, score:node.nodeScore, energy:node.energy, moves:node.validMoves,
  }))
  return {frames,jumps:[],recording:undefined,step:0,expected:'',actual:''}
}
