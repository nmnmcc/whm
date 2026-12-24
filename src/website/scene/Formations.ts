/** What the blocks stand for on each screen. All formations are made of the same blocks. */
import { Array, Order } from "effect";

import { height, strokesOf } from "#components/Sign";

/** The middle of a block, how far it leans or how fast it goes, its size, and its tone. */
type Block = readonly [
  x: number,
  y: number,
  z: number,
  lean: number,
  width: number,
  height: number,
  depth: number,
  tone: number,
];

/** From black to white, a tone is a grey. This one is the red. */
const red = -1;
const light = 0.82;

export type Form = "sign" | "end" | "sea" | "gate" | "apart" | "docked" | "one" | "both" | "first" | "city" | "roads";

const grid = <A>(columns: number, rows: number, make: (column: number, row: number) => A) =>
  Array.flatten(Array.makeBy(columns, (column) => Array.makeBy(rows, (row) => make(column, row))));

/** The modules lie in rows of four, and one of them is red. */
const deep = 4;
const tones = [light, light, 0.03, light, 0.2] as const;
const toneOf = (module: number): number =>
  module === 12 ? red : (tones[(module * 3 + (module % deep)) % tones.length] ?? light);
/** Whether words on a module have to be white. */
export const isDark = (module: number): boolean => toneOf(module) < 0.1;

/** From one module to the next. */
const pace = 5.2;
const columnsOf = (modules: number) => Math.ceil(modules / deep);
/** Where the middle of a module is. */
export const placeOf = (module: number, modules: number): readonly [x: number, z: number] => [
  ((columnsOf(modules) - 1) / 2 - Math.floor(module / deep)) * pace,
  ((deep - 1) / 2 - (module % deep)) * pace,
];

/** From the middle of one road to that of the next. */
export const roadPace = 20;

/** Chance that is the same each time, so that a formation always looks as it did. */
const chanceFrom = (seed: number) => {
  let last = seed;
  return () => {
    last = (last * 16_807) % 2_147_483_647;
    return last / 2_147_483_647;
  };
};

/** How many blocks there are, and how fine what is made of them is. A small screen shows fewer, and they are larger. */
const sizes = {
  large: { count: 10_000, scale: 1, fine: 8, lanes: 20 },
  small: { count: 6000, scale: 0.75, fine: 6, lanes: 14 },
};

/** How many blocks of a module lie on each other. */
const layers = 3;

/** What the page tells of: how many connections there are, and how many pages a second each side of the comparison makes. */
export interface Told {
  readonly modules: number;
  readonly speeds: ReadonlyArray<number>;
}

interface Material extends Told {
  readonly count: number;
  readonly scale: number;
  /** How many rods the sign has to a unit. */
  readonly fine: number;
  /** How many blocks a module is wide. */
  readonly side: number;
  /** In how many lanes something goes along a road. */
  readonly lanes: number;
  readonly chance: () => number;
}

/** The sign of wsctl, made of rods that lie towards the eye. */
const sign = (tone: number, { chance, fine }: Material) =>
  Array.flatMap(strokesOf("large"), ({ above, below, width }) => {
    const lean = (below - above) / height;
    return grid(width * fine, height * fine, (across, up): Block => {
      const y = (up + 0.5) / fine;
      const x = 9 - below + lean * y - (across + 0.5) / fine;
      return [x, y, (chance() - 0.5) * 0.16, lean, 0.94 / fine, 1 / fine, 4, tone];
    });
  });

/** A sea of black blocks, of which few are red. */
const sea = ({ chance, count, scale }: Material) => {
  const columns = Math.round(125 * scale);
  const rows = Math.round(count / columns);
  const step = 0.8 / scale;
  const width = 0.76 / scale;
  return grid(columns, rows, (column, row): Block => {
    const tone = chance() < 0.006 ? red : 0.05 + chance() * 0.02;
    return [(column - columns / 2) * step, 0, (row - rows * 0.3) * step, 0, width, 5, width, tone];
  });
};

const isClosed = (lane: number, level: number) => (lane * 7 + level * 5) % 11 < 4;
/** An opening is two blocks wide, and there are two between it and the next. */
const isOpening = (at: number) => at % 4 === 1 || at % 4 === 2;

/**
 * A wall with openings, each at the end of a lane. White blocks go through, which are what is booked. The red ones come
 * in lanes that have no opening, and stand before the wall.
 */
const gate = ({ chance }: Material) => {
  const [deepest, highest] = [11, 6];
  const cell = 0.7;
  const wall = grid(deepest * 4 + 4, highest * 4 + 2, (i, j) => {
    const [z, y] = [Math.floor((i - 2) / 4), Math.floor((j - 1) / 4)];
    const isInside = z >= 0 && z < deepest && y >= 0 && y < highest && isOpening(i - 2) && isOpening(j - 1);
    return isInside && !isClosed(z, y)
      ? []
      : Array.map([-0.5, 0.5], (layer): Block => [
          layer * cell,
          (j + 0.5) * cell,
          (i - deepest * 2 - 1.5) * cell,
          0,
          0.68,
          0.68,
          0.68,
          0.045,
        ]);
  });
  const lanes = grid(deepest, highest, (lane, level): ReadonlyArray<Block> => {
    const y = (level * 4 + 3) * cell;
    const z = (lane * 4 + 2.5 - deepest * 2) * cell;
    const speed = 7 + chance() * 6;
    if (!isClosed(lane, level)) {
      const each = 38;
      return Array.makeBy(each, (index): Block => [
        -46 + (index * 92) / each + chance() * 1.4,
        y,
        z,
        speed,
        0.7 + chance() * 0.7,
        0.62,
        0.62,
        0.86,
      ]);
    }
    const [, waiting] = Array.mapAccum(Array.range(1, Math.ceil(4 + chance() * 22)), -0.75, (x) => {
      const length = 0.7 + chance() * 1.1;
      const block: Block = [
        x - length / 2,
        y + (chance() - 0.5) * 0.2,
        z + (chance() - 0.5) * 0.2,
        0,
        length * 0.94,
        0.8,
        0.8,
        red,
      ];
      return [x - length, block];
    });
    return waiting;
  });
  return [...Array.flatten(wall), ...Array.flatten(lanes)];
};

/** One module for each connection over a board, still apart from it or docked to it. */
const modulesOn = (isDocked: boolean, { count, modules, side }: Material) => {
  const cube = 5 / side;
  const lift = 0.62;
  const laid = Array.flatten(
    Array.makeBy(modules, (module) => {
      const [x, z] = placeOf(module, modules);
      const above = 1.4 + 3.5 + ((module * 5) % 7) * 1.7 + (module % deep) * 0.6;
      return Array.flatten(
        grid(side, side, (across, along) =>
          Array.makeBy(layers, (up): Block => [
            x + (across - (side - 1) / 2) * cube,
            (isDocked ? 1.35 : above) + up * lift,
            z + (along - (side - 1) / 2) * cube,
            0,
            cube * 1.002,
            lift * 0.97,
            cube * 1.002,
            toneOf(module),
          ]),
        ),
      );
    }),
  );
  const rest = count - laid.length;
  const columns = Math.floor(Math.sqrt(rest * 1.75));
  const rows = Math.floor(rest / columns);
  const [width, depth] = [(columnsOf(modules) * pace + 1.6) / columns, (deep * pace + 1.8) / rows];
  const board = grid(columns, rows, (column, row): Block => [
    (column - (columns - 1) / 2) * width,
    0.5,
    (row - (rows - 1) / 2) * depth,
    0,
    width * 0.96,
    1,
    depth * 0.96,
    0.02,
  ]);
  return [...laid, ...board];
};

/** The old system, which never moves, and a red copy of it beside it if somebody rehearses the move. */
const estate = (isRehearsed: boolean, { count }: Material) => {
  const side = Math.floor(Math.cbrt(count / 11) * 1.9);
  const cell = 0.72;
  const towers = grid(side, side, (x, z) => {
    const inward = (Math.min(x, z, side - 1 - x, side - 1 - z) / side) * 2;
    const swell = (Math.sin(x * 1.7 + z * 0.6) * 0.5 + 0.5) * 6 * (inward + 0.35);
    const isTower = (x * 7 + z * 13) % 5 === 0;
    return Array.makeBy(1 + Math.floor(swell + (isTower ? 7 * inward + 3 : 0)), (y) => ({ x, y, z }));
  });
  const old = Array.map(Array.take(Array.flatten(towers), Math.floor(count / 2)), ({ x, y, z }): Block => [
    (x - side / 2 + 0.5) * cell - 10,
    (y + 0.5) * cell,
    (z - side / 2 + 0.5) * cell,
    0,
    0.68,
    0.68,
    0.68,
    light,
  ]);
  const copy = Array.map(old, ([x, y, z]): Block =>
    isRehearsed ? [x + 20, y, z, 0, 0.68, 0.68, 0.68, red] : [x, y, z, 0, 0, 0, 0, red],
  );
  return [...old, ...copy];
};

/** A city with one block for each customer. In the beginning only the nearest of them stand. */
const city = (isBegun: boolean, { chance, count }: Material) => {
  const side = Math.floor(Math.sqrt(count));
  const cells = grid(side, side, (column, row) => {
    const [x, z] = [(column - side * 0.45) * 4, (row - 4) * 4];
    const isTower = chance() < 0.04 && Math.hypot(x + 15, z + 12) > 42;
    const tall = (1 + ((column + 2 * row) % 4)) * 1.3 * (isTower ? 2.6 : 1);
    return { x, z, tall, away: Math.hypot(x - 10, z - 26) * (0.8 + chance() * 0.4) };
  });
  return Array.map(
    Array.sortWith(cells, ({ away }) => away, Order.Number),
    ({ tall, x, z }, index): Block => {
      const stands = isBegun || index < 14 ? tall : 0;
      return [x, stands / 2, z, 0, 3.2, stands, 3.2, 0.8];
    },
  );
};

/** One road for each side of the comparison. What goes there is as fast as the pages come. */
const roads = ({ chance, count, lanes, speeds }: Material) =>
  Array.flatten(
    Array.map(speeds, (speed, road) =>
      Array.makeBy(Math.floor(count / speeds.length), (index): Block => {
        const lane = index % (lanes * 3);
        const isFirst = road === 0;
        return [
          chance() * 160 - 80,
          Math.floor(lane / lanes) * 0.62 + 0.4,
          (((lane % lanes) + 0.5) * 12) / lanes + road * roadPace - 6,
          -speed * 0.2,
          isFirst ? 2.4 : 0.8,
          0.42,
          0.44,
          isFirst ? red : 0.62,
        ];
      }),
    ),
  );

const shapes: Readonly<Record<Form, (material: Material) => ReadonlyArray<Block>>> = {
  sign: (material) => sign(red, material),
  end: (material) => sign(0.86, material),
  sea,
  gate,
  apart: (material) => modulesOn(false, material),
  docked: (material) => modulesOn(true, material),
  one: (material) => estate(false, material),
  both: (material) => estate(true, material),
  first: (material) => city(false, material),
  city: (material) => city(true, material),
  roads,
};

/** The blocks, whose formations are only made once they are asked for. */
export const blocksOf = (size: keyof typeof sizes, told: Told) => {
  const { count, ...rest } = sizes[size];
  // As wide as they can be so that a tenth of the blocks is left for the board, however many modules there are.
  const side = Math.floor(Math.sqrt((count * 0.9) / (told.modules * layers)));
  const chance = chanceFrom(11);
  return {
    count,
    /** How many modules could be made of all blocks. Those of one module go together. */
    groups: count / (side * side * layers),
    /** Three numbers of chance for each block, and its rank. */
    chances: Float32Array.from(
      Array.flatten(Array.makeBy(count, (index) => [chance(), chance(), chance(), index / count])),
    ),
    formation: (form: Form): Float32Array<ArrayBuffer> => {
      const material = { ...told, ...rest, count, side, chance: chanceFrom(7) };
      const used = shapes[form](material);
      // Those that it has no use for wait unseen beside others.
      const unseen = Array.map(Array.range(used.length, count), () => {
        const [x, y, z] = used[Math.floor(material.chance() * used.length)] ?? [0, 0, 0];
        return [x, y, z, 0, 0, 0, 0, light];
      });
      return Float32Array.from(Array.flatten(Array.take([...used, ...unseen], count)));
    },
  };
};
