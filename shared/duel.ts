export const DUEL_MS=6500, DECIDE_MS=5970, BEATS=6, PERIOD=820, WINDOW=270;
export const beatTime=(beat:number)=>1200+beat*PERIOD;
export interface DuelView {
  id:number;
  elapsed:number;
  hits:number[];
  doubled?:boolean;
  mine:number;
  rival:number;
  escaped?:boolean;
}
