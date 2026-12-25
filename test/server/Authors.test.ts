/** Who has said something for an account, also once somebody else owns it. */
import { assert, layer } from "@effect/vitest";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Order, pipe, Record, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import * as Rate from "#domain/Rate";
import { Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Attachments from "#server/Attachments";
import * as Authors from "#server/Authors";
import * as CustomerFiles from "#server/CustomerFiles";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Handovers from "#server/Handovers";
import * as Merging from "#server/Merging";
import { inquiry, known, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as QuoteMessages from "#server/QuoteMessages";
import * as Quotes from "#server/Quotes";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

/** Who has said something, whatever comes first. */
const names = (said: ReadonlyArray<{ readonly name: string | null }>) =>
  Array.sort(
    Array.map(said, ({ name }) => name ?? ""),
    Order.String,
  );

/** What is said about a ticket, a quote and a project of an account, by its owner first and then by one of its members. */
const conversations = Effect.fnUntraced(function* (
  { id, ownerId }: { readonly id: CustomerId; readonly ownerId: UserId },
  member: { readonly id: ContactId; readonly userId: UserId },
) {
  yield* World.setRules({ projects: true, projectsShown: ["messages", "files"] });
  const adminId = yield* Desk.addAdmin("Ida");
  const staff = { id: adminId, permissions: ["all"] } as const;
  const quoteId = yield* operation(
    Effect.gen(function* () {
      const made = yield* Quotes.create({
        recipient: { _tag: "Customer", id },
        subject: "A new shop",
        validUntil: CalendarDate.make("2025-02-14"),
        introduction: "",
        deposit: null,
        steps: [],
        notes: "",
        staffNotes: "",
        lines: [
          {
            description: "Design",
            details: "",
            quantity: 1,
            discount: Rate.zero,
            taxable: true,
            unitPrice: World.dollars(3000).amount,
          },
        ],
      });
      yield* Quotes.send(made);
      return made;
    }),
  );
  const projectId = yield* operation(Projects.create({ ...blank, customerId: id }, staff)).pipe(Desk.asAdmin(adminId));
  const ticket = yield* Desk.open(id, yield* Desk.addDepartment("Help"));

  const authors = [
    { userId: ownerId, contactId: null },
    { userId: member.userId, contactId: member.id },
  ];
  yield* Effect.forEach(authors, ({ contactId, userId }) =>
    Effect.gen(function* () {
      yield* World.onAccount(id, Support.asCustomer(Support.reply(ticket.number, { message: "Hello" }, [])));
      yield* World.onAccount(id, QuoteMessages.post(quoteId, { message: "Hello" }));
      yield* Attachments.withFiles(
        [Desk.upload("plan.pdf")],
        (files) => World.onAccount(id, Projects.write(projectId, { message: "Hello" }, files)),
        "attachments",
      );
      yield* Attachments.withFiles(
        [Desk.upload("letter.pdf")],
        (files) => World.onAccount(id, CustomerFiles.send({ answersId: null, serviceId: null }, files)),
        "accounts",
      );
    }).pipe(Effect.provideService(Actor, { _tag: "User", id: userId, contactId, ip: "::1" })),
  );
  const { read } = yield* Database;
  const said = Effect.gen(function* () {
    // The account may be a part of another one by now.
    const { customerId } = yield* known(read.query.projects.findFirst({ where: { id: projectId } }));
    const letters = customerId === null ? [] : yield* inquiry(CustomerFiles.list(customerId));
    const { own: quote } = yield* inquiry(Quotes.find(quoteId));
    const project = yield* inquiry(Projects.view(projectId, staff)).pipe(Desk.asAdmin(adminId));
    const { replies } = yield* Desk.staffView(adminId, ticket.id);
    return {
      ticket: names(replies),
      quote: names(quote.messages),
      project: names(project.messages),
      files: names(Array.map(project.files, Struct.get("by"))),
      letters: names(Array.map(letters, ({ author: name }) => ({ name }))),
    };
  });
  return { said };
});

const mary = Email.make("mary@example.org");

layer(World.layer, { buildPerTest: true })("What is said for an account", (test) => {
  test.effect("stays with whoever has said it once somebody else owns the account", () =>
    Effect.gen(function* () {
      const lena = yield* World.addCustomer("Lena Schmidt");
      const member = yield* Desk.addMember(lena.id, { email: mary, name: "Mary Shelley" });
      const next = yield* Desk.addMember(lena.id, { email: Email.make("office@example.org"), name: "Ada" });
      const { said } = yield* conversations(lena, member);
      const both = ["Lena Schmidt", "Mary Shelley"];
      const before = { ticket: ["Lena Schmidt", ...both], quote: both, project: both, files: both, letters: both };
      assert.deepStrictEqual(yield* said, before);

      yield* World.onAccount(lena.id, Accounts.update({ name: "Schmidt Ltd" }));
      yield* World.onAccount(lena.id, Handovers.giveNow(next.id)).pipe(Desk.asAdmin(yield* Desk.addAdmin("Clara")));
      assert.deepStrictEqual(yield* said, before);
    }),
  );

  test.effect(
    "stays with whoever has said it once the account is part of another one, and when it is split again",
    () =>
      Effect.gen(function* () {
        const lena = yield* World.addCustomer("Lena Schmidt");
        const member = yield* Desk.addMember(lena.id, { email: mary, name: "Mary Shelley" });
        const { id } = yield* World.addCustomer("Schmidt Ltd");
        const { said } = yield* conversations(lena, member);
        const before = yield* said;
        yield* operation(Merging.mergeAs(id, { otherId: lena.id, remains: "this", facts: {}, answers: {} }));
        assert.deepStrictEqual(yield* said, before);
        yield* World.onAccount(id, Merging.split());
        assert.deepStrictEqual(yield* said, before);
      }),
  );

  test.effect("is known wherever a record names somebody of the account", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const covered = Array.map(yield* operation(Authors.ofOwner(id)), ({ table }) => getTableConfig(table).name);
      const naming = pipe(
        Record.values(tables),
        Array.filter((table) => is(table, PgTable)),
        Array.map(getTableConfig),
        Array.filter(({ foreignKeys }) =>
          Array.some(
            foreignKeys,
            (key) => key.onDelete === "set null" && key.reference().foreignTable === tables.contacts,
          ),
        ),
        Array.map(Struct.get("name")),
      );
      // An account names to whom its invoices are written, and says nothing by that. An errand of staff says of itself
      // whether it was in the place of the owner.
      assert.sameMembers(naming, ["customers", "errands", ...covered]);
    }),
  );
});
