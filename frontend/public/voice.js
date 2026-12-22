// El contexto de captura remuestrea a 16 kHz.
class Transmitter extends AudioWorkletProcessor {
  constructor(){
    super();
    this.frame=new Int16Array(800);
    this.index=0;
    this.port.onmessage=e=>{this.active=e.data;this.index=0;};
  }
  process(inputs){
    const channel=inputs[0]?.[0];
    if(this.active && channel) for(const v of channel){
      this.frame[this.index++]=Math.round(Math.max(-1,Math.min(1,v))*32767);
      if(this.index===800){
        this.port.postMessage(this.frame.buffer,[this.frame.buffer]);
        this.frame=new Int16Array(800);this.index=0;
      }
    }
    return true;
  }
}
registerProcessor("voice",Transmitter);
