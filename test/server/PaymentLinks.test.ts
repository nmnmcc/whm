import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Option, pipe, Redacted, Ref, String, Struct } from "effect";

import type { ActorKind } from "#domain/Actor";
import * as Amount from "#domain/Amount";
import type { CustomerId, InvoiceId } from "#domain/Ids";
import type { PaymentLinkInput } from "#domain/PaymentLinks";
import { Email } from "#domain/Text";
import { computer } from "#plugin/Testing";
import { Actor, inPerson } from "#server/Actor";
import { Database } from "#server/database/Database";
import { enclosures, sharedInvoicePdf } from "#server/documents/Documents";
import * as Erasure from "#server/Erasure";
import * as History from "#server/History";
import * as Invoices from "#server/Invoices";
import type { Payable } from "#server/modules/Gateway";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as OwnInvoices from "#server/OwnInvoices";
import * as PaymentLinks from "#server/PaymentLinks";
import * as Payments from "#server/Payments";

import { addAdmin, answerOf } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const office = Email.make("books@example.net");

const invoiceFor = (customerId: CustomerId, amount: number) =>
  Effect.map(
    World.onAccount(
      customerId,
      Invoices.raise({
        lines: [{ kind: "manual", description: "Work", amount: Amount.Amount.make(amount), taxable: false }],
        due: World.begin,
      }),
    ),
    Struct.get("id"),
  );

const share = (
  customerId: CustomerId,
  invoices: Array.NonEmptyReadonlyArray<InvoiceId>,
  values: Partial<PaymentLinkInput> = {},
) =>
  World.onAccount(
    customerId,
    PaymentLinks.share({
      invoices,
      recipient: null,
      note: "",
      days: 14,
      language: "en",
      isEnclosed: true,
      ...values,
    }),
  );

const tokenOf = ({ url }: { readonly url: string }) => Redacted.make(pipe(url, String.split("/"), Array.lastNonEmpty));

const view = (token: Redacted.Redacted) => inquiry(PaymentLinks.view(token));
const pay = (token: Redacted.Redacted, email = office) =>
  PaymentLinks.checkout(token, { email, gateway: "stripe" }, computer);

/** A customer with two unpaid invoices and a link for the first of them. */
const shared = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const one = yield* invoiceFor(customerId, 1000);
  const other = yield* invoiceFor(customerId, 2000);
  const link = yield* share(customerId, [one]);
  return { customerId, one, other, link, token: tokenOf(link) };
});

const asOwner = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { id } = yield* World.ownerOf(customerId);
  return { _tag: "User", id, contactId: null, ip: "192.0.2.1" } satisfies ActorKind;
});

layer(Layer.provideMerge(Post.layer, Layer.provide(enclosures, World.layer)), { buildPerTest: true })(
  "A payment link",
  (test) => {
    test.effect("shows what it is for, and nothing else of the customer", () =>
      Effect.gen(function* () {
        const { link, one, other, token } = yield* shared;
        assert.strictEqual(link.until, "2025-01-29");
        const seen = yield* view(token);
        assert(seen._tag === "Open");
        World.isWith(seen, { customer: "Ada Lovelace", until: "2025-01-29", balance: World.dollars(1000), note: null });
        assert.deepStrictEqual(Array.map(seen.invoices, Struct.get("id")), [one]);
        assert.deepStrictEqual(Array.map(seen.ways ?? [], Struct.get("gateway")), ["stripe"]);
        assert.strictEqual(yield* answerOf(inquiry(sharedInvoicePdf(token, other))), "NotFound");
        assert.include((yield* inquiry(sharedInvoicePdf(token, one))).name, "INV-1");
      }),
    );

    test.effect("is over once its last day has passed, it is taken back, or for whoever made it up", () =>
      Effect.gen(function* () {
        const { customerId, link, one, token } = yield* shared;
        const invoiceLinks = Effect.map(inquiry(ofAccount(customerId)(OwnInvoices.view(one))), Struct.get("links"));
        assert.lengthOf(yield* invoiceLinks, 1);
        const madeUp = Redacted.make("made-up");
        assert.deepStrictEqual(yield* view(madeUp), { _tag: "Over" });
        assert.strictEqual(yield* answerOf(pay(madeUp)), "link_expired");

        const { id: stranger } = yield* World.addCustomer("Charles Babbage");
        assert.strictEqual(yield* answerOf(World.onAccount(stranger, PaymentLinks.withdraw(link.id))), "NotFound");
        const second = yield* share(customerId, [one]);
        yield* World.onAccount(customerId, PaymentLinks.withdraw(second.id));
        assert.deepStrictEqual(yield* view(tokenOf(second)), { _tag: "Over" });
        const { entries } = yield* inquiry(
          ofAccount(customerId)(History.of(World.contactOf(customerId, ["billing"]), { about: one })),
        );
        assert.deepStrictEqual(
          Array.map(Array.take(entries, 2), ({ activity }) => activity._tag),
          ["PaymentLinkWithdrawn", "PaymentLinkMade"],
        );
        assert.strictEqual(yield* answerOf(pay(tokenOf(second))), "link_expired");

        yield* World.setDay("2025-01-29");
        World.isWith(yield* view(token), { _tag: "Open" });
        yield* World.setDay("2025-01-30");
        assert.deepStrictEqual(yield* view(token), { _tag: "Over" });
        assert.strictEqual(yield* answerOf(inquiry(sharedInvoicePdf(token, one))), "link_expired");
        assert.lengthOf(yield* invoiceLinks, 0);
      }),
    );

    test.effect("is paid by somebody of whom nothing is kept, and who gets the receipt once", () =>
      Effect.gen(function* () {
        const { link, one, token } = yield* shared;
        const asked = yield* Ref.make<ReadonlyArray<Payable>>([]);
        yield* pay(token).pipe(
          World.stripeWith({
            checkout: (payable) =>
              Effect.as(Ref.update(asked, Array.append(payable)), {
                _tag: "Redirect",
                url: new URL("https://pay.example"),
              }),
          }),
        );
        const [payable] = yield* Ref.get(asked);
        World.isWith(payable, { holder: null });
        World.isWith(payable?.payer, { name: "Ada Lovelace", email: office });
        assert.isTrue(String.endsWith(`/pay/${Redacted.value(token)}`)(payable?.cancelUrl.href ?? ""));

        yield* World.tell({
          _tag: "Paid",
          payableId: link.id,
          reference: "payment-1",
          amount: World.dollars(1000),
          fee: World.dollars(0),
          kept: null,
        });
        World.isWith(yield* World.invoiceNow(one), { status: "paid" });
        assert.deepStrictEqual(yield* view(token), { _tag: "Paid", customer: "Ada Lovelace", numbers: ["INV-1"] });
        assert.strictEqual(yield* answerOf(pay(token)), "invoice_not_unpaid");
        yield* World.work;
        const receipt = yield* Post.letterTo(office);
        World.isWith(receipt, { subject: "INV-1 of Ada Lovelace, US$10.00, paid" });
        assert.lengthOf(receipt.enclosures, 1);
        const others = Array.filter(yield* Post.letters, ({ recipient }) => recipient !== office);
        assert.isNotEmpty(others);
        assert.isFalse(Array.some(others, ({ text }) => String.includes(Redacted.value(token))(text)));
      }),
    );

    test.effect("goes to somebody in a mail with what the customer has to say, in their language", () =>
      Effect.gen(function* () {
        yield* World.setRules({ jointPayments: true });
        const { customerId, one, other } = yield* shared;
        const owner = yield* asOwner(customerId);
        const link = yield* share(customerId, [one, other], {
          recipient: office,
          note: "Please pay both by Friday.",
          language: "de",
        }).pipe(Effect.provideService(Actor, owner));
        yield* World.work;
        const letter = yield* Post.letterTo(office);
        assert.strictEqual(letter.language, "de");
        assert.match(letter.subject, /^INV-1 und INV-2 von Ada Lovelace, 30,00\s\$$/u);
        assert.include(letter.text, "Please pay both by Friday.");
        assert.include(letter.text, link.url);
        assert.lengthOf(letter.enclosures, 2);
        const seen = yield* view(tokenOf(link));
        assert(seen._tag === "Open");
        World.isWith(seen, { recipient: office, balance: World.dollars(3000) });
        World.isWith(seen.note ?? undefined, { from: "Ada Lovelace", text: "Please pay both by Friday." });
      }),
    );

    test.effect("goes out with an order that somebody else pays, who can do so until its last day", () =>
      Effect.gen(function* () {
        yield* World.setRules({ firstInvoiceDays: 7, cancelOrdersAfter: 1 });
        const { id: customerId } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const payer = {
          recipient: office,
          note: "For the new site.",
          days: 30,
          language: "en",
          isEnclosed: true,
        } as const;
        const wanted = { products: [World.cartProduct(plan)] };
        const { invoice, order } = yield* World.order(customerId, wanted, null, payer);
        World.isWith(yield* World.invoiceNow(invoice.id), { status: "unpaid", dueOn: "2025-02-14" });
        yield* World.work;
        const { enclosures: files, text } = yield* Post.letterTo(office);
        assert.include(text, payer.note);
        assert.lengthOf(files, 1);
        const [url] = Option.getOrThrow(String.match(/https:\/\/my\.example\/pay\/[\w-]+/u)(text));
        yield* World.liveThrough("2025-02-14");
        yield* pay(tokenOf({ url }));
        const ordered = yield* inquiry(ofAccount(customerId)(Orders.view(order.id)));
        World.isWith(ordered, { status: "pending", givenUpOn: "2025-02-15" });
      }),
    );

    test.effect("is mailed to nobody for a customer who has not shown that their own address is theirs", () =>
      Effect.gen(function* () {
        const { id: customerId } = yield* World.addCustomer("Mallory", { isProven: false });
        const invoice = yield* invoiceFor(customerId, 1000);
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const themselves = Effect.provideService(Actor, yield* asOwner(customerId));
        const mailed = share(customerId, [invoice], { recipient: office }).pipe(themselves);
        const payer = { recipient: office, note: "", days: 14, language: "en", isEnclosed: true } as const;
        const wanted = { products: [World.cartProduct(plan)] };
        const ordered = World.order(customerId, wanted, null, payer).pipe(themselves);
        assert.strictEqual(yield* answerOf(mailed), "email_not_verified");
        assert.strictEqual(yield* answerOf(ordered), "email_not_verified");
        const { read } = yield* Database;
        assert.lengthOf(yield* read.query.orders.findMany(), 0);
        yield* World.work;
        assert.notInclude(yield* Post.addressesWritten, office);

        // They can pass a link on themselves, and staff know whom they write to.
        World.isWith(yield* view(tokenOf(yield* share(customerId, [invoice]).pipe(themselves))), { _tag: "Open" });
        const adminId = yield* addAdmin("Ada");
        yield* share(customerId, [invoice], { recipient: office }).pipe(
          Effect.provideService(Actor, inPerson(adminId)),
        );
        yield* World.work;
        assert.include(yield* Post.addressesWritten, office);
      }),
    );

    test.effect("takes a transfer that somebody announces, and nobody pays another time meanwhile", () =>
      Effect.gen(function* () {
        yield* Payments.saveGateway({ name: "banktransfer", enabled: true, settings: World.bankAccount });
        const { one, token } = yield* shared;
        World.isWith(yield* inquiry(PaymentLinks.transfer(token, "banktransfer")), {
          reference: "INV-1",
          isAnnounced: false,
        });
        yield* operation(PaymentLinks.announceTransfer(token, "banktransfer"));
        World.isWith((yield* World.invoiceNow(one)).hold ?? undefined, { _tag: "Transfer" });
        World.isWith(yield* view(token), { ways: null, transfer: "banktransfer" });
        assert.strictEqual(yield* answerOf(pay(token)), "payment_under_way");
      }),
    );

    test.effect("offers no way that charges only what is kept for the customer", () =>
      Effect.gen(function* () {
        const { token } = yield* shared;
        const only = World.stripeWith({ paysFromKept: true });
        const seen = yield* only(view(token));
        World.isWith(seen, { _tag: "Open", ways: [] });
        assert.strictEqual(yield* answerOf(only(pay(token))), "NotFound");
      }),
    );

    test.effect("stays good when somebody to whom it was sent is forgotten", () =>
      Effect.gen(function* () {
        const { customerId, one } = yield* shared;
        const token = tokenOf(yield* share(customerId, [one], { recipient: office }));
        World.isWith(yield* view(token), { recipient: office });
        yield* operation(Erasure.forgetCopies([office]));
        World.isWith(yield* view(token), { _tag: "Open", recipient: null });
      }),
    );

    test.effect("is made for others' invoices by nobody, and only so many times in a day", () =>
      Effect.gen(function* () {
        const { customerId, one } = yield* shared;
        const { id: stranger } = yield* World.addCustomer("Charles Babbage");
        assert.strictEqual(yield* answerOf(share(stranger, [one])), "NotFound");
        yield* Effect.forEach(Array.range(1, 19), () => share(customerId, [one]));
        World.isWith(yield* Effect.flip(share(customerId, [one])), { _tag: "TooMany", policy: "payment link" });
      }),
    );
  },
);
