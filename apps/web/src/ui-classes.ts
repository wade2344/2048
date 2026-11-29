// Literal utilities let Tailwind scan every game, replay and feedback state.
export const headerClass = 'flex items-center justify-between'
export const titleClass = 'm-0 text-[clamp(44px,11vw,68px)] leading-[.92] tracking-[-.06em]'
export const buttonClass = 'cursor-pointer rounded-control border border-solid border-edge bg-control px-[1em] py-[.65em] text-inherit focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-primary aria-pressed:border-accent aria-pressed:text-selected'
export const descriptionClass = 'text-[.9rem] text-secondary'
export const statLabelClass = 'mr-[.55rem] text-[.8rem] text-muted'

export const boardClass = 'board relative grid aspect-square touch-none select-none grid-cols-4 grid-rows-4 gap-(--board-gutter) rounded-board border border-solid border-edge bg-board p-(--board-gutter)'
export const tileClass = [
  'grid place-items-center rounded-tile bg-tile-high text-[clamp(18px,6vw,34px)] font-bold tabular-nums text-tile-ink [box-shadow:var(--tile-shadow)]',
  'data-[value="0"]:bg-tile-empty data-[value="2"]:bg-tile-2 data-[value="4"]:bg-tile-4',
  'data-[value="8"]:bg-tile-8 data-[value="16"]:bg-tile-16 data-[value="32"]:bg-tile-32 data-[value="64"]:bg-tile-64',
].join(' ')
