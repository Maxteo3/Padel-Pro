export const STANDARD = { hit: 0, power: 7, chiquita: 2, lob: 3, jump: 1, sprint: 5, camera: 4, net: 12, back: 13 };
export type Action = keyof typeof STANDARD;
export const actions = Object.keys(STANDARD) as Action[];
export const ACTION_NAME: Record<Action, string> = {
  hit: 'Saque y golpe',
  power: 'Golpe potente',
  chiquita: 'Chiquita',
  lob: 'Globo',
  jump: 'Salto',
  sprint: 'Correr',
  camera: 'Cámara',
  net: 'Pareja a la red',
  back: 'Pareja al fondo',
};
export const KEY: Record<Action, string> = {
  hit: 'Espacio / clic',
  power: 'R',
  chiquita: 'C',
  lob: 'G',
  jump: 'F',
  sprint: 'Shift',
  camera: 'V',
  net: 'Q',
  back: 'E',
};
export type Symbols = 'auto' | 'xbox' | 'ps';
export function buttonLabel(i: number, ps: boolean) {
  return (
    (ps
      ? ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', '↑', '↓', '←', '→']
      : ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Start', 'LS', 'RS', '↑', '↓', '←', '→'])[i] ?? String(i)
  );
}
export function canBind(i: number) {
  return Number.isInteger(i) && i >= 0 && i <= 15 && i !== 9;
}
export function rebind(map: typeof STANDARD, action: Action, i: number) {
  if (!canBind(i)) return map;
  const other = actions.find((k) => map[k] === i);
  return { ...map, ...(other ? { [other]: map[action] } : {}), [action]: i };
}
