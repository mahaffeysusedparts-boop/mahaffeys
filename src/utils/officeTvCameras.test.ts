import { describe, expect, it } from 'vitest';
import { OFFICE_TV_CAMERAS, isOfficeTvCameraSrc } from './officeTvCameras';

describe('office TV cameras', () => {
  it('lists the front, scale, and back streams only', () => {
    expect(OFFICE_TV_CAMERAS.map((camera) => camera.src)).toEqual([
      'a-front', 'b-front-left', 'c-front-right', 'h-shed', 'f-back',
    ]);
    expect(isOfficeTvCameraSrc('h-shed')).toBe(true);
    expect(isOfficeTvCameraSrc('i-lobby')).toBe(false);
  });
});
