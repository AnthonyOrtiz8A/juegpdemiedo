export const INTRO_MS = 33000;
export const GLASS_MS = 14000;
export const GATE_HITS = 3;
export const GATE_HIT_MS = 600;
export const GATE_RELEASE_MS = 90_000;

export function monitorLevel(dx:number,dz:number){
  // Distancia al más cercano de los dos monitores, medida desde el centro de la consola.
  const distance=Math.hypot(Math.abs(dx)-.96,dz-.099);
  const t=Math.max(0,Math.min(1,(distance-2)/13));
  return 1-t*t*(3-2*t);
}
