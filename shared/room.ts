// Abre el visor del cliente. Nunca debe identificar una sala multijugador.
export const REVIEW_CODE = "35699";

// Reproduce la distribución del visor al iniciar una prueba en el servidor.
export function reviewRandom(seed:number){
  let n=seed>>>0;
  return ()=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return n/4294967296;
  };
}
export interface OpenRoom {code:string;host:string;count:number;mode:"original"|"extended"}
