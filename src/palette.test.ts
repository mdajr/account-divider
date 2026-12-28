import { describe, expect, it } from 'vitest';
import { PALETTE, slotColor, SLOT_COUNT } from './palette';

describe('slotColor', () => {
  it('cycles past the eighth slot instead of returning undefined', () => {
    expect(slotColor(SLOT_COUNT, 'light')).toBe(PALETTE.light[0]);
    expect(slotColor(SLOT_COUNT + 2, 'dark')).toBe(PALETTE.dark[2]);
  });

  it('handles a negative slot defensively', () => {
    expect(slotColor(-1, 'light')).toBe(PALETTE.light[SLOT_COUNT - 1]);
  });
});
