/**
 * The thread that prints. Shaping text and cutting fonts down to the
 * characters in use takes a few hundred milliseconds, for which nobody else
 * shall wait.
 */
import { workerData } from "node:worker_threads";

import { NodeRuntime, NodeServices, NodeStream, NodeWorkerRunner } from "@effect/platform-node";
import { Effect, FileSystem, Layer, Predicate, Schema } from "effect";
import { RpcServer } from "effect/rpc";

import { Fonts, read } from "./Fonts.ts";
import { drawing } from "./Picture.ts";
import { Press } from "./Press.ts";
import { print } from "./Print.ts";
import { Printable } from "./Sheet.ts";
import { unknownIn } from "./Typesetting.ts";

const handlers = Press.toLayer(
  Effect.gen(function* () {
    const library = yield* Effect.flatMap(Schema.decodeUnknownEffect(Fonts)(workerData), read);
    const unknown = unknownIn(library);
    const { readFile } = yield* FileSystem.FileSystem;
    const draw = yield* drawing(({ source }) =>
      Predicate.isString(source) ? Effect.orDie(readFile(source)) : Effect.succeed(source),
    );
    return {
      Print: Effect.fnUntraced(function* (printable) {
        const text = yield* Schema.encodeEffect(Schema.fromJsonString(Printable))(printable);
        const pdf = yield* NodeStream.toUint8Array(() => print(printable, library));
        return { pdf: Uint8Array.from(pdf), unknown: unknown(text) };
      }, Effect.orDie),
      Draw: (printable) => draw(printable, library),
    };
  }),
);

RpcServer.layer(Press).pipe(
  Layer.provide(handlers),
  Layer.provide(RpcServer.layerProtocolWorkerRunner),
  Layer.provide([NodeWorkerRunner.layer, NodeServices.layer]),
  Layer.launch,
  NodeRuntime.runMain,
);
