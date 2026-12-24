/**
 * The files of a project share a process, as each would otherwise read all of wsctl again. So nothing may pass or fail
 * because of the file before it, and one that leaves its process other than it was is told so.
 */
import { afterAll, assert } from "@effect/vitest";
import { Array, Record } from "effect";

import { PictureRoute } from "#components/Pictures";
import { CustomerRoute } from "#customer/routes";
import { StaffRoute } from "#staff/routes";

const surroundings = () => ({
  ...process.env,
  "where the links lead": Array.join(
    Array.map([CustomerRoute, StaffRoute, PictureRoute], ({ base }) => base()),
    " ",
  ),
  "the clock": Date.now,
  "the directory": process.cwd(),
  fetch: globalThis.fetch,
});

const before: Record<string, unknown> = surroundings();

afterAll(() => {
  const after: Record<string, unknown> = surroundings();
  const names = Array.union(Record.keys(before), Record.keys(after));
  // Only their names, as the values may be secrets.
  assert.deepStrictEqual(
    Array.filter(names, (name) => before[name] !== after[name]),
    [],
    "What the tests of this file have left changed",
  );
});
