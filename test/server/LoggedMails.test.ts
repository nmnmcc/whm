import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Stream, Struct } from "effect";

import { type AdminId, OrderId, QuoteId, TodoId } from "#domain/Ids";
import type { Message } from "#domain/Message";
import type { Permission } from "#domain/Permission";
import { Email } from "#domain/Text";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Inbound from "#server/Inbound";
import * as Incoming from "#server/Incoming";
import { readersOf } from "#server/mail/Readers";
import * as Mails from "#server/Mails";
import { inquiry, known, operation } from "#server/Operation";

import { addAdmin, addDepartment, asAdmin } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** Somebody of the staff who may do only this. */
const addColleague = (
  name: string,
  permissions: ReadonlyArray<Permission>,
  values?: Partial<typeof tables.admins.$inferInsert>,
) =>
  Effect.gen(function* () {
    const id = yield* addAdmin(name, [], values);
    const { roleId } = yield* Database.use(({ read }) => known(read.query.admins.findFirst({ where: { id } })));
    yield* operation(
      Writer.use((writer) =>
        writer
          .update(tables.roles)
          .set({ permissions: [...permissions] })
          .where(eq(tables.roles.id, roleId)),
      ),
    );
    return id;
  });

const subjectsFor = (id: AdminId) =>
  Effect.map(inquiry(Mails.log({})).pipe(asAdmin(id)), ({ entries }) => Array.map(entries, Struct.get("message")));

layer(Post.layer, { buildPerTest: true })("The log of mails", (test) => {
  test.effect("has each mail only for whoever may see what it tells of", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { invoice } = yield* World.order(id, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      const messages: ReadonlyArray<Message> = [
        { _tag: "Welcome" },
        { _tag: "InvoiceCreated", invoiceId: invoice.id },
        {
          _tag: "Custom",
          about: { _tag: "Invoice", id: invoice.id },
          draft: { en: { subject: "About what you owe", body: "Please pay." } },
          templateId: null,
          isMarketing: false,
        },
      ];
      yield* Effect.forEach(messages, (message, index) =>
        Post.deliver({ _tag: "Customer", id }, message, Post.mailOf(index)),
      );
      const all = ["Custom", "InvoiceCreated", "Welcome"];
      assert.deepStrictEqual(yield* subjectsFor(yield* addAdmin("Root")), all);
      assert.deepStrictEqual(yield* subjectsFor(yield* addColleague("Books", ["logs", "billing"])), [
        "Custom",
        "InvoiceCreated",
      ]);
      assert.deepStrictEqual(yield* subjectsFor(yield* addColleague("Clerk", ["logs", "customers"])), ["Welcome"]);
      const auditor = yield* addColleague("Auditor", ["logs"]);
      assert.isEmpty(yield* subjectsFor(auditor));
      const kept = yield* Database.use(({ read }) => read.query.emailLogs.findMany({ columns: { id: true } }));
      const seen = yield* Effect.forEach(kept, (one) =>
        Effect.isSuccess(inquiry(Mails.mail(one.id)).pipe(asAdmin(auditor))),
      );
      assert.deepStrictEqual(seen, [false, false, false]);
    }),
  );

  test.effect("says of a to-do only what whoever reads may see", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada");
      const { invoice } = yield* World.order(id, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      const grace = yield* addAdmin("Grace");
      const todoId = TodoId.make("6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1eff");
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.todos).values({
            id: todoId,
            title: "Ada cannot pay",
            text: "She has told me why.",
            about: { _tag: "Invoice", id: invoice.id },
            assigneeId: grace,
          }),
        ),
      );
      yield* Post.deliver({ _tag: "Person", person: { _tag: "Admin", id: grace } }, { _tag: "StaffTodo", todoId });
      assert.include((yield* Post.onlyLetter).text, "Ada cannot pay");
      const [kept] = yield* Database.use(({ read }) => read.query.emailLogs.findMany());
      assert.notInclude(kept?.subject, "Ada");
      assert.notInclude(kept?.body, "Ada");
      assert.notInclude(kept?.body, "told me why");
    }),
  );

  test.effect(
    "goes to those of the staff who may see what it tells of, and not only what they want to hear about",
    () =>
      Effect.gen(function* () {
        yield* addAdmin("Root");
      const hear = { notices: { orders: "now" } } as const;
        const seller = yield* addColleague("Seller", ["orders"], hear);
        yield* addColleague("Books", ["orders", "billing"], hear);
        const readers = (message: Message) =>
          Effect.map(
            inquiry(readersOf({ _tag: "Staff", notice: "orders" }, message, { facts: () => ({}) })),
            Array.map(({ address }) => address),
          );
        const quoteId = QuoteId.make("6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1eff");
        const orderId = OrderId.make("6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1eff");
        const [sales, books] = [Email.make("seller@staff.example"), Email.make("books@staff.example")];
        assert.deepStrictEqual(yield* readers({ _tag: "StaffNewOrder", orderId }), [sales, books]);
        assert.deepStrictEqual(yield* readers({ _tag: "StaffQuoteAnswered", quoteId, stage: "accepted" }), [books]);
        const alone = { _tag: "Colleague", id: seller, notice: "orders" } as const;
        const told = readersOf(alone, { _tag: "StaffQuoteAnswered", quoteId, stage: "lost" }, { facts: () => ({}) });
        assert.isEmpty(yield* inquiry(told));
      }),
  );
});

const arrivedFor = (id: AdminId) =>
  Effect.map(inquiry(Incoming.list({})).pipe(asAdmin(id)), ({ entries }) =>
    Array.map(entries, Struct.get("recipient")),
  );

const letter = (to: string) =>
  Stream.succeed(
    new TextEncoder().encode(
      `From: Ada <ada@example.com>\r\nTo: ${to}\r\nSubject: For ${to}\r\nAuto-Submitted: auto-replied\r\n\r\nSecret.\r\n`,
    ),
  );

layer(World.layer, { buildPerTest: true })("The log of mails that came in", (test) => {
  test.effect("has what is in no ticket only for those of the department that it was written to", () =>
    Effect.gen(function* () {
      const [desk, sales] = yield* Effect.forEach(["desk", "sales"], (name) =>
        addDepartment(name, { email: Email.make(`${name}@host.example`) }),
      );
      const everybody = yield* addAdmin("Grace");
      const supporter = yield* addAdmin("Help", Array.fromNullishOr(desk));
      const seller = yield* addAdmin("Sales", Array.fromNullishOr(sales));
      yield* Effect.forEach(["desk", "sales", "nobody"], (name) => Inbound.receive(letter(`${name}@host.example`)));
      const [atNobody, atSales, atDesk] = [
        Email.make("nobody@host.example"),
        Email.make("sales@host.example"),
        Email.make("desk@host.example"),
      ];
      assert.deepStrictEqual(yield* arrivedFor(everybody), [atNobody, atSales, atDesk]);
      assert.deepStrictEqual(yield* arrivedFor(supporter), [atDesk]);
      assert.deepStrictEqual(yield* arrivedFor(seller), [atSales]);
      const kept = yield* Database.use(({ read }) => read.query.incomingMails.findMany({ orderBy: { id: "asc" } }));
      const read = yield* Effect.forEach(kept, ({ id }) =>
        Effect.isSuccess(inquiry(Incoming.view(id)).pipe(asAdmin(seller))),
      );
      assert.deepStrictEqual(read, [false, true, false]);
    }),
  );
});
