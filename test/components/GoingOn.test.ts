/** What takes away the thing that its page is about, played with a server that remembers what it was asked for. */
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Layer, Order, Ref, Schema } from "effect";
import { Command, Component, Query, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";

import * as Action from "#components/Action";
import { Everything } from "#components/Everything";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import { GoingOn, GoOn, Removal } from "#components/GoingOn";
import * as More from "#components/More";
import { Around } from "#components/Place";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { NotFound } from "#domain/Errors";
import { Line } from "#domain/Text";
import { shared } from "#localization/catalogs/de/shared";
import { StaffRoute } from "#staff/routes";

import { reader, router } from "../support/reader.ts";

/** What the server was asked for, one question after the other, and whether it does what it is told. */
class Server extends Context.Service<
  Server,
  { readonly questions: Ref.Ref<ReadonlyArray<string>>; readonly isWilling: Ref.Ref<boolean> }
>()("test/Server") {
  static readonly layer = Layer.effect(
    this,
    Effect.all({ questions: Ref.make<ReadonlyArray<string>>([]), isWilling: Ref.make(true) }),
  );
}

const common = { success: Schema.String, tags: [Everything], staleTime: "10 seconds" } as const;
class GetThing extends Query.Service<GetThing>()("test/GetThing", common) {}
class ListThings extends Query.Service<ListThings>()("test/ListThings", common) {}
class Remove extends Command.Service<Remove>()("test/Remove", {
  success: Schema.Void,
  error: Failure,
  invalidates: () => [Removal],
}) {}

const answer = (question: string) =>
  Effect.map(
    Server,
    ({ questions }) =>
      () =>
        Effect.as(Ref.update(questions, Array.append(question)), question),
  );

const list = () => StaffRoute.Tickets.href();
const removal = { command: Remove, args: () => ({}), backTo: list };
const RemoveButton = Action.make("RemoveButton", Schema.Null, removal);
const Menu = More.make("Menu", Schema.Null, { remove: More.doing(removal) });
const RemoveForm = Form.about("RemoveForm", Schema.Null, { ...removal, input: Schema.Struct({ reason: Line }) });

/** The page of a thing, on which it can be taken away in three ways. */
const Thing = Html.component({
  name: "Thing",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { thing: { query: GetThing, args: () => ({}) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div(
      RemoveButton(h, { props: { subject: null, label: "Knopf" } }),
      Menu(h, { props: { subject: null, shown: 1, entries: [{ name: "remove", label: "Eintrag", icon: "delete" }] } }),
      RemoveForm(h, {
        props: { subject: null, initial: { reason: "Alt" } },
        view: (form) => {
          const fields = Fields.of(h, h.reads.words, form);
          return fields.form(fields.text(fields.cell("reason"), { label: "Grund" }), fields.submit("Formular"));
        },
      }),
    ),
});

/** What stands around the pages, and shows something of all things on each of them. */
const Site = Component.provide(
  Html.component({
    name: "Site",
    model: Schema.Struct({ route: StaffRoute }),
    message: UiSchema.TaggedEnum({ Moved: { route: StaffRoute } }),
    reads: { words: Words },
    queries: { things: { query: ListThings, args: () => ({}) } },
  }).make({
    init: () => ({ route: StaffRoute.OrderLabels({ search: {} }) }),
    update: { Moved: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(StaffRoute, model.route, (route) => ({ _tag: "Moved" as const, route })),
    ],
    view: (h, { route }) =>
      Telling(h, h.reads.words, () => h.main(route._tag === "OrderLabels" ? Thing(h, {}) : h.p("Liste"))),
  }),
  [{ provider: Words, props: () => reader }, Rights, Around, GoingOn, GoOn.layer],
);

const services = Layer.mergeAll(
  GetThing.toLayer(answer("thing")),
  ListThings.toLayer(answer("list")),
  Remove.toLayer(
    Effect.map(
      Server,
      ({ isWilling }) =>
        () =>
          Effect.flatMap(Ref.get(isWilling), (willing) => (willing ? Effect.void : Effect.fail(new NotFound()))),
    ),
  ),
  router,
).pipe(Layer.provideMerge(Server.layer));

const button = (name: string) => HtmlLocator.role("button", { name });
const here = Router.Router.useSync((routing) => routing.location().url);

const begin = Effect.gen(function* () {
  yield* Router.Router.use((routing) => routing.navigate(StaffRoute.OrderLabels.href({ search: {} })));
  const play = yield* HtmlPlay.make(Site, {});
  const { questions } = yield* Server;
  assert.deepStrictEqual(Array.sort(yield* Ref.getAndSet(questions, []), Order.String), ["list", "thing"]);
  return play;
});

for (const flush of ["first", "queued", "last"] as const) {
  layer(services.pipe(Layer.provideMerge(TestHost.layer({ flush }))), { buildPerTest: true })(
    `What takes away the thing of a page, with the page drawn ${flush}`,
    ({ effect }) => {
      for (const way of ["Knopf", "Eintrag", "Formular"]) {
        effect(`leaves before anything is asked again: ${way}`, () =>
          Effect.gen(function* () {
            const play = yield* begin;
            // What is sent is not unsaved any more, and does not keep anybody.
            if (way === "Formular") yield* play.type(HtmlLocator.role("textbox", { name: "Grund" }), "Neu");
            yield* play.click(button(way));
            assert.strictEqual(yield* here, list());
            assert.deepStrictEqual(yield* Ref.get((yield* Server).questions), ["list"]);
          }),
        );

        effect(`stays if it was refused, and looks at the thing again: ${way}`, () =>
          Effect.gen(function* () {
            const { isWilling, questions } = yield* Server;
            const play = yield* begin;
            yield* Ref.set(isWilling, false);
            yield* play.click(button(way));
            assert.strictEqual(yield* here, StaffRoute.OrderLabels.href({ search: {} }));
            assert.deepStrictEqual(Array.sort(yield* Ref.get(questions), Order.String), ["list", "thing"]);
          }),
        );
      }

      effect("asks for nothing as long as somebody stays for what is not saved", () =>
        Effect.gen(function* () {
          const { questions } = yield* Server;
          const play = yield* begin;
          yield* play.type(HtmlLocator.role("textbox", { name: "Grund" }), "Neu");
          yield* play.click(button("Knopf"));
          yield* play.click(button(shared.common.cancel));
          assert.deepStrictEqual(yield* Ref.get(questions), []);
          yield* Router.Router.use((routing) => routing.navigate(list()));
          yield* play.click(button(shared.common.discarding.label));
          assert.strictEqual(yield* here, list());
          assert.deepStrictEqual(yield* Ref.get(questions), ["list"]);
        }),
      );
    },
  );
}
