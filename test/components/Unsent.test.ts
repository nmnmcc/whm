import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";
import { Command, Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import { GoingOn, GoOn } from "#components/GoingOn";
import { Rights } from "#components/Rights";
import * as Unsent from "#components/Unsent";
import { Words } from "#components/Words";
import { Line } from "#domain/Text";

import { reader, router } from "../support/reader.ts";

const Message = Schema.Struct({ subject: Schema.String, message: Line });

class Send extends Command.Service<Send>()("test/Send", { args: Message, success: Schema.Void, error: Failure }) {}

const MessageForm = Form.make("MessageForm", {
  input: Message,
  command: Send,
  args: (message: typeof Message.Type) => message,
  isOnceOnly: true,
  keeps: (whole) => [Form.at(whole, "message")],
});

/** A page of somebody, with a form that has a name. */
const Page = Component.provide(
  Html.component({
    name: "Page",
    props: Schema.Struct({ owner: Schema.NullOr(Schema.String), form: Schema.String }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words, unsent: Unsent.Unsent },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { unsent, words } = h.reads;
      return Telling(h, words, () =>
        MessageForm(h, {
          props: {
            subject: null,
            initial: { subject: "", message: "" },
            kept: Unsent.keptOf(unsent, h.props.form),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("subject"), { label: "Betreff" }),
              fields.text(fields.cell("message"), { label: "Nachricht" }),
              fields.submit("Senden"),
            );
          },
        }),
      );
    },
  }),
  [
    { provider: Words, props: () => reader },
    Rights,
    GoingOn,
    GoOn.layer,
    { provider: Unsent.Unsent, props: ({ owner }) => ({ owner }) },
    Unsent.layer,
  ],
);

const subject = HtmlLocator.role("textbox", { name: "Betreff" });
const message = HtmlLocator.role("textbox", { name: "Nachricht" });
const send = HtmlLocator.role("button", { name: "Senden" });

/** The page as somebody finds it who comes to it. */
const come = (owner: string | null, form = "1") => HtmlPlay.make(Page, { owner, form });

const services = Layer.mergeAll(
  Send.toLayer(() => Effect.void),
  router,
);
const inBrowser = <E>(storage: Layer.Layer<KeyValueStore.KeyValueStore, E>) =>
  services.pipe(Layer.provideMerge(storage), Layer.provideMerge(TestHost.layer()));

/** Whether the browser has anything of anybody. */
const isEmpty = KeyValueStore.KeyValueStore.use(({ isEmpty: is }) => is);

layer(inBrowser(KeyValueStore.layerMemory), { buildPerTest: true })("A text that was not sent", ({ effect }) => {
  effect("is there again for whoever wrote it, in the form in which they did, until they send it", () =>
    Effect.gen(function* () {
      const play = yield* come("ada");
      yield* play.type(subject, "Umzug");
      yield* play.type(message, "Wann ziehen wir");

      const again = yield* come("ada");
      yield* again.expect(message).toHaveValue("Wann ziehen wir");
      // Only what the form names is kept, as others may hold a secret.
      yield* again.expect(subject).toHaveValue("");
      yield* (yield* come("ada", "2")).expect(message).toHaveValue("");

      yield* again.type(message, "Wann ziehen wir um?");
      yield* again.click(send);
      yield* again.expect(message).toHaveValue("");
      yield* (yield* come("ada")).expect(message).toHaveValue("");
    }),
  );

  effect("is gone once somebody else comes to the same browser", () =>
    Effect.gen(function* () {
      const play = yield* come("ada");
      yield* play.type(message, "Unter uns");
      yield* (yield* come("bob")).expect(message).toHaveValue("");
      yield* (yield* come("ada")).expect(message).toHaveValue("");
    }),
  );

  effect("is gone once its writer has signed out, and a page that is still open brings nothing back", () =>
    Effect.gen(function* () {
      const play = yield* come("ada");
      yield* play.type(message, "Unter uns");
      yield* yield* Unsent.forgetting;
      assert.isTrue(yield* isEmpty);
      yield* play.type(message, "Unter uns gesagt");
      assert.isTrue(yield* isEmpty);
      yield* (yield* come("ada")).expect(message).toHaveValue("");
    }),
  );

  effect("is not kept if it is as it was, or if a stranger wrote it", () =>
    Effect.gen(function* () {
      const stranger = yield* come(null);
      yield* stranger.type(message, "Wer bin ich?");
      assert.isTrue(yield* isEmpty);

      const play = yield* come("ada");
      yield* play.type(message, "Doch nicht");
      yield* play.type(message, "");
      yield* (yield* come("ada")).expect(message).toHaveValue("");
    }),
  );
});

/** A browser that needs a second to say what it has. */
const slow = Layer.effect(
  KeyValueStore.KeyValueStore,
  KeyValueStore.KeyValueStore.useSync((store) => ({
    ...store,
    get: (key: string) => Effect.delay(store.get(key), "1 second"),
  })),
).pipe(Layer.provide(KeyValueStore.layerMemory));

layer(inBrowser(slow), { buildPerTest: true })("A browser that takes its time", ({ effect }) => {
  effect("keeps also what was written before it has said what it has", () =>
    Effect.gen(function* () {
      const root = yield* TestHost.mount(Page, { owner: "ada", form: "1" });
      Locator.fire(root.get(message), "input", { value: "Wann ziehen wir um?" });
      // It says what it has, and then puts away what was written.
      yield* Effect.repeat(Effect.andThen(TestClock.adjust("1 second"), TestHost.settle), { times: 2 });
      const store = yield* KeyValueStore.KeyValueStore;
      const [found] = yield* Effect.all([store.get("wsctl-unsent"), TestClock.adjust("1 second")], { concurrency: 2 });
      assert.include(found, "Wann ziehen wir um?");
    }),
  );
});

const full = new KeyValueStore.KeyValueStoreError({ message: "The browser keeps nothing", method: "set" });

layer(
  inBrowser(
    Layer.succeed(
      KeyValueStore.KeyValueStore,
      KeyValueStore.makeStringOnly({
        get: () => Effect.fail(full),
        set: () => Effect.fail(full),
        remove: () => Effect.fail(full),
        clear: Effect.fail(full),
        keys: Effect.fail(full),
        size: Effect.fail(full),
      }),
    ),
  ),
)("A browser that keeps nothing", ({ effect }) => {
  effect("still lets one write and send", () =>
    Effect.gen(function* () {
      const play = yield* come("ada");
      yield* play.type(message, "Hallo");
      yield* play.expect(message).toHaveValue("Hallo");
      yield* play.click(send);
      yield* play.expect(message).toHaveValue("");
    }),
  );
});
