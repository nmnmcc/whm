import { Effect, FileSystem, Stream } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { tried } from "../documents/Trial.ts";
import * as Front from "../Front.ts";
import * as Look from "../Look.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OwnWords from "../OwnWords.ts";

export const LookLive = HttpApiBuilder.group(Api, "look", (handlers) =>
  handlers.handleAll({
    sendFile: ({ params, payload }) =>
      Effect.flatMap(FileSystem.FileSystem, ({ stream }) =>
        Look.take(params.kind, { name: payload.file[0].name, content: Stream.orDie(stream(payload.file[0].path)) }),
      ),
    startContents: () => inquiry(Front.contents),
    tryDocument: ({ payload }) => tried(payload),
    texts: ({ query }) => inquiry(OwnWords.list(query)),
    saveText: ({ payload }) => operation(OwnWords.save(payload)),
  }),
);
