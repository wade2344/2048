import { expect, test } from 'vitest'
import type { SkillId } from '@infinite/game-config'
import { createRun, dispatchRun, type AdventureRun, type Direction, type RunAction } from './index'

// Recorded through dispatchRun. The winning player scored only visible boards after sliding,
// before spawning. The losing player selected the first legal direction. Neither inspected RNG.
const winningRoute = [
  ['luulluuluruullulululrul', 'targeted-overclock'],
  ['uluuuulluluuulullulululuurruluuuluuuurul', 'data-swap'],
  ['ululuuuurluruluuuruurruuuuuuuluululuuuululurr', 'parallel-compute'],
  ['uluuluuuulullurlurullluuuuruuruuuuuuruuu', 'energy-recycle'],
  ['uluuulluurululuurulllduluulluuuruuruuuruuuuurrluruluulurlruuruuuluururuurruuruurruu' +
   'ruruuruululrulrlluuululrrluuruluulluuuurudururrruuuurrurluuuuuuulullulluuuuluuuluruull', 'advanced-spawn'],
  ['uluuullulrlluruuurululuruuruuuluruuluuuulduululruuruuluuuluuruuluulurulurururuuluuru', null],
] as const

const losingRoute = [
  ['duuududuuuuuuuuuduuududuuuuuuuuduuuudl', 'continuous-compute'],
  ['uuuuduuuuuuududuuuuuuuuuuduuuuuuudluluudulu', null],
] as const

const directions: Readonly<Record<string, Direction | undefined>> = { l: 'left', r: 'right', u: 'up', d: 'down' }

function play(seed: number, route: readonly (readonly [string, SkillId | null])[]) {
  let run: AdventureRun = createRun(seed)
  const log: RunAction[] = []
  const snapshots: AdventureRun[] = [run]

  function act(action: RunAction) {
    const result = dispatchRun(run, action)
    expect(result.accepted, 'command ' + (log.length + 1)).toBe(true)
    log.push(action)
    run = result.state
    snapshots.push(run)
    return run
  }

  for (const [index, [moves, reward]] of route.entries()) {
    expect(run).toMatchObject({ phase: 'LEVEL_READY', levelId: index + 1 })
    act({ type: 'ENTER_LEVEL' })
    for (const letter of moves) {
      const direction = directions[letter]
      if (!direction) throw new Error('Unknown recorded direction ' + letter)
      act({ type: 'MOVE', direction })
    }
    if (reward !== null) {
      expect(run).toMatchObject({ phase: 'REWARD_SELECTION', offer: expect.arrayContaining([reward]) })
      act({ type: 'SELECT_REWARD', skillId: reward })
    }
  }

  // Replay only the serialized input log against a clean seed, comparing every stable state.
  const recording: RunAction[] = JSON.parse(JSON.stringify(log))
  let replay: AdventureRun = createRun(seed)
  expect(replay).toEqual(snapshots[0])
  for (const [step, action] of recording.entries()) {
    const result = dispatchRun(replay, action)
    expect(result.accepted, 'replay command ' + (step + 1)).toBe(true)
    expect(result.state, 'replay state ' + (step + 1)).toEqual(snapshots[step + 1])
    replay = result.state
  }
  return { end: replay, commands: log.length }
}

test('M5-04: seed 0 takes five rewards, defeats ZERO, and replays every engine state', () => {
  const { end, commands } = play(0, winningRoute)
  expect(commands).toBe(412)
  expect(end.phase).toBe('RUN_WON')
  if (end.phase !== 'RUN_WON') throw new Error('Expected final boss victory')
  expect(end.levelId).toBe(6)
  const rewards = winningRoute.slice(0, 5).map(([, skill]) => skill)
  expect(end.completedLevels.map(level => level.selectedReward)).toEqual(rewards)
  expect(end.encounter.node).toMatchObject({ hp: 0, owned: rewards })
  expect(end).not.toHaveProperty('offer')
  expect(dispatchRun(end, { type: 'SELECT_REWARD', skillId: 'preload-energy' }).state).toBe(end)
})

test('M5-04: seed 1 loses on the second node and preserves the terminal state on further input', () => {
  const { end, commands } = play(1, losingRoute)
  expect(commands).toBe(84)
  expect(end).toMatchObject({ phase: 'RUN_LOST', levelId: 2 })
  expect(end.completedLevels).toHaveLength(1)
  const rejected = dispatchRun(end, { type: 'MOVE', direction: 'down' })
  expect(rejected.accepted).toBe(false)
  expect(rejected.state).toBe(end)
})
