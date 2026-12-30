import {createHash} from "node:crypto";
import {neon} from "@neondatabase/serverless";
import type {Socket} from "socket.io";
import {validEntries} from "../../shared/book.js";

function database(){
  if(!process.env.DATABASE_URL)return null;
  try{return neon(process.env.DATABASE_URL);}
  catch{console.warn("DATABASE_URL no es válida. El diario seguirá en modo local.");return null;}
}
const sql=database();
type Profile={socket:Socket;key:string;entries:Set<string>};
const profiles=new Map<string,Profile>();
function unavailable(p:Profile){
  p.socket.emit("book:status","offline");
  console.warn("No se pudo sincronizar el diario. Revisa DATABASE_URL y backend/neon.sql.");
}

export function connectBook(socket:Socket){
  const token=socket.handshake.auth?.profile;
  if(typeof token!=="string" || !/^[a-f0-9]{64}$/.test(token))return;
  const p={socket,key:createHash("sha256").update(token).digest("hex"),entries:new Set<string>()};
  profiles.set(socket.id,p);
  socket.once("disconnect",()=>profiles.delete(socket.id));
  if(!sql){socket.emit("book:status",process.env.DATABASE_URL?"offline":"local");return;}
  void sql`SELECT entrada FROM pasillo_diario WHERE perfil=${p.key}`.then(rows=>{
    for(const row of rows)if(validEntries.has(row.entrada))p.entries.add(row.entrada);
    socket.emit("book:sync",[...p.entries]);
  }).catch(()=>unavailable(p));
}

// Las entradas proceden de acciones que el servidor ya validó.
export function record(player:{id:string;review?:boolean}|undefined,...keys:string[]){
  if(player?.review)return;
  const p=player && profiles.get(player.id);
  if(!p)return;
  if(keys.length===1 && p.entries.has(keys[0]))return;
  const fresh=keys.filter(k=>validEntries.has(k) && !p.entries.has(k));
  if(!fresh.length)return;
  for(const k of fresh)p.entries.add(k);
  p.socket.emit("book:add",fresh);
  if(sql)void sql`INSERT INTO pasillo_diario (perfil,entrada)
    SELECT ${p.key}, jsonb_array_elements_text(${JSON.stringify(fresh)}::jsonb)
    ON CONFLICT DO NOTHING`.catch(()=>unavailable(p));
}
