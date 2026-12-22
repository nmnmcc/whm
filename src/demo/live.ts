/** Makes the database that the demo begins with: `node src/demo/live.ts <file>`. */
import { NodeRuntime } from "@effect/platform-node";
import { Effect, FileSystem, Schema, Stdio } from "effect";

import * as Dump from "./Dump.ts";

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const { args } = yield* Stdio.Stdio;
  const [file] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  yield* fs.writeFile(file, yield* Dump.make);
}).pipe(Effect.provide(Dump.empty), NodeRuntime.runMain);
