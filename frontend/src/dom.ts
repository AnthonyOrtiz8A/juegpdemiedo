import { Sun,Backpack,Syringe,Mic,BookOpen,DoorClosed,MapPin, ArrowDown, ArrowUp, ArrowUpRight, Battery, Check, Copy, Cross, Flashlight, Footprints, Flame, Hand, HandHeart, Heart, Maximize, Pause, Play, Skull, Tablet, Users, ChevronLeft, ChevronRight, X, ZoomIn, Zap, Shirt, Settings, Wind, ChevronsRight, ChevronsLeft, createIcons } from "lucide";

// #game-shell, #game-canvas y #app viven en index.html, así que se pueden
// resolver en el momento de cargar el módulo.
export const app = document.querySelector<HTMLElement>("#app")!;
export const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas")!;
export const shell = document.querySelector<HTMLElement>("#game-shell")!;
export const isTouch = window.matchMedia("(pointer: coarse)").matches;

const cache = new Map<string, HTMLElement>();

export function $<T extends HTMLElement>(selector: string): T {
  const cached = cache.get(selector);
  if (cached) return cached as T;
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`No se encontró el elemento ${selector}.`);
  cache.set(selector, element);
  return element;
}

const iconSet = { Sun,Backpack,Syringe,Mic,BookOpen,DoorClosed,MapPin, ArrowDown, ArrowUp, ArrowUpRight, Battery, Check, Copy, Cross, Flashlight, Footprints, Flame, Hand, HandHeart, Heart, Maximize, Pause, Play, Skull, Tablet, Users, ChevronLeft, ChevronRight, X, ZoomIn, Zap, Shirt, Settings, Wind, ChevronsRight, ChevronsLeft };

export function drawIcons(): void {
  createIcons({ icons: iconSet, attrs: { "stroke-width": 1.7 } });
  cache.delete("#bearing-arrow");
  cache.delete("#team-signal svg");
}
