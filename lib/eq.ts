export const BANDS = ['60', '150', '400', '1k', '2.4k', '6k', '12k', '16k'];

export interface EqPreset {
  id: string;
  name: string;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass', name: 'Bass', gains: [6, 5, 3, 1, 0, 0, 0, 0] },
  { id: 'vocal', name: 'Vocal', gains: [-1, 0, 2, 4, 4, 2, 0, -1] },
  { id: 'rock', name: 'Rock', gains: [4, 2, 0, -1, 1, 3, 4, 3] },
  { id: 'jazz', name: 'Jazz', gains: [2, 1, 0, 1, 2, 2, 1, 2] },
  { id: 'electronic', name: 'Night', gains: [5, 3, 0, -1, 1, 2, 4, 5] },
  { id: 'classical', name: 'Classical', gains: [0, 0, 0, 0, 0, 1, 3, 4] },
  { id: 'summer', name: 'Summer', gains: [2, 3, 1, 0, 1, 2, 3, 2] },
];

export function presetById(id: string) {
  return EQ_PRESETS.find((p) => p.id === id) ?? EQ_PRESETS[0];
}
