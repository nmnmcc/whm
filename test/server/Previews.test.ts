/** What the words of a mail would look like, with facts that are made up or with those of a mail that went out. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Redacted } from "effect";

import { FieldKey } from "#domain/CustomFields";
import { InvoiceId } from "#domain/Ids";
import type { Attempt } from "#domain/Templates";
import * as CustomFields from "#server/CustomFields";
import { Database } from "#server/database/Database";
import { inquiry, known, operation } from "#server/Operation";
import * as Previews from "#server/Previews";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const words = {
  purpose: "InvoiceCreated",
  language: "de",
  draft: { subject: "Rechnung {{invoice}} für {{name}}", body: "Fällig: {{dueOn}}\n\n{{fields.office}}\n\n{{link}}" },
} as const satisfies Omit<Attempt, "specimen">;

/** Ada owes something, and has been told so. */
const told = Effect.gen(function* () {
  const { email, id } = yield* World.addCustomer("Ada");
  const { invoice } = yield* World.order(id, {
    products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
  });
  yield* Post.deliver({ _tag: "Customer", id }, { _tag: "InvoiceCreated", invoiceId: invoice.id });
  const [specimen] = yield* inquiry(Previews.specimens("InvoiceCreated"));
  assert.isDefined(specimen);
  return { customerId: id, email, invoiceId: InvoiceId.make(invoice.id), specimen };
});

const valueOf = (all: Effect.Success<ReturnType<typeof Previews.known>>, name: string) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(all, (each) => each.name === name),
      ({ value }) => value,
    ),
  );

layer(Post.layer, { buildPerTest: true })("Words of a mail that are tried", (test) => {
  test.effect("have the facts of a mail that went out, in the language that they are in", () =>
    Effect.gen(function* () {
      const root = yield* Desk.addAdmin("Root");
      const { customerId, invoiceId, specimen } = yield* told;
      yield* operation(
        CustomFields.add({
          key: FieldKey.make("office"),
          name: { en: "Office" },
          description: {},
          shape: { _tag: "Line", most: 100, pattern: null },
          staffOnly: false,
          required: false,
          asked: true,
          onInvoice: false,
          origin: false,
          enabled: true,
          owner: { _tag: "Customers" },
        }),
      ).pipe(Desk.asAdmin(root));
      yield* World.onAccount(
        customerId,
        CustomFields.answer({ _tag: "Customer", customerId }, { office: Redacted.make("Room 12") }, "customer"),
      );
      const { number } = yield* Database.use(({ read }) =>
        known(read.query.invoices.findFirst({ where: { id: invoiceId } })),
      );
      const { subject, text } = yield* inquiry(Previews.preview({ ...words, specimen: specimen.id }));
      assert.strictEqual(subject, `Rechnung ${number} für Ada`);
      assert.include(text, "Room 12");
      assert.include(text, `/invoices/${invoiceId}`);

      const all = yield* inquiry(Previews.known({ purpose: "InvoiceCreated", language: "de", specimen: specimen.id }));
      assert.strictEqual(valueOf(all, "invoice"), number);
      assert.strictEqual(valueOf(all, "name"), "Ada");
      assert.strictEqual(valueOf(all, "fields.office"), "Room 12");
      assert.notStrictEqual(valueOf(all, "lines"), "");
      const madeUp = yield* inquiry(Previews.known({ purpose: "InvoiceCreated", language: "de", specimen: null }));
      assert.notStrictEqual(valueOf(madeUp, "invoice"), number);
      assert.deepStrictEqual(
        Array.map(madeUp, ({ name }) => name),
        Array.map(all, ({ name }) => name),
      );

      // Whoever tries them is the one who gets them, and not the customer.
      yield* Post.clear;
      yield* inquiry(
        Previews.sendTest({
          ...words,
          purpose: "Customer",
          draft: { subject: "Hi", body: "{{name}}" },
          specimen: null,
        }),
      ).pipe(Desk.asAdmin(root));
      assert.lengthOf(yield* Post.letters, 1);
    }),
  );

  test.effect("have the facts of a mail only for whoever may read it, and only where it said the same", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Root");
      const { specimen } = yield* told;
      const { id } = specimen;
      const biller = yield* Desk.addColleague("Bill", ["customers", "billing"]);
      const helper = yield* Desk.addColleague("Hank", ["customers", "support"]);
      const offered = inquiry(Previews.specimens("InvoiceCreated"));
      assert.deepStrictEqual(yield* offered.pipe(Desk.asAdmin(biller)), [specimen]);
      assert.deepStrictEqual(yield* offered.pipe(Desk.asAdmin(helper)), []);
      const tried = Effect.flip(inquiry(Previews.preview({ ...words, specimen: id })));
      World.isWith(yield* tried.pipe(Desk.asAdmin(helper)), { _tag: "NotFound" });
      World.isWith(
        yield* Effect.flip(inquiry(Previews.known({ purpose: "InvoicePaid", language: "en", specimen: id }))),
        {
          _tag: "NotFound",
        },
      );
    }),
  );

  test.effect("say nothing of what let somebody in", () =>
    Effect.gen(function* () {
      const { customerId } = yield* told;
      const link = Redacted.make("https://my.example/reset/secret");
      const until = yield* DateTime.now;
      yield* Post.deliver(
        { _tag: "Owner", customerId },
        { _tag: "ResetPassword", link, until, from: null },
        Post.mailOf(1),
      );
      assert.deepStrictEqual(yield* inquiry(Previews.specimens("ResetPassword")), []);
    }),
  );
});
