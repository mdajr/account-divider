/**
 * Categorical palette — the eight-slot fixed order from the dataviz reference,
 * with dark steps selected for the dark surface (not a flipped light palette).
 *
 * Validated with the skill's validate_palette.js against the exact surfaces this
 * app renders on (light #fcfcfb, dark #1a1a19):
 *   light — all checks pass; contrast WARN on aqua/yellow/magenta (<3:1), which
 *           the relief rule covers via the always-visible bucket table.
 *   dark  — all checks pass, all eight >= 3:1.
 *
 * The ORDER is the colorblind-safety mechanism, not cosmetics. Don't reorder
 * these without re-running the validator.
 */

export type ColorMode = 'light' | 'dark';

export const PALETTE: Record<ColorMode, readonly string[]> = {
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'],
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
};

export const SLOT_COUNT = PALETTE.light.length;

export function slotColor(slot: number, mode: ColorMode): string {
  const ramp = PALETTE[mode];
  return ramp[((slot % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT]!;
}

/**
 * Lowest palette slot not already taken, so early buckets get distinct colors
 * and a deleted bucket's color becomes available again. Past eight buckets the
 * slots cycle; identity is carried by the table's swatch+name rows and the
 * inline labels, and every color is user-overridable.
 */
export function nextFreeSlot(used: readonly number[]): number {
  const taken = new Set(used.map((s) => ((s % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT));
  for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
    if (!taken.has(slot)) return slot;
  }
  return used.length % SLOT_COUNT;
}

