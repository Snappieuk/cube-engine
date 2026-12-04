// The shaders for the room view. The first visual shows the mapping itself. The others are functions of direction:
// which way you are looking from where you stand. That is how Engine³ fills a room, so the page does the same.

import { ROOM } from './room-geometry.js';

export const VERTEX_SHADER = /* glsl */ `
attribute vec3 aPosition;      // where the corner is now, at the current fold
attribute vec3 aFoldedPosition; // where it is in the finished room, which decides what it shows
uniform mat4 uViewProjection;
varying vec3 vRoomPosition;
void main() {
  vRoomPosition = aFoldedPosition;
  gl_Position = uViewProjection * vec4(aPosition, 1.0);
}`;

export const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
varying vec3 vRoomPosition;
uniform vec3 uViewer;
uniform float uTime;
uniform float uVisual;      // the visual showing
uniform float uNextVisual;  // the one fading in
uniform float uBlend;       // 0 = uVisual, 1 = uNextVisual
uniform int uDrawLine;      // 1 while drawing a surface's outline
uniform vec3 uLineColour;

const float TAU = 6.2831853;
const float LINE_WIDTH = 0.006; // half the width of a drawn line, in room units
const vec3 ROOM = vec3(${ROOM.width.toFixed(2)}, ${ROOM.height.toFixed(2)}, ${ROOM.depth.toFixed(2)}); // width, height, depth

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x), mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
}
// longitude and latitude of a direction, with straight ahead (the back wall) at 0, 0
vec2 lonLat(vec3 dir) { return vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0))); }
float gridLine(float value, float width) { return smoothstep(0.5 - width, 0.5, abs(fract(value) - 0.5)); }

vec3 stars(vec3 dir) {
  vec2 grid = lonLat(dir) * 38.0;
  vec2 cell = floor(grid);
  float seed = hash(cell);
  vec2 offset = fract(grid) - 0.5 - (vec2(hash(cell + 1.0), hash(cell + 2.0)) - 0.5) * 0.6;
  float star = smoothstep(0.07, 0.0, length(offset)) * step(0.9, seed);
  return vec3(star * (0.6 + 0.4 * sin(uTime * 2.0 + seed * 40.0)));
}

vec3 aurora(vec3 dir) {
  vec2 ll = lonLat(dir);
  vec3 colour = vec3(0.016, 0.018, 0.045) + stars(dir);
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    float along = ll.x * 2.0 + layer * 1.7;
    float base = 0.2 + 0.12 * sin(along * 1.3 + uTime * 0.3 + layer) + 0.1 * noise(vec2(along * 2.0, uTime * 0.2 + layer));
    float height = ll.y - base;
    float curtain = smoothstep(0.0, 0.05, height) * smoothstep(0.6, 0.0, height) * (0.45 + 0.55 * noise(vec2(along * 14.0, uTime * 0.4)));
    colour += mix(vec3(0.09, 0.88, 0.63), vec3(0.48, 0.18, 0.97), clamp(height * 2.5, 0.0, 1.0)) * curtain * 0.55;
  }
  return colour;
}

vec3 tunnel(vec3 dir) {
  float radius = length(dir.xy) + 0.001;
  float distanceAway = 0.6 / radius + uTime * 0.8;
  float angle = atan(dir.y, dir.x) / TAU;
  float rings = gridLine(distanceAway, 0.07);
  float spokes = gridLine(angle * 16.0, 0.03);
  float nearness = clamp(radius * 1.6, 0.0, 1.0);
  vec3 glow = mix(vec3(0.15, 0.4, 1.0), vec3(0.6, 0.9, 1.0), rings);
  return glow * (rings + spokes * 0.5) * nearness + vec3(0.0, 0.01, 0.03);
}

vec3 horizonGrid(vec3 dir) {
  vec3 amber = vec3(0.88, 0.72, 0.29);
  vec3 colour = vec3(0.02) + amber * exp(-abs(dir.y) * 9.0) * 0.45;
  if (abs(dir.y) > 0.01) {
    vec2 plane = dir.xz / abs(dir.y);
    plane.y += uTime * 0.6 * sign(dir.y);
    float lines = max(gridLine(plane.x, 0.04), gridLine(plane.y, 0.04));
    colour += amber * lines * exp(-length(dir.xz / abs(dir.y)) * 0.16);
  }
  return colour;
}

vec3 ocean(vec3 dir) {
  vec3 sunDirection = normalize(vec3(0.0, 0.1, -1.0));
  float towardsSun = max(dot(dir, sunDirection), 0.0);
  vec3 sky = mix(vec3(0.95, 0.45, 0.18), vec3(0.07, 0.06, 0.2), smoothstep(-0.02, 0.55, dir.y));
  sky += vec3(1.0, 0.75, 0.4) * (pow(towardsSun, 24.0) * 0.6 + smoothstep(0.9975, 0.9985, towardsSun));
  if (dir.y > 0.0) return sky;
  vec2 water = dir.xz / -dir.y;
  float ripple = noise(vec2(water.x * 3.0, water.y * 9.0 + uTime * 1.2));
  float glitter = exp(-abs(lonLat(dir).x) * 5.0) * smoothstep(0.35, 0.8, ripple);
  vec3 sea = mix(vec3(0.03, 0.05, 0.12), vec3(0.3, 0.16, 0.14), exp(dir.y * 6.0));
  return sea + vec3(1.0, 0.6, 0.3) * glitter * 0.8;
}

// the test picture from the app's room check: sky above the horizon, ground below, a line every 15 degrees
vec3 roomCheck(vec3 dir) {
  vec2 ll = lonLat(dir) / TAU * 24.0;
  vec3 colour = dir.y > 0.0 ? vec3(0.16, 0.3, 0.62) : vec3(0.27, 0.2, 0.13);
  float lines = max(gridLine(ll.x, 0.03), gridLine(ll.y, 0.03));
  float horizon = smoothstep(0.012, 0.0, abs(dir.y));
  return mix(colour, vec3(0.92), max(lines * 0.7, horizon));
}

// The mapping picture: a grid on every surface, lines that run round the three walls as one strip, and a box
// sliding along that strip over the corners. It shows the walls, floor and ceiling being one canvas.
vec3 mapping(vec3 position) {
  vec3 amber = vec3(0.88, 0.72, 0.29);
  vec3 colour = vec3(0.022);
  bool onFloorOrCeiling = position.y < 0.001 || position.y > ROOM.y - 0.001;
  if (onFloorOrCeiling) {
    float grid = max(gridLine(position.x * 8.0, 0.02), gridLine(position.z * 8.0, 0.02));
    colour += vec3(0.085) * grid;
    for (int i = 0; i < 5; i++) {
      float lineX = (float(i) - 2.0) * 0.36 + 0.07 * sin(position.z * 6.0 + uTime * 1.4 + float(i));
      colour += vec3(0.5) * smoothstep(LINE_WIDTH, 0.0, abs(position.x - lineX));
    }
    return colour;
  }
  // how far along the wall strip this point is: left wall, then back wall, then right wall
  float along = position.z < 0.001 ? ROOM.z + position.x + ROOM.x * 0.5 : (position.x < 0.0 ? ROOM.z - position.z : ROOM.z + ROOM.x + position.z);
  float stripLength = ROOM.x + 2.0 * ROOM.z;
  float grid = max(gridLine(along * 8.0, 0.02), gridLine(position.y * 8.0, 0.02));
  colour += vec3(0.085) * grid;
  for (int i = 0; i < 8; i++) {
    float lineY = mod(float(i) * 0.15 + uTime * 0.05, ROOM.y) + 0.04 * sin(along * 5.0 + uTime * 1.3 + float(i) * 1.7);
    vec3 lineColour = i == 1 || i == 5 ? amber : vec3(0.7);
    colour += lineColour * smoothstep(LINE_WIDTH, 0.0, abs(position.y - lineY));
  }
  vec2 boxSize = vec2(0.55, 0.45);
  vec2 inBox = vec2(along - mod(uTime * 0.28, stripLength - boxSize.x), position.y - 0.38) / boxSize;
  if (inBox.x > 0.0 && inBox.x < 1.0 && inBox.y > 0.0 && inBox.y < 1.0) {
    vec2 edge = min(inBox, 1.0 - inBox) * boxSize;
    colour = mix(colour + amber * 0.08, amber, smoothstep(LINE_WIDTH * 1.2, LINE_WIDTH * 0.4, min(edge.x, edge.y)));
  }
  return colour;
}

vec3 visual(float which, vec3 dir) {
  if (which < 0.5) return mapping(vRoomPosition);
  if (which < 1.5) return aurora(dir);
  if (which < 2.5) return tunnel(dir);
  if (which < 3.5) return horizonGrid(dir);
  if (which < 4.5) return ocean(dir);
  return roomCheck(dir);
}

void main() {
  if (uDrawLine == 1) { gl_FragColor = vec4(uLineColour, 1.0); return; }
  vec3 dir = normalize(vRoomPosition - uViewer);
  vec3 colour = visual(uVisual, dir);
  if (uBlend > 0.0) colour = mix(colour, visual(uNextVisual, dir), uBlend);
  gl_FragColor = vec4(colour, 1.0);
}`;

/** The visuals, in the order the fragment shader numbers them. */
export const VISUALS = ['Mapping', 'Aurora', 'Tunnel', 'Grid', 'Ocean', 'Room check'];
