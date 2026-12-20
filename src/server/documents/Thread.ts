/**
 * Prints documents in a thread of its own. The program does not start without
 * the fonts for it.
 */
import { Worker } from "node:worker_threads";

import { NodeWorker } from "@effect/platform-node";
import { Array, Effect, Layer, Path } from "effect";
import { RpcClient } from "effect/rpc";

import { find } from "./Fonts.ts";
import { Press } from "./Press.ts";
import { Printer } from "./Printer.ts";

/**
 * Starts the thread. The program runs from its sources and from a build, in
 * which the thread is a file of its own. It gets no environment: that holds
 * secrets, which are no business of whoever prints, and asks threads to tell
 * `node --watch` about their modules, in between the answers.
 */
const thread = Layer.unwrap(
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const fonts = yield* find;
    const url = new URL(`./worker${path.extname(import.meta.url)}`, import.meta.url);
    return NodeWorker.layer(() => new Worker(url, { env: {}, workerData: fonts }));
  }),
);

export const layer = Layer.effect(
  Printer,
  Effect.gen(function* () {
    const press = yield* RpcClient.make(Press);
    return Printer.of({
      print: Effect.fn("Printer.print")(function* (printable) {
        const { pdf, unknown } = yield* Effect.orDie(press.Print(printable));
        if (Array.isReadonlyArrayNonEmpty(unknown)) {
          yield* Effect.logWarning("No font has some characters of a document", {
            document: printable.sheets[0].number,
            unknown,
          });
        }
        return pdf;
      }),
    });
  }),
).pipe(Layer.provide(RpcClient.layerProtocolWorker({ size: 1 })), Layer.provide(thread));
