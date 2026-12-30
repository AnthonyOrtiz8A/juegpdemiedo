import test from "node:test";
import assert from "node:assert/strict";
import { buttons, stick } from "../frontend/src/padAxes.ts";

test("El stick filtra deriva y mantiene la velocidad analógica",()=>{
  const out={x:1,y:1};
  stick(.08,.1,out);
  assert.deepEqual(out,{x:0,y:0});
  stick(0,-.58,out);
  assert.ok(Math.abs(out.y+.5)<1e-6);
  stick(1,1,out);
  assert.ok(Math.abs(Math.hypot(out.x,out.y)-1)<1e-6);
  assert.equal(out.x,out.y);
});

test("Se pueden combinar gatillos, botones y cruceta sin incluir el botón de sistema",()=>{
  const keys=Array.from({length:17},()=>({pressed:false,value:0}));
  keys[0].pressed=keys[15].pressed=keys[16].pressed=true;
  keys[6].value=.8;
  keys[7].value=.2;
  assert.equal(buttons(keys),1+64+32768);
  assert.equal(buttons([]),0);
});
