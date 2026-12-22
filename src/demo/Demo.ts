/** The demo as a directory of files. Any host can serve them, below any path. */
import { Effect, FileSystem, Path, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { drawn } from "#server/look/Monogram";
import { sheetOf, usual } from "#style/Colors";

import { bundle } from "./Bundle.ts";
import { cut } from "./Typefaces.ts";

export class NotLived extends Schema.TaggedError<NotLived, { readonly brand: unique symbol }>()("NotLived", {
  code: Schema.Int,
}) {}

/**
 * Makes the database that the demo begins with. That takes the longest, and
 * sets the clock back, so a process of its own does it.
 */
const live = Effect.fn("Demo.live")(function* (directory: string) {
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const program = yield* path.fromFileUrl(new URL("live.ts", import.meta.url));
  const command = ChildProcess.make("node", [program, path.join(directory, "world.bin")], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = yield* spawner.exitCode(command);
  if (code !== 0) return yield* new NotLived({ code });
  return undefined;
});

export const make = Effect.fn("Demo.make")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(directory, { recursive: true, force: true });
  yield* fs.makeDirectory(directory, { recursive: true });
  yield* fs.writeFileString(path.join(directory, "colors.css"), sheetOf(usual));
  yield* fs.writeFileString(path.join(directory, "icon.svg"), drawn("wsctl"));
  yield* Effect.all([live(directory), bundle(directory), cut(directory)], { concurrency: "unbounded", discard: true });
});
