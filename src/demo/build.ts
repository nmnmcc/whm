/** Makes the demo: `node src/demo/build.ts <directory>`. What was in the directory is gone then. */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, Path, Schema, Stdio } from "effect";

import * as Demo from "./Demo.ts";

Effect.gen(function* () {
  const { args } = yield* Stdio.Stdio;
  const [directory] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  const path = yield* Path.Path;
  yield* Demo.make(path.resolve(directory));
  yield* Console.log(`The demo is in ${directory}`);
}).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
