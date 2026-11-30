import { adventureNodes, skills, type ProtocolId, type SkillId } from '@infinite/game-config'
import { enterProtocolNode, startOrdinaryNode } from './adventure'
import { startZero } from './boss'
import { legalSlides } from './classic'
import { dispatchEncounter, startEncounter, type Encounter } from './encounter'
import { affordableNodeProtocols, protocolSkillCost } from './protocol-pool'
import { createRandomSnapshot, drawIndex, type RandomSnapshot } from './random'
import { sampleUniformReward } from './reward-sampling'
import { takeReward } from './rewards'

type EncounterAction = Parameters<typeof dispatchEncounter>[1]
export type RunAction = EncounterAction | { readonly type: 'ENTER_LEVEL' }
  | { readonly type: 'SELECT_REWARD'; readonly skillId: SkillId }

interface CompletedLevel {
  readonly levelId: number
  readonly nodeScore: number
  readonly validMoves: number
  readonly actions: readonly EncounterAction[]
  readonly selectedReward: SkillId
}

interface RunContext {
  readonly completedLevels: readonly CompletedLevel[]
  readonly seed: number
  readonly levelId: number
  readonly protocol: ProtocolId | null
  readonly protocolCandidates: readonly ProtocolId[]
  readonly seenProtocols: readonly ProtocolId[]
}
export interface ReadyRun extends RunContext {
  readonly phase: 'LEVEL_READY'
  readonly random: RandomSnapshot
  readonly owned: readonly SkillId[]
  readonly nextId: number
  readonly emergencyRestartUsed: boolean
}
interface EncounterRun<P extends 'PLAYING' | 'RUN_WON' | 'RUN_LOST'> extends RunContext {
  readonly phase: P
  readonly encounter: Encounter
}
interface RewardRun extends RunContext {
  readonly phase: 'REWARD_SELECTION'
  readonly offer: readonly SkillId[]
  readonly encounter: Encounter
}
export type AdventureRun = ReadyRun | RewardRun | EncounterRun<'PLAYING'> | EncounterRun<'RUN_WON'> | EncounterRun<'RUN_LOST'>
type RunEvent = Extract<ReturnType<typeof dispatchEncounter>, { accepted: true }>['events'][number]
interface RunResult {
  readonly accepted: boolean
  readonly state: AdventureRun
  readonly events: RunEvent[]
  readonly pendingDecision?: string
}

export function createRun(seed: number): ReadyRun {
  return { seed, completedLevels: [], levelId: 1, phase: 'LEVEL_READY', protocol: null, protocolCandidates: [], seenProtocols: [],
    owned: [], nextId: 1, emergencyRestartUsed: false, random: createRandomSnapshot(seed) }
}

function runContext({ seed, levelId, protocol, protocolCandidates, seenProtocols, completedLevels }: RunContext): RunContext {
  return { seed, levelId, protocol, protocolCandidates, seenProtocols, completedLevels }
}

function selectReward(run: RewardRun, skillId: SkillId): RunResult {
  const { node } = run.encounter
  const inventory = { owned: node.owned, offer: run.offer }
  const chosen = takeReward(inventory, skillId)
  if (chosen === inventory) return { accepted: false, state: run, events: [] }

  const next = adventureNodes[run.levelId]!
  let random = node.random
  let protocol: ProtocolId | null = null
  let candidates: ProtocolId[] = []
  if (next.protocolCategories.length) {
    // D06: omit unresolved combinations; never relax safety or invent an empty-pool fallback.
    candidates = affordableNodeProtocols(next.id, chosen.owned, run.seenProtocols, id =>
      !(id === 'fast-spawn' && chosen.owned.includes('advanced-spawn')) &&
      !(id === 'turbo-mode' && next.goal.kind !== 'score')).unused
    if (!candidates.length) return { accepted: false, state: run, events: [], pendingDecision: 'D06' }
    const draw = drawIndex(random, 'protocol', candidates.length)
    protocol = candidates[draw.value]!
    random = draw.snapshot
  }
  return { accepted: true, events: [], state: { phase: 'LEVEL_READY', seed: run.seed, levelId: next.id,
    completedLevels: [...run.completedLevels, { levelId: run.levelId, nodeScore: node.nodeScore,
      validMoves: node.validMoves, actions: run.encounter.actions, selectedReward: skillId }],
    owned: chosen.owned, random, nextId: node.nextId, emergencyRestartUsed: !!node.emergencyRestartUsed,
    protocol, protocolCandidates: candidates, seenProtocols: protocol ? [...run.seenProtocols, protocol] : run.seenProtocols } }
}

function settle(context: RunContext, encounter: Encounter, events: RunEvent[]): RunResult {
  const { node } = encounter
  const base = { ...runContext(context), encounter }
  if ('hp' in node && node.hp === 0) return { accepted: true, events, state: { ...base, phase: 'RUN_WON' } }
  if ('cleared' in node && node.cleared) {
    // Reuse the existing D17 review candidate. Store the draw and its post-draw RNG together.
    const draw = sampleUniformReward({ owned: node.owned, offer: [] }, node.random, context.levelId === 1)
    return { accepted: true, events, state: { ...base, phase: 'REWARD_SELECTION', offer: draw.inventory.offer,
      encounter: { ...encounter, beforeMove: null, node: { ...node, random: draw.random } } } }
  }
  const lock = 'lock' in node && node.lock
  if (!legalSlides(node.board, lock ? [lock.tileId] : []).length) {
    const active = skills.some(skill => {
      if (skill.kind !== 'active' || !node.owned.includes(skill.id)) return false
      const cost = context.protocol ? protocolSkillCost(context.protocol, skill.baseCost) : skill.baseCost
      return node.energy >= cost && (skill.id !== 'state-rollback' || (encounter.beforeMove?.energy ?? -1) >= cost)
    })
    // D08/D09 leave ambiguous manual rescues or a trapped locked board playable.
    if (!active && !lock) return { accepted: true, events, state: { ...base, phase: 'RUN_LOST' } }
    return { accepted: true, events, state: { ...base, phase: 'PLAYING' }, pendingDecision: lock ? 'D09' : 'D08' }
  }
  return { accepted: true, events, state: { ...base, phase: 'PLAYING' } }
}

function enter(run: ReadyRun): RunResult {
  const { goal } = adventureNodes[run.levelId - 1]!
  const node = goal.kind === 'boss' ? startZero(run.random, run.nextId, run.owned)
    : run.protocol ? enterProtocolNode(run.random, goal, { protocol: run.protocol, firstId: run.nextId, owned: run.owned })
      : startOrdinaryNode(run.random, goal, { obstacles: [], skillTiles: [], protocolTiles: [] }, undefined, run.nextId, run.owned)
  const encounter = startEncounter(run.emergencyRestartUsed ? { ...node, emergencyRestartUsed: true } : node)
  return settle(run, encounter, [])
}

export function dispatchRun(run: AdventureRun, action: RunAction): RunResult {
  const rejected = { accepted: false, state: run, events: [] }
  if (!action) return rejected
  if (run.phase === 'LEVEL_READY' && action.type === 'ENTER_LEVEL') return enter(run)
  if (run.phase === 'REWARD_SELECTION' && action.type === 'SELECT_REWARD') return selectReward(run, action.skillId)
  if (run.phase !== 'PLAYING' || (action.type !== 'MOVE' && action.type !== 'USE_SKILL')) return rejected
  const result = dispatchEncounter(run.encounter, action)
  if (!result.accepted) return 'pendingDecision' in result && typeof result.pendingDecision === 'string' ? { ...rejected, pendingDecision: result.pendingDecision } : rejected
  return settle(run, result.encounter, result.events)
}
