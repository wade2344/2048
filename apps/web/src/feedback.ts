import { nextTick } from 'vue'
import type { slideOrdinaryNode } from '@infinite/game-engine'

type MoveEvents = Extract<ReturnType<typeof slideOrdinaryNode>, { accepted: true }>['events']

// Read once per move so an active turn keeps a consistent pair of animation phases.
function durationMs(theme: CSSStyleDeclaration, name: string) {
  const raw = theme.getPropertyValue(name).trim()
  const amount = Number.parseFloat(raw)
  return raw.endsWith('ms') ? amount : amount * 1000
}

/** Vue owns tile nodes throughout both phases. WAAPI only changes their visual transform/opacity. */
export function playFeedback(grid: HTMLElement, events: MoveEvents, showResult: () => void) {
  let cancelled = false
  const animations: Animation[] = []
  function clearAnimations() {
    for (const animation of animations.splice(0)) animation.cancel()
  }
  function finishedPhase() {
    return Promise.allSettled(animations.map(animation => animation.finished))
  }
  function tileNodes() {
    return new Map(Array.from(grid.querySelectorAll<HTMLElement>('[data-tile-id]'), tile =>
      [tile.dataset.tileId, tile] as const))
  }
  async function play() {
    await nextTick()
    if (cancelled) return
    const cells = Array.from(grid.querySelectorAll('.cell'), cell => cell.getBoundingClientRect())
    const theme = getComputedStyle(grid)
    const slideTiming = {
      duration: durationMs(theme, '--duration-tile-move'),
      easing: theme.getPropertyValue('--easing-tile-move').trim(),
    }
    const revealTiming = {
      duration: durationMs(theme, '--duration-tile-reveal'),
      easing: theme.getPropertyValue('--easing-tile-reveal').trim(),
    }
    const sources = tileNodes()
    for (const event of events) {
      if (event.type !== 'TILE_MOVED') continue
      const tile = sources.get(event.id)
      if (!tile) continue
      const from = cells[event.from[0] * 4 + event.from[1]]!
      const to = cells[event.to[0] * 4 + event.to[1]]!
      animations.push(tile.animate([
        { transform: 'translate(0, 0)' },
        { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px)` },
      ], { ...slideTiming, fill: 'forwards' }))
    }
    await finishedPhase()
    if (cancelled) return
    showResult()
    await nextTick()
    if (cancelled) return
    clearAnimations()
    const result = tileNodes()
    for (const event of events) {
      if (event.type === 'TILE_MERGED') {
        const tile = result.get(event.ids[0])
        if (tile) animations.push(tile.animate([
          { transform: 'scale(.9)' }, { transform: 'scale(1.09)', boxShadow: 'var(--merge-glow)', offset: .65 }, { transform: 'scale(1)' },
        ], revealTiming))
      } else if (event.type === 'TILE_SPAWNED') {
        const tile = result.get(event.tile.id)
        if (tile) animations.push(tile.animate([
          { opacity: 0, transform: 'scale(.75)' }, { opacity: 1, transform: 'scale(1)' },
        ], revealTiming))
      }
    }
    await finishedPhase()
    clearAnimations()
  }
  // A WebView can expose WAAPI yet reject a timing option or keyframe at runtime.
  const finished = play().catch(() => {
    clearAnimations()
    if (!cancelled) showResult()
  })
  return { finished, cancel() { cancelled = true; clearAnimations() } }
}
