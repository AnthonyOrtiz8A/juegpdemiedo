import { Gait, ease, follow, pulse, type Gesture } from "./animation";
import type { PlayerView } from "./types";
import type { Activity } from "../../shared/map";
import { impact } from "./actionMotion";
import * as THREE from "three";

type XYZ = [number, number, number];
type Ring = [height: number, width: number, depth: number, offsetZ?: number];
const sides = [-1, 1];
const black = 0x16191a, rubber = 0x252829, steel = 0x858982, ivory = 0xe6e3cc;
const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const bulb = new THREE.MeshBasicMaterial({ color: 0xffedc7 });
const lampGeo = new THREE.CircleGeometry(0.035, 12);
const cone = new THREE.ConeGeometry(0.82, 5, 12, 1, true);
const eyeGeo = new THREE.SphereGeometry(0.013, 8, 5);
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff763b });

// Small soft shadows keep the feet grounded even outside the flashlight.
const shadowPlane = new THREE.PlaneGeometry(1, 1);
const shade = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `varying vec2 vUv;
    void main() {
      float falloff = 1.0 - smoothstep(0.04, 0.5, length(vUv - 0.5));
      gl_FragColor = vec4(0.006, 0.006, 0.006, 0.77 * falloff * falloff);
    }`,
});

// Bake the colored pieces into one indexed skin. Each vertex follows its joint
// rigidly, keeping the faceted silhouette without a draw call per accessory.
class Model {
  readonly root = new THREE.Bone();
  private bones = [this.root];
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private joints: number[] = [];
  private weights: number[] = [];

  joint(parent: THREE.Bone, x: number, y: number, z: number) {
    const bone = new THREE.Bone();
    bone.position.set(x, y, z);
    parent.add(bone);
    this.bones.push(bone);
    return bone;
  }

  private add(parent: THREE.Bone, color: number, pos: XYZ, vertices: number[], faces: number[], angles: XYZ) {
    const base = this.positions.length / 3;
    const joint = this.bones.indexOf(parent);
    const tint = new THREE.Color(color);
    const v = new THREE.Vector3();
    const rotation = new THREE.Euler(...angles);
    parent.updateWorldMatrix(true, false);
    for (let i = 0; i < vertices.length; i += 3) {
      v.fromArray(vertices, i).applyEuler(rotation);
      v.x += pos[0]; v.y += pos[1]; v.z += pos[2];
      v.applyMatrix4(parent.matrixWorld);
      this.positions.push(v.x, v.y, v.z);
      this.colors.push(tint.r, tint.g, tint.b);
      this.joints.push(joint, 0, 0, 0);
      this.weights.push(1, 0, 0, 0);
    }
    for (const index of faces) this.indices.push(base + index);
  }

  // Cross sections from bottom to top. Width and depth are radii.
  shape(parent: THREE.Bone, color: number, pos: XYZ, rings: Ring[], count = 10, angles: XYZ = [0, 0, 0]) {
    const vertices: number[] = [], faces: number[] = [];
    for (const [y, w, d, z = 0] of rings) {
      const start = vertices.length / 3;
      for (let i = 0; i < count; i++) {
        const a = (i + 0.5) * Math.PI * 2 / count;
        vertices.push(Math.sin(a) * w, y, Math.cos(a) * d + z);
        if (!start) continue;
        const j = start + i, next = start + (i + 1) % count;
        faces.push(j - count, next - count, j, j, next - count, next);
      }
    }
    const end = vertices.length / 3 - count;
    for (let i = 1; i < count - 1; i++) faces.push(0, i + 1, i, end, end + i, end + i + 1);
    this.add(parent, color, pos, vertices, faces, angles);
  }

  box(parent: THREE.Bone, color: number, pos: XYZ, [w,h,d]: XYZ, angles: XYZ = [0,0,0]) {
    this.shape(parent, color, pos, [[-h/2,w/Math.SQRT2,d/Math.SQRT2],[h/2,w/Math.SQRT2,d/Math.SQRT2]], 4, angles);
  }

  oval(parent: THREE.Bone, color: number, pos: XYZ, [x,y,z]: XYZ, angles: XYZ = [0,0,0]) {
    this.shape(parent, color, pos, [[-y,x*.31,z*.31],[-y*.6,x*.81,z*.81],[0,x,z],[y*.66,x*.76,z*.76],[y,x*.28,z*.28]], 10, angles);
  }

  finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.joints, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.weights, 4));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry, cloth);
    mesh.add(this.root);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.3);
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(shadowPlane, shade);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = .004;
    shadow.scale.set(1.18, .96, 1);
    group.add(mesh, shadow);
    return { group, shadow, dispose() { geometry.dispose(); mesh.skeleton.dispose(); } };
  }
}

function limbs(m: Model, torso: THREE.Bone, beast: boolean) {
  return sides.map(side => {
    const thigh = m.joint(m.root, side * (beast ? .146 : .102), 0, 0);
    const shin = m.joint(thigh, 0, beast ? -.54 : -.43, 0);
    const foot = m.joint(shin, 0, beast ? -.54 : -.43, 0);
    const arm = m.joint(torso, side * (beast ? .347 : .232), beast ? .74 : .493, 0);
    const forearm = m.joint(arm, 0, beast ? -.675 : -.315, 0);
    const hand = m.joint(forearm, 0, beast ? -.675 : -.285, 0);
    return { side, thigh, shin, foot, arm, forearm, hand };
  });
}

// Two equal-length segments in the sagittal plane. Knees and elbows bend in
// opposite directions. Counter-rotate the last joint so shoes stay level.
function bend(a: THREE.Bone, b: THREE.Bone, tip: THREE.Bone, down: number, forward: number, length: number, direction: number, parentAngle = 0) {
  const angle = Math.atan2(forward, down);
  const flex = direction * Math.acos(Math.min(1, Math.hypot(down, forward) / (2 * length)));
  a.rotation.x = angle + flex - parentAngle;
  b.rotation.x = -2 * flex;
  tip.rotation.x = flex - angle;
}

const uniforms = [
  [0x36716e, 0x233f43, 0xa86a49, 0x231c1b],
  [0x526d8a, 0x283649, 0xd19876, 0x482d23],
  [0x914d42, 0x432e32, 0x784733, 0x191817],
  [0x788359, 0x343c32, 0xc4865e, 0x392d27],
  [0x705e80, 0x352f40, 0x935a3e, 0x201916],
  [0xe4e2d3, 0x2d3c43, 0xc28f70, 0x251b17],
];

export function survivor(variant: number, beamMaterial: THREE.Material) {
  const m = new Model();
  const [shirt, pants, skin, hair] = uniforms[variant % uniforms.length];
  const torso = m.joint(m.root, 0, 0, 0);
  const head = m.joint(torso, 0, .699, -.024);
  const joints = limbs(m, torso, false);
  m.oval(m.root, pants, [0,.008,0], [.193,.135,.137]);
  m.shape(torso, shirt, [0,0,0], [[-.04,.204,.146],[.055,.193,.144],[.2,.166,.125],[.39,.222,.155,-.012],[.49,.25,.131],[.544,.185,.116],[.575,.086,.081]]);
  m.shape(torso, skin, [0,.54,0], [[0,.072,.067],[.119,.069,.071]]);
  m.oval(torso, pants, [0,.554,-.014], [.112,.032,.097]);
  m.shape(torso, black, [0,.094,0], [[-.026,.198,.149],[.026,.192,.146]]);
  m.box(torso, steel, [0,.094,-.145], [.072,.037,.012]);
  // Compact rescue pack, webbing, reflective strips and medical patch.
  m.shape(torso, rubber, [0,.31,.17], [[-.218,.127,.074],[-.183,.182,.098],[.15,.178,.105],[.22,.127,.084]], 8);
  m.box(torso, pants, [0,.264,.265], [.271,.183,.044]);
  m.box(torso, 0xc4573f, [0,.268,.291], [.112,.109,.012]);
  m.box(torso, ivory, [0,.268,.299], [.07,.023,.008]);
  m.box(torso, ivory, [0,.268,.299], [.023,.073,.008]);
  m.box(torso, 0xafbeab, [0,.396,.27], [.268,.025,.012]);
  for (const side of sides) {
    m.box(torso, rubber, [side*.135,.368,-.125], [.044,.32,.045], [-.09,0,-side*.115]);
    m.box(torso, rubber, [side*.151,.521,.006], [.047,.053,.266], [.015,0,0]);
    m.box(torso, steel, [side*.138,.383,-.153], [.055,.034,.015]);
    m.box(torso, pants, [side*.082,.492,-.135], [.021,.16,.017], [0,0,-side*.65]);
  }
  m.box(torso, ivory, [-.115,.315,-.165], [.079,.089,.009]);
  if(variant===5){
    m.shape(torso,shirt,[0,0,0],[[-.30,.25,.18],[-.06,.216,.16],[.045,.197,.149]]);
    for(const side of [-1,1]){
      m.box(torso,0xaeb9b8,[0,.19,side*.148],[.015,.40,.012]);
      for(let i=0;i<9;i++)m.oval(torso,i%2?0x772d24:0x522320,[.097+.052*Math.cos(i*4),.44-i*.038,side*.136],[.02+i*.002,.033,.016]);
    }
  }
  m.box(torso, shirt, [-.115,.344,-.171], [.077,.017,.005]);
  m.box(torso, pants, [-.13,.31,-.171], [.027,.033,.005]);
  m.box(torso, steel, [-.094,.312,-.171], [.024,.009,.005]);

  m.shape(head, skin, [0,0,0], [[-.125,.064,.072,-.032],[-.065,.105,.107,-.01],[.022,.119,.121],[.103,.108,.111],[.144,.064,.065]], 12);
  m.oval(head, hair, [0,.099,.018], [.127,.071,.135], [.1,0,.09]);
  m.oval(head, hair, [0,.03,.079], [.118,.119,.061]);
  if (variant % 2) m.oval(head, hair, [0,.114,.133], [.077,.084,.071]);
  else m.oval(head, hair, [.048,.104,-.069], [.084,.042,.071], [.2,0,-.23]);
  if (variant === 2 || variant === 3) {
    m.shape(head, shirt, [0,.082,.008], [[-.023,.137,.143],[.053,.134,.146],[.115,.097,.101]],12);
    m.shape(head, pants, [0,.068,.008], [[-.012,.142,.149],[.009,.142,.149]],12);
  }
  for (const side of sides) {
    m.oval(head, skin, [side*.116,-.009,0], [.021,.038,.021]);
    m.oval(head, hair, [side*.108,.049,.018], [.019,.056,.069]);
    m.oval(head, 0xbba68c, [side*.046,.016,-.111], [.024,.009,.008]);
    m.oval(head, black, [side*.045,.016,-.118], [.009,.009,.005]);
    m.box(head, hair, [side*.047,.04,-.115], [.059,.009,.012], [0,side*.32,side*.12]);
    m.box(head, ivory, [side*.108,-.034,-.054], [.009,.01,.119], [-.45,0,-side*.05]);
  }
  m.shape(head, 0xb0c7bf, [0,-.066,-.089], [[-.059,.066,.043],[.003,.107,.061],[.049,.098,.069]], 10);
  for (let i=0;i<3;i++) m.box(head, 0x819f9b, [0,-.045-i*.021,-.153+i*.006], [.111,.005,.006]);

  for (const {side, thigh, shin, foot, arm, forearm, hand} of joints) {
    m.shape(thigh, pants, [0,0,0], [[-.444,.078,.078],[-.37,.082,.092],[-.164,.102,.11],[-.023,.103,.12],[.053,.078,.084]]);
    m.box(thigh, pants, [side*.088,-.238,0], [.041,.142,.155]);
    m.box(thigh, rubber, [side*.103,-.192,0], [.019,.035,.16]);
    m.shape(shin, pants, [0,0,0], [[-.39,.069,.07],[-.322,.078,.075],[-.146,.085,.091,.01],[-.044,.079,.086],[.045,.072,.074]]);
    m.oval(shin, rubber, [0,-.017,-.067], [.068,.088,.035]);
    m.shape(foot, black, [0,0,0], [[-.076,.087,.15,-.044],[-.019,.087,.15,-.044],[.027,.07,.102,-.009],[.09,.068,.073]]);
    m.shape(foot, 0x585853, [0,0,0], [[-.092,.088,.151,-.044],[-.068,.09,.154,-.044]]);
    m.shape(arm, shirt, [0,0,0], [[-.24,.083,.091],[-.118,.087,.096],[.008,.081,.089],[.045,.046,.069]]);
    m.shape(arm, 0xb4c6bb, [0,0,0], [[-.222,.086,.094],[-.204,.086,.094]]);
    m.shape(arm, skin, [0,0,0], [[-.346,.057,.056],[-.2,.067,.071]]);
    m.shape(forearm, skin, [0,0,0], [[-.271,.043,.042],[-.091,.064,.068],[.023,.054,.057]]);
    m.shape(forearm, rubber, [0,0,0], [[-.294,.052,.049],[-.219,.051,.053]]);
    m.oval(hand, rubber, [0,-.049,-.009], [.054,.083,.056]);
    m.oval(hand, black, [-side*.04,-.036,-.036], [.024,.056,.029]);
  }
  const grip = m.joint(joints[1].hand, 0, -.046, 0);
  m.shape(grip, black, [0,0,0], [[-.119,.048,.048],[-.072,.049,.049],[-.046,.031,.031],[.1,.031,.031]]);
  m.shape(grip, steel, [0,0,0], [[-.121,.048,.048],[-.101,.05,.05]]);
  const lamp = new THREE.Mesh(lampGeo, bulb);
  lamp.position.y = -.123;
  lamp.rotation.x = Math.PI / 2;
  const beam = new THREE.Mesh(cone, beamMaterial);
  beam.position.y = -2.625;
  beam.renderOrder = 2;
  grip.add(lamp, beam);
  const model = m.finish();
  const gait=new Gait(variant);
  let pitch=0,crouch=0,run=0,support=0,passenger=0,limping=0;
  let reachStart=-10,gesture:Gesture="pickup",wasAirborne=false,landed=-10;
  function reach(time:number,kind:Gesture="pickup") { reachStart=time; gesture=kind; }
  function animate(time:number,dt:number,dx:number,dz:number,player:Pick<PlayerView,"injured"|"carriedBy"|"carrying"|"sprint"|"pitch"|"crouching"|"hidden"|"exhausted">,leap:number,hide:number,work:Activity|null) {
    m.root.rotation.set(0,0,0);
    const {injured,carriedBy,carrying,sprint}=player;
    pitch=follow(pitch,player.pitch,15,dt);
    crouch=follow(crouch,Number(player.crouching),12,dt);
    limping=follow(limping,Number(injured),9,dt);
    support=follow(support,Number(!!carrying),9,dt);
    passenger=follow(passenger,Number(!!carriedBy),9,dt);
    const stride=carriedBy || player.hidden || leap>.1 ? 0 : 1;
    gait.advance(dx*stride,dz*stride,model.group.rotation.y,dt,1.02+.26*run-.31*crouch-.22*limping);
    const motion=ease(gait.speed,.08,1.8);
    run=follow(run,sprint && !injured && !carriedBy ? motion : 0,10,dt);
    const age=time-reachStart;
    const take=gesture==="pickup" ? pulse(age,0,.24,.61) : 0;
    const give=gesture==="give" ? pulse(age,0,.25,.64) : 0;
    const heal=gesture==="heal" ? pulse(age,0,.32,.94) : 0;
    const toss=gesture==="throw" ? pulse(age,.04,.23,.57) : 0;
    const windup=gesture==="throw" ? pulse(age,0,.085,.21) : 0;
    const push=work ? ease(work.progress,0,.24)*(1-ease(work.progress,.78,1)) : 0;
    const wiring=work?.kind==="camera" ? push : 0;
    if (wasAirborne && leap<.12) { landed=time;wasAirborne=false; }
    if (leap>.5) wasAirborne=true;
    const landing=pulse(time-landed,0,.07,.27);
    const phase=gait.phase+.32*limping*Math.sin(gait.phase);
    const swing=motion*Math.sin(phase);
    const limp=limping*Math.max(0,swing);
    const squat=Math.max(.39*crouch,.24*take,.47*hide,.14*landing,.13*heal);
    const hip=.94-squat-.08*limp-swing*swing*(.054+.036*run)+.19*passenger;
    model.shadow.visible=passenger<.8;
    model.shadow.scale.set(1.18-.28*leap,.96-.24*leap,1);
    m.root.position.set(.032*swing-.05*limp,hip+.86*leap,.085*squat);
    const lean=-.065-.105*motion-.155*run-.38*crouch-.18*support-.45*passenger
      -.46*take-.34*leap-.3*push+.39*wiring-.26*heal-.32*hide-.22*landing;
    const breath=Math.sin(time*(player.exhausted?5.1:2.7)+variant);
    torso.rotation.set(lean+.012*breath,-.14*swing-.16*take+.32*windup-.28*toss,
      -.072*limping-.105*limp+.03*swing-.07*gait.side-.13*support+.19*passenger);
    torso.position.y=breath*(player.exhausted ? .018:.007);
    head.rotation.set(pitch*.59-lean*.7-.38*take-.31*heal+.17*wiring,.095*swing+.13*gait.side,.12*limping-.075*passenger);
    for (const {side,thigh,shin,foot,arm,forearm,hand} of joints) {
      const lift=motion*Math.max(0,side*Math.cos(phase));
      const step=(.3+.09*run-.095*crouch)*(1-limping*(side===1 ? .43:.17));
      const advance=side*Math.sin(phase)*step;
      const down=hip-.092-lift*(.124+.12*run)-.4*passenger-(side>0 ? .37:.24)*leap;
      bend(thigh,shin,foot,down,advance*gait.forward-.26*passenger+side*.31*leap,.43,1);
      thigh.rotation.z=advance*gait.side+.07*side*(crouch+leap);
      foot.rotation.z=-thigh.rotation.z;
      foot.rotation.x-=lift*(.24+.25*run)+.24*passenger;
      arm.rotation.z=side*(.103+.29*support+.21*passenger+.36*leap+.19*windup-.18*heal);
      const aim=side>0 ? 1-passenger : 0;
      const free=.11-side*swing*(.59+.44*run)*gait.forward;
      arm.rotation.x=THREE.MathUtils.lerp(free,.32+pitch*.39-lean+.13*run*swing,aim);
      forearm.rotation.x=THREE.MathUtils.lerp(.22+.28*motion+.62*run,1.31+pitch*.61-.13*run*swing,aim);
      hand.rotation.x=-.06*aim-.24*take-.28*heal;
      if (side<0) {
        arm.rotation.x+=1.18*take+1.26*give-.72*support+1.74*passenger-.75*windup+1.92*toss;
        forearm.rotation.x+=.67*support+.48*passenger+.92*windup;
        hand.rotation.x-=.36*toss;
      }
      const brace=Math.max(push,leap,heal,hide*.7);
      const twist=wiring*Math.sin(18*(work?.progress??0)+side);
      arm.rotation.x=THREE.MathUtils.lerp(arm.rotation.x,1.74+.51*wiring-.86*heal+.15*twist-.28*leap,brace);
      forearm.rotation.x=THREE.MathUtils.lerp(forearm.rotation.x,.21+1.34*heal+.24*leap+.12*twist,brace);
      hand.rotation.y=side*(.54*heal+.23*twist);
    }
  }
  // El cuerpo conserva el esqueleto y el uniforme del jugador.
  function fallen(carried:boolean){
    lamp.visible=beam.visible=false;
    model.shadow.visible=false;
    m.root.position.set(0,carried?1.32:.155,carried?-.28:0);
    torso.rotation.set(carried?-.28:.015,0,0);
    head.rotation.set(carried?-.43:.08,.37,-.06);
    for(const {side,thigh,shin,foot,arm,forearm,hand} of joints){
      thigh.rotation.set(carried?.24:(side>0?.18:.04),0,side*.16);
      shin.rotation.set(carried?-.9:side>0?-.36:-.08,0,0);
      foot.rotation.set(.05,side*.28,0);
      arm.rotation.set(carried?.8:-.04,0,side*(side>0?.55:.32));
      forearm.rotation.set(carried?.64:.12,0,0);
      hand.rotation.set(-.13,0,0);
    }
    m.root.rotation.set(carried?-.85:Math.PI/2,0,carried?Math.PI/2:0);
  }
  function struggle(t:number,push:number,fall:number,sweep=false){
    m.root.rotation.set(0,0,0);
    lamp.visible=beam.visible=false;
    const strain=.032*Math.sin(t*10)+.015*Math.sin(t*28);
    const hip=.81+strain+.05*push-.18*fall, lean=-.21+strain-.21*push+.49*fall;
    m.root.position.set(0,hip,0);
    torso.rotation.set(lean,.08*Math.sin(t*6),.04*Math.sin(t*9));
    head.rotation.set(.37-lean,.12*Math.sin(t*4),-.1*fall);
    for(const {side,thigh,shin,foot,arm,forearm,hand} of joints){
      bend(thigh,shin,foot,hip-.09,side*.27,.43,1);
      thigh.rotation.z=side*.12;
      foot.rotation.z=-side*.12;
      bend(arm,forearm,hand,-.18-strain,.41+.19*push-.11*fall,.30,-1,lean);
      arm.rotation.z=.11*side;
      hand.rotation.x=-.46;
    }
    if(!fall)return;
    const lift=sweep?0:pulse(fall,0,.36,.62);
    const drop=ease(fall,sweep?.24:.38,sweep?.57:.66);
    const bounce=pulse(fall,.65,.71,.84);
    m.root.position.set(sweep?.21*pulse(fall,.2,.48,.96):0,hip*(1-drop)+.155*drop+.54*lift+.07*bounce,0);
    m.root.rotation.set(drop*Math.PI/2-.12*lift-.09*bounce,0,sweep?-.68*pulse(fall,.19,.51,.94):0);
    torso.rotation.x=lean*(1-drop);
    head.rotation.x=.18*lift+.12*drop;
    for(const {side,thigh,shin,foot,arm,forearm} of joints){
      thigh.rotation.x=thigh.rotation.x*(1-drop)+drop*(.1+.08*side)+.32*side*lift;
      shin.rotation.x=shin.rotation.x*(1-drop)-drop*(.2+.16*side);
      foot.rotation.x*=1-drop;
      arm.rotation.z+=side*(.64*drop+.32*lift);
      arm.rotation.x*=1-drop;
      forearm.rotation.x*=1-.93*drop;
    }
    if(fall>.93)fallen(false);
  }
  return { ...model, lamp, beam, animate, reach, struggle, fallen };
}

export function orderly() {
  const m = new Model();
  const spine = m.joint(m.root, 0, 0, 0);
  const head = m.joint(spine, 0, .896, -.207);
  const joints = limbs(m, spine, true);
  const hide = 0x343232, coat = 0x31413d, seam = 0x171f20, bone = 0xc1b497;
  const strap = 0x472e25, rust = 0x955035, abyss = 0x0c090a;
  // The orderly's coat hangs from the pelvis while the rib cage folds forward.
  m.shape(m.root, seam, [0,0,0], [[-.231,.302,.218],[-.025,.245,.205],[.1,.209,.171]]);
  m.shape(spine, coat, [0,0,0], [[-.045,.229,.183],[.21,.188,.153],[.45,.254,.213],[.63,.36,.25,.042],[.755,.384,.238,.05],[.829,.248,.19,.043],[.885,.127,.124]]);
  m.shape(spine, strap, [0,0,0], [[.042,.232,.189],[.127,.225,.183]]);
  m.box(spine, steel, [0,.081,-.19], [.096,.069,.017]);
  m.box(spine, strap, [0,.397,-.202], [.071,.666,.036], [-.134,0,.61]);
  for (let i=0;i<7;i++) {
    const y = .218 + .094*i;
    m.oval(spine, 0x756e5f, [0,y,.164+i*.022], [.06,.068,.057]);
    if (i > 2) m.shape(spine, bone, [0,y,.181+i*.022], [[0,.047,.049],[.066,.038,.036],[.14,.003,.004]], 6, [1.02,0,.1]);
  }
  for (let i=0;i<12;i++) {
    const angle = i*Math.PI/6;
    const drop = .31 + .18*(1+Math.sin(i*4.7))*.5 + .11*Math.cos(angle);
    m.shape(m.root, i%3 ? coat : seam, [.208*Math.sin(angle),0,.17*Math.cos(angle)],
      [[-drop,.012,.015,drop*.32],[-drop*.69,.086,.02,drop*.2],[0,.08,.034]], 5, [0,angle,0]);
  }
  m.oval(spine, hide, [0,.792,-.091], [.173,.183,.188]);
  for (const side of sides) {
    m.box(spine, seam, [side*.192,.684,-.167], [.136,.321,.06], [-.14,side*-.19,-side*.44]);
    for (let i=0;i<4;i++) {
      m.oval(spine, 0x756954, [side*(.123+i*.012),.363+i*.076,-.161-i*.007], [.118,.019,.028], [0,side*.327,side*.32]);
    }
    m.oval(spine, coat, [side*.31,.721,.03], [.153,.149,.168]);
    for (let i=0;i<3;i++) {
      m.shape(spine, i === 1 ? bone : 0x90846e, [side*(.262+i*.056),.786,.061],
        [[0,.055,.049],[.101,.039,.032,.014],[.21-i*.035,.002,.002,.046]], 6, [.36,0,-side*(.26+i*.283)]);
    }
  }
  m.box(spine, rust, [-.274,.663,-.156], [.079,.024,.022]);
  m.box(spine, rust, [-.274,.663,-.157], [.024,.082,.022]);

  // Soot-black hood and an old, split porcelain breathing mask.
  m.shape(head, seam, [0,0,0], [[-.221,.191,.147,.052],[-.101,.209,.181,.055],[.054,.208,.201,.049],[.18,.163,.165,.06],[.227,.091,.118,.074]], 12);
  m.shape(head, bone, [0,0,-.122], [[-.14,.115,.068],[-.044,.169,.098],[.079,.18,.092],[.157,.15,.071],[.194,.089,.042]], 12);
  const jaw = m.joint(head, 0,-.103,-.128);
  m.shape(jaw, abyss, [0,0,0], [[-.173,.065,.065],[-.116,.105,.087],[.026,.136,.083]], 10);
  m.shape(jaw, 0x837b66, [0,0,0], [[-.197,.064,.039,-.051],[-.167,.102,.045,-.059],[-.145,.103,.034,-.067]], 10);
  for (let i=-3;i<=3;i++) {
    m.shape(head, ivory, [i*.029,-.099,-.206+Math.abs(i)*.005], [[-.097+Math.abs(i%2)*.038,.003,.003],[0,.016,.014]], 5);
    m.shape(jaw, bone, [i*.025,-.165,-.096], [[0,.015,.012],[.044+Math.abs(i%2)*.024,.003,.004]],5);
  }
  m.box(head, abyss, [0,-.088,-.209], [.202,.053,.021]);
  m.box(head, hide, [-.092,.128,-.188], [.008,.075,.008], [.39,0,-.33]);
  m.box(head, hide, [-.114,.161,-.166], [.006,.054,.008], [.51,0,.899]);
  m.shape(head, 0x6e6658, [0,0,-.214], [[-.059,.036,.026],[.051,.011,.007]], 5);
  for (const side of sides) {
    m.oval(head, abyss, [side*.081,.019,-.2], [.079,.051,.025], [0,side*.26,side*.32]);
    m.oval(head, 0x91846c, [side*.088,.074,-.187], [.082,.016,.026], [0,side*.24,side*.41]);
    m.box(head, strap, [side*.18,.037,-.028], [.033,.047,.257], [.16,side*.19,0]);
    m.box(head, steel, [side*.197,.043,-.085], [.029,.071,.054]);
    m.box(head, 0x413733, [side*.09,-.039,-.207], [.009,.066,.008], [0,0,side*.15]);
    m.box(head, 0x413733, [side*.106,-.08,-.19], [.007,.039,.008], [.47,0,side*.66]);
  }
  m.box(head, hide, [.018,.124,-.198], [.008,.076,.009], [.39,0,.44]);
  m.box(head, hide, [.014,.072,-.21], [.009,.051,.008], [.25,0,-.51]);
  const eyes = sides.map(side => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side*.076,.019,-.226);
    eye.scale.set(.85,1.16,.7);
    head.add(eye);
    return eye;
  });

  for (const {side, thigh, shin, foot, arm, forearm, hand} of joints) {
    m.shape(thigh, seam, [0,0,0], [[-.56,.086,.096],[-.42,.101,.122],[-.215,.133,.165],[.063,.146,.151]]);
    m.oval(shin, hide, [0,0,-.021], [.112,.116,.117]);
    m.shape(shin, hide, [0,0,0], [[-.546,.059,.063],[-.391,.062,.065,.01],[-.184,.099,.111,.047],[-.047,.09,.092]]);
    m.shape(shin, strap, [0,0,0], [[-.451,.071,.081],[-.397,.074,.084]]);
    m.oval(foot, black, [0,-.011,-.062], [.113,.091,.202]);
    for (let i=-1;i<=1;i++) m.oval(foot, 0x635a4a, [i*.061,-.047,-.219], [.032,.044,.082]);
    m.shape(arm, coat, [0,0,0], [[-.392,.106,.115],[-.205,.126,.119],[-.067,.145,.146],[.073,.102,.093]]);
    m.shape(arm, seam, [0,0,0], [[-.404,.112,.119],[-.353,.118,.122]]);
    m.shape(arm, hide, [0,0,0], [[-.688,.068,.081],[-.583,.075,.087],[-.362,.093,.098]]);
    m.oval(forearm, 0x49413c, [0,0,.021], [.09,.096,.096]);
    m.shape(forearm, hide, [0,0,0], [[-.681,.051,.052],[-.482,.061,.071],[-.238,.096,.102],[-.118,.108,.112],[.017,.071,.079]]);
    m.shape(forearm, 0x776d5e, [side*.056,0,0], [[-.559,.011,.018],[-.151,.032,.048],[-.061,.019,.033]], 6);
    m.shape(forearm, strap, [0,0,0], [[-.616,.073,.081],[-.531,.076,.083]]);
    m.shape(forearm, steel, [0,0,0], [[-.592,.076,.086],[-.576,.076,.086]]);
    m.oval(hand, hide, [0,-.076,0], [.093,.129,.059]);
    for (let i=0;i<4;i++) {
      const x = (i-1.5)*.045, length = .17+.052*Math.sin(i*1.3);
      m.shape(hand, 0x524c45, [x,-.128,0], [[-length,.015,.018,-.036],[-.094,.024,.022,.013],[0,.024,.024]],6,[0,0,x*3.1]);
      m.shape(hand, bone, [x*(1+length*3.1),-.128-length+.014,-.036], [[-.105,.002,.002,-.082],[-.053,.01,.011,-.018],[0,.018,.018]],6);
    }
    m.oval(hand, hide, [-side*.091,-.091,-.034], [.031,.098,.031], [.44,0,-side*.52]);
  }
  const model = m.finish();
  const gait=new Gait();
  let prowling=0,recoil=0,roarAt=-10,attackAt=-10,stunnedAt=-10,blinded=false;
  function react(time:number,attack:boolean) {
    if(attack) attackAt=time;
    else roarAt=time;
  }
  function animate(time:number,dt:number,dx:number,dz:number,running:boolean,stunned:boolean,action:Activity|null=null) {
    if (stunned && !blinded) stunnedAt=time;
    blinded=stunned;
    gait.advance(dx,dz,model.group.rotation.y,dt,1.19+.31*prowling);
    const motion=ease(gait.speed,.05,1.8);
    prowling=follow(prowling,running && !stunned ? 1 : 0,9,dt);
    recoil=stunned?follow(recoil,1,19,dt):0;
    const flinch=stunned?pulse(time-stunnedAt,0,.09,.46):0;
    const roar=pulse(time-roarAt,0,.26,.9);
    const strike=pulse(time-attackAt,0,.16,.64);
    const breath=Math.sin(time*2.47)+.35*Math.sin(time*4.1);
    const step=Math.sin(gait.phase)*motion;
    const hit=impact(action);
    const hip=1.115-.14*hit-.301*prowling-.061*step*step-.09*recoil-.14*strike;
    model.shadow.scale.set(1.65,1.35+prowling*1.97+.37*strike,1);
    model.shadow.position.z=-.103-prowling*.127;
    const lean=-.236-.42*hit-.84*prowling+.24*recoil+.27*flinch+.18*roar-.47*strike+.024*breath;
    m.root.position.set(.057*step,hip,-.17*strike+.06*flinch);
    spine.rotation.set(lean,.14*step-.34*strike+.14*flinch,.043*Math.sin(time*2.2)+.056*step-.1*gait.side);
    head.rotation.set(-lean-.131+.05*breath+.43*recoil+.28*roar,.102*Math.sin(time*1.7)-.13*step-.31*recoil,
      .11*Math.sin(time*1.27)+.24*recoil+.1*strike);
    jaw.rotation.x=.09+.042*Math.sin(time*3.7)+.28*prowling+.23*recoil+.47*roar+.35*strike;
    for (const eye of eyes) eye.visible=recoil<.42;
    for (const {side,thigh,shin,foot,arm,forearm,hand} of joints) {
      const lift=side*Math.cos(gait.phase)*motion;
      bend(thigh,shin,foot,hip-.104-.2*Math.max(0,lift),side*Math.sin(gait.phase)*gait.forward*.36-.41*prowling,.54,1);
      thigh.rotation.z=.29*side*gait.side*Math.sin(gait.phase);
      foot.rotation.z=-thigh.rotation.z;
      foot.rotation.x-=.42*Math.max(0,lift);
      const height=hip+.74*Math.cos(lean);
      const wrist=.54-.29*prowling+.14*Math.max(0,-lift)+recoil*.23;
      arm.rotation.z=side*(.104+.19*recoil+.42*roar+.23*strike);
      bend(arm,forearm,hand,height-wrist,.13+.111*prowling-side*step*.33,.675,-1,lean);
      const shield=side>0?recoil:0;
      const attack=side<0?strike:strike*.62;
      arm.rotation.x+=hit*1.64+attack*1.41+.31*roar+.14*flinch;
      arm.rotation.x=THREE.MathUtils.lerp(arm.rotation.x,1.65,shield);
      forearm.rotation.x=THREE.MathUtils.lerp(forearm.rotation.x,1.42,shield);
      hand.rotation.x+=.18+.64*prowling+.065*(1-prowling)*Math.sin(time*3.3+side)-.29*attack;
    }
  }

  // Apoya un pie, carga el hombro y extiende el otro brazo hasta el cristal.
  function escapePose(t:number,distance:number,first:number,second:number,last:number){
    const up=ease(t,.65,2.75);
    const stepA=ease(t,2.75,3.7),stepB=ease(t,3.55,4.62);
    const step=stepA-stepB;
    const gasp=pulse(t,1.52,2.32,3.14)+pulse(t,10.35,11.53,12.68);
    const breath=Math.sin(3.18*t)+.36*Math.sin(6.43*t+.52);
    const pullA=pulse(t,first-1.35,first-.32,first);
    const pullB=pulse(t,second-1.12,second-.29,second);
    const load=pulse(t,last-1.48,last-.42,last);
    const left=pulse(t,first-.31,first,first+.72);
    const right=pulse(t,second-.29,second,second+.57);
    const both=ease(t,last-.4,last);
    const blow=left+right+both;
    const twist=pullA-pullB-left+right;
    const tilt=-.76+.52*up+.036*breath+.21*gasp+.13*(pullA+pullB)-.19*load-.21*blow;
    const hip=.65+.42*up-.08*step-.13*load-.057*blow+.018*breath;
    m.root.position.set(.088*step+.055*twist,hip,0);
    spine.rotation.set(tilt,.34*twist+.12*step,.055*Math.sin(2.65*t)+.09*twist);
    head.rotation.set(-tilt-.12-.55*(1-up)+.28*gasp-.16*blow,
      .36*pulse(t,2.38,3.05,4.2)-.29*pulse(t,7.2,7.96,8.83)-.18*twist,.08*breath-.14*step);
    jaw.rotation.x=.1+.055*breath+.49*gasp+.24*blow+.18*load;
    for(const {side,thigh,shin,foot,arm,forearm,hand} of joints){
      const off=side<0;
      const lift=off?pulse(t,2.75,3.2,3.7):pulse(t,3.55,4.08,4.62);
      const forward=distance-2.05+(off?stepA:stepB)*.89-side*.12;
      bend(thigh,shin,foot,hip-.103-.16*lift,forward,.54,1);
      thigh.rotation.z=side*(.17+.12*load);
      foot.rotation.z=-thigh.rotation.z;
      foot.rotation.x-=.21*lift;
      const wind=(off?pullA:pullB)+load;
      const strike=(off?left:right)+both;
      const brace=(off?right:left)*.46;
      const reach=Math.max(strike,brace);
      const wristY=.55+.14*up+.08*breath+.29*gasp+.69*wind;
      const down=hip+.74*Math.cos(tilt)-wristY;
      const depth=distance+.74*Math.sin(tilt)-.09;
      bend(arm,forearm,hand,THREE.MathUtils.lerp(down,.05,reach),
        THREE.MathUtils.lerp(.14-side*.24*step-.42*wind,depth,reach),.675,-1,tilt);
      arm.rotation.z=side*(.13+.48*wind+.18*gasp+.06*breath);
      hand.rotation.x+=.18-.92*reach+.14*wind;
    }
  }

  function lunge(t:number,variant:number,steady=false) {
    const delay=variant===2 ? .27 : 0;
    const rush=ease(t,delay,delay+.24);
    const shock=pulse(t,delay+.16,delay+.24,delay+.53);
    const tremor=steady ? 0 : Math.exp(-t*2.4);
    const sideLook=variant===1 ? 1-ease(t,.08,.54) : 0;
    m.root.position.y=1.12-.034*shock;
    spine.rotation.set(-.16-.08*rush,.18*sideLook,-.065*sideLook);
    head.rotation.set(.18+.057*shock+.052*tremor*Math.cos(27*t),
      .055*tremor*Math.sin(20*t)+(variant===2 ? .49*(1-rush):0),-.12+.45*sideLook+.081*tremor*Math.sin(16*t));
    jaw.rotation.x=.105+.63*rush+.106*shock+.06*tremor*Math.sin(25*t);
    for(const {side,arm,forearm,hand} of joints) {
      const grab=ease(t,delay+(side>0 ? .04:0),delay+.36);
      arm.rotation.set(1.04+.75*grab,0,side*(.28-.13*grab));
      forearm.rotation.x=.36+.4*shock;
      hand.rotation.x=-.27-.46*grab;
    }
  }
  function struggle(t:number,push:number,attack:number,sweep=false){
    const strain=.035*Math.sin(t*10)+.02*Math.cos(t*17);
    const wind=pulse(attack,0,.32,.56);
    const blow=pulse(attack,.31,.6,1);
    const twist=sweep?-.84*wind+1.07*blow:0;
    const hip=1.01+strain+(sweep?-.32:.14)*wind-.29*blow;
    const lean=-.42+strain+.65*push+(sweep?-.36:.5)*wind-.65*blow;
    m.root.position.set(0,hip,0);
    spine.rotation.set(lean,twist+.08*Math.sin(t*6),.04*Math.sin(t*8)+.31*twist);
    head.rotation.set(-lean-.42+.51*push,.13*Math.sin(t*7),.09*Math.cos(t*5));
    jaw.rotation.x=.29+.15*Math.sin(t*11)+.35*(push+attack);
    for(const {side,thigh,shin,foot,arm,forearm,hand} of joints){
      bend(thigh,shin,foot,hip-.104,side*.29,.54,1);
      thigh.rotation.z=.19*side;
      foot.rotation.z=-side*.19;
      const reach=sweep && side<0?-.52:.32;
      bend(arm,forearm,hand,.34+strain+.36*push+(sweep?.5:-.64)*wind+.53*blow,
        .56+reach*wind+.29*blow-.19*push,.675,-1,lean);
      if(sweep && side>0)thigh.rotation.x+=.76*blow;
      arm.rotation.z=side*(.025+.67*push);
      hand.rotation.x=-.7;
    }
  }
  return { ...model, animate, lunge, react, struggle, escapePose };

}

// A single gloved hand and cuff for first-person actions.
export function firstPersonArm(side:-1|1,monster=false) {
  const m = new Model();
  const palm = m.joint(m.root,0,0,0);
  const sleeve=monster?0x393a33:0x335857, hand=monster?0x61564f:rubber;
  m.shape(m.root,sleeve,[0,0,0],[[-.66,.111,.109],[-.39,.088,.082],[-.12,.059,.057],[-.052,.053,.052]]);
  m.shape(m.root,monster?0x776d5e:steel,[0,0,0],[[-.128,.062,.06],[-.109,.062,.06]]);
  m.oval(palm,hand,[0,.006,0],[.058,.097,.039]);
  m.oval(palm,monster?hand:black,[.048,.04,-.003],[.024,.062,.019],[.31,0,-.37]);
  const fingers:THREE.Bone[]=[];
  for(let i=0;i<4;i++){
    const digit=m.joint(palm,(i-1.5)*.026,.064-Math.abs(i-1)*.008,0);
    const length=(monster ? .132 : .089)-Math.abs(i-1)*.009;
    m.shape(digit,monster?hand:black,[0,0,0],[[-.012,.015,.017],[.044,.014,.017],[length,.011,.012,-.009]],7);
    if(monster) m.shape(digit,0xc5b696,[0,length,-.009],[[-.018,.012,.011],[.036,.008,.007,-.007],[.073,.001,.001,-.031]],6);
    fingers.push(digit);
  }
  const {group} = m.finish();
  group.visible = false;
  group.traverse(o=>{o.castShadow = o.receiveShadow = false;});
  // Reflejar también el pulgar para que las manos sean distintas.
  group.scale.x=-side;
  return {
    group,
    pose(phase:number,drive:number,support:number,leap:number,age:number,kind:Gesture,
         work:Activity|null,aspect:number) {
      const off=side<0;
      const pickup=off && kind==="pickup" ? pulse(age,0,.23,.61) : 0;
      const give=off && kind==="give" ? pulse(age,0,.23,.63) : 0;
      const hide=kind==="hide" ? pulse(age,0,off ? .18:.28,.53) : 0;
      const heal=kind==="heal" ? pulse(age,0,.29,1) : 0;
      const toss=off && kind==="throw" ? pulse(age,.025,.175,.51) : 0;
      const wind=off && kind==="throw" ? pulse(age,0,.073,.165) : 0;
      const trigger=!off && kind==="switch" ? pulse(age,0,.093,.35) : 0;
      const swipe=kind==="strike" ? pulse(age,0,off ? .14:.22,.53) : 0;
      const jam=kind==="jam" ? pulse(age,0,.25,.76) : 0;
      const t=work?.progress??0;
      const brace=ease(t,0,.2)*(1-ease(t,.8,1));
      const hit=work?.kind==="breach" ? impact(work) : brace;
      const wire=work?.kind==="camera" ? brace : 0;
      const adjust=wire*Math.sin(t*21+side);
      const push=work?.kind==="push" || work?.kind==="pull" ? brace*Math.sin(t*5.4) : 0;
      const swing=drive*(.5+.5*side*Math.sin(phase));
      const help=off?support:support*.34;
      const rise=Math.max(pickup,give,hide,heal,toss+wind,trigger,swipe,jam,brace,help,leap,drive);
      group.visible=rise>.005;
      if (!group.visible) return;
      const grip=Math.min(1,pickup+give+leap+heal+brace+wind+toss+swipe);
      const x=side*(.235-.141*pickup-.082*give-.124*heal-.05*brace+.045*leap-.058*swing+.017*adjust-.18*swipe-.086*toss);
      const y=-.45+.033*rise+.251*pickup+.21*give+.196*hide+.139*heal+.027*heal*Math.sin(19*age+side)
        +.272*wind+.146*toss+.106*trigger+.19*swipe+.29*jam+.244*brace+.074*wire+.024*adjust
        +.18*help+.214*leap+(.12+.043*Number(monster))*swing;
      const z=-.33-.177*pickup-.25*give-.173*hide-.09*heal+.086*wind-.32*toss-.23*swipe-.136*jam
        -.08*brace-.185*hit-.05*push-.098*help-.22*leap-.097*swing;
      group.position.set(x*Math.min(1,aspect*1.45),y,z);
      group.rotation.set(-.64-.31*grip+.35*wind-.2*toss-.18*help+.25*jam,
        -side*(.064+.5*heal+.21*swipe),side*(.28+.17*swing+.22*heal-.14*brace-.15*leap));
      const curl=.29+.51*drive+.88*pickup+.48*heal+.55*trigger+.72*swipe-.18*leap-.22*jam;
      for(let i=0;i<fingers.length;i++){
        fingers[i].rotation.set(-curl*(.93+.06*i),0,(1.5-i)*(.045+.13*jam+.1*swipe));
      }
      palm.rotation.set(-.153-.51*pickup-.19*give-.28*leap-.21*hit-.33*trigger+.22*adjust,side*.41*heal,side*(.15*push+.41*swipe));
    }
  };
}
