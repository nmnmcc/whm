/** Divides what is printed among pages. */
import { Array, Number, Struct } from "effect";

/** Something that stays on one page. */
export interface Block {
  readonly height: number;
  readonly draw: (top: number) => void;
}

/** Blocks that stay together if they fit on one page. */
export interface Group {
  readonly blocks: ReadonlyArray<Block>;
  /** Stands on top of every further page that the group is on, such as the head of a table. */
  readonly head?: Block;
  /** Whether the group begins with the head itself. */
  readonly isHeaded?: boolean;
}

export interface Place {
  readonly page: number;
  readonly top: number;
}
export interface Placed extends Place {
  readonly block: Block;
}

export const totalOf = (blocks: ReadonlyArray<Block>): number => Number.sumAll(Array.map(blocks, Struct.get("height")));

/** Makes one block of several. */
export const joined = (blocks: ReadonlyArray<Block>): Block => ({
  height: totalOf(blocks),
  draw: (top) => {
    Array.mapAccum(blocks, top, (at, block) => [at + block.height, block.draw(at)]);
  },
});

/** Puts blocks under each other. */
const stack = (at: Place, blocks: ReadonlyArray<Block>) =>
  Array.mapAccum(blocks, at, (place, block): [Place, Placed] => [
    { page: place.page, top: place.top + block.height },
    { ...place, block },
  ]);

/** Gives every block a page and a place on it. A block that is higher than a page has one to itself. */
export const paginate = (groups: ReadonlyArray<Group>, room: number): ReadonlyArray<Placed> => {
  const start: Place = { page: 0, top: 0 };
  const [, placed] = Array.mapAccum(groups, start, (at, { blocks, head, isHeaded }) => {
    if (at.top + totalOf(blocks) <= room) return stack(at, blocks);
    const heads = head === undefined ? [] : [head];
    const whole = isHeaded === true ? blocks : [...heads, ...blocks];
    if (totalOf(whole) <= room) return stack({ page: at.page + 1, top: 0 }, whole);
    const [end, parts] = Array.mapAccum(blocks, at, (place, block, index) =>
      place.top + block.height <= room
        ? stack(place, [block])
        : stack({ page: place.page + 1, top: 0 }, index === 0 && isHeaded === true ? [block] : [...heads, block]),
    );
    return [end, Array.flatten(parts)];
  });
  return Array.flatten(placed);
};
