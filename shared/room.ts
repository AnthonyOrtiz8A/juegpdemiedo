// Abre el visor del cliente. Nunca debe identificar una sala multijugador.
export const REVIEW_CODE = "35699";
export interface OpenRoom {code:string;host:string;count:number;mode:"original"|"extended"}
