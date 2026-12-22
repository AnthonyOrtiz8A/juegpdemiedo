// Curvas de movimiento en segundos. Las animaciones no alteran las colisiones.
export function ease(value:number,start=0,end=1) {
  const t=Math.max(0,Math.min(1,(value-start)/(end-start)));
  return t*t*(3-2*t);
}

export function pulse(time:number,start:number,peak:number,end:number) {
  return ease(time,start,peak)*(1-ease(time,peak,end));
}

export function follow(value:number,target:number,rate:number,dt:number) {
  return value+(target-value)*(1-Math.exp(-rate*dt));
}

export type Gesture = "pickup"|"give"|"heal"|"throw"|"hide"|"switch"|"strike"|"jam";

export class Gait {
  phase=0;
  speed=0;
  forward=0;
  side=0;

  constructor(phase=0) { this.phase=phase; }

  // Separar la dirección de la mirada y el desplazamiento de los pies.
  advance(dx:number,dz:number,yaw:number,dt:number,stepLength:number) {
    const distance=Math.hypot(dx,dz);
    const velocity=Math.min(7,distance/Math.max(dt,.001));
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    const weight=ease(velocity,.08,1.45)/Math.max(.0001,distance);
    this.forward=follow(this.forward,-(dx*sin+dz*cos)*weight,16,dt);
    this.side=follow(this.side,(dx*cos-dz*sin)*weight,16,dt);
    this.speed=follow(this.speed,velocity,13,dt);
    this.phase+=Math.PI*velocity*dt/stepLength;
  }
}

// Movimiento amortiguado sin sobrepasar el destino, incluso al invertir el sentido.
export class Slide {
  velocity=0;
  constructor(public value:number) {}
  advance(target:number,dt:number,rate:number) {
    const delta=this.value-target;
    if (Math.abs(delta)<.0005 && Math.abs(this.velocity)<.015) {
      this.velocity=0;
      return this.value=target;
    }
    const impulse=this.velocity+rate*delta;
    const decay=Math.exp(-rate*dt);
    this.velocity=(this.velocity-rate*impulse*dt)*decay;
    return this.value=target+(delta+impulse*dt)*decay;
  }
}
