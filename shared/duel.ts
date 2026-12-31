export const DUEL_MS=6500, DECIDE_MS=5970, BEATS=6, PERIOD=820, WINDOW=270;
export const beatTime=(beat:number)=>1200+beat*PERIOD;
export const FINISH_MS=1380, ESCAPE_BONUS=50;
export type Finisher="slam"|"sweep";
export interface DuelView {
  bonus?:number;
  finisher?:Finisher;
  id:number;
  elapsed:number;
  hits:number[];
  doubled?:boolean;
  mine:number;
  rival:number;
  escaped?:boolean;
}
