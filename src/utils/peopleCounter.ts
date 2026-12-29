export type PeopleCounterId = 'lobby' | 'scale';

export interface PeopleCounterHours {
  open: string;
  close: string;
}

export interface PeopleCounterLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PeopleCounterDefinition {
  id: PeopleCounterId;
  name: string;
  stream: string;
  displayName: string;
  forwardLabel: string;
  reverseLabel: string;
  forwardSide: 1 | -1;
  minBoxHeight: number;
  minBoxWidth: number;
  hysteresis: number;
  minTravel: number;
  minSideFrames: number;
  duplicateRadius?: number;
  trackerMaxDistance?: number;
  fullResolution?: boolean;
  detectCrop?: PeopleCounterLine;
  line: PeopleCounterLine;
  zone: number[][];
  exclusions: number[][][];
}

export interface PeopleCounterConfig {
  timezone: string;
  fps: number;
  scoreThreshold: number;
  hours: Record<string, PeopleCounterHours | null>;
  counters: PeopleCounterDefinition[];
}

export interface PeopleCounterDay {
  counterId: PeopleCounterId;
  date: string;
  rawForward: number;
  rawReverse: number;
  correctedForward: number | null;
  correctedReverse: number | null;
  displayForward: number;
  displayReverse: number;
  downtimeSeconds: number;
  incomplete: boolean;
  gaps: Array<{ startedAt: string; endedAt?: string; seconds?: number; reason?: string }>;
  correctionNote?: string;
  correctedByName?: string;
  correctedAt?: string;
}

export const PEOPLE_COUNTER_DEFAULTS: PeopleCounterConfig = {
  timezone: 'America/New_York',
  fps: 6,
  scoreThreshold: 0.4,
  hours: {
    mon: { open: '09:00', close: '17:00' },
    tue: { open: '09:00', close: '17:00' },
    wed: { open: '09:00', close: '17:00' },
    thu: { open: '09:00', close: '17:00' },
    fri: { open: '08:30', close: '16:30' },
    sat: { open: '08:00', close: '14:30' },
    sun: null,
  },
  counters: [
    {
      id: 'lobby',
      name: 'Lobby junkyard door',
      stream: 'i-lobby',
      displayName: 'I-Lobby',
      forwardLabel: 'Into junkyard',
      reverseLabel: 'Back from junkyard',
      forwardSide: -1,
      minBoxHeight: 0.08,
      minBoxWidth: 0.03,
      hysteresis: 0.025,
      minTravel: 0.06,
      minSideFrames: 3,
      duplicateRadius: 0.045,
      line: { x1: 0.68, y1: 0.64, x2: 0.74, y2: 0.78 },
      zone: [[0.52, 0.50], [0.67, 0.46], [0.78, 0.56], [0.785, 0.74], [0.75, 0.81], [0.63, 0.83], [0.52, 0.70]],
      exclusions: [[[0, 0.45], [0.42, 0.42], [0.48, 0.7], [0.62, 0.78], [0.62, 1], [0, 1]]],
    },
    {
      id: 'scale',
      name: 'H-Shed truck scale',
      stream: 'h-shed',
      displayName: 'H-Shed',
      forwardLabel: 'Toward camera',
      reverseLabel: 'Away from camera',
      forwardSide: 1,
      minBoxHeight: 0.022,
      minBoxWidth: 0.008,
      hysteresis: 0.008,
      minTravel: 0.028,
      minSideFrames: 3,
      trackerMaxDistance: 0.03,
      duplicateRadius: 0.018,
      fullResolution: true,
      detectCrop: { x1: 0.38, y1: 0.18, x2: 0.68, y2: 0.46 },
      line: { x1: 0.445, y1: 0.298, x2: 0.595, y2: 0.292 },
      zone: [[0.455, 0.225], [0.575, 0.225], [0.605, 0.300], [0.615, 0.395], [0.500, 0.410], [0.430, 0.360], [0.435, 0.280]],
      exclusions: [],
    },
  ],
};

export function isPeopleCounterId(value: unknown): value is PeopleCounterId {
  return value === 'lobby' || value === 'scale';
}

export function isManagerRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'yard_manager';
}

export function displayCount(raw: number, corrected: number | null | undefined): number {
  return typeof corrected === 'number' ? corrected : raw;
}

export function formatDowntime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${rest}s`;
  return `${rest}s`;
}
