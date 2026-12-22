import type { Socket } from "socket.io-client";
import "./meter.css";

// Un contador por vista, incluso cuando la simulación tiene cuatro conexiones.
export function createMeter(socket:Socket, host:HTMLElement, feed?:HTMLElement) {
  const meter=document.createElement("span");
  meter.className="performance-meter";
  meter.hidden=true;
  meter.innerHTML='<span>FPS <b>—</b></span><span>PING <b>—</b> ms</span>';
  host.append(meter);
  const [fps,ping]=Array.from(meter.querySelectorAll("b"));
  let start=0, frames=0, nextProbe=0, generation=0;
  function reset(){
    generation++;
    start=frames=nextProbe=0;
    fps.textContent=ping.textContent="—";
    fps.className=ping.className="";
  }
  socket.on("disconnect",reset);
  document.addEventListener("visibilitychange",reset);

  // Llamar tras renderizar una imagen, no en cada callback de requestAnimationFrame.
  function frame(now:number, enabled:boolean, tablet=false){
    if (!enabled || document.hidden) {
      if (!meter.hidden) {
        meter.hidden=true;
        reset();
      }
      return;
    }
    const anchor=tablet && feed ? feed : host;
    if (meter.parentElement!==anchor) anchor.append(meter);
    if (meter.hidden) meter.hidden=false;
    if (!start) start=now;
    else frames++;
    if (now-start>=1000) {
      const value=Math.round(1000*frames/(now-start));
      fps.textContent=String(value);
      fps.className=value<25 ? "poor" : value<45 ? "fair" : "";
      frames=0;
      start=now;
    }
    if (!socket.connected || now<nextProbe) return;
    nextProbe=now+2000;
    const sent=performance.now(), ticket=++generation;
    // Los bots pueden haber enviado movimiento en este mismo frame. Una sonda
    // volátil se descartaría mientras el transporte termina ese envío.
    socket.timeout(1800).emit("net:ping",(error:Error|null)=>{
      if (ticket!==generation) return;
      const rtt=Math.round(performance.now()-sent);
      ping.textContent=error ? "—" : String(rtt);
      ping.className=error || rtt>=160 ? "poor" : rtt>=85 ? "fair" : "";
    });
  }
  return frame;
}
