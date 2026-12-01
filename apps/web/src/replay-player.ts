import { defineComponent, h, onBeforeUnmount, ref, shallowRef, type PropType } from 'vue'
import { adventureFrames, readReplay, reportFormat, type ReplayFrame } from './replay-frames'
import { downloadJSON, checkTransferSize, type RunRecording } from './run-recording'

import { boardClass, buttonClass, descriptionClass, headerClass, tileClass, titleClass } from './ui-classes'

export const ReplayPlayer = defineComponent({
  props:{ initial:{type:Object as PropType<RunRecording>,default:undefined} },
  emits:['close'],
  setup(props, { emit }) {
    const initial = props.initial ? adventureFrames(props.initial) : undefined
    const frames = shallowRef<ReplayFrame[]>(initial?.frames ?? [])
    const recording = shallowRef(props.initial)
    const jumps = shallowRef(initial?.jumps ?? [])
    const expected = ref(''), actual = ref('')
    const step = ref(0), speed = ref(1), playing = ref(false), error = ref('')
    let timer: ReturnType<typeof setInterval> | undefined
    let request = 0
    function pause() {
      clearInterval(timer)
      playing.value = false
    }
    function play() {
      pause()
      if (step.value >= frames.value.length - 1) return
      playing.value = true
      timer = setInterval(() => {
        step.value++
        if (step.value >= frames.value.length - 1) pause()
      }, 600 / speed.value)
    }
    function seek(index: number) {
      pause()
      step.value = index
    }
    async function load(event: Event) {
      const input = event.target as HTMLInputElement
      const file = input.files?.[0]
      if (!file) return
      const token = ++request
      input.value = ''
      pause()
      error.value = ''
      try {
        checkTransferSize(file.size)
        const data = await file.text()
        if (token !== request) return
        const next = readReplay(JSON.parse(data))
        pause()
        frames.value = next.frames
        recording.value = next.recording
        jumps.value = next.jumps
        expected.value = next.expected
        actual.value = next.actual
        step.value = next.step
      } catch (cause) {
        if (token === request) error.value = '无法导入回放 · ' + (cause instanceof Error ? cause.message : String(cause))
      }
    }
    function exportReport() {
      if (!recording.value) return
      try {
        downloadJSON({format:reportFormat,step:step.value,expected:expected.value,actual:actual.value,
          recording:recording.value},`2048-bug-${recording.value.seed}-step-${step.value}.json`)
        error.value = ''
      } catch (cause) {
        error.value = '无法导出复现包 · ' + (cause instanceof Error ? cause.message : String(cause))
      }
    }
    onBeforeUnmount(() => { request++; pause() })
    return () => {
      const current = frames.value[step.value]
      const last = frames.value.length - 1
      const action = (name: string, click: () => void, disabled = false) => h('button', { class:[buttonClass, 'disabled:opacity-45'], onClick:click, disabled },name)
      return h('section',{class:'console'},[
        h('header',{class:headerClass},[h('h1',{class:titleClass},recording.value ? '冒险回放' : '回放播放器'),action('返回对局',()=>emit('close'))]),
        h('label',{class:'replay-file my-6 grid gap-2'},['导入回放 JSON',h('input',{class:'max-w-full',type:'file',accept:'.json,application/json',onChange:load})]),
        error.value && h('p',{class:descriptionClass, role:'alert'},error.value),
        current && h('div',[
          h('h2',current.heading),
          h('p',{class:descriptionClass, role:'status'},'第 ' + step.value + ' / ' + last + ' 步' + (current.board
            ? ` · 分数 ${current.score} · 有效移动 ${current.moves} · EP ${current.energy}` : '')),
          current.action && h('p',{class:descriptionClass},current.action),
          current.detail && h('p',{class:descriptionClass},current.detail),
          current.board && h('div',{class:boardClass,'aria-label':'回放棋盘'},current.board.flat().map((cell,i)=>{
            const value = cell && 'kind' in cell ? '障碍' : cell?.value ?? 0
            return h('div',{key:i,class:['cell', tileClass],'data-value':value},value || '')
          })),
          jumps.value.length > 0 && h('label', ['跳转节点 ', h('select',{value:current.levelId,
            onChange:(e:Event)=>{ const jump = jumps.value.find(item => item.level === Number((e.target as HTMLSelectElement).value)); if (jump) seek(jump.step) }},
            jumps.value.map(item=>h('option',{value:item.level},'节点 ' + item.level)))]),
          h('input',{class:'replay-range mx-0 my-4 w-full',type:'range',min:0,max:last,value:step.value,'aria-label':'回放进度',
            onInput:(e:Event)=>seek(Number((e.target as HTMLInputElement).value))}),
          h('div',{class:'replay-controls flex flex-wrap gap-[.4rem]'},[
            action('首步',()=>seek(0),step.value===0), action('上一步',()=>seek(step.value-1),step.value===0),
            action(playing.value?'暂停':'播放',()=>playing.value?pause():play(),step.value===last),
            action('下一步',()=>seek(step.value+1),step.value===last),action('末步',()=>seek(last),step.value===last),
            h('select',{'aria-label':'播放速度',value:speed.value,onChange:(e:Event)=>{
              speed.value=Number((e.target as HTMLSelectElement).value)
              if (playing.value) play()
            }},[0.5,1,2,4].map(value=>h('option',{value},value+'×'))),
          ]),
          recording.value && h('details',{class:'mt-4'},[
            h('summary','导出问题复现'),
            ...([['预期表现',expected],['实际表现',actual]] as const).map(([label,field]) => h('label',{class:'my-2 grid'},[label,
              h('textarea',{value:field.value,onInput:(e:Event)=>{field.value=(e.target as HTMLTextAreaElement).value}})])),
            action('导出复现 JSON',exportReport,!expected.value.trim() || !actual.value.trim()),
          ]),
        ]),
      ])
    }
  },
})
