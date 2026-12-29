import { zone, BIO, BIO_Z } from "../../shared/expansion.js";
import { DOORS, doorKey, PRACTICE_LEVELS, collisionLayout, OBSTACLES, BOUNDS, LIGHT_ZONES, hasLineOfSight, inLight, resolveMove, yawTo, SPEED } from "../../shared/map.js";
import type { Difficulty, Point } from "../../shared/map.js";

// Build one navigation grid lazily for all practice rooms. Refresh only the path during play.
const step = 0.4;
const width = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / step);
const height = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / step);
const cells: (Point | undefined)[] = [];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function closest(p: Point): number {
  const col = Math.round((p.x - BOUNDS.minX) / step);
  const row = Math.round((p.z - BOUNDS.minZ) / step);
  let best = -1, min = Infinity;
  for (let i = Math.max(0, row - 3); i <= Math.min(height - 1, row + 3); i++) {
    for (let j = Math.max(0, col - 3); j <= Math.min(width - 1, col + 3); j++) {
      const index = i * width + j, cell = cells[index];
      if (!cell) continue;
      const d = distance(cell, p);
      if (d < min) { min = d; best = index; }
    }
  }
  return best;
}

function route(from: Point, to: Point): Point[] {
  if (!cells.length) {
    const layout=collisionLayout([]);
    for (let i = 0; i < width * height; i++) {
      const x = BOUNDS.minX + (i % width) * step;
      const z = BOUNDS.minZ + Math.floor(i / width) * step;
      const open = resolveMove(x, z, false, layout);
      cells.push(distance(open, { x, z }) < 0.001 ? { x, z } : undefined);
    }
  }
  const start = closest(from), end = closest(to);
  if (start < 0 || end < 0) return [];
  const prev = new Int32Array(cells.length).fill(-1);
  const queue = [start];
  prev[start] = start;
  for (const i of queue) {
    if (i === end) break;
    for (const j of [i - 1, i + 1, i - width, i + width]) {
      if (!cells[j] || prev[j] !== -1 || Math.abs(i % width - j % width) > 1) continue;
      prev[j] = i;
      queue.push(j);
    }
  }
  const path: Point[] = [];
  if (prev[end] !== -1) for (let i = end; i !== start; i = prev[i]) path.push(cells[i]!);
  return path;
}

// Las plantas comparten una cuadrícula. Al cambiar las colisiones se descarta la caché.
const walkable=new WeakMap<typeof OBSTACLES,{keys:string,grid:Map<number,boolean>}>();
function localRoute(from:Point,to:Point,layout:typeof OBSTACLES,cards:string[]){
  const keys=cards.join();
  let cache=walkable.get(layout);
  if(cache?.keys!==keys){cache={keys,grid:new Map()};walkable.set(layout,cache)}
  const solid=layout.filter(o=>{
    if(!DOORS.includes(o))return true;
    const key=doorKey(o.id,true);
    return key && !cards.includes(key);
  });
  const scale=2;
  const start={x:Math.round(from.x*scale)/scale,z:Math.round(from.z*scale)/scale,prev:-1};
  const queue=[start],seen=new Set<number>();
  for(let i=0;i<queue.length;i++){
    const node=queue[i];
    if(distance(node,to)<.64){
      const path:Point[]=[];
      for(let j=i;j>0;j=queue[j].prev)path.push(queue[j]);
      return path;
    }
    for(const [dx,dz] of [[.5,0],[-.5,0],[0,.5],[0,-.5]]){
      const x=node.x+dx,z=node.z+dz,key=x*512+z;
      if(seen.has(key))continue;
      seen.add(key);
      if(!cache.grid.has(key)){
        const next=resolveMove(x,z,false,solid);
        cache.grid.set(key,next.x===x && next.z===z);
      }
      if(cache.grid.get(key))queue.push({x,z,prev:i});
    }
  }
  return [];
}

export class PracticeHunter {
  private path: Point[] = [];
  private nextPlan = 0;
  private patrol = 0;
  private goal: Point = LIGHT_ZONES[0];

  private investigating = false;
  private nextSoundPlan = 0;
  constructor(readonly difficulty: Difficulty = "normal") {}

  // Prioriza a quien puede ver y atacar. Sin contacto visual, advance sigue los ruidos y la patrulla.
  chooseTarget<P extends Point & {hidden:boolean;safeUntil:number}>(hunter:Point,players:P[],now:number,layout=OBSTACLES):P|undefined {
    if(players.length<2)return players[0];
    let best:P|undefined, rank=Infinity, nearest=Infinity;
    const sight=PRACTICE_LEVELS[this.difficulty].sight;
    for(const p of players){
      const d=distance(hunter,p);
      const visible=!p.hidden && d<sight && hasLineOfSight(hunter.x,hunter.z,p.x,p.z,undefined,layout);
      const priority=visible?(now>=p.safeUntil?0:1):p.hidden?3:2;
      if(priority<rank || (priority===rank && d<nearest)){
        best=p;rank=priority;nearest=d;
      }
    }
    return best;
  }

  hear(source: Point): void {
    this.goal = { x: source.x, z: source.z };
    this.investigating = true;
  }

  advance(hunter: Point & { yaw: number }, player: Point & { hidden: boolean }, now: number, dt: number, layout = OBSTACLES, cards?:string[]): boolean {
    const level = PRACTICE_LEVELS[this.difficulty];
    const here=zone(hunter.x),there=zone(player.x);
    const d = distance(hunter, player);
    const visible = !player.hidden && d < level.sight &&
      hasLineOfSight(hunter.x, hunter.z, player.x, player.z, undefined, layout);
    if (visible && d < 1.45) {
      hunter.yaw = yawTo(player.x - hunter.x, player.z - hunter.z);
      return true;
    }
    // Usa el último ruido incluso si acababa de terminar una ruta de patrulla.
    if (now >= this.nextPlan || (this.investigating && now >= this.nextSoundPlan)) {
      if(cards && here!==there && !this.investigating)this.goal=player.hidden?{x:there,z:there===BIO?BIO_Z:-7}:{x:player.x,z:player.z};
      else if(here && !visible && !this.investigating && (zone(this.goal.x)!==here || !this.path.length)){
        this.goal={x:here,z:(here===BIO?BIO_Z:0)+[-14,3,-7][this.patrol++%3]};
      }
      else if (visible) this.goal = { x: player.x, z: player.z };
      else if (!here && !this.investigating && (distance(hunter, this.goal) < 1 || (!this.path.length && this.nextPlan > 0))) {
        this.patrol = (this.patrol + 1) % LIGHT_ZONES.length;
        this.goal = LIGHT_ZONES[this.patrol];
      }
      this.investigating = false;
      this.path = cards ? localRoute(hunter,this.goal,layout,cards) : route(hunter, this.goal);
      this.nextPlan = now + (visible ? level.reaction : 720);
      this.nextSoundPlan = now + level.reaction;
    }

    // Aprovecha el paso restante al cambiar de celda y respeta las colisiones reales.
    const speed = inLight(hunter.x, hunter.z) ? SPEED.monsterLightWalk : SPEED.monsterDarkWalk;
    let budget = speed * level.speed * dt;
    while (budget > .001 && this.path.length) {
      const next = this.path[this.path.length - 1];
      const length = distance(hunter, next);
      if (length < .01) { this.path.pop(); continue; }
      const t = Math.min(1, budget / length);
      const dx = next.x - hunter.x, dz = next.z - hunter.z;
      hunter.yaw = yawTo(dx, dz);
      Object.assign(hunter, resolveMove(hunter.x + dx * t, hunter.z + dz * t, false, layout));
      budget -= t * length;
      if (distance(hunter, next) > .01) break;
      this.path.pop();
    }
    return false;
  }
}
