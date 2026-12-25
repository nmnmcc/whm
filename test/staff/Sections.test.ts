import { assert, describe, it } from "@effect/vitest";
import { Array, Option, String } from "effect";

import type { CategoryRecord } from "#domain/Content";
import { CategoryId } from "#domain/Ids";
import type { Readers } from "#domain/Vocabulary";
import { arrangedAs, inside, placesOf, reachedBy } from "#staff/pages/content/Sections";

const nothing = { everyone: 0, customers: 0, nobody: 0 };

const idOf = (name: string) => CategoryId.make(`00000000-0000-7000-8000-${String.padStart(12, "0")(name)}`);

const section = (
  name: string,
  parent: string | null,
  readers: Readers,
  values: Partial<CategoryRecord> = {},
): CategoryRecord => ({
  id: idOf(name),
  name: { en: name },
  parentId: parent === null ? null : idOf(parent),
  readers,
  position: 0,
  articles: nothing,
  files: nothing,
  ...values,
});

const mail = section("a", null, "everyone", { articles: { everyone: 4, customers: 2, nobody: 1 } });
const programs = section("b", "a", "everyone", { articles: { ...nothing, everyone: 3 } });
const within = section("c", "b", "nobody", { files: { ...nothing, everyone: 5 } });
const staff = section("d", null, "nobody", { articles: { everyone: 6, customers: 0, nobody: 1 } });
const rest = section("e", null, "customers", { files: { ...nothing, everyone: 7 } });
const all = [mail, staff, programs, rest, within];

const places = placesOf({ translate: ({ en = "" }) => en }, all);

const names = Array.map((id: CategoryId) =>
  Option.match(
    Array.findFirst(all, (one) => one.id === id),
    { onNone: () => "", onSome: ({ name }) => name.en ?? "" },
  ),
);

const moved = (from: number, to: number) => Option.map(arrangedAs(places, from, to), names);

const reached = (one: CategoryRecord, parentId: CategoryId | null, readers: Readers) =>
  reachedBy(all, one, { parentId, readers });

describe("The sections of the help", () => {
  it("stand below the one that they are in", () => {
    assert.deepStrictEqual(
      Array.map(places, ({ depth, path }) => [path, depth]),
      [
        ["a", 0],
        ["a › b", 1],
        ["a › b › c", 2],
        ["d", 0],
        ["e", 0],
      ],
    );
    assert.deepStrictEqual(names(inside(all, mail.id)), ["a", "b", "c"]);
    assert.deepStrictEqual(names(inside(all, staff.id)), ["d"]);
  });

  it("are put into an order among those of the same place", () => {
    assert.deepStrictEqual(moved(4, 0), Option.some(["e", "a", "d"]));
    // Wherever it is let go within another one, it comes after that.
    assert.deepStrictEqual(moved(3, 1), Option.some(["a", "d", "e"]));
    assert.deepStrictEqual(moved(0, 4), Option.some(["d", "e", "a"]));
    assert.deepStrictEqual(moved(2, 0), Option.some(["c"]));
    assert.deepStrictEqual(moved(9, 0), Option.none());
  });

  it("say how much others see after a change, as those around them allow", () => {
    assert.deepStrictEqual(reached(mail, null, "everyone"), { articles: 0, files: 0 });
    // What was only for staff stays so, and what was for customers only changes once strangers do not matter any more.
    assert.deepStrictEqual(reached(mail, null, "customers"), { articles: 7, files: 0 });
    assert.deepStrictEqual(reached(mail, null, "nobody"), { articles: 9, files: 0 });
    // In another place other sections are around it.
    assert.deepStrictEqual(reached(programs, null, "everyone"), { articles: 0, files: 0 });
    assert.deepStrictEqual(reached(programs, staff.id, "everyone"), { articles: 3, files: 0 });
    // Its contents go to one that more people read.
    assert.deepStrictEqual(reached(staff, mail.id, "everyone"), { articles: 6, files: 0 });
    assert.deepStrictEqual(reached(staff, rest.id, "everyone"), { articles: 6, files: 0 });
    assert.deepStrictEqual(reached(rest, mail.id, "everyone"), { articles: 0, files: 7 });
    assert.deepStrictEqual(reached(within, programs.id, "everyone"), { articles: 0, files: 5 });
  });
});
