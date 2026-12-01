import { defineComponent, h, shallowRef, type PropType } from 'vue'
import { skills } from '@infinite/game-config'
import { legalSingleTargets, legalSwapPairs, legalZeroTargets, protocolSkillCost, type Encounter, type RunAction } from '@infinite/game-engine'
import { buttonClass } from './ui-classes'

export const RunSkills = defineComponent({
  props:{ encounter:{type:Object as PropType<Encounter>, required:true} },
  emits:{ act:(action:RunAction) => action.type === 'USE_SKILL' },
  setup(props, {emit}) {
    const editing = shallowRef('')
    const first = shallowRef('')
    const second = shallowRef('')
    return () => {
      const node = props.encounter.node
      const labels = new Map(node.board.flatMap((row, r) => row.flatMap((tile, c) => tile && 'value' in tile
        ? [[tile.id, `第${r+1}行第${c+1}列 · ${tile.value}`] as const] : [])))
      function select(label:string, ids:readonly string[], value:string, change:(id:string) => void) {
        return h('select', { 'aria-label':label, value, onChange:(event:Event) => change((event.target as HTMLSelectElement).value) },
          [h('option',{value:''},label), ...ids.map(id => h('option',{key:id,value:id},labels.get(id)))])
      }
      const controls = skills.filter(skill => skill.kind === 'active' && node.owned.includes(skill.id)).map(skill => {
        const id = skill.id
        if (id !== 'targeted-overclock' && id !== 'data-clear' && id !== 'data-swap' && id !== 'matrix-rebuild' && id !== 'state-rollback') return
        const cost = 'protocol' in node && node.protocol ? protocolSkillCost(node.protocol, skill.baseCost) : skill.baseCost
        const pairs = id === 'data-swap' ? legalSwapPairs(node) : []
        const targets = id === 'data-swap' ? [...new Set(pairs.flat())]
          : id === 'targeted-overclock' || id === 'data-clear' ? ('hp' in node ? legalZeroTargets(node,id) : legalSingleTargets(node,{lockedTileIds:[]},id)) : null
        const partners = pairs.filter(pair => pair.includes(first.value)).map(pair => pair[0] === first.value ? pair[1] : pair[0])
        const selected = editing.value === id && targets && targets.includes(first.value) ? first.value : ''
        const partner = editing.value === id && partners.includes(second.value) ? second.value : ''
        return h('div', {key:id, class:'my-2 flex flex-wrap items-center gap-2'}, [
          targets && select(skill.name + '目标', targets, selected, value => { editing.value = id; first.value = value; second.value = '' }),
          id === 'data-swap' && select('交换目标', partners, partner, value => { second.value = value }),
          h('button', { class:buttonClass, disabled:node.energy < cost || (targets !== null && !selected)
            || (id === 'data-swap' && !partner) || (id === 'state-rollback' && (props.encounter.beforeMove?.energy ?? -1) < cost),
          onClick:() => {
            emit('act',{type:'USE_SKILL', skillId:id, targets:selected ? (partner && id === 'data-swap' ? [selected,partner] : [selected]) : []})
            first.value = ''
            second.value = ''
          } }, skill.name + ' · ' + cost + ' EP'),
        ])
      })
      return controls.length ? h('section', {'aria-label':'主动模块'},controls) : null
    }
  },
})
