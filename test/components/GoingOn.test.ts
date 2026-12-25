/** What takes away the thing that its page is about, played with a server that remembers what it was asked for. */
import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Latch, Layer, Option, Order, Ref, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { Command, Component, Query, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import * as Action from "#components/Action";
import { changing, known } from "#components/Everything";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Leave } from "#components/Leave";
import * as More from "#components/More";
import { Panes } from "#components/Panes";
import { Around } from "#components/Place";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { NotFound } from "#domain/Errors";
import { RecordId } from "#domain/Matter";
import { Line } from "#domain/Text";
import { shared } from "#localization/catalogs/de/shared";
import { StaffRoute } from "#staff/routes";

import { frames, reader, router } from "../support/reader.ts";

const one = RecordId.make("01a2a930-d446-784c-814f-d8efe3ea89df");
const other = RecordId.make("01a2a930-d44d-7269-ab1d-8522632a329f");

/** What the server was asked for, one question after the other, whether it does what it is told, and what waits there. */
class Server extends Context.Service<
  Server,
  {
    readonly questions: Ref.Ref<ReadonlyArray<string>>;
    readonly isWilling: Ref.Ref<boolean>;
    readonly queue: Ref.Ref<ReadonlyArray<RecordId>>;
    /** Closed while its answers take their time. */
    readonly answering: Latch.Latch;
  }
>()("test/Server") {
  static readonly layer = Layer.effect(
    this,
    Effect.all({
      questions: Ref.make<ReadonlyArray<string>>([]),
      isWilling: Ref.make(true),
      queue: Ref.make<ReadonlyArray<RecordId>>([one, other]),
      answering: Latch.make(true),
    }),
  );
}

const common = { success: Schema.String, ...known } as const;
class GetThing extends Query.Service<GetThing>()("test/GetThing", common) {}
class ListThings extends Query.Service<ListThings>()("test/ListThings", common) {}
class Remove extends Command.Service<Remove>()("test/Remove", {
  success: Schema.Void,
  error: Failure,
  ...changing,
}) {}

/** Changes something of the thing, which is still there afterwards. */
class Move extends Command.Service<Move>()("test/Move", {
  success: Schema.Void,
  error: Failure,
  ...changing,
}) {}

const answer = (question: string) =>
  Effect.map(
    Server,
    ({ answering, questions }) =>
      () =>
        Ref.update(questions, Array.append(question)).pipe(Effect.andThen(answering.await), Effect.as(question)),
  );

const { Tickets: address } = Router.navigable(StaffRoute);
const list = () => StaffRoute.Tickets.href();
const removal = { command: Remove, args: () => ({}), backTo: list };
const RemoveButton = Action.make("RemoveButton", Schema.Null, removal);
const Menu = More.make("Menu", Schema.Null, { remove: More.doing(removal) });
const RemoveForm = Form.about("RemoveForm", Schema.Null, { ...removal, input: Schema.Struct({ reason: Line }) });

const MoveButton = Action.make("MoveButton", Schema.Null, { command: Move, args: () => ({}) });
const Moved = UiSchema.TaggedEnum({ Moved: {} });

/** Leads elsewhere by itself once it is done, as pages do that have nothing taken away, or has another page loaded. */
const Moving = Html.component({
  name: "Moving",
  props: Schema.Struct({ label: Schema.String, way: Schema.Literals(["stays", "leads", "loads"]) }),
  model: Schema.Null,
  message: Moved,
}).make({
  init: () => null,
  update: {
    Moved: ($) =>
      ({
        stays: () => null,
        leads: () => $.run(address.push({ search: {} }).pipe(Command.asNoop)),
        loads: () => $.run(Leave.make({ to: list() }).pipe(Command.asNoop)),
      })[$.props.way](),
  },
  view: (h) => MoveButton(h, { props: { subject: null, label: h.props.label }, onEmit: { Done: () => Moved.Moved() } }),
});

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
      Moving(h, { key: "leads", props: { label: "Umzug", way: "leads" } }),
      Moving(h, { key: "loads", props: { label: "Auszug", way: "loads" } }),
      Moving(h, { key: "stays", props: { label: "Umbau", way: "stays" } }),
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
    init: () => ({ route: StaffRoute.CannedReplies({ search: {} }) }),
    update: { Moved: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(StaffRoute, model.route, (route) => ({ _tag: "Moved" as const, route })),
    ],
    view: (h, { route }) =>
      Telling(h, h.reads.words, null, () => h.main(route._tag === "CannedReplies" ? Thing(h, {}) : h.p("Liste"))),
  }),
  [{ provider: Words, props: () => reader }, Rights, Around, GoingOn.layer],
);

class ListQueue extends Query.Service<ListQueue>()("test/ListQueue", { ...common, success: Schema.Array(RecordId) }) {}
class GetEntry extends Query.Service<GetEntry>()("test/GetEntry", { ...common, args: { id: RecordId } }) {}
class RemoveEntry extends Command.Service<RemoveEntry>()("test/RemoveEntry", {
  args: { id: RecordId },
  success: Schema.Void,
  error: Failure,
  ...changing,
}) {}
const EntryMenu = More.make("EntryMenu", RecordId, {
  remove: More.doing({ command: RemoveEntry, args: (id: RecordId) => ({ id }), backTo: list }),
});

/** The page of an entry, which stands beside the queue. */
const Entry = Html.component({
  name: "Entry",
  props: Schema.Struct({ id: RecordId }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { entry: { query: GetEntry, args: ({ props: { id } }) => ({ id }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    EntryMenu(h, {
      props: { subject: h.props.id, shown: 1, entries: [{ name: "remove", label: "Eintrag", icon: "delete" }] },
    }),
});

/** A queue that begins with its first entry beside it, as long as nobody has opened another one. */
const Desk = Component.provide(
  Html.component({
    name: "Desk",
    model: Schema.Struct({ route: StaffRoute.subset(["Queue"]) }),
    message: UiSchema.TaggedEnum({ Moved: { route: StaffRoute.subset(["Queue"]) } }),
    reads: { words: Words },
    queries: { queue: { query: ListQueue, args: () => ({}) } },
  }).make({
    init: () => ({ route: StaffRoute.Queue({ search: {} }) }),
    update: { Moved: (_, { route }) => ({ route }) },
    subscriptions: ({ model }) => [
      Router.subscription(StaffRoute.subset(["Queue"]), model.route, (route) => ({ _tag: "Moved" as const, route })),
    ],
    view: (h, { route }) => {
      const { queue } = h.queries;
      const { open: opened } = route.search;
      const waiting = Option.getOrElse(AsyncResult.value(queue), () => []);
      const open = opened ?? (AsyncResult.isWaiting(queue) ? undefined : waiting[0]);
      const next = Array.head(Array.filter(waiting, (id) => id !== open));
      const beside = {
        title: "Liste",
        next: StaffRoute.Queue.href({
          search: Option.match(next, { onNone: () => ({}), onSome: (id) => ({ open: id }) }),
        }),
        open: { label: "Seite", href: "" },
      };
      return Telling(h, h.reads.words, null, () =>
        Panes(h, {
          isOffered: opened === undefined,
          back: { label: "Liste", href: list() },
          none: "Nichts",
          list: () => h.p("Liste"),
          entry:
            open === undefined
              ? null
              : Around(h, { props: { beside }, view: () => Entry(h, { key: open, props: { id: open } }) }),
        }),
      );
    },
  }),
  [{ provider: Words, props: () => reader }, Rights, Around, GoingOn.layer],
);

const services = Layer.mergeAll(
  frames,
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
  Move.toLayer(() => Effect.void),
  Router.Push.layer.pipe(Layer.provide(router)),
  ListQueue.toLayer(
    Effect.map(
      Server,
      ({ questions, queue }) =>
        () =>
          Effect.andThen(Ref.update(questions, Array.append("queue")), Ref.get(queue)),
    ),
  ),
  GetEntry.toLayer(
    Effect.map(
      Server,
      ({ questions }) =>
        ({ id }) =>
          Effect.as(Ref.update(questions, Array.append(id)), id),
    ),
  ),
  RemoveEntry.toLayer(
    Effect.map(
      Server,
      ({ queue }) =>
        ({ id }) =>
          Ref.update(
            queue,
            Array.filter((each) => each !== id),
          ),
    ),
  ),
  router,
).pipe(Layer.provideMerge(Server.layer));

const button = (name: string) => HtmlLocator.role("button", { name });
const here = Router.Router.useSync((routing) => routing.location().url);

const begin = Effect.gen(function* () {
  yield* Router.Router.use((routing) => routing.navigate(StaffRoute.CannedReplies.href({ search: {} })));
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
            assert.strictEqual(yield* here, StaffRoute.CannedReplies.href({ search: {} }));
            assert.deepStrictEqual(Array.sort(yield* Ref.get(questions), Order.String), ["list", "thing"]);
          }),
        );
      }

      effect("leaves before anything is asked again, although the thing is still there", () =>
        Effect.gen(function* () {
          const play = yield* begin;
          yield* play.click(button("Umzug"));
          assert.strictEqual(yield* here, list());
          assert.deepStrictEqual(yield* Ref.get((yield* Server).questions), ["list"]);
        }),
      );

      effect("asks for nothing while the browser loads another page, unless that never comes", () =>
        Effect.gen(function* () {
          const { questions } = yield* Server;
          const play = yield* begin;
          yield* play.click(button("Auszug"));
          assert.deepStrictEqual(yield* Ref.get(questions), []);
          // Whoever comes back to the page finds it as it was left, so it cannot wait for ever.
          yield* TestClock.adjust("10 seconds");
          assert.deepStrictEqual(Array.sort(yield* Ref.get(questions), Order.String), ["list", "thing"]);
        }),
      );

      effect("asks for nothing while the browser loads another page after somebody was asked whether to stay", () =>
        Effect.gen(function* () {
          const { questions } = yield* Server;
          const play = yield* begin;
          yield* play.type(HtmlLocator.role("textbox", { name: "Grund" }), "Neu");
          yield* play.click(button("Auszug"));
          yield* play.click(button(shared.common.discarding.label));
          assert.deepStrictEqual(yield* Ref.get(questions), []);
        }),
      );

      effect("asks for all of it once if the page stays", () =>
        Effect.gen(function* () {
          const play = yield* begin;
          yield* play.click(button("Umbau"));
          assert.deepStrictEqual(Array.sort(yield* Ref.get((yield* Server).questions), Order.String), [
            "list",
            "thing",
          ]);
        }),
      );

      effect("goes on asking for all of it while somebody is asked whether to stay", () =>
        Effect.gen(function* () {
          const { answering, questions } = yield* Server;
          const play = yield* begin;
          yield* play.type(HtmlLocator.role("textbox", { name: "Grund" }), "Neu");
          yield* answering.close;
          yield* play.click(button("Umbau"));
          // A step is tried while the answers are on their way, and given up.
          yield* Router.Router.use((routing) => routing.navigate(list()));
          yield* TestHost.settle;
          yield* play.click(button(shared.common.cancel));
          yield* answering.open;
          yield* TestHost.settle;
          assert.deepStrictEqual(Array.sort(yield* Ref.get(questions), Order.String), ["list", "thing"]);
        }),
      );

      effect("asks for nothing before somebody has said whether to stay for what is not saved", () =>
        Effect.gen(function* () {
          const { questions } = yield* Server;
          const play = yield* begin;
          yield* play.type(HtmlLocator.role("textbox", { name: "Grund" }), "Neu");
          yield* play.click(button("Umzug"));
          assert.deepStrictEqual(yield* Ref.get(questions), []);
          yield* play.click(button(shared.common.cancel));
          assert.deepStrictEqual(Array.sort(yield* Ref.getAndSet(questions, []), Order.String), ["list", "thing"]);
          yield* play.click(button("Umzug"));
          assert.deepStrictEqual(yield* Ref.get(questions), []);
          yield* play.click(button(shared.common.discarding.label));
          assert.strictEqual(yield* here, list());
          assert.deepStrictEqual(yield* Ref.get(questions), ["list"]);
        }),
      );

      effect("goes on with the next one beside a list, and offers nothing once the last one is gone", () =>
        Effect.gen(function* () {
          const { questions } = yield* Server;
          yield* Router.Router.use((routing) => routing.navigate(StaffRoute.Queue.href({ search: { open: one } })));
          const play = yield* HtmlPlay.make(Desk, {});
          yield* Ref.set(questions, []);
          yield* play.click(button("Eintrag"));
          assert.strictEqual(yield* here, StaffRoute.Queue.href({ search: { open: other } }));
          assert.notInclude(yield* Ref.getAndSet(questions, []), one);
          yield* play.click(button("Eintrag"));
          assert.strictEqual(yield* here, StaffRoute.Queue.href({ search: {} }));
          assert.deepStrictEqual(yield* Ref.get(questions), ["queue"]);
          yield* play.expect(Locator.text("Nichts")).toHaveCount(1);
        }),
      );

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
