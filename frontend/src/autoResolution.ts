// Medir fotogramas dibujados, no los callbacks extra de pantallas a 90/120 Hz.
export class AutoResolution {
  private elapsed=0;
  private frames=0;
  private stable=0;
  reset(){
    this.elapsed=this.frames=this.stable=0;
  }
  sample(ms:number,scale:number){
    if(ms<=0 || ms>250){this.reset();return scale;}
    // Un único bloqueo de carga no debería bajar la calidad.
    this.elapsed+=Math.min(60,ms);
    this.frames++;
    if(this.elapsed<750)return scale;
    const average=this.elapsed/this.frames;
    this.elapsed=this.frames=0;
    if(average>22){
      this.stable=0;
      return Math.max(.55,scale-(average>31?.12:.06));
    }
    this.stable=average<18?this.stable+1:0;
    if(this.stable<6)return scale;
    this.stable=0;
    return Math.min(1,scale+.04);
  }
}
