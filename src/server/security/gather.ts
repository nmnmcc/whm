/**
 * Makes the filter of leaked passwords: `node src/server/security/gather.ts <list>`,
 * with a list that has one password in each line. Only those count that are
 * long enough to be chosen here.
 */
import { NodeCrypto, NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Console, Effect, FileSystem, Layer, Path, pipe, Schema, Stdio, String } from "effect";

import { minimumLength } from "#domain/Password";

import { filterOf } from "./Leaks.ts";

Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { args } = yield* Stdio.Stdio;
  const [list] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.String]))(yield* args);
  const passwords = pipe(
    String.split("\n")(yield* files.readFileString(list)),
    Array.filter((password) => password.length >= minimumLength),
    Array.map(String.toLowerCase),
    Array.dedupe,
  );
  const filter = yield* filterOf(passwords);
  yield* files.writeFile(yield* path.fromFileUrl(new URL("./leaked.bin", import.meta.url)), filter);
  yield* Console.log(`${passwords.length} passwords are in ${filter.length} bytes`);
}).pipe(Effect.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)), NodeRuntime.runMain);
