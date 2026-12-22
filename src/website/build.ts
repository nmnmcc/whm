/** Makes the site: `node src/website/build.ts <directory>`. What was in the directory is gone then. */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, Path, Schema, Stdio } from "effect";

import * as Website from "./Website.ts";

Effect.gen(function* () {
  const { args } = yield* Stdio.Stdio;
  const [directory] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  const path = yield* Path.Path;
  yield* Website.make(path.resolve(directory));
  yield* Console.log(`The site is in ${directory}`);
}).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
