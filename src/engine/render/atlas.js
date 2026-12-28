// WebGL shaders and the sprite atlas layout: mascots, agent engine discs and one Octicon sign per entity state.
import { AVATARS, ENGINES, SIGNS } from "../catalog.js";
import { heightOf } from "../layout.js";
import { WATER } from "./mesh.js";
import {
  FACTORY_SCAN, FACTORY_SCAN_STILL, FACTORY_SCAN_GLSL,
  MOTION_TRAIL, MOTION_TRAIL_STILL, MOTION_TRAIL_GLSL, MOTION_TRAIL_SPEED,
} from "./materials.js";

const GHOST = `
uniform vec2 uGhost;
vec3 ghost(vec3 color){
  float gray=dot(color,vec3(0.2126,0.7152,0.0722));
  return mix(color,vec3(mix(gray,uGhost.y,0.46)),uGhost.x);
}`;
const VERTEX = `
${GHOST}
attribute vec3 aPos;attribute vec3 aNor;attribute vec4 aCol;attribute float aGlow;attribute float aBorn;
uniform mat4 uMVP;uniform vec3 uLight;uniform float uNight;uniform vec3 uLamp;uniform float uTime;varying vec4 vCol;
uniform float uWaterLight;uniform vec3 uNightTint;
varying float vStripe;
varying vec3 vSurface;
void main(){
float g=aBorn<-100.0?1.0:clamp((uTime-aBorn)/0.8,0.0,1.0);
g=1.0-pow(1.0-g,3.0);
float d=max(dot(normalize(aNor),uLight),0.0);
vec3 sunlight=vec3(1.0)+uNight*uNightTint;
float shade=0.56+0.44*d;
bool scan=aGlow==${FACTORY_SCAN}.0||aGlow==${FACTORY_SCAN_STILL}.0;
bool trail=(aGlow>=${MOTION_TRAIL}.0&&aGlow<${MOTION_TRAIL + 1}.0)||(aGlow>=${MOTION_TRAIL_STILL}.0&&aGlow<${MOTION_TRAIL_STILL + 1}.0);
bool trailStill=aGlow>=${MOTION_TRAIL_STILL}.0&&aGlow<${MOTION_TRAIL_STILL + 1}.0;
vec3 lit=(scan||trail) ? aCol.rgb : aGlow>=${WATER}.0 ? aCol.rgb*uWaterLight*mix(shade,1.0,aGlow-${WATER}.0)
  : mix(aCol.rgb*sunlight*shade,aCol.rgb,max(0.0,aGlow));
// Negative glow marks lamps and their falloff, not always-on status lights.
vCol=vec4(ghost(mix(lit,uLamp,max(0.0,-aGlow)*uNight)),aCol.a*(aBorn<-100.0?1.0:min(1.0,g*4.0)));
vStripe=dot(aPos,vec3(4.0,5.0,-4.0));
float scanPhase=aGlow>=${FACTORY_SCAN_STILL}.0 ? 0.0 : fract(uTime * 0.45);
float trailProgress=aGlow>=${MOTION_TRAIL_STILL}.0 ? aGlow-${MOTION_TRAIL_STILL}.0 : aGlow-${MOTION_TRAIL}.0;
float trailPhase=trailStill ? 0.0 : fract(uTime * ${MOTION_TRAIL_SPEED});
vSurface=vec3(trail ? trailProgress-trailPhase : aPos.x * 2.0 + aPos.z * 0.8 - scanPhase,
  aPos.y * 12.0, trail ? 2.0 : scan ? 1.0 : 0.0);
gl_Position=uMVP*vec4(aPos.x,aPos.y*g,aPos.z,1.0);
}`;
const FRAGMENT = `precision mediump float;
varying vec4 vCol;
varying float vStripe;
varying vec3 vSurface;
uniform vec4 uHighlight;
${FACTORY_SCAN_GLSL}
${MOTION_TRAIL_GLSL}
void main(){
gl_FragColor=vCol;
if(vSurface.z>0.5&&vSurface.z<1.5) gl_FragColor.a*=factoryScan(vSurface.xy);
else if(vSurface.z>1.5){
  float beam=motionTrail(vSurface.x);
  gl_FragColor.rgb=mix(vCol.rgb,vec3(1.0),0.18+0.42*beam);
  gl_FragColor.a*=beam;
}
if(uHighlight.a>0.0){
  float stripe=1.0-smoothstep(0.08,0.22,abs(fract(vStripe)-0.5));
  gl_FragColor.rgb=mix(vCol.rgb,uHighlight.rgb,uHighlight.a*(0.24+0.36*stripe));
}
}`;
const SPRITE_VERTEX = `
attribute vec3 aPos;attribute vec2 aUV;attribute float aAlpha;uniform mat4 uMVP;varying vec2 vUV;varying float vA;
void main(){vUV=aUV;vA=aAlpha;gl_Position=uMVP*vec4(aPos,1.0);}`;
const SPRITE_FRAGMENT = `precision mediump float;uniform sampler2D uTex;varying vec2 vUV;varying float vA;
${GHOST}
void main(){vec4 t=texture2D(uTex,vUV);if(t.a<0.06)discard;gl_FragColor=vec4(ghost(t.rgb),t.a*vA);}`;
// Atlas cells, 8 per row: mascots, engine discs, then one Octicon sign per entry in SIGNS.
const ATLAS_CELL = 128, ATLAS_COLS = 8, ATLAS_SLOTS = [...AVATARS, ...ENGINES, ...Object.keys(SIGNS)];
const ATLAS_ROWS = Math.ceil(ATLAS_SLOTS.length / ATLAS_COLS);
// A feature's occupied (merged) and broken-out (closed) floors carry no sign; an unapproved open pull request shows
// that it blocks its building.
function signOf(e) {
  if (e.kind === "observatory") return null;
  if (e.houseType && e.state === "idle") return null;
  if (e.kind === "hall") return `run:${e.state === "pending" ? "queued" : e.state}`;
  if (e.kind === "agent" && e.lab && (e.state === "idle" || e.state === "running")) return `lab:${e.state}`;
  if (e.kind === "playbook" && e.state === "disabled") return `playbook:${e.action}`;
  if (e.kind === "issue" && e.closeReason === "not planned") return "issue:not-planned";
  if (e.kind === "pull" && e.stack?.conflict) return "pull:conflict";
  if (e.kind === "pull" && e.stack?.feature && (e.state === "merged" || e.state === "closed")) return null;
  if (e.kind === "pull" && e.stack?.blocked) return "pull:blocked";
  return `${e.kind}:${e.state}`;
}
// Height of the sign floating over a building: above the roof, crane or smoke stack. A floor's sign hangs beside it
// at mid-storey (signShift), except on the top floor, which carries the crane.
function signHeight(e, lot = null) {
  if (e.kind === "agent") return e.lab ? 1.32 : 1;
  if (e.kind === "deployment") return 1.4;
  if (e.kind === "run") return 0.86;
  if (e.kind === "pull" && e.stack?.feature) {
    const s = e.stack;
    if (s.floor < 0) return 0.35;
    if (!s.last) return (s.base + s.top) / 2;
    return s.top + (e.state === "merged" ? 0.3 : 0.78);
  }
  if (e.kind === "pull" && e.state === "open") return heightOf(e) + 0.78;
  return heightOf(e, lot) + 0.3;
}

const signShift = e => e.kind === "run" ? -0.08 : e.kind === "pull" && e.stack?.feature && !e.stack.last ? 0.6 : 0;

export { signShift, VERTEX, FRAGMENT, SPRITE_VERTEX, SPRITE_FRAGMENT, ATLAS_CELL, ATLAS_COLS, ATLAS_SLOTS, ATLAS_ROWS, signOf, signHeight };
