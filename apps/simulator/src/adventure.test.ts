import { expect, test } from 'vitest'
import { createRandomSnapshot, createRun, dispatchRun, type RunAction, type AdventureRun } from '@infinite/game-engine'
import { adventureBatch, adventureChoices, immediateMergeChoices, simulateAdventure } from './adventure'

const experiment = { seed: 1, policySeed: 314159, maxActions: 1200, timeoutMs: 5000 }

test('projection contains only public commands; seeds, RNG and rollback boards cannot affect the choices', () => {
  const ready = createRun(9)
  expect(adventureChoices(ready)).toEqual([{ type:'ENTER_LEVEL' }])
  const playing = dispatchRun(ready, { type:'ENTER_LEVEL' }).state
  if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
  const node = { ...playing.encounter.node, energy: 9, owned: ['state-rollback', 'data-clear'] as const }
  const run = { ...playing, encounter: { ...playing.encounter, node, beforeMove: node } }
  const choices = adventureChoices(run)
  expect(choices).toContainEqual({ type: 'USE_SKILL', skillId: 'state-rollback', targets: [] })
  const tile = node.board.flat().find(t => t && 'id' in t)
  if (!tile || !('id' in tile)) throw new Error('Expected a target tile')
  expect(choices).toContainEqual({ type: 'USE_SKILL', skillId: 'data-clear', targets: [tile.id] })
  const changed = { ...run, seed: 1, encounter: { ...run.encounter,
    node: { ...node, random: createRandomSnapshot(999) },
    beforeMove: { ...node, board: [], random: createRandomSnapshot(888) } } }
  expect(adventureChoices(changed)).toEqual(choices)
  for (const action of choices) {
    expect(Object.keys(action).sort()).toEqual(action.type === 'MOVE' ? ['direction','type'] : ['skillId','targets','type'])
  }
})

test('six-node random policy reproduces a legal victory through moves, skills and five rewards', () => {
  const trial = () => simulateAdventure(experiment, () => 0)
  const first = trial()
  expect(first).toEqual(trial())
  expect(first.outcome).toBe('won')
  expect(first.actions.filter(a => a.type === 'SELECT_REWARD')).toHaveLength(5)
  expect(first.actions.some(a => a.type === 'USE_SKILL')).toBe(true)
  const end = first.actions.reduce<AdventureRun>((run, action) => {
    const result = dispatchRun(run, action)
    expect(result.accepted).toBe(true)
    return result.state
  }, createRun(experiment.seed))
  expect(end.phase).toBe('RUN_WON')
  const alternate = simulateAdventure({ ...experiment, policySeed: 42 }, () => 0)
  expect(alternate.actions).not.toEqual(first.actions)
})

test('time and action limits remain independent of engine loss and retain reproduction parameters', () => {
  let clock = 0
  expect(simulateAdventure({ ...experiment, timeoutMs: 1 }, () => clock++)).toMatchObject({ outcome: 'timeout', attempts: 0 })
  const report = adventureBatch({ ...experiment, maxActions: 0, seed: 0xffffffff }, 2)
  expect(report.experiment).toMatchObject({ mode: 'adventure', policySeed: experiment.policySeed, maxActions: 0, runs: 2 })
  expect(report).toMatchObject({ attempted: 2, completed: 0, completedWinRate: null, incompleteRate: 1,
    counts: { lost: 0, stalled: 0, operationLimit: 2, timeout: 0, invalidAction: 0, crash: 0 } })
  expect(report.reproductions.map(r => [r.seed,r.policySeed])).toEqual([[0xffffffff,314159],[0,314160]])
})

test('retains bounded failure samples, counts omitted trajectories, and rejects unsafe trial sizes', () => {
  const report = adventureBatch({ ...experiment, maxActions: 1 }, 12)
  expect(report.counts.operationLimit).toBe(12)
  expect(report.reproductions.map(r => r.runIndex)).toEqual([0, 1])
  expect(report.reproductionSummary).toMatchObject({ retained: { operationLimit: 2 }, omitted: { operationLimit: 10 } })
  expect(report.reproductions.every(r => r.actions.length === 1)).toBe(true)
  expect(() => adventureBatch(experiment, 10001)).toThrow('--runs')
  expect(() => simulateAdventure({ ...experiment, maxActions: 10001 })).toThrow('--max-actions')
})


test('Greedy compares immediate pre-spawn merge points and respects locked tiles', () => {
  const board = [
    [{id:'a',value:2}, {id:'b',value:2}, {id:'c',value:4}, {id:'d',value:4}],
    [null,null,null,null], [null,null,null,null], [null,null,null,null],
  ]
  const choices: RunAction[] = [{type:'MOVE',direction:'down'}, {type:'MOVE',direction:'left'}, {type:'MOVE',direction:'right'},
    {type:'USE_SKILL',skillId:'data-clear',targets:['a']}]
  expect(immediateMergeChoices(choices, board, [])).toEqual(choices.slice(1,3))
  expect(immediateMergeChoices(choices, board, ['b','c'])).toEqual(choices)
})

test('Greedy fixed policy seeds resolve ties reproducibly and only choose maximal visible returns', () => {
  const params = { ...experiment, agent:'greedy' as const, maxActions:100 }
  const first = simulateAdventure(params, () => 0)
  expect(first).toEqual(simulateAdventure(params, () => 0))
  let state: AdventureRun = createRun(params.seed)
  let tiedMoves = 0
  for (const action of first.actions) {
    const options = adventureChoices(state)
    if (state.phase === 'PLAYING') {
      const node = state.encounter.node
      const locks = 'lock' in node && node.lock ? [node.lock.tileId] : []
      const candidates = immediateMergeChoices(options, node.board, locks)
      expect(candidates).toContainEqual(action)
      if (action.type === 'MOVE' && candidates.length > 1) tiedMoves++
    }
    state = dispatchRun(state, action).state
  }
  expect(tiedMoves).toBeGreaterThan(0)
  expect(adventureBatch(params, 1).experiment.agent).toBe('greedy')
})
