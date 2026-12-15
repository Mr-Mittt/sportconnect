import { describe, expect, it } from 'vitest';
import { clampFrame, frameShare, initialFrame, maxFrameWidth, resizeFrame, toCropArea } from './cropFrame';

describe('cropFrame', () => {
  it('starts as the largest centered frame: a square on a wide picture', () => {
    const frame = initialFrame(800, 600, 1);
    expect(frame.w).toBeCloseTo(0.75);
    expect(frame.x).toBeCloseTo(0.125);
    expect(frame.y).toBeCloseTo(0);
  });

  it('a cover frame on a tall picture spans the full width', () => {
    expect(maxFrameWidth(600, 800, 3)).toBe(1);
    expect(toCropArea(initialFrame(600, 800, 3), 600, 800, 3).height).toBeCloseTo(600 / 3);
  });

  it('never leaves the picture', () => {
    const frame = clampFrame({ x: 0.9, y: -0.4, w: 0.5 }, 800, 600, 1);
    expect(frame.x).toBeCloseTo(0.5);
    expect(frame.y).toBe(0);
  });

  it('zooming keeps the center and stays inside the picture', () => {
    const start = { x: 0.4, y: 0.1, w: 0.5 };
    const smaller = resizeFrame(start, 0.5, 800, 600, 1);
    expect(smaller.w).toBeCloseTo(0.375);
    expect(smaller.x + smaller.w / 2).toBeCloseTo(0.65);
    expect(frameShare(smaller, 800, 600, 1)).toBeCloseTo(0.5);
  });

  it('does not shrink the frame below a quarter of the largest', () => {
    expect(frameShare(resizeFrame(initialFrame(800, 600, 1), 0.01, 800, 600, 1), 800, 600, 1)).toBeCloseTo(0.25);
  });

  it('reports the covered region in the picture\'s pixels', () => {
    expect(toCropArea({ x: 0.25, y: 0.5, w: 0.5 }, 800, 600, 1)).toEqual({ x: 200, y: 300, width: 400, height: 400 });
  });
});
