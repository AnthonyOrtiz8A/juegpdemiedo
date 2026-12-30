import {cinematicBus} from "./audio";
import type {Ending} from "./endingStage";

// Las entradas puntuales siguen el reloj de la escena, incluso en equipos con pocos FPS.
export function endingAudio(kind:Ending,duration:number){
  const bus=cinematicBus();
  if(!bus)return;
  const {fx,play,playRecording}=bus;
  let last=-1,nextFoot=0,nextBlade=0,nextSiren=0,stopped=false,foot=0;
  const clamp=(n:number)=>Math.min(1,Math.max(0,n));
  const stop=()=>{if(!stopped){stopped=true;bus.stop();}};
  function update(t:number){
    if(stopped)return;
    const at=(when:number)=>last<when && t>=when;
    const left=duration-t;
    const stride=(pace:number,gain:number,rate:number)=>{
      if(t<nextFoot)return false;
      nextFoot=t+pace;
      play(++foot%2?"walk1":"walk3",gain,rate);
      return true;
    };
    if(kind==="air"){
      const flight=2.4-left;
      const lift=clamp(flight/2.4);
      if(at(0)){
        fx.noise(410,270,duration,.17,0,.23,.95);
        fx.noise(1050,1480,duration,.048,0,.42,.92);
        fx.tone(94,116,duration,.068,0,.24,.92,"triangle");
        fx.tone(329,395,duration,.018,0,.38,.95);
      }
      // Grupos cortos de cuatro palas programados en el reloj del dispositivo.
      if(t>=nextBlade){
        const interval=.081-lift*.015;
        nextBlade=t+4*interval;
        const level=.18*(1-.64*lift);
        for(let i=0;i<4;i++){
          const delay=i*interval;
          fx.tone(119+lift*27,39,interval*1.32,level*(i%2?.68:1),delay,.009,.12,"triangle");
          fx.noise(330,110,.12,level*1.6,delay,.016,.16);
        }
      }
      if(left>3.25 && t%3.8<3.12)stride(.32,.23,1.16);
      if(at(duration-2.9)){play("slide",.42,1.8);play("shut",.59,1,.43);}
      if(at(duration-2.4)){
        fx.tone(118,220,2.36,.105,0,.65,.61,"triangle");
        fx.noise(210,1100,2.36,.32,0,.62,.55);
        fx.noise(940,210,2.23,.19,.08,.8,.58);
      }
    }else if(kind==="drain"){
      if(at(0)){
        play("drag",.68,1.46);play("metal",.44,.69);
        void playRecording("water",.94,1,true);
      }
      if(at(1.48)){play("slam",.58,.78);play("latch",.48,.92,.09);}
      if(t>.52 && left>1.7)stride(.36,.12,.89);
    }else if(kind==="main"){
      if(at(0)){
        play("relay",.44);play("slide",.53,1.27,.08);
        fx.noise(830,1500,1.18,.13,.04,.084,.68);
        fx.tone(150,290,1.14,.051,.04,.11,.76,"triangle");
      }
      if(at(1.14))play("latch",.34,.81);
      if(t>=nextSiren && left>1.4){
        nextSiren=t+1.47;
        // Sirena de dos tonos en la calle, detrás de las pisadas.
        for(const harmonic of [1,2]){
          const gain=(harmonic===1?.044:.009)*Math.min(1,left/3);
          fx.tone(635*harmonic,649*harmonic,.73,gain,0,.058,.87);
          fx.tone(856*harmonic,839*harmonic,.73,gain,.73,.058,.87);
        }
      }
      if(t>.63 && left>1.9)stride(.32,.29,1.09);
    }else if(kind==="core"){
      // El frente de la onda coincide con el hundimiento de cada ala.
      for(let i=0;i<3;i++)if(at(1.5+i*.62)){
        void playRecording("blast",[.86,.68,.98][i],[1,.91,.81][i]);
        play("crash",.26,.83-i*.06,.18);
        play("clink",.12,.82,.48);
        play("land",.21,.68,.79);
      }
      if(at(3.35)){
        play("metal",.19,.76);
        play("crash",.24,.63,.29);
      }
      if(t>=5.45)stop();
    }else if(kind==="lost" || kind==="failed"){
      const near=clamp(t/5);
      if(at(0)){
        play("relay",.43);play("electric",.22,.91);
        play("pant1",.32,.84,.48);play("pant3",.49,.74,1.91);
      }
      if(t<5 && stride(.78-.47*near,.14+.63*near,.71+.12*near)){
        play("land",.11+.53*near,.62,.04);
        fx.tone(82,38,.32,.14*near);
      }
      if(at(3.26))play("growl",.59,.86);
      if(at(4.59)){play("roar",.94,1.09);play("snarl",.38,.96,.09);}
    }else if(at(0)){
      play("hinges",.38,.8);play("exhale",.53,.95,2.35);
    }
    last=t;
  }
  return {update,stop};
}
