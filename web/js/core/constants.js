// Ids shared with the server (internal/config/config.go).

export const DIFFICULTIES = [
  { id: 'supereasy', name: 'Super Easy', mult: 0.5 },
  { id: 'easy', name: 'Easy', mult: 0.75 },
  { id: 'normal', name: 'Normal', mult: 1 },
  { id: 'hard', name: 'Hard', mult: 1.5 },
  { id: 'superhard', name: 'Super Hard', mult: 2 },
  { id: 'insane', name: 'Insane', mult: 3 },
];
export const difficultyIndex = (id) => Math.max(0, DIFFICULTIES.findIndex((d) => d.id === id));
export const difficultyName = (id) => (DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[2]).name;

export const SCENES = [
  { id: 'club', name: 'Jade Dragon Club', blurb: 'Velvet, brass and cigar smoke in a 1930s mahjong club.' },
  { id: 'market', name: 'Lantern Market', blurb: 'Steam, noodles and paper lanterns in a bustling street market.' },
  { id: 'room', name: 'Scholar\'s Room', blurb: 'Rosewood, silk screens and tea in a quiet traditional room.' },
  { id: 'garden', name: 'Moon Garden', blurb: 'Koi, cherry blossoms and a moon gate in a classical garden.' },
  { id: 'city', name: 'Neon City', blurb: 'Rain, neon and skyscrapers in an Asian city at night.' },
];
export const sceneName = (id) => (SCENES.find((s) => s.id === id) || SCENES[0]).name;
