import { expect, test } from 'vitest'
import { adventureNodes, skills, type SkillId } from '@infinite/game-config'
import { createRun, dispatchRun, startFirstNode, validOffer, type AdventureRun, type RunAction } from './index'

function dispatch(state: AdventureRun, action: RunAction) {
  const result = dispatchRun(state, action)
  expect(result.accepted).toBe(true)
  return result.state
}

test('D18 starts boardless, enters the legacy first node and rejects commands outside their phase', () => {
  const ready = createRun(781)
  expect(ready).not.toHaveProperty('encounter')
  expect(ready.protocol).toBeNull()
  expect(dispatchRun(ready, { type: 'MOVE', direction: 'left' }).state).toBe(ready)
  const playing = dispatch(ready, { type: 'ENTER_LEVEL' })
  if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
  expect(playing.encounter.node).toEqual(startFirstNode(781))
  expect(dispatchRun(playing, { type: 'ENTER_LEVEL' }).state).toBe(playing)
  expect(dispatchRun(playing, { type: 'SELECT_REWARD', skillId: 'data-clear' }).state).toBe(playing)
})

test('a natural first victory survives snapshot hydration and replay without redrawing the reward or protocol', () => {
  const actions: RunAction[] = [{ type: 'ENTER_LEVEL' }]
  let run = dispatch(createRun(781), actions[0]!)
  const pattern = ['left','down','right','down','left','up'] as const
  for (let i = 0; i < 200 && run.phase === 'PLAYING'; i++) {
    const move = { type: 'MOVE', direction: pattern[i % pattern.length]! } as const
    const result = dispatchRun(run, move)
    if (result.accepted) actions.push(move)
    run = result.state
  }
  if (run.phase !== 'REWARD_SELECTION') throw new Error('Expected reward')
  expect(validOffer(skills, [], run.offer, true)).toBe(true)
  const offer = run.offer
  const outsideOffer = skills.find(skill => !offer.includes(skill.id))!
  expect(dispatchRun(run, { type: 'SELECT_REWARD', skillId: outsideOffer.id }).state).toBe(run)
  expect(dispatchRun(run, { type: 'MOVE', direction: 'left' }).state).toBe(run)
  const selection = { type: 'SELECT_REWARD', skillId: run.offer[0]! } as const
  actions.push(selection)
  const ready = dispatch(run, selection)
  if (ready.phase !== 'LEVEL_READY') throw new Error('Expected ready')
  expect(ready.random.states.board).toBe(run.encounter.node.random.states.board)
  expect(ready.random.states.reward).toBe(run.encounter.node.random.states.reward)
  expect(ready.protocolCandidates).toContain(ready.protocol)
  expect(ready.seenProtocols).toEqual([ready.protocol])
  expect(dispatch(JSON.parse(JSON.stringify(run)), selection)).toEqual(ready)
  expect(actions.reduce<AdventureRun>(dispatch, createRun(781))).toEqual(ready)
  const second = dispatch(ready, { type: 'ENTER_LEVEL' })
  if (second.phase !== 'PLAYING') throw new Error('Expected playing')
  expect(second.encounter.node.random.states.protocol).toBe(ready.random.states.protocol)
  expect(second.encounter.node).toMatchObject({ validMoves: 0, nodeScore: 0, goal: adventureNodes[1].goal,
    protocol: ready.protocol, owned: [selection.skillId] })
  expect(second.encounter.beforeMove).toBeNull()
})

test('five ordinary wins each grant one skill, preserve run-wide history, and ZERO dies without a sixth reward', () => {
  let run: AdventureRun = createRun(91)
  const acquired: SkillId[] = []
  for (const level of adventureNodes) {
    const playing = dispatch(run, { type: 'ENTER_LEVEL' })
    if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
    const original = playing.encounter.node
    expect(original.owned).toEqual(acquired)
    expect(original.emergencyRestartUsed ?? false).toBe(level.id > 1)
    expect(original).toMatchObject({validMoves: 0, nodeScore: 0})
    expect(original.mergeCounters).toBeUndefined()
    expect(original.garbageCollected).toBeUndefined()
    const value = level.goal.kind === 'tile' ? level.goal.target / 2 : 2
    const board = [[{id:'fixture-a', value}, {id:'fixture-b', value}, null, null],
      [null,null,null,null], [null,null,null,null], [null,null,null,null]]
    const node = { ...original, board, emergencyRestartUsed: true, garbageCollected: true,
      validMoves: level.goal.kind === 'moves' ? level.goal.target - 1 : 0,
      nodeScore: level.goal.kind === 'score' ? level.goal.target - 1 : 0,
      ...('hp' in original ? { hp: 1 } : {}) }
    const result = dispatch({ ...playing, encounter: { ...playing.encounter, node } }, { type: 'MOVE', direction: 'left' })
    if (level.id === 6) {
      expect(result.phase).toBe('RUN_WON')
      expect(result).not.toHaveProperty('offer')
      expect(dispatchRun(result, { type:'ENTER_LEVEL' }).state).toBe(result)
      break
    }
    if (result.phase !== 'REWARD_SELECTION') throw new Error('Expected reward')
    expect(validOffer(skills, acquired, result.offer, level.id === 1)).toBe(true)
    const selected = result.offer[0]!
    acquired.push(selected)
    run = dispatch(result, { type:'SELECT_REWARD', skillId:selected })
    if (run.phase !== 'LEVEL_READY') throw new Error('Expected ready')
    expect(run.levelId).toBe(level.id + 1)
    expect(run.completedLevels.map(item => item.selectedReward)).toEqual(acquired)
    expect(run.nextId).toBe(result.encounter.node.nextId)
    expect(new Set(run.seenProtocols).size).toBe(run.seenProtocols.length)
  }
  expect(acquired).toHaveLength(5)
})

test('a final empty cell filled on a blocked first board ends the run and rejects every phase command', () => {
  const playing = dispatch(createRun(781), { type: 'ENTER_LEVEL' })
  if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
  const values = [[2, 4, 8, 16], [8, 16, 2, 4], [2, 4, 8, 16], [0, 8, 2, 16]]
  const board = values.map((line,r) => line.map((value,c) => value ? { value, id: 'fixture-' + r + c } : null))
  const node = { ...playing.encounter.node, board }
  const lost = dispatch({ ...playing, encounter: { ...playing.encounter, node } }, { type:'MOVE', direction:'left' })
  expect(lost.phase).toBe('RUN_LOST')
  for (const action of [{type:'MOVE',direction:'left'}, {type:'ENTER_LEVEL'}, {type:'SELECT_REWARD',skillId:'data-clear'},
    {type:'USE_SKILL',skillId:'data-clear',targets:[]}] as const) expect(dispatchRun(lost, action).state).toBe(lost)
})

test('a blocked board with an affordable rescue stays interactive and the accepted skill opens a move', () => {
  const playing = dispatch(createRun(781), { type: 'ENTER_LEVEL' })
  if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
  const board = [[2, 4, 8, 16], [8, 16, 2, 4], [2, 4, 8, 16], [0, 8, 2, 16]].map((line,r) =>
    line.map((value,c) => value ? { value, id: 'fixture-' + r + c } : null))
  const node = { ...playing.encounter.node, board, owned: ['data-clear'] as const }
  const blocked = dispatchRun({ ...playing, encounter: { ...playing.encounter, node } }, { type:'MOVE', direction:'left' })
  expect(blocked).toMatchObject({ accepted:true, pendingDecision:'D08', state:{ phase:'PLAYING' } })
  const rescued = dispatchRun(blocked.state, { type:'USE_SKILL', skillId:'data-clear', targets:['fixture-00'] })
  expect(rescued).toMatchObject({ accepted:true, state:{ phase:'PLAYING' } })
  expect(rescued.pendingDecision).toBeUndefined()
})

test.each([[2, 'RUN_LOST'], [3, 'PLAYING']] as const)(
  'a last merge at %i EP permits rollback rescue only when its pre-move snapshot can pay',
  (energy, phase) => {
    const playing = dispatch(createRun(781), { type: 'ENTER_LEVEL' })
    if (playing.phase !== 'PLAYING') throw new Error('Expected playing')
    const board = [[2, 4, 8, 16], [8, 16, 2, 4], [2, 4, 8, 16], [8, 8, 2, 16]].map((line,r) =>
      line.map((value,c) => ({ value, id: 'fixture-' + r + c })))
    const node = { ...playing.encounter.node, board, energy, owned: ['state-rollback'] as const }
    const after = dispatch({ ...playing, encounter: { ...playing.encounter, node } }, { type: 'MOVE', direction: 'left' })
    expect(after.phase).toBe(phase)
    const rollback = dispatchRun(after, { type: 'USE_SKILL', skillId: 'state-rollback', targets: [] })
    expect(rollback.accepted).toBe(phase === 'PLAYING')
  })
