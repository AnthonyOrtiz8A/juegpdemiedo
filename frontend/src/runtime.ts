import type { HospitalScene } from "./scene";

// La escena se crea una sola vez en main.ts y se comparte mediante este
// contenedor para que los módulos no importen main.ts (evitando ciclos).
let activeScene: HospitalScene | null = null;

export function setScene(scene: HospitalScene): void {
  activeScene = scene;
}

export function getScene(): HospitalScene {
  if (!activeScene) throw new Error("La escena todavía no está inicializada.");
  return activeScene;
}
