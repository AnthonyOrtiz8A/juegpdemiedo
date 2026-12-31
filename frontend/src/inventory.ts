import type { PlayerView } from "./types";

export const items = {
  flashlight: { name: "Linterna", icon: "flashlight" },
  tablet: { name: "Tableta", icon: "tablet" },
  flare: { name: "Bengala", icon: "flame" },
  adrenaline: { name: "Adrenalina", icon: "syringe" },
  flashbang: { name:"Cegadora",icon:"sun" },
  medkit: { name: "Botiquín", icon: "cross" },
} as const;

export type Item = keyof typeof items;
export const itemOrder = Object.keys(items) as Item[];

export function ownedItems(me: PlayerView): Item[] {
  return itemOrder.filter(item => {
    switch (item) {
      case "flashlight": return true;
      case "tablet": return me.hasTablet;
      case "adrenaline": return me.doses > 0;
      case "flashbang": return me.flashbangs>0;
      case "flare": return me.flares > 0;
      case "medkit": return me.medkits > 0;
    }
  });
}

export function itemAction(item: Item, me: PlayerView, lightOn: boolean, disabledLight: boolean, friend: boolean) {
  switch (item) {
    case "flashlight": return { name: lightOn ? "Apagar" : "Encender", enabled: me.battery > 0 && !disabledLight };
    case "tablet": return { name: "Cámaras", enabled: me.hasTablet && me.battery > 0 };
    case "adrenaline": return { name: "Usar", enabled: me.doses > 0 };
    case "flashbang": return { name:"Lanzar",enabled:me.flashbangs>0 && !me.carrying };
    case "flare": return { name: "Arrojar", enabled: me.flares > 0 };
    case "medkit": return me.injured
      ? { name: "Curarte", enabled: me.medkits > 0 }
      : { name: "Dar", enabled: me.medkits > 0 && friend && !me.carrying };
  }
}
