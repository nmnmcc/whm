/** The demo as a directory of files. Any host can serve them, below any path. */
import { Effect, FileSystem, Path } from "effect";

import { drawn } from "#server/look/Monogram";
import { sheetOf, usual } from "#style/Colors";

import { bundle } from "./Bundle.ts";
import * as Dump from "./Dump.ts";
import { cut } from "./Typefaces.ts";

export const make = Effect.fn("Demo.make")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* bundle(directory);
  yield* cut(directory);
  yield* fs.writeFileString(path.join(directory, "colors.css"), sheetOf(usual));
  yield* fs.writeFileString(path.join(directory, "icon.svg"), drawn("wsctl"));
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- The world sets the clock back, and is gone before anyone else looks at it.
  const dump = yield* Effect.provide(Dump.make, Dump.empty);
  yield* fs.writeFile(path.join(directory, "world.bin"), dump);
});
