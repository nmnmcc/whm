/** What becomes of what staff write in a ticket, while time goes by. */
import { assert, layer } from "@effect/vitest";
import { Array, Context, DateTime, Effect, Layer, Ref, Schema, String } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { ToasterRelay } from "effect/ui/kit";
import { Locator, TestHost } from "effect/ui/testing";

import { Telling } from "#components/Frame";
import * as GoingOn from "#components/GoingOn";
import { Undo } from "#components/Undo";
import { Words } from "#components/Words";
import { blankDraft, DraftInput, Drafts, DraftView, Sending } from "#domain/Drafts";
import { TicketId } from "#domain/Ids";
import { shared } from "#localization/catalogs/de/shared";
import { texts } from "#localization/catalogs/de/staff/index";
import * as Answering from "#staff/Answering";
import { StaffClient } from "#staff/Client";
import { Texts } from "#staff/Texts";

import { reader, router } from "../support/reader.ts";

const ticketId = TicketId.make("0198f000-0000-7000-8000-000000000001");

const Message = UiSchema.TaggedEnum({ Typed: { message: Schema.String }, Answered: {}, Undid: { id: Schema.String } });

/** A ticket with a field and nothing else. It says what the provider says of what is written there. */
const Page = Component.provide(
  Html.component({
    name: "Page",
    props: Schema.Struct({ sending: Sending }),
    model: Schema.Null,
    message: Message,
    reads: {
      words: Words,
      answering: { provider: Answering.Answering, report: () => ({ ticketId, sending: null }) },
    },
  }).make({
    init: () => null,
    update: {
      Typed: ($, { message }) =>
        $.send(Answering.Answering, Answering.Wrote({ ticketId, draft: { ...blankDraft, message } })),
      Answered: ($) => $.send(Answering.Answering, Answering.Sent({ ticketId, sending: $.props.sending })),
      Undid: ($, { id }) => $.run(Undo.make({ id }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { answering, words } = h.reads;
      const { isLost, isSaved, returned } = answering;
      return Telling(
        h,
        words,
        () =>
          h.main(
            ToasterRelay(h, {}),
            h.input.attr("aria-label", "Antwort").on("input", ({ value }) => Message.Typed({ message: value })),
            h.button.on("click", Message.Answered()).children("Senden"),
            h.output(isLost ? "nirgends" : isSaved ? "auf dem Server" : "im Fenster"),
            h.blockquote(returned?.draft.message ?? ""),
          ),
        (id) => Message.Undid({ id }),
      );
    },
  }),
  [
    { provider: Words, props: () => reader },
    { provider: Texts, props: () => ({ texts }) },
    Answering.Answering,
    Answering.layer.pipe(Layer.provideMerge(Undo.layer)),
    GoingOn.layer,
  ],
);

const answer = { ...blankDraft, message: "Guten Tag, Frau Schmidt" };

/** The server, of which a test says whether it is there and what it has. */
class Server extends Context.Service<Server>()("wsctl/test/Server", {
  make: Effect.gen(function* () {
    return {
      told: yield* Ref.make(Array.empty<string>()),
      isDown: yield* Ref.make(false),
      drafts: yield* Ref.make<Drafts>({ own: null, sending: null, others: [] }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

const json = <S extends Schema.Top>(schema: S, value: S["Type"]) =>
  Effect.map(Schema.encodeEffect(Schema.toCodecJson(schema))(value), (body) => Response.json(body));

const http = Layer.effect(
  HttpClient.HttpClient,
  Server.useSync(({ drafts, isDown, told }) =>
    HttpClient.make((request, url) =>
      Effect.gen(function* () {
        const body = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
        const asks = `${request.method} ${String.replace(/.*\//, "")(url.pathname)}`;
        yield* Ref.update(told, Array.append(`${asks} ${body}`));
        if (yield* Ref.get(isDown)) return new Response(null, { status: 503 });
        if (asks === "PUT presence") return Response.json([]);
        if (asks === "GET drafts") return yield* json(Drafts, yield* Ref.get(drafts));
        const of = (draft: DraftInput) =>
          Effect.flatMap(DateTime.now, (changedAt) => json(DraftView, { ...draft, changedAt, unsent: null }));
        if (asks === "DELETE sending") return yield* of(answer);
        return asks === "PUT draft"
          ? yield* of(yield* Schema.decodeEffect(Schema.fromJsonString(DraftInput))(body))
          : new Response(null, { status: 204 });
      }).pipe(
        Effect.orDie,
        Effect.map((response) => HttpClientResponse.fromWeb(request, response)),
      ),
    ).pipe(HttpClient.mapRequest(HttpClientRequest.prependUrl("https://billing.example"))),
  ),
);

const field = HtmlLocator.role("textbox", { name: "Antwort" });
const button = (name: string) => HtmlLocator.role("button", { name });
const place = Locator.tag("output");
const returned = Locator.tag("blockquote");

/** Lets time go by, and the page do what it does then. */
const pass = (seconds: number) =>
  Effect.repeat(Effect.andThen(TestClock.adjust("1 second"), TestHost.settle), { times: seconds - 1 });

const askedOf = (what: string) =>
  Server.use(({ told }) => Effect.map(Ref.get(told), Array.filter(String.startsWith(what))));
const saved = askedOf("PUT draft");

/** The page of somebody who has an answer that is sent in half a minute. */
const come = Effect.gen(function* () {
  const sending = {
    ...answer,
    files: 0,
    sendsAt: DateTime.add(yield* DateTime.now, { seconds: 30 }),
    status: null,
    assigneeId: null,
  };
  return yield* HtmlPlay.make(Page, { sending });
});

const services = StaffClient.layer.pipe(
  Layer.provide(http),
  Layer.provideMerge(Server.layer),
  Layer.provideMerge(router),
  Layer.provideMerge(TestHost.layer()),
);

layer(services, { buildPerTest: true })("What staff write in a ticket", ({ effect }) => {
  effect("is saved while they write, and not with every letter", () =>
    Effect.gen(function* () {
      const play = yield* come;
      yield* play.type(field, "Guten");
      yield* play.expect(place).toHaveText("im Fenster");
      yield* pass(1);
      yield* play.type(field, "Guten Tag");
      yield* pass(1);
      yield* play.expect(place).toHaveText("auf dem Server");
      assert.deepStrictEqual(yield* saved, ['PUT draft {"message":"Guten Tag","internal":false,"note":""}']);
      yield* pass(60);
      assert.lengthOf(yield* saved, 1);
    }),
  );

  effect("is seen by colleagues for as long as they have the ticket open", () =>
    Effect.gen(function* () {
      yield* come;
      assert.lengthOf(yield* askedOf("PUT presence"), 1);
      yield* pass(45);
      assert.lengthOf(yield* askedOf("PUT presence"), 3);
    }),
  );

  effect("is said to be nowhere while nobody is there to take it, and saved later", () =>
    Effect.gen(function* () {
      const { isDown } = yield* Server;
      const play = yield* come;
      yield* Ref.set(isDown, true);
      yield* play.type(field, "Guten Tag");
      yield* pass(2);
      yield* play.expect(place).toHaveText("nirgends");
      yield* Ref.set(isDown, false);
      yield* pass(15);
      yield* play.expect(place).toHaveText("auf dem Server");
      assert.lengthOf(yield* saved, 2);
    }),
  );

  effect("comes back if they take it back, and no draft of it is left at the server meanwhile", () =>
    Effect.gen(function* () {
      const { told } = yield* Server;
      const play = yield* come;
      yield* play.type(field, answer.message);
      yield* play.click(button("Senden"));
      yield* pass(2);
      assert.deepStrictEqual(yield* saved, ['PUT draft {"message":"","internal":false,"note":""}']);
      yield* play.click(button(shared.common.undo));
      yield* play.expect(returned).toHaveText(answer.message);
      assert.include(yield* Ref.get(told), "DELETE sending ");
      // There is nothing to take back any more.
      yield* TestHost.settle;
      yield* play.expect(Locator.attr("data-ending-style")).toExist();
    }),
  );

  effect("comes back and is told of if the server could not send it", () =>
    Effect.gen(function* () {
      const { drafts } = yield* Server;
      const play = yield* come;
      yield* play.click(button("Senden"));
      const since = yield* DateTime.now;
      yield* pass(20);
      yield* play.expect(returned).toHaveText("");
      yield* Ref.set(drafts, {
        own: { ...answer, changedAt: since, unsent: { rule: "ticket_changed", since } },
        sending: null,
        others: [],
      });
      yield* pass(20);
      yield* play.expect(returned).toHaveText(answer.message);
      yield* play.expect(Locator.text(texts.support.composer.unsent)).toExist();
    }),
  );
});
