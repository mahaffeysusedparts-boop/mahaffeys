/** Yard cameras the office TV may show. Stream ids match the go2rtc bridge. */
export const OFFICE_TV_CAMERAS = [
  { src: 'a-front', name: 'A-Front', place: 'Front' },
  { src: 'b-front-left', name: 'B-Front Left', place: 'Front left' },
  { src: 'c-front-right', name: 'C-Front Right', place: 'Front right' },
  { src: 'h-shed', name: 'H-Shed', place: 'Scale' },
  { src: 'f-back', name: 'F-Back', place: 'Back' },
] as const;

export type OfficeTvCameraSrc = (typeof OFFICE_TV_CAMERAS)[number]['src'];

export function isOfficeTvCameraSrc(value: string): value is OfficeTvCameraSrc {
  return OFFICE_TV_CAMERAS.some((camera) => camera.src === value);
}

export const OFFICE_TV_CAMERA_REFRESH_MS = 4000;
export const OFFICE_TV_SCALE_REFRESH_MS = 1500;
