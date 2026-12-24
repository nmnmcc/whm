/**
 * A field of ten thousand blocks, one for each customer, which are all drawn at once. A wave of red goes over it, as the
 * days of renewal go over a year.
 */
import { Array, Order } from "effect";

type Vector = readonly [x: number, y: number, z: number];

const rows = 100;
export const all = rows * rows;

/** From one block to the next, and how wide each of them is. */
const step = 4;
const width = 3.2;

const vertices = `#version 300 es
in vec3 corner;
in vec3 normal;
in vec4 block; // x, z, height, and how many have come before
uniform mat4 view;
uniform float customers, wave;
out vec3 tone;
out float far, up, lit;
void main() {
  float grown = clamp((customers * 1.13 - block.w) / (60. + block.w * .12), 0., 1.);
  grown = 1. - pow(1. - grown, 3.);
  vec3 place = vec3(block.x + corner.x * ${width}, corner.y * block.z * grown, block.y + corner.z * ${width});
  gl_Position = grown > 0. ? view * vec4(place, 1.) : vec4(2., 2., 2., 1.);
  tone = vec3(max(normal.y, 0.), max(normal.x, 0.), max(-normal.z, 0.));
  up = corner.y;
  far = gl_Position.w;
  float away = block.x * .82 + block.y * .57 - wave;
  lit = exp(-away * away / 60.) * grown;
}`;

const fragments = `#version 300 es
precision mediump float;
in vec3 tone;
in float far, up, lit;
uniform float reach;
out vec4 colour;
void main() {
  vec3 grey = vec3(tone.x * .84 + tone.y * mix(.5, 1., up) + tone.z * mix(.03, .2, up));
  vec3 red = vec3(.89, .078, .102) * (tone.x + tone.y * .92 + tone.z * .5);
  float clear = pow(1. - clamp((far - 62.) / reach, 0., 1.), 2.);
  clear = mix(clear, sqrt(clear), clamp(lit, 0., 1.));
  colour = vec4(mix(vec3(.039), mix(grey, red, clamp(lit * 1.15, 0., 1.)), clear), 1.);
}`;

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (vector: Vector): Vector => {
  const length = Math.hypot(...vector);
  return [vector[0] / length, vector[1] / length, vector[2] / length];
};

/** The world as an eye sees it that looks at a point. */
const seenFrom = (eye: Vector, point: Vector) => {
  const ahead = unit([point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]);
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  // One column after the other.
  // oxfmt-ignore
  return new DOMMatrix([
    right[0], up[0], -ahead[0], 0,
    right[1], up[1], -ahead[1], 0,
    right[2], up[2], -ahead[2], 0,
    -dot(right, eye), -dot(up, eye), dot(ahead, eye), 1,
  ]);
};

/** What is far away becomes small. */
const lens = (angle: number, ratio: number) => {
  const [near, far] = [1, 900];
  const scale = 1 / Math.tan(angle / 2);
  // oxfmt-ignore
  return new DOMMatrix([
    scale / ratio, 0, 0, 0,
    0, scale, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);
};

/** Two triangles, each corner with where the face looks. */
const face = (normal: Vector, a: Vector, b: Vector, c: Vector, d: Vector) =>
  Array.flatMap([a, b, c, a, c, d], (corner) => Array.appendAll(corner, normal));

/** The faces of a block that can be seen from anywhere the eye goes: above, right, front and left. */
const faces = new Float32Array([
  ...face([0, 1, 0], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]),
  ...face([1, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]),
  ...face([0, 0, -1], [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]),
  ...face([-1, 0, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]),
]);

/** Where each block stands and how high it is. They come from the near ones to the far ones, though not in a line. */
const blocks = () => {
  let seed = 7;
  /** The same numbers every time, so that the field is always the same. */
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const places = Array.makeBy(all, (index) => {
    const row = Math.floor(index / rows);
    const column = index % rows;
    const x = (row - rows * 0.42) * step;
    const z = (column - 4) * step;
    return {
      x,
      z,
      height: (1 + ((row + 2 * column) % 4)) * 1.15,
      away: Math.hypot(x - 14, z - 34) * (0.75 + random() / 2),
    };
  });
  return new Float32Array(
    Array.flatMap(
      Array.sortWith(places, ({ away }) => away, Order.Number),
      ({ height, x, z }, before) => [x, z, height, before],
    ),
  );
};

const programIn = (gl: WebGL2RenderingContext) => {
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
  return gl.getProgramParameter(program, gl.LINK_STATUS) === true ? program : undefined;
};

/**
 * Prepares the field. What comes out draws it with so many customers, at a moment in seconds, which moves the wave and
 * the eye. Nothing comes out where the machine cannot draw it.
 */
export const field = (gl: WebGL2RenderingContext) => {
  const program = programIn(gl);
  if (program === undefined) return undefined;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.039, 0.039, 0.039, 1);

  /** Attributes that lie one behind the other. They change with every corner, or with every block. */
  const give = (values: Float32Array, sizes: ReadonlyArray<readonly [name: string, size: number]>, every: 0 | 1) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    const bytes = Float32Array.BYTES_PER_ELEMENT;
    const together = Array.reduce(sizes, 0, (sum, [, size]) => sum + size);
    let offset = 0;
    for (const [name, size] of sizes) {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, together * bytes, offset * bytes);
      gl.vertexAttribDivisor(at, every);
      offset += size;
    }
  };
  give(
    faces,
    [
      ["corner", 3],
      ["normal", 3],
    ],
    0,
  );
  give(blocks(), [["block", 4]], 1);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [view, customers, wave, reach] = [uniform("view"), uniform("customers"), uniform("wave"), uniform("reach")];

  return (count: number, seconds: number) => {
    const { drawingBufferHeight: height, drawingBufferWidth: across } = gl;
    const ratio = across / height;
    const isTall = ratio < 1;
    const drift = Math.sin(seconds * 0.06) * 5;
    gl.viewport(0, 0, across, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const seen = seenFrom([drift - 24, isTall ? 46 : 34, -34], [26 + drift / 2, isTall ? 33 : 29, 44]);
    gl.uniformMatrix4fv(
      view,
      false,
      lens(isTall ? 0.86 : 0.72, ratio)
        .multiply(seen)
        .toFloat32Array(),
    );
    gl.uniform1f(customers, count);
    gl.uniform1f(reach, isTall ? 210 : 190);
    gl.uniform1f(wave, ((seconds * 46) % 620) - 170);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, faces.length / 6, all);
  };
};
