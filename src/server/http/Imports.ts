import { Array, Effect, FileSystem, Record } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import { ImportFile } from "#domain/Imports";

import * as Imports from "../Imports.ts";
import { inquiry } from "../Operation.ts";

export const ImportsLive = HttpApiBuilder.group(Api, "imports", (handlers) =>
  handlers.handleAll({
    imports: () => inquiry(Imports.list),
    import: ({ payload: { input, ...sent } }) =>
      Effect.gen(function* () {
        const { readFile } = yield* FileSystem.FileSystem;
        const { plan, ...mode } = input;
        const files = Array.flatMap(ImportFile.literals, (kind) =>
          Array.map(sent[kind] ?? [], ({ path }) =>
            Effect.map(Effect.orDie(readFile(path)), (bytes) => [kind, bytes] as const),
          ),
        );
        return yield* Imports.perform(Record.fromEntries(yield* Effect.all(files)), plan, mode);
      }),
    names: () => inquiry(Imports.names),
    origins: ({ query }) => inquiry(Imports.origins(query)),
  }),
);
