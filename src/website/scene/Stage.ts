/**
 * The stage: some thousand blocks that are lit as in a studio and pass from one formation to the next. All of them are
 * drawn at once, first as the lamp sees them for the shadows, then as the eye does, and once more upside down for the
 * floor that mirrors them.
 */
import { Array, Number, Record } from "effect";

import type { blocksOf, Form } from "./Formations.ts";
import { lens, parallel, type Quad, seenFrom, unit, type Vector } from "./Space.ts";
import type { Moment } from "./Way.ts";

const blockVertices = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 place0; // the middle, and how far a block leans or how fast it goes
layout(location = 3) in vec4 shape0; // the size and the tone
layout(location = 4) in vec4 place1;
layout(location = 5) in vec4 shape1;
layout(location = 6) in vec4 chance; // three numbers of chance, and the rank
uniform mat4 view;
uniform float mixing, time, wild, groups, mirrored;
uniform vec4 touch; // where the pointer meets the blocks, and how hard
uniform vec4 wave0, wave1;
uniform float way0, way1, band0, band1;
out vec3 at, face, local, size;
out vec4 paint;

vec3 moved(vec4 place, float way, vec4 wave, out float lean, out float whole) {
  vec3 p = place.xyz;
  lean = way > 0. ? 0. : place.w;
  whole = 1.;
  if (way > 0. && place.w != 0.) {
    p.x = mod(p.x + way + place.w * time, 2. * way) - way;
    whole = smoothstep(0., 6., p.x + way) * smoothstep(0., 6., way - p.x);
  }
  float swell = sin(p.x * .31 + time * .9 + p.y * .22) * .5 + sin(p.z * .27 - time * .7 + p.x * .13) * .35
    + sin(p.y * .75 + p.x * .5 - time * 1.3) * .3;
  vec3 aside = p - touch.xyz;
  aside -= wave.xyz * dot(aside, wave.xyz);
  float far = length(aside);
  float ripple = exp(-far * far / 7.) * 2.4 - .5 * sin(far * 1.6 - time * 5.) * exp(-far * .32);
  return p + wave.xyz * (swell * wave.w + touch.w * ripple);
}

mat3 turned(vec3 n, float angle) {
  float c = cos(angle), s = sin(angle), k = 1. - c;
  return mat3(
    n.x * n.x * k + c, n.x * n.y * k + n.z * s, n.x * n.z * k - n.y * s,
    n.x * n.y * k - n.z * s, n.y * n.y * k + c, n.y * n.z * k + n.x * s,
    n.x * n.z * k + n.y * s, n.y * n.z * k - n.x * s, n.z * n.z * k + c
  );
}

/** The colour, and how red it is. */
vec4 painted(float tone, vec4 place, float band) {
  float d = place.x * .82 + place.z * .57 - mod(time * 40., 520.) + 130.;
  float redness = tone < 0. ? 1. : band * exp(-d * d / 50.);
  return vec4(mix(vec3(max(tone, 0.)), vec3(.77, .006, .012), redness), redness > 0. ? 1. : 0.);
}

void main() {
  float begins = groups > 0. ? floor(chance.w * groups) / groups * 1.2 : 0.;
  float t = groups > 0. ? (mixing * 1.55 - begins) / .35 : mixing * 1.55 - chance.x * .3 - chance.w * .25;
  t = smoothstep(0., 1., t);
  float lean0, lean1, whole0, whole1;
  vec3 from = moved(place0, way0, wave0, lean0, whole0), to = moved(place1, way1, wave1, lean1, whole1);
  // Who stays where they were does not fly.
  float flight = sin(3.14159 * t) * smoothstep(.02, .6, distance(from, to)) * wild;
  vec3 middle = mix(from, to, t) + vec3(chance.y - .5, chance.z * .6, chance.x - .5) * flight * 9.;
  mat3 turn = turned(normalize(chance.xyz - .49), flight * (chance.z * 4. + 1.));
  float lean = mix(lean0, lean1, t);
  size = mix(shape0.xyz * whole0, shape1.xyz * whole1, t);
  vec3 off = (corner - .5) * size;
  off.x += lean * off.y;
  local = corner;
  at = middle + turn * off;
  face = normalize(turn * vec3(normal.x, normal.y - lean * normal.x, normal.z));
  paint = mix(painted(shape0.w, place0, band0), painted(shape1.w, place1, band1), smoothstep(.42, .58, t));
  if (mirrored > .5) {
    at.y = -at.y;
    face.y = -face.y;
  }
  gl_Position = size.x * size.y * size.z < 1e-7 ? vec4(2., 2., 2., 1.) : view * vec4(at, 1.);
}`;

/** The shadow of the lamp keeps only how far away things are. */
const shadowFragments = `#version 300 es
precision highp float;
void main() {}`;

/** A grain that keeps soft shades from standing in stripes. */
const grain = `
float grain(vec2 seed) { return fract(sin(dot(gl_FragCoord.xy, seed)) * 43758.5453); }`;

const shadows = `
uniform highp sampler2D dark;
uniform mat4 lampView;
uniform float texel;
/** How much of the light of the lamp comes to a point: nine places around it say whether something is before it. */
float litAt(vec3 p, vec3 n) {
  vec3 s = (lampView * vec4(p + n * .12, 1.)).xyz * .5 + .5;
  if (any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return 1.;
  float angle = grain(vec2(12.9898, 78.233)) * 6.283, sum = 0.;
  for (int i = 0; i < 9; i++) {
    float f = float(i), r = sqrt((f + .5) / 9.) * 2.6 * texel, a = f * 2.4 + angle;
    sum += step(s.z - .0016, texture(dark, s.xy + vec2(cos(a), sin(a)) * r).r);
  }
  return sum / 9.;
}`;

const blockFragments = `#version 300 es
precision highp float;
in vec3 at, face, local, size;
in vec4 paint;
uniform vec3 eye, ground, lamp;
uniform float haze, mirrored;
out vec4 colour;
${grain}${shadows}
/** A lamp in the form of a rectangle, as the blocks mirror it. */
float softbox(vec3 ray, vec3 to, vec3 up, vec2 half_) {
  float k = dot(ray, to);
  if (k <= 0.) return 0.;
  vec2 q = vec2(dot(ray, up), dot(ray, cross(to, up))) / k;
  vec2 s = smoothstep(half_ + .16, half_ - .16, abs(q));
  return s.x * s.y;
}
float studio(vec3 ray) {
  return .05 + .06 * max(ray.y, 0.)
    + 2.4 * softbox(ray, normalize(vec3(-.55, .75, -.35)), normalize(vec3(.8, .6, 0.)), vec2(.5, .3))
    + 1.3 * softbox(ray, normalize(vec3(.95, .22, -.1)), vec3(0., 1., 0.), vec2(.9, .16))
    + .7 * softbox(ray, normalize(vec3(-.2, .3, -1.)), vec3(1., 0., 0.), vec2(1.4, .07));
}
void main() {
  if (mirrored > .5 ? at.y > 0. : at.y < -.02) discard;
  vec3 v = normalize(eye - at);
  // The edges are broken a little, so that they catch the light.
  vec3 near = min(local, 1. - local) * size;
  float edge = min(min(size.x, size.y), size.z) * .1 + .004;
  vec3 lean = (1. - step(near, vec3(.0005))) * sign(local - .5) * smoothstep(edge, 0., near) * .55;
  vec3 n = normalize(normalize(face) + lean);
  float lit = litAt(at, face);
  float gleam = .045 + .955 * pow(1. - max(dot(n, v), 0.), 5.);
  float light = max(dot(n, lamp), 0.) * lit * 3.1 + .045 + .1 * max(n.y, 0.)
    + .1 * max(dot(n, normalize(vec3(.8, .1, -.4))), 0.);
  vec3 c = paint.rgb * light
    + studio(reflect(-v, n)) * (gleam + .045) * mix(.35, 1., lit) * mix(vec3(1.), vec3(1., .8, .78), paint.a);
  // As film takes it, and then as a screen shows it.
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  c = mix(ground, c, exp(-pow(length(eye - at) / haze, 2.6)));
  colour = vec4(c + (grain(vec2(41.3, 289.1)) - .5) * .022, 1.);
}`;

const floorVertices = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec3 eye;
out vec3 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) - .5;
  at = vec3(corner.x * 900. + eye.x, 0., corner.y * 900. + eye.z);
  gl_Position = view * vec4(at, 1.);
}`;

const floorFragments = `#version 300 es
precision highp float;
in vec3 at;
uniform vec3 eye, ground;
uniform float haze, mirror;
out vec4 colour;
${grain}${shadows}
void main() {
  float steep = max(normalize(eye - at).y, 0.), clear = exp(-pow(length(eye - at) / haze, 2.));
  float lit = litAt(at, vec3(0., 1., 0.));
  vec3 c = ground * mix(1., .35 + .65 * lit, clear * .9) + (1. - ground) * .035 * clear * lit;
  // What is upside down below it shines through.
  float through = mirror * (.35 + .65 * pow(1. - steep, 3.)) * clear;
  colour = vec4(c + (grain(vec2(41.3, 289.1)) - .5) * .018, 1. - through);
}`;

/** The six faces of a block, whose corners go round against the clock for whoever sees them. */
const faces: ReadonlyArray<readonly [normal: Vector, ...corners: readonly [Vector, Vector, Vector, Vector]]> = [
  [
    [0, 1, 0],
    [0, 1, 0],
    [0, 1, 1],
    [1, 1, 1],
    [1, 1, 0],
  ],
  [
    [0, -1, 0],
    [0, 0, 0],
    [1, 0, 0],
    [1, 0, 1],
    [0, 0, 1],
  ],
  [
    [1, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
    [1, 0, 1],
  ],
  [
    [-1, 0, 0],
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, 1],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ],
  [
    [0, 0, -1],
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 0],
  ],
];
const corners = Float32Array.from(
  Array.flatten(Array.flatMap(faces, ([normal, ...around]) => Array.map(around, (corner) => [...corner, ...normal]))),
);
/** Two triangles for each face. */
const triangles = Uint16Array.from(
  Array.flatten(Array.map(faces, (_, face) => Array.map([0, 1, 2, 0, 2, 3], (corner) => face * 4 + corner))),
);

const bytes = Float32Array.BYTES_PER_ELEMENT;

const compiled = (gl: WebGL2RenderingContext, vertices: string, fragments: string) => {
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertices],
    [gl.FRAGMENT_SHADER, fragments],
  ] as const) {
    const shader = gl.createShader(kind);
    if (shader === null) return undefined;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
};

type Value = number | Vector | Quad | DOMMatrix;

/** Answers how to use a program with values for what it asks, by name. What it does not ask is left out. */
const using = (gl: WebGL2RenderingContext, program: WebGLProgram) => {
  const places = new Map<string, WebGLUniformLocation | null>();
  return (values: Readonly<Record<string, Value>>) => {
    gl.useProgram(program);
    for (const [name, value] of Record.toEntries(values)) {
      const known = places.get(name);
      const place = known === undefined ? gl.getUniformLocation(program, name) : known;
      if (known === undefined) places.set(name, place);
      if (typeof value === "number") gl.uniform1f(place, value);
      else if (value instanceof DOMMatrix) gl.uniformMatrix4fv(place, false, value.toFloat32Array());
      else if (value.length === 3) gl.uniform3f(place, ...value);
      else gl.uniform4f(place, ...value);
    }
  };
};

/** What the eye sees at a moment, for the blocks and for what is laid on them. */
export const viewOf = ({ angle, eye, look, shift }: Moment, ratio: number): DOMMatrix =>
  lens(angle, ratio, shift).multiply(seenFrom(eye, look));

/**
 * Prepares the stage. What comes out draws a moment, with the place where a pointer meets the blocks and how hard it
 * does. Nothing comes out where the machine cannot draw it.
 */
export const stageFor = (
  gl: WebGL2RenderingContext,
  blocks: ReturnType<typeof blocksOf>,
  /** How finely the shadows are drawn. */
  fine: number,
) => {
  const [block, shadow, floor] = [
    compiled(gl, blockVertices, blockFragments),
    compiled(gl, blockVertices, shadowFragments),
    compiled(gl, floorVertices, floorFragments),
  ];
  if (block === undefined || shadow === undefined || floor === undefined) return undefined;
  // Asked only now, as they are made side by side until then.
  if (!Array.every([block, shadow, floor], (program) => gl.getProgramParameter(program, gl.LINK_STATUS) === true))
    return undefined;
  const [drawBlocks, drawShadow, drawFloor] = [using(gl, block), using(gl, shadow), using(gl, floor)];

  const filled = (values: Float32Array<ArrayBuffer>) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    return buffer;
  };
  /** Attributes that lie one behind the other in the buffer that was bound last, and change with each block or corner. */
  const read = (first: number, sizes: readonly [number, ...ReadonlyArray<number>], isOfBlock: boolean) => {
    const together = Number.sumAll(sizes);
    let offset = 0;
    for (const [index, size] of sizes.entries()) {
      gl.enableVertexAttribArray(first + index);
      gl.vertexAttribPointer(first + index, size, gl.FLOAT, false, together * bytes, offset * bytes);
      gl.vertexAttribDivisor(first + index, isOfBlock ? 1 : 0);
      offset += size;
    }
  };

  const ofBlocks = gl.createVertexArray();
  const ofFloor = gl.createVertexArray();
  gl.bindVertexArray(ofBlocks);
  filled(corners);
  read(0, [3, 3], false);
  filled(blocks.chances);
  read(6, [4], true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);

  const formations = new Map<Form, WebGLBuffer>();
  const buffered = (form: Form) => {
    const made = formations.get(form) ?? filled(blocks.formation(form));
    formations.set(form, made);
    return made;
  };
  const drawAll = () => {
    gl.drawElementsInstanced(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0, blocks.count);
  };

  const dark = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, dark);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, fine, fine);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shades = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shades);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dark, 0);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const draw = (moment: Moment, view: DOMMatrix, touch: Quad) => {
    const { from, ground, look, mirror, reach, to } = moment;
    const { drawingBufferHeight: height, drawingBufferWidth: width } = gl;
    const lamp = unit(moment.lamp);
    const above = 2 * reach;
    const lampView = parallel(reach).multiply(
      seenFrom([look[0] + lamp[0] * above, look[1] + lamp[1] * above, look[2] + lamp[2] * above], look),
    );
    const common = {
      mixing: moment.mixing,
      time: moment.seconds,
      wild: moment.wild,
      groups: { chance: 0, modules: blocks.groups, blocks: blocks.count }[moment.turn],
      touch,
      wave0: from.wave,
      wave1: to.wave,
      way0: from.way,
      way1: to.way,
      band0: from.band,
      band1: to.band,
      eye: moment.eye,
      haze: moment.haze,
      texel: 1 / fine,
      mirrored: 0,
      ground,
      mirror,
      lamp,
      lampView,
      view,
    };

    gl.bindVertexArray(ofBlocks);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffered(from.form));
    read(2, [4, 4], true);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffered(to.form));
    read(4, [4, 4], true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, shades);
    gl.viewport(0, 0, fine, fine);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    drawShadow({ ...common, view: lampView });
    drawAll();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(...ground, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawBlocks(common);
    drawAll();
    if (mirror > 0.01) {
      // Upside down, the corners of a block go round the other way.
      gl.frontFace(gl.CW);
      drawBlocks({ ...common, mirrored: 1 });
      drawAll();
      gl.frontFace(gl.CCW);
    }

    gl.bindVertexArray(ofFloor);
    gl.enable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    drawFloor(common);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  };

  return { draw, prepare: buffered };
};
