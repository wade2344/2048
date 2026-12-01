import { skills } from '@infinite/game-config'
import { createRandomSnapshot, createRun, dispatchRun, drawIndex, legalSingleTargets, legalSlides, legalSwapPairs,
  legalZeroTargets, protocolSkillCost, rngAlgorithm, type AdventureRun, type RunAction } from '@infinite/game-engine'

/** The random agent receives only this projection: player commands with visible directions/target IDs. */
export function adventureChoices(run: AdventureRun): RunAction[] {
  if (run.phase === 'LEVEL_READY') return [{ type: 'ENTER_LEVEL' }]
  if (run.phase === 'REWARD_SELECTION') return run.offer.map(skillId => ({ type: 'SELECT_REWARD', skillId }))
  if (run.phase !== 'PLAYING') return []
  const { node, beforeMove } = run.encounter
  const lockId = 'lock' in node ? node.lock?.tileId : undefined
  const choices: RunAction[] = legalSlides(node.board, lockId ? [lockId] : []).map(direction => ({ type: 'MOVE', direction }))
  for (const skill of skills) {
    if (skill.kind !== 'active' || !node.owned.includes(skill.id)) continue
    const cost = run.protocol ? protocolSkillCost(run.protocol, skill.baseCost) : skill.baseCost
    if (node.energy < cost) continue
    const skillId = skill.id
    switch (skillId) {
      case 'targeted-overclock': case 'data-clear': {
        const targets = 'hp' in node ? legalZeroTargets(node, skillId) : legalSingleTargets(node, { lockedTileIds: [] }, skillId)
        for (const target of targets) choices.push({ type: 'USE_SKILL', skillId, targets: [target] })
        break
      }
      case 'data-swap':
        for (const targets of legalSwapPairs(node)) choices.push({ type: 'USE_SKILL', skillId, targets })
        break
      case 'state-rollback':
        if (beforeMove && beforeMove.energy >= cost) choices.push({ type: 'USE_SKILL', skillId, targets: [] })
        break
      case 'matrix-rebuild': {
        const values = node.board.flatMap(row => row.flatMap(cell =>
          cell && 'value' in cell && cell.id !== lockId ? [cell.value] : []))
        if (new Set(values).size > 1) choices.push({ type: 'USE_SKILL', skillId, targets: [] })
        break
      }
    }
  }
  return choices
}

function randomPolicy(policySeed: number) {
  let stream = createRandomSnapshot(policySeed)
  return (choices: readonly RunAction[]) => {
    const draw = drawIndex(stream, 'board', choices.length)
    stream = draw.snapshot
    return choices[draw.value]!
  }
}

export interface AdventureExperiment {
  readonly seed: number
  readonly policySeed: number
  readonly maxActions: number
  readonly timeoutMs: number
}
type Outcome = 'won' | 'lost' | 'stalled' | 'operationLimit' | 'timeout' | 'invalidAction' | 'crash'

export function simulateAdventure(params: AdventureExperiment, now = () => performance.now()) {
  const deadline = now() + params.timeoutMs
  let run: AdventureRun = createRun(params.seed)
  const decide = randomPolicy(params.policySeed)
  const actions: RunAction[] = []
  let moves = 0
  let attempts = 0
  let pendingDecision: string | undefined
  let lastAttempt: RunAction | undefined
  function finish(outcome: Outcome, detail?: string, rejected?: RunAction) {
    return { outcome, seed: params.seed, policySeed: params.policySeed, levelId: run.levelId, phase: run.phase,
      attempts, moves, actions, detail, rejected }
  }

  try {
    for (;;) {
      if (run.phase === 'RUN_WON') return finish('won')
      if (run.phase === 'RUN_LOST') return finish('lost')
      const choices = adventureChoices(run)
      // An actual unchanged shuffle can be rejected under D07/D13. Do not peek at its RNG;
      // try another observable command without retrying the same rejection on this state.
      for (;;) {
        if (!choices.length) return finish('stalled', pendingDecision ?? 'no observable action')
        if (attempts >= params.maxActions) return finish('operationLimit')
        if (now() >= deadline) return finish('timeout')
        const action = decide(choices)
        attempts++
        lastAttempt = action
        const result = dispatchRun(run, action)
        if (result.accepted) {
          actions.push(action)
          if (action.type === 'MOVE') moves++
          pendingDecision = result.pendingDecision
          run = result.state
          break
        }
        if (!result.pendingDecision) return finish('invalidAction', 'engine rejected projected action', action)
        pendingDecision = result.pendingDecision
        choices.splice(choices.indexOf(action), 1)
      }
    }
  } catch (error) {
    return finish('crash', String(error), lastAttempt)
  }
}

export function adventureBatch(params: AdventureExperiment, runs: number) {
  const counts = { won: 0, lost: 0, stalled: 0, operationLimit: 0, timeout: 0, invalidAction: 0, crash: 0 }
  const reproductions: ReturnType<typeof simulateAdventure>[] = []
  let totalMoves = 0, totalAttempts = 0
  for (let index = 0; index < runs; index++) {
    const result = simulateAdventure({ ...params, seed: (params.seed + index) >>> 0, policySeed: (params.policySeed + index) >>> 0 })
    counts[result.outcome]++
    totalMoves += result.moves
    totalAttempts += result.attempts
    if (result.outcome !== 'won' && result.outcome !== 'lost') reproductions.push(result)
  }
  const completed = counts.won + counts.lost
  return { experiment: { mode: 'adventure', agent: 'random', strategyVersion: 1, rulesVersion: 'adventure-progression-preview-v1', configVersion: 'six-nodes-preview-v1',
    rngAlgorithm, ...params, runs }, counts, attempted: runs, completed,
    completedWinRate: completed ? counts.won / completed : null, incompleteRate: (runs - completed) / runs,
    totalMoves, totalAttempts, reproductions }
}
