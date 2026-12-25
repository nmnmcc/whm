/** What is there to be put into an answer: canned replies as they read in the ticket, and links to the help. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Struct } from "effect";

import type { AdminId, TicketId } from "#domain/Ids";
import type { ReadyFilter } from "#domain/Support";
import type { Readers } from "#domain/Vocabulary";
import * as Articles from "#server/Articles";
import * as Categories from "#server/Categories";
import { inquiry, operation } from "#server/Operation";
import * as ReadyTexts from "#server/ReadyTexts";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const find = (who: AdminId, id: TicketId, filter: ReadyFilter = {}) =>
  inquiry(ReadyTexts.find(id, filter)).pipe(Desk.asAdmin(who));

const said = Array.map(({ parts }: { readonly parts: ReadonlyArray<{ readonly text: string }> }) =>
  Array.join(Array.map(parts, Struct.get("text")), ""),
);

const addReply = (name: string, message: string, category = "") =>
  operation(Support.addCannedReply({ category, name, message: { en: message } }));

const addSection = (name: string) =>
  operation(Categories.add({ name: { en: name }, parentId: null, readers: "everyone", position: 0 }));

const addArticle = (title: string, readers: Readers) =>
  Effect.flatMap(addSection(title), (categoryId) =>
    operation(
      Articles.add({
        title: { en: title },
        body: { en: `**${title}** and names with ümlauts.` },
        categoryId,
        readers,
        position: 0,
        tags: [],
        publishedAt: DateTime.makeUnsafe(0),
      }),
    ),
  );

/** Two canned replies and an article for each kind of reader. */
const asked = Effect.gen(function* () {
  const ada = yield* Desk.addAdmin("Ada");
  const { id: customerId } = yield* World.addCustomer("Lena *Schmidt*");
  const departmentId = yield* Desk.addDepartment("Desk");
  const ticket = yield* Desk.open(customerId, departmentId);
  yield* Effect.gen(function* () {
    yield* addReply("Outage", "We are on it. Write `{{name}}` if you like.");
    yield* addReply("Names with Umlauts", "Hello {{name}},\n\nthey work, says {{staff}}.", "Domains");
    yield* addArticle("Domains", "everyone");
    yield* addArticle("Invoices", "customers");
    yield* addArticle("Keys", "nobody");
  }).pipe(Desk.asAdmin(ada));
  return { ada, departmentId, ticket };
});

layer(World.layer, { buildPerTest: true })("What is ready to go into an answer", (test) => {
  test.effect("reads as it would in the ticket, and says what was put in", () =>
    Effect.gen(function* () {
      const { ada, ticket } = yield* asked;
      const { replies } = yield* find(ada, ticket.id);
      assert.deepStrictEqual(said(replies), [
        "We are on it. Write `{{name}}` if you like.",
        "Hello Lena \\*Schmidt\\*,\n\nthey work, says Ada.",
      ]);
      const facts = Array.flatMap(replies, ({ parts }) => Array.filter(parts, Struct.get("isFact")));
      assert.deepStrictEqual(Array.map(facts, Struct.get("text")), ["Lena \\*Schmidt\\*", "Ada"]);
    }),
  );

  test.effect("is found by its name, its category and its text, and by the name first", () =>
    Effect.gen(function* () {
      const { ada, ticket } = yield* asked;
      const names = (search: string) =>
        Effect.map(find(ada, ticket.id, { search }), ({ replies }) => Array.map(replies, Struct.get("name")));
      assert.deepStrictEqual(yield* names("UMLAUT"), ["Names with Umlauts"]);
      assert.deepStrictEqual(yield* names("domains"), ["Names with Umlauts"]);
      assert.deepStrictEqual(yield* names("names if"), []);
      yield* addReply("An umlaut", "Hello.").pipe(Desk.asAdmin(ada));
      yield* addReply("A hint", "Umlauts work.").pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* names("umlaut"), ["An umlaut", "Names with Umlauts", "A hint"]);
    }),
  );

  test.effect("links only to what whoever asked can open", () =>
    Effect.gen(function* () {
      const { ada, departmentId, ticket } = yield* asked;
      const guest = yield* Desk.openAsGuest(departmentId);
      const titles = (id: TicketId) =>
        Effect.map(find(ada, id, { search: "ümlauts" }), ({ articles }) =>
          Array.map(articles, ({ beginning, title }) => [title.text, beginning]),
        );
      const domains = ["Domains", "Domains and names with ümlauts."];
      const invoices = ["Invoices", "Invoices and names with ümlauts."];
      assert.sameDeepMembers(yield* titles(ticket.id), [domains, invoices]);
      assert.deepStrictEqual(yield* titles(guest.id), [domains]);
      const [first] = (yield* find(ada, guest.id)).articles;
      assert.match(first?.link ?? "", /^\[Domains\]\(https?:\/\/.*\/[\da-f-]+\)$/);
      const outsider = yield* Desk.addAdmin("Cy", [yield* Desk.addDepartment("Sales")]);
      assert.strictEqual(yield* Desk.answerOf(find(outsider, ticket.id)), "NotFound");
    }),
  );
});
