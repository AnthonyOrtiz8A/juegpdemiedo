// Ruido mono compartido por los efectos breves.
const buffers=new WeakMap<BaseAudioContext,AudioBuffer>();
function noiseBuffer(ctx:BaseAudioContext){
  let buffer=buffers.get(ctx);
  if(!buffer){
    buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    buffers.set(ctx,buffer);
  }
  return buffer;
}

export class Foley {
  constructor(readonly ctx:BaseAudioContext,readonly out:AudioNode,
    readonly track?:(node:AudioScheduledSourceNode)=>void){}

  // Envolvente de ataque, sostenimiento y caída, en segundos.
  private envelope(node:AudioScheduledSourceNode,signal:AudioNode,start:number,length:number,level:number,attack:number,hold:number){
    const gain=this.ctx.createGain();
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(level,start+attack);
    gain.gain.setValueAtTime(level,start+Math.max(attack,length*hold));
    gain.gain.exponentialRampToValueAtTime(.00001,start+length);
    signal.connect(gain).connect(this.out);
    this.track?.(node);
    node.stop(start+length);
    return gain;
  }

  tone(from:number,to:number,length:number,level:number,delay=0,attack=.004,hold=0,type:OscillatorType="sine"){
    const start=this.ctx.currentTime+delay;
    const osc=this.ctx.createOscillator();
    osc.type=type;
    osc.frequency.setValueAtTime(from,start);
    osc.frequency.exponentialRampToValueAtTime(to,start+length);
    osc.start(start);
    this.envelope(osc,osc,start,length,level,attack,hold);
    return osc;
  }

  noise(from:number,to:number,length:number,level:number,delay=0,attack=.004,hold=0,q=.7){
    const start=this.ctx.currentTime+delay;
    const source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter();
    source.buffer=noiseBuffer(this.ctx);
    source.loop=true;
    filter.type="bandpass";filter.Q.value=q;
    filter.frequency.setValueAtTime(from,start);
    filter.frequency.exponentialRampToValueAtTime(to,start+length);
    source.connect(filter);
    source.start(start,Math.random()*1.9);
    return this.envelope(source,filter,start,length,level,attack,hold);
  }

  syringe(){
    this.noise(4400,2100,.076,.29);
    this.tone(1700,850,.058,.046,.03);
    this.noise(5200,2100,.59,.13,.14,.043,.68,1.6);
    this.tone(530,210,.35,.026,.21,.04,.73);
    this.noise(1300,700,.063,.25,.65);
  }
}
