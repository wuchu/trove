import { describe, expect, it } from 'vitest';
import { formatZoomPercent, zoomChipState } from '../src/shell/zoom-chip-state';

describe('zoomChipState', () => {
  it('hides the chip at actual size', () => {
    expect(zoomChipState(100)).toEqual({ visible: false, label: '' });
  });

  it('shows the chip and the percentage when zoomed', () => {
    expect(zoomChipState(120)).toEqual({ visible: true, label: '120%' });
    expect(zoomChipState(80)).toEqual({ visible: true, label: '80%' });
  });

  it('hides the chip without a finite percentage', () => {
    expect(zoomChipState(null)).toEqual({ visible: false, label: '' });
    expect(zoomChipState(undefined)).toEqual({ visible: false, label: '' });
    expect(zoomChipState(Number.NaN)).toEqual({ visible: false, label: '' });
  });
});

describe('formatZoomPercent', () => {
  it('rounds fractional zoom levels', () => {
    expect(formatZoomPercent(112.5)).toBe('113%');
  });
});
