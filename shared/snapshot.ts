const playerFields = [
  "id","name","role","x","z","yaw","pitch","crouching","battery","medkits",
  "flares","hasTablet","look","stamina","exhausted","activity","injured",
  "caught","hidden","hideKind","carriedBy","carrying","sprint","parts",
  "respawning","sliding","jump","lives","safe","flashlight","doses","flashbangs"
] as const;
const pickupFields = ["id","kind","x","z","collected"] as const;

// El orden forma parte del protocolo. Cambiar la versi?n si se modifica.
export const snapshotVersion = "rows3";
export function packPlayer(player: Record<typeof playerFields[number], unknown>) {
  return playerFields.map(key => player[key]);
}
export function packPickup(item: Record<typeof pickupFields[number], unknown> & {flightMs?:number}) {
  const row=pickupFields.map(key => item[key]);
  if(item.flightMs)row.push(item.flightMs);
  return row;
}
function unpack(fields: readonly string[], row: unknown[]) {
  const result: Record<string, unknown> = {};
  for (let i = 0; i < fields.length; i++) result[fields[i]] = row[i];
  return result;
}
export function expandSnapshot<T extends {players: unknown[], pickups: unknown[]}>(room: T): T {
  if (!Array.isArray(room.players[0])) return room;
  return {
    ...room,
    players: room.players.map(row => unpack(playerFields, row as unknown[])),
    pickups: room.pickups.map(value=>{
      const row=value as unknown[];
      const item=unpack(pickupFields,row);
      if(row.length>pickupFields.length)item.flightMs=row[pickupFields.length];
      return item;
    })
  };
}
