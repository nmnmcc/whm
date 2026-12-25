import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref, Struct } from "effect";

import { type CustomerId, InvoiceId } from "#domain/Ids";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { ModuleError } from "#server/modules/ModuleError";
import { first, inquiry, known, ofAccount, operation } from "#server/Operation";
import * as OwnInvoices from "#server/OwnInvoices";
import * as Payments from "#server/Payments";
import * as PaymentTokens from "#server/security/PaymentTokens";

import * as World from "../support/world.ts";

const card = (customerId: CustomerId) =>
  operation(
    Effect.flatMap(PaymentTokens.stored(Redacted.make("card")), (stored) =>
      Writer.use((writer) =>
        known(
          first(
            writer
              .insert(tables.payMethods)
              .values({ customerId, gateway: "stripe", ...stored, label: "Visa 4242", position: 0 })
              .returning({ id: tables.payMethods.id }),
          ),
        ),
      ),
    ),
  );

/** What the log of an invoice says of attempts to pay it, the oldest first. */
const attempts = (id: InvoiceId) =>
  Effect.map(inquiry(Billing.log(id)), ({ entries }) =>
    Array.flatMap(Array.reverse(entries), ({ activity }) =>
      activity._tag === "ChargeFailed" || activity._tag === "PaymentBegun" || activity._tag === "PaymentFailed"
        ? [activity]
        : [],
    ),
  );

/** What the customer is told of those that failed, the latest first. */
const failures = (customerId: CustomerId, id: InvoiceId) =>
  Effect.map(inquiry(ofAccount(customerId)(OwnInvoices.view(id))), (invoice) =>
    Array.map(invoice.failures, Struct.omit(["at", "id"])),
  );

layer(World.layer, { buildPerTest: true })("Attempts to pay an invoice", (test) => {
  test.effect(
    "stand in its log with what came of them, and the customer reads which failed, but not what the provider said",
    () =>
      Effect.gen(function* () {
        const { trouble } = yield* World.Outside;
        const { id: customerId } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const { invoice } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
        const { id } = invoice;
        const about = { gateway: "stripe", invoice: "INV-1", invoiceId: id };
        const amount = World.dollars(1000);
        assert.deepStrictEqual(yield* failures(customerId, id), []);

        const { id: visa } = yield* card(customerId);
        yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "Insufficient funds.", cause: "funds" }));
        yield* Effect.flip(Payments.pay({ customerId, id }, visa));
        yield* Ref.set(trouble, undefined);
        const charged = { gateway: "stripe", method: "Visa 4242", amount, cause: "funds" } as const;
        assert.deepStrictEqual(yield* failures(customerId, id), [charged]);

        yield* Payments.checkout({ customerId, id }, "stripe", computer);
        const failed = { _tag: "Failed", payableId: id, reference: "card-1", reason: "Declined" } as const;
        // The provider says so when the customer comes back, and once more by itself.
        yield* World.tell(failed, failed);
        const begun = { gateway: "stripe", method: "", amount: null, cause: null };
        assert.deepStrictEqual(yield* failures(customerId, id), [begun, charged]);
        yield* Payments.checkout({ customerId, id }, "stripe", computer);
        yield* World.tell(failed);
        assert.deepStrictEqual(yield* attempts(id), [
          {
            _tag: "ChargeFailed",
            ...about,
            method: "Visa 4242",
            amount,
            reason: "Insufficient funds.",
            cause: "funds",
          },
          { _tag: "PaymentBegun", ...about, amount },
          { _tag: "PaymentFailed", ...about, reason: "Declined", cause: null },
          { _tag: "PaymentBegun", ...about, amount },
          { _tag: "PaymentFailed", ...about, reason: "Declined", cause: null },
        ]);

        yield* World.pay(invoice, "pi_1", 1000);
        yield* World.tell(failed);
        assert.lengthOf(yield* failures(customerId, id), 3);
        assert.lengthOf(yield* attempts(id), 5);
      }),
  );

  test.effect("are not in the log of another invoice, and there is none of an invoice that does not exist", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const one = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const other = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      yield* Payments.checkout({ customerId, id: one.invoice.id }, "stripe", computer);
      assert.lengthOf(yield* attempts(one.invoice.id), 1);
      assert.deepStrictEqual(yield* attempts(other.invoice.id), []);
      World.isWith(yield* Effect.flip(attempts(InvoiceId.make("00000000-0000-7000-8000-000000000000"))), {
        _tag: "NotFound",
      });
    }),
  );
});
