import { assert, layer } from "@effect/vitest";
import { Array, Effect, Fiber, Layer, Schema, Stream, SubscriptionRef } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import { Front } from "#components/Front";
import * as GoingOn from "#components/GoingOn";
import { Rights } from "#components/Rights";
import { SessionOver, SessionStanding } from "#components/SessionOver";
import { Unsaved } from "#components/Unsaved";
import { Words } from "#components/Words";
import { Line } from "#domain/Text";
import { shared } from "#localization/catalogs/de/shared";
import { StaffRoute } from "#staff/routes";

import { frames, reader, router } from "../support/reader.ts";

const Named = Schema.Struct({ name: Line });

class Rename extends Command.Service<Rename>()("test/Rename", { args: Named, success: Schema.Void, error: Failure }) {}

const options = { input: Named, command: Rename, args: (named: typeof Named.Type) => named };
const NameForm = Form.make("NameForm", options);
const FilterForm = Form.make("FilterForm", { ...options, isFleeting: true });
const DraftForm = Form.make("DraftForm", { ...options, loses: () => "window" });

const { CannedReplies: replies, Tickets: tickets } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Moved: { route: StaffRoute }, Went: {}, Opened: {}, Sent: {} });

/** Every question that was ever asked for, however shortly. */
const asked = Array.empty<string>();
const Watching = Html.component({
  name: "Watching",
  model: Schema.Null,
  message: Schema.Never,
  reads: { unsaved: Unsaved },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { asksFor } = h.reads.unsaved;
    if (asksFor !== "nothing") asked.push(asksFor);
    return h.span;
  },
});

/** A page with a form and a filter. Its address says whether another form is in front of it. */
const Page = Component.provide(
  Html.component({
    name: "Page",
    model: Schema.Struct({ route: StaffRoute }),
    message: Message,
    reads: { words: Words },
  }).make({
    init: () => ({ route: StaffRoute.CannedReplies({ search: {} }) }),
    update: {
      Moved: (_, { route }) => ({ route }),
      Went: ($) => $.run(tickets.push().pipe(Command.asNoop)),
      Opened: ($) => $.run(replies.push({ search: { edit: "new" } }).pipe(Command.asNoop)),
      Sent: ($) => $.run(replies.push().pipe(Command.asNoop)),
    },
    subscriptions: ({ model }) => [Router.subscription(StaffRoute, model.route, (route) => Message.Moved({ route }))],
    view: (h, { route }) => {
      const { words } = h.reads;
      const field = (label: string, form: Fields.Parts<typeof Named.Encoded>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(fields.text(fields.cell("name"), { label }), fields.submit(`${label} speichern`));
      };
      return Telling(h, words, null, () =>
        h.main(
          h.button.on("click", Message.Went()).children("Weiter"),
          h.button.on("click", Message.Opened()).children("Neu"),
          Watching(h, {}),
          SessionOver(h, { props: { door: StaffRoute.SignIn.href() } }),
          route._tag === "CannedReplies" &&
            h.div(
              NameForm(h, { props: { subject: null, initial: { name: "" } }, view: (form) => field("Name", form) }),
              NameForm(h, {
                key: "order",
                props: { subject: null, initial: { name: "" } },
                onEmit: { Sent: () => Message.Went() },
                view: (form) => field("Bestellung", form),
              }),
              FilterForm(h, { props: { subject: null, initial: { name: "" } }, view: (form) => field("Filter", form) }),
              DraftForm(h, { props: { subject: null, initial: { name: "" } }, view: (form) => field("Entwurf", form) }),
              Front(h, {
                props: { name: "edit", title: route.search.edit === undefined ? null : "Neues Etikett" },
                slots: {
                  form:
                    route.search.edit === undefined
                      ? null
                      : NameForm(h, {
                          props: { subject: null, initial: { name: "" } },
                          onEmit: { Sent: () => Message.Sent() },
                          view: (form) => field("Etikett", form),
                        }),
                },
              }),
            ),
        ),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, GoingOn.layer],
);

const textbox = (name: string) => HtmlLocator.role("textbox", { name });
const button = (name: string) => HtmlLocator.role("button", { name });
const question = HtmlLocator.role("alertdialog", { name: shared.common.discarding.question });

const here = Router.Router.useSync((routing) => routing.location().url);

const begin = Effect.gen(function* () {
  yield* Router.Router.use((routing) => routing.navigate(StaffRoute.CannedReplies.href({ search: {} })));
  return yield* HtmlPlay.make(Page, {});
});

const services = Layer.mergeAll(
  frames,
  Rename.toLayer(() => Effect.void),
  router,
  SessionStanding.layer,
);

layer(services.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "What was not saved",
  ({ effect }) => {
    effect("is asked about before its page is left, and is still there for whoever stays", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.click(button("Weiter"));
        yield* play.expect(question).toExist();
        yield* play.click(button(shared.common.cancel));
        assert.strictEqual(yield* here, "/admin/canned-replies");
        yield* play.expect(textbox("Name")).toHaveValue("Ada");
        yield* play.click(button("Weiter"));
        yield* play.click(button(shared.common.discarding.label));
        assert.strictEqual(yield* here, "/admin/tickets");
      }),
    );

    effect("stays once the session is over, and whoever sends it is led to the sign-in", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        const standing = yield* SessionStanding;
        const over = HtmlLocator.role("alertdialog", { name: shared.denial.unauthorized.unknown });
        const door = HtmlLocator.role("link", { name: shared.common.signIn });
        yield* play.type(textbox("Name"), "Ada");
        // A question that the page asks by itself is no reason to disturb anybody.
        yield* SubscriptionRef.set(standing, "over");
        yield* play.expect(over).toBeAbsent();
        yield* SubscriptionRef.set(standing, "refuses");
        yield* play.expect(over).toExist();
        yield* play.expect(door).toHaveAttribute("href", "/admin/login");
        yield* play.click(door);
        yield* SubscriptionRef.set(standing, "over");
        yield* play.expect(over).toBeAbsent();
        yield* play.expect(textbox("Name")).toHaveValue("Ada");
      }),
    );

    effect("is not asked about if it is as before, was sent, or is only a filter", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.click(button("Name speichern"));
        yield* play.type(textbox("Filter"), "a");
        yield* play.click(button("Weiter"));
        assert.strictEqual(yield* here, "/admin/tickets");
      }),
    );

    effect("is only asked about before the window is left if that keeps it", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        const routing = yield* Router.Router;
        yield* play.type(textbox("Entwurf"), "Ada");
        assert.strictEqual(yield* routing.load("https://elsewhere.example/"), "blocked");
        yield* TestHost.settle;
        yield* play.expect(question).toExist();
        yield* play.click(button(shared.common.cancel));
        yield* play.click(button("Weiter"));
        assert.strictEqual(yield* here, "/admin/tickets");
      }),
    );

    effect("is not asked about where sending it leads to another page", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.type(textbox("Bestellung"), "Ada");
        yield* play.click(button("Bestellung speichern"));
        assert.strictEqual(yield* here, "/admin/tickets");
        yield* play.expect(question).toBeAbsent();
      }),
    );

    effect("is not asked about where sending what is in front of the page closes it", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.click(button("Neu"));
        yield* play.type(textbox("Etikett"), "Wichtig");
        asked.length = 0;
        yield* play.click(button("Etikett speichern"));
        assert.strictEqual(yield* here, "/admin/canned-replies");
        yield* play.expect(question).toBeAbsent();
        // Not for a moment either.
        assert.deepStrictEqual(asked, []);
      }),
    );

    effect("is asked about where something else is sent that leads to another page", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.type(textbox("Bestellung"), "Ada");
        yield* play.click(button("Bestellung speichern"));
        yield* play.expect(question).toExist();
        assert.strictEqual(yield* here, "/admin/canned-replies");
      }),
    );

    effect("stays while only something else is opened in front of the page", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.click(button("Neu"));
        assert.strictEqual(yield* here, "/admin/canned-replies?edit=new");
        // To send what is in front leads back to the page, on which nothing was lost.
        yield* play.type(textbox("Etikett"), "Wichtig");
        yield* play.click(button("Etikett speichern"));
        assert.strictEqual(yield* here, "/admin/canned-replies");
        yield* play.expect(textbox("Name")).toHaveValue("Ada");
      }),
    );

    effect("is asked about too by a step right after another one that keeps it", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        const routing = yield* Router.Router;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.click(button("Neu"));
        const next = yield* routing.changes.pipe(
          Stream.filter(({ url }) => url === "/admin/canned-replies"),
          Stream.runHead,
          Effect.andThen(Effect.yieldNow),
          Effect.andThen(routing.navigate(StaffRoute.Tickets.href())),
          Effect.forkChild({ startImmediately: true }),
        );
        yield* play.click(button(shared.common.close));
        assert.strictEqual(yield* Fiber.join(next), "blocked");
        yield* play.expect(question).toExist();
        yield* play.click(button(shared.common.cancel));
        yield* play.expect(textbox("Name")).toHaveValue("Ada");
      }),
    );

    effect("is still asked about after another step that keeps it", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        const routing = yield* Router.Router;
        yield* play.type(textbox("Name"), "Ada");
        yield* play.click(button("Weiter"));
        yield* play.expect(question).toExist();
        // Such as a page that writes into its address what it shows.
        yield* routing.navigate(StaffRoute.CannedReplies.href({ search: { edit: "new" } }), { replace: true });
        yield* TestHost.settle;
        assert.strictEqual(yield* here, "/admin/canned-replies?edit=new");
        yield* play.expect(question).toExist();
        yield* play.click(button(shared.common.discarding.label));
        assert.strictEqual(yield* here, "/admin/tickets");
      }),
    );

    effect("is asked about when what is in front of the page is closed", () =>
      Effect.gen(function* () {
        const play = yield* begin;
        yield* play.click(button("Neu"));
        yield* play.click(button(shared.common.close));
        assert.strictEqual(yield* here, "/admin/canned-replies");
        yield* play.click(button("Neu"));
        yield* play.type(textbox("Etikett"), "Wichtig");
        yield* play.click(button(shared.common.close));
        yield* play.expect(question).toExist();
        assert.strictEqual(yield* here, "/admin/canned-replies?edit=new");
        yield* play.click(button(shared.common.discarding.label));
        assert.strictEqual(yield* here, "/admin/canned-replies");
      }),
    );
  },
);
