import { PRACTICE_LEVELS, collisionLayout, OBSTACLES, BOUNDS, LIGHT_ZONES, hasLineOfSight, inLight, resolveMove, yawTo, SPEED } from "../../shared/map.js";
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

export class PracticeHunter {
  private path: Point[] = [];
  private nextPlan = 0;
  private patrol = 0;
  private goal: Point = LIGHT_ZONES[0];

  private investigating = false;
  private nextSoundPlan = 0;
  constructor(readonly difficulty: Difficulty = "normal") {}

  hear(source: Point): void {
    this.goal = { x: source.x, z: source.z };
    this.investigating = true;
  }

  advance(hunter: Point & { yaw: number }, player: Point & { hidden: boolean }, now: number, dt: number, layout = OBSTACLES): boolean {
    const level = PRACTICE_LEVELS[this.difficulty];
    const d = distance(hunter, player);
    const visible = !player.hidden && d < level.sight &&
      hasLineOfSight(hunter.x, hunter.z, player.x, player.z, undefined, layout);
    if (visible && d < 1.45) {
      hunter.yaw = yawTo(player.x - hunter.x, player.z - hunter.z);
      return true;
    }
    // Usa el último ruido incluso si acababa de terminar una ruta de patrulla.
    if (now >= this.nextPlan || (this.investigating && now >= this.nextSoundPlan)) {
      if (visible) this.goal = { x: player.x, z: player.z };
      else if (!this.investigating && (distance(hunter, this.goal) < 1 || (!this.path.length && this.nextPlan > 0))) {
        this.patrol = (this.patrol + 1) % LIGHT_ZONES.length;
        this.goal = LIGHT_ZONES[this.patrol];
      }
      this.investigating = false;
      this.path = route(hunter, this.goal);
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
