/**
 * Prints documents in a thread of its own. The program does not start without
 * the fonts for it. What people have said to each other can be long, and is
 * printed one at a time: there is a second thread as long as it is needed, so
 * no invoice waits for that.
 */
import { Worker } from "node:worker_threads";

import { NodeWorker } from "@effect/platform-node";
import { Array, Effect, Layer, Path, Semaphore } from "effect";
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
    const conversations = yield* Semaphore.make(1);
    return Printer.of({
      print: Effect.fn("Printer.print")(function* (printable) {
        const isConversation = Array.some(printable.sheets, ({ talk }) => Array.isReadonlyArrayNonEmpty(talk));
        const printing = Effect.orDie(press.Print(printable));
        const { pdf, unknown } = yield* isConversation ? conversations.withPermit(printing) : printing;
        if (Array.isReadonlyArrayNonEmpty(unknown)) {
          yield* Effect.logWarning("No font has some characters of a document", {
            document: printable.sheets[0].number,
            unknown,
          });
        }
        return pdf;
      }),
      draw: Effect.fn("Printer.draw")((printable) => Effect.orDie(press.Draw(printable))),
    });
  }),
).pipe(
  Layer.provide(RpcClient.layerProtocolWorker({ minSize: 1, maxSize: 2, timeToLive: "5 minutes" })),
  Layer.provide(thread),
);
