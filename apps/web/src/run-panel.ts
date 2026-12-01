import { h } from 'vue'
import { adventureNodes, protocolGroups, skills, type ProtocolId, type SkillId } from '@infinite/game-config'
import { type AdventureRun, type RunAction, nodeEnergyRules, protocolSkillCost } from '@infinite/game-engine'
import { buttonClass, descriptionClass } from './ui-classes'

import { RunSkills } from './run-skills'

const protocols = { ...protocolGroups.beneficial, ...protocolGroups.mixed, ...protocolGroups.restrictive }
const findSkill = (id: SkillId) => skills.find(skill => skill.id === id)!

const effects: Record<ProtocolId, string> = {
  'energy-surge': `初始能量提升至 ${protocols['energy-surge'].initialEnergy} EP`,
  'capacity-boost': `能量上限提升至 ${protocols['capacity-boost'].capacity} EP`,
  'advanced-cache': `开局额外生成一个 ${protocols['advanced-cache'].openingTile} 方块`,
  'turbo-mode': `普通合并分数乘以 ${protocols['turbo-mode'].scoreMultiplier}`,
  'low-power': `能量上限降至 ${protocols['low-power'].capacity} EP`,
  'command-tax': `主动模块消耗增加 ${protocols['command-tax'].costOffset} EP`,
  'data-corruption': `开局生成 ${protocols['data-corruption'].obstacles} 个固定障碍`,
  'periodic-error': `每 ${protocols['periodic-error'].interval} 次有效移动损失 ${protocols['periodic-error'].energyLoss} EP，最低为零`,
  'extreme-overload': `每对普通合并获得 ${protocols['extreme-overload'].perMerge} EP，主动模块消耗增加 ${protocols['extreme-overload'].costOffset} EP`,
  'fast-spawn': `普通生成固定为 ${protocols['fast-spawn'].ordinaryValue}；每 ${protocols['fast-spawn'].interval} 次有效移动额外生成一个 ${protocols['fast-spawn'].extraValue}，无空位时跳过`,
  'unstable-matrix': `开局额外生成 ${protocols['unstable-matrix'].openingTiles.join('、')}；每 ${protocols['unstable-matrix'].interval} 次有效移动重排普通方块`,
  'energy-compression': `主动模块消耗减少 ${Math.abs(protocols['energy-compression'].costOffset)} EP，最低 ${protocols['energy-compression'].minimumCost} EP，上限降至 ${protocols['energy-compression'].capacity} EP`,
}

export function runPanel(run: AdventureRun, act: (action: RunAction) => void) {
  const node = adventureNodes.find(entry => entry.id === run.levelId)!
  const goal = node.goal.kind === 'boss' ? '击败 ZERO'
    : { tile:'合成方块', score:'达到分数', moves:'完成有效移动' }[node.goal.kind] + ' ' + node.goal.target
  const owned = run.phase === 'LEVEL_READY' ? run.owned : run.encounter.node.owned
  const energy = nodeEnergyRules(run.protocol)
  const button = (label: string, action: RunAction) => h('button', {
    class:buttonClass, onClick:() => act(action),
  }, label)
  return h('section', { 'aria-label':'冒险进度' }, [
    h('h2', {class:'mt-5 mb-2 text-lg'}, '节点 ' + node.id + ' / ' + adventureNodes.length + ' · ' + node.name),
    h('p', {class:descriptionClass}, '目标：' + goal),
    h('p', {class:descriptionClass}, '环境协议：' + (run.protocol ? protocols[run.protocol].name : '无')),
    h('p', {class:descriptionClass}, '已安装模块：' + (owned.length ? owned.map(id => findSkill(id).name).join('、') : '无')),
    run.phase === 'LEVEL_READY' && [
      run.protocol && h('p', {class:descriptionClass}, effects[run.protocol]),
      run.protocolCandidates.length > 0 && h('p', {class:descriptionClass}, '候选协议：' + run.protocolCandidates.map(id => protocols[id].name).join('、')),
      ...skills.filter(skill => skill.kind === 'active' && owned.includes(skill.id)).map(skill =>
        h('p', {class:descriptionClass}, skill.name + ' · ' + (run.protocol ? protocolSkillCost(run.protocol, skill.baseCost) : skill.baseCost) + ' EP')),
      h('p', {class:descriptionClass}, `初始能量 ${energy.initial} / ${energy.capacity} · 每对合并 +${energy.perMerge} EP`),
      button('进入节点', {type:'ENTER_LEVEL'}),
    ],
    run.phase === 'REWARD_SELECTION' && [
      h('h3', '节点已完成 · 安装一个模块'),
      ...run.offer.map(id => {
        const skill = findSkill(id)
        return h('div', {key:id, class:'my-3'}, [
          button(skill.name, {type:'SELECT_REWARD', skillId:id}),
          h('p', {class:descriptionClass}, skill.description),
        ])
      }),
    ],
    run.phase === 'PLAYING' && h(RunSkills, {encounter:run.encounter, onAct:act}),
    run.phase === 'RUN_WON' && h('p', {role:'status'}, 'ZERO 已击败 · 冒险通关'),
    run.phase === 'RUN_LOST' && h('p', {role:'status'}, '核心崩溃 · 本轮冒险结束'),
    (run.phase === 'RUN_LOST' || run.phase === 'RUN_WON') && run.completedLevels.length > 0 && h('details', [
      h('summary', '查看已完成节点'),
      h('ol', run.completedLevels.map(level => h('li', {key:level.levelId},
        `节点 ${level.levelId} · ${level.nodeScore} 分 · ${level.validMoves} 次有效移动 · ${findSkill(level.selectedReward).name}`))),
    ]),
  ])
}
