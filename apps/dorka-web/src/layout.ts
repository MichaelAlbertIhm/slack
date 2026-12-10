/** Vertical rhythm uses 8px; horizontal spans use responsive CSS Grid tracks. */
export const UNIT = 8;
export const layout = {
  unit:UNIT, row:UNIT*4, column:UNIT*8, header:UNIT*8,
  sidebar:UNIT*32, content:UNIT*118, gutter:UNIT*2,
  line:UNIT*3, captionLine:UNIT*2, banner:UNIT*16,
  dialog:UNIT*80, drawer:UNIT*48,
} as const;
