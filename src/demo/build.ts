/** Makes the demo: `node src/demo/build.ts <directory>`. */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, Layer, Path, Schema, Stdio } from "effect";
import { Digest } from "effect/crypto";

import * as Demo from "./Demo.ts";

Effect.gen(function* () {
  const { args } = yield* Stdio.Stdio;
  const [directory] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  const path = yield* Path.Path;
  yield* Demo.make(path.resolve(directory));
  yield* Console.log(`The demo is in ${directory}`);
}).pipe(Effect.provide(Layer.merge(NodeServices.layer, Digest.layerWebCrypto)), NodeRuntime.runMain);
