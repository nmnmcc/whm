/** The thread with the world, as the page around the demo sees it, and what it asks of it. */
import { BrowserWorker } from "@effect/platform-browser";
import { Context, Effect, Layer, Schema, Stream } from "effect";
import { RpcClient, type RpcClientError } from "effect/rpc";
import { Command, Component, UiRpc } from "effect/ui";
import { HtmlFiles } from "effect/ui/html";

import { Answer, Request } from "./Exchange.ts";
import { Opening, Stage } from "./Stage.ts";
// oxlint-disable-next-line import/default -- Vite makes a class of it, which starts the thread.
import Thread from "./worker.ts?worker";

export class Theatre extends Context.Service<
  Theatre,
  RpcClient.FromGroup<typeof Stage, RpcClientError.RpcClientError>
>()("wsctl/demo/Theatre") {
  static readonly layer = (opening: Opening) =>
    Layer.effect(this, RpcClient.make(Stage)).pipe(
      // One world for everyone, who need not wait for each other.
      Layer.provide(RpcClient.layerProtocolWorker({ size: 1, concurrency: 1000 })),
      Layer.provide(
        Layer.unwrap(
          Effect.map(Effect.orDie(Schema.encodeEffect(Opening)(opening)), (name) =>
            BrowserWorker.layer(() => new Thread({ name })),
          ),
        ),
      ),
    );
}

const asked = { group: Stage, client: Theatre } as const;

export class Opened extends UiRpc.StreamService<Opened>()("demo/Opened", { ...asked, tag: "Progress" }) {}
export class Letters extends UiRpc.StreamService<Letters>()("demo/Letters", { ...asked, tag: "Letters" }) {}
export class Codes extends UiRpc.StreamService<Codes>()("demo/Codes", { ...asked, tag: "Codes" }) {}
export class Scan extends UiRpc.CommandService<Scan>()("demo/Scan", { ...asked, tag: "Scan" }) {}
export class PassDay extends UiRpc.CommandService<PassDay>()("demo/PassDay", { ...asked, tag: "PassDay" }) {}

export class Welcome extends UiRpc.CommandService<Welcome>()("demo/Welcome", { ...asked, tag: "Welcome" }) {}

/** Puts a file that came with a mail where the browser keeps downloads. */
export class Save extends Command.Service<Save>()("demo/Save", {
  args: { letter: Schema.String, name: Schema.String },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Theatre,
      (theatre) =>
        ({ letter, name }) =>
          theatre.Enclosure({ letter, name }).pipe(
            Effect.orDie,
            Effect.flatMap(({ content, type }) => HtmlFiles.download(new File([content], name, { type }))),
            Effect.as(Component.noop),
          ),
    ),
  );
}

/** Answers what the service worker passes on, for as long as the page is open. */
export const serving = Effect.gen(function* () {
  const theatre = yield* Theatre;
  yield* Stream.fromEventListener<MessageEvent>(navigator.serviceWorker, "message").pipe(
    Stream.mapEffect(
      ({ data, ports: [port] }) =>
        Effect.gen(function* () {
          const answer = yield* theatre.Answer(yield* Schema.decodeUnknownEffect(Request)(data));
          port?.postMessage(yield* Schema.encodeEffect(Answer)(answer), [answer.body.buffer]);
        }),
      { concurrency: "unbounded" },
    ),
    Stream.runDrain,
  );
});
