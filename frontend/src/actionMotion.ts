import type { Activity } from "../../shared/map";
import type { PlayerView } from "./types";

type Track = {
  pose: Activity;
  sample: number;
  received: number;
  lastFrame: number;
};

// Las instantáneas son autoritativas. Solo la copia visual avanza entre paquetes.
export class ActionMotion {
  private tracks = new Map<string, Track>();
  private paused = false;

  sync(players: readonly Pick<PlayerView,"id"|"activity">[], paused:boolean, now=performance.now()) {
    for (const id of this.tracks.keys()) {
      if (!players.some(p=>p.id===id && p.activity)) this.tracks.delete(id);
    }
    for (const {id,activity} of players) {
      if (!activity) continue;
      const track=this.tracks.get(id);
      if (!track || track.pose.kind!==activity.kind || track.pose.target!==activity.target ||
          track.pose.duration!==activity.duration || activity.progress<track.sample) {
        this.tracks.set(id,{pose:{...activity},sample:activity.progress,received:now,lastFrame:now});
      } else if (activity.progress>track.sample || this.paused!==paused) {
        track.sample=activity.progress;
        track.received=now;
        if (paused || this.paused) {
          track.pose.progress=activity.progress;
          track.lastFrame=now;
        }
      }
    }
    this.paused=paused;
  }

  advance(now=performance.now()) {
    if (this.paused) return;
    for (const track of this.tracks.values()) {
      const {pose,sample,received,lastFrame}=track;
      if (now<=lastFrame) continue;
      const dt=now-lastFrame;
      track.lastFrame=now;
      // Corregir el desfase suavemente, sin rebobinar ni completar la acción
      // durante una desconexión. El servidor confirma siempre el resultado.
      const elapsed=Math.min(160,Math.max(0,now-received));
      const target=sample+elapsed/pose.duration;
      const next=pose.progress+dt/pose.duration;
      const corrected=next+(target-next)*(1-Math.exp(-dt/95));
      pose.progress=Math.max(pose.progress,Math.min(1,sample+160/pose.duration,corrected));
    }
  }

  get(id:string) {
    return this.tracks.get(id)?.pose ?? null;
  }
}

// Dos golpes normales o un solo golpe rápido en Furia.
export function impact(action:Activity | null) {
  if (action?.kind!=="breach") return 0;
  const beats=action.duration<800 ? 1 : 2;
  return Math.sin(action.progress*Math.PI*beats)**4;
}
