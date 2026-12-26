/** What payment processors call over HTTP. */
import { NodeHttpServer } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Option, Redacted, Ref, Schema, String, Struct } from "effect";
import { Digest } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpEffect } from "effect/http";
import { TestClock } from "effect/testing";

import { Amount } from "#domain/Amount";
import { customerCookie } from "#domain/api/Access";
import { CalendarDate } from "#domain/CalendarDate";
import { type CustomerId, InvoiceId } from "#domain/Ids";
import { CurrencyCode } from "#domain/Text";
import { computer } from "#plugin/Testing";
import * as Billing from "#server/Billing";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Failures from "#server/Failures";
import { Backend } from "#server/http/Backend";
import * as Invoices from "#server/Invoices";
import { maxAttempts } from "#server/Jobs";
import * as Ledger from "#server/Ledger";
import { ModuleError } from "#server/modules/ModuleError";
import { known, operation } from "#server/Operation";
import * as Payables from "#server/Payables";
import * as Payments from "#server/Payments";
import * as Sessions from "#server/Sessions";
import { returnPage } from "#server/Site";

import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(NodeHttpServer.layerHttpServices), Layer.provideMerge(World.layer));

const ask = Effect.fnUntraced(function* (path: string, request: RequestInit = {}) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  return yield* Effect.promise(() => handle(new Request(new URL(path, "https://my.example"), request), context));
});

const nobody = InvoiceId.make("01948a3e-0000-7000-8000-000000000000");

type Reported = typeof World.Reported.Type;

/** Sends a notification like a processor does, which is neither signed in nor a browser. Answers the status. */
const notify = Effect.fnUntraced(function* (events: Reported, signature = "right", gateway = "stripe") {
  const body = yield* Schema.encodeEffect(World.Reported)(events);
  const headers = { signature };
  const { status } = yield* ask(`/api/gateways/${gateway}/notifications`, { method: "POST", headers, body });
  return status;
});

const paid = (invoiceId: InvoiceId, amount: number, reference = "payment-1"): Reported[number] => ({
  _tag: "Paid",
  payableId: invoiceId,
  reference,
  amount: World.dollars(amount),
  fee: World.dollars(30),
  kept: null,
});

const refunded = (amount: number, reference = "refund-1"): Reported[number] => ({
  _tag: "Refunded",
  payment: "payment-1",
  reference,
  amount: World.dollars(amount),
});

const invoiced = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const id = yield* World.onAccount(
    customerId,
    Effect.gen(function* () {
      const line = { description: "Work", amount: Amount.make(1000), taxable: false };
      const draft = yield* Billing.write({ due: CalendarDate.make("2025-02-01"), notes: "", lines: [line] });
      yield* Invoices.publish(draft, false);
      return draft;
    }),
  );
  return { customerId, id };
});

const logged = Database.use(({ read }) =>
  Effect.map(read.query.moduleLogs.findMany({ where: { failed: true } }), (all) =>
    Array.map(all, ({ response }) => response),
  ),
);

/** What waits for the staff: which work, what about, and what stands against it. */
const written = Effect.map(World.failures, (all) =>
  Array.map(all, ({ subject, task, trouble }) => [
    task,
    subject,
    trouble._tag === "Rule" ? trouble.rule : trouble._tag,
  ]),
);

layer(services, { buildPerTest: true })("Notifications", (test) => {
  test.effect("book a payment once, however often and in whatever order they come", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const both = [paid(id, 1000), refunded(400)];
      // The refund overtakes its payment, and is booked as soon as that is there.
      assert.strictEqual(yield* notify([refunded(400)]), 204);
      const answers = yield* Effect.all([notify([paid(id, 1000)]), notify(both), notify(both)], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(answers, [204, 204, 204]);
      yield* World.work;
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 600 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      assert.lengthOf(yield* World.failures, 0);
    }),
  );

  test.effect("of a refund whose payment never comes are told to the staff in the end", () =>
    Effect.gen(function* () {
      const { waiting } = yield* World.Outside;
      yield* notify([refunded(400)]);
      const [offered] = yield* Ref.get(waiting);
      const { job } = yield* known(Effect.succeed(offered));
      assert.strictEqual((yield* Effect.exit(World.handle(job, 1)))._tag, "Failure");
      assert.lengthOf(yield* World.failures, 0);
      yield* World.handle(job, maxAttempts);
      assert.deepStrictEqual(yield* written, [["book", "Stripe refund-1", "payment_unknown"]]);
    }),
  );

  test.effect("that are not signed book nothing and are noted once an hour", () =>
    Effect.gen(function* () {
      const { id } = yield* invoiced;
      assert.strictEqual(yield* notify([paid(id, 1000)], "wrong"), 400);
      assert.strictEqual(yield* notify([paid(id, 1000)], "wrong"), 400);
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid", paid: 0 });
      assert.deepStrictEqual(yield* logged, ["The signature is wrong."]);
    }),
  );

  test.effect("that can never be booked are taken, and told to the staff", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const yen = { amount: Amount.make(1000), currency: { code: CurrencyCode.make("JPY"), decimals: 0 } };
      const wrong = { ...paid(id, 1000, "payment-2"), amount: yen };
      const unknown = paid(nobody, 1000, "payment-3");
      // What can be booked is booked, whatever else is in the same notification.
      assert.strictEqual(yield* notify([wrong, unknown, paid(id, 1000), refunded(1100)]), 204);
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
      assert.deepStrictEqual(yield* logged, [
        "payment_currency_wrong",
        "There is no such invoice or payment.",
        "transactions_refund_limit",
      ]);

      // They are told once, however often they come, and wait for a decision longer than anything else.
      const all = [
        ["book", "Stripe payment-2", "payment_currency_wrong"],
        ["book", "Stripe payment-3", "invoice_unknown"],
        ["book", "Stripe refund-1", "transactions_refund_limit"],
      ];
      assert.deepStrictEqual(yield* written, all);
      yield* Effect.all([notify([wrong, unknown]), notify([wrong, unknown])], { concurrency: "unbounded" });
      yield* World.liveThrough("2027-01-15");
      assert.deepStrictEqual(yield* written, all);
      assert.strictEqual(yield* World.mailsOf("StaffFailure"), 3);
    }),
  );

  test.effect("of money in another currency hold the invoice until staff have had it booked", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const yen = { amount: Amount.make(1500), currency: { code: CurrencyCode.make("JPY"), decimals: 0 } };
      const inYen = { ...paid(id, 1000), amount: yen, fee: null };
      yield* notify([inYen]);
      const { hold } = yield* World.invoiceNow(id);
      assert.deepInclude(hold, { _tag: "Payment", gateway: "stripe", reference: "payment-1" });

      // Trying again changes nothing before the cause is gone, and does no harm after it.
      const again = Effect.andThen(operation(Failures.retryAll({})), World.work);
      yield* again;
      assert.deepStrictEqual(yield* written, [["book", "Stripe payment-1", "payment_currency_wrong"]]);
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.conversions).values({
            customerId,
            payableId: id,
            gateway: "stripe",
            amount: Amount.make(1000),
            currency: yen.currency.code,
            taken: yen.amount,
            rate: 1.5,
          }),
        ),
      );
      yield* again;
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
      assert.lengthOf(yield* World.failures, 0);
    }),
  );

  test.effect("about credit that was spent meanwhile are booked all the same", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      yield* notify([paid(id, 1500)]);
      assert.strictEqual(yield* World.creditOf(customerId), 500);
      yield* World.onAccount(customerId, Ledger.grant(Amount.make(-500), { _tag: "Adjusted", note: "Spent" }));
      assert.strictEqual(yield* notify([refunded(1500)]), 204);
      World.isWith(yield* World.invoiceNow(id), { status: "refunded", paid: 0, credit: 0 });
      assert.strictEqual(yield* World.creditOf(customerId), 0);
    }),
  );

  test.effect("of a refund that failed after all are told to staff once", () =>
    Effect.gen(function* () {
      const { id } = yield* invoiced;
      yield* notify([paid(id, 1000), refunded(400)]);
      const failed: Reported[number] = {
        _tag: "RefundFailed",
        payment: "payment-1",
        reference: "refund-1",
        reason: "The account is closed.",
      };
      const answers = yield* Effect.all([notify([failed]), notify([failed])], { concurrency: "unbounded" });
      assert.deepStrictEqual(answers, [204, 204]);
      const { read } = yield* Database;
      const activities = yield* read.query.activities.findMany();
      const payment = yield* known(read.query.transactions.findFirst({ where: { reference: "payment-1" } }));
      assert.deepStrictEqual(
        Array.filter(Array.map(activities, Struct.get("activity")), ({ _tag }) => _tag === "RefundFailed"),
        [
          {
            _tag: "RefundFailed",
            transactionId: payment.id,
            gateway: "stripe",
            payment: "payment-1",
            refund: "refund-1",
            reason: failed.reason,
          },
        ],
      );
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffRefundFailed"), 1);
    }),
  );

  test.effect("are for processors that are in use, and not too long", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* notify([], "right", "nobody"), 404);
      assert.strictEqual(yield* notify([], "right", "paypal"), 404);
      const body = String.repeat(1_100_000)("a");
      const { status } = yield* ask("/api/gateways/stripe/notifications", { method: "POST", body });
      assert.strictEqual(status, 413);
    }),
  );
});

/** The answer that leads to the page of an invoice, in the account that it is of. */
const page = ({ customerId, id }: { readonly customerId: CustomerId; readonly id: InvoiceId }, payment?: string) => ({
  status: 303,
  location: `https://my.example/invoices/${id}?account=${customerId}${payment === undefined ? "" : `&payment=${payment}`}`,
});

layer(services, { buildPerTest: true })("The way back from a processor", (test) => {
  const back = Effect.fnUntraced(function* (id: InvoiceId, search = "", request: RequestInit = {}) {
    const { pathname } = yield* returnPage(id, "stripe");
    const { headers, status } = yield* ask(pathname + search, request);
    return { status, location: headers.get("location") };
  });

  test.effect("books the payment and leads to the invoice, which says what is missing", () =>
    Effect.gen(function* () {
      const { trouble } = yield* World.Outside;
      const invoice = yield* invoiced;
      const { id } = invoice;
      assert.deepStrictEqual(yield* back(id), page(invoice, "pending"));
      yield* Ref.set(trouble, new ModuleError({ reason: "Refused", detail: "The customer gave up." }));
      assert.deepStrictEqual(yield* back(id, "?session=one"), page(invoice, "failed"));
      yield* Ref.set(trouble, World.unreachable);
      assert.deepStrictEqual(yield* back(id, "?session=one"), page(invoice, "pending"));
      yield* Ref.set(trouble, undefined);
      World.isWith(yield* World.invoiceNow(id), { status: "unpaid" });

      assert.deepStrictEqual(yield* back(id, "?session=one"), page(invoice));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
      // The same page again, after the payment is booked.
      assert.deepStrictEqual(yield* back(id, "?session=one"), page(invoice));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
    }),
  );

  test.effect("reads a form that the processor posts as it reads the address", () =>
    Effect.gen(function* () {
      const invoice = yield* invoiced;
      const { id } = invoice;
      const posted = (body: string) =>
        back(id, "", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
      assert.deepStrictEqual(yield* posted("other=one"), page(invoice, "pending"));
      assert.deepStrictEqual(yield* posted("session=one"), page(invoice));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
    }),
  );

  test.effect("leads to the invoice also when it was taken too often", () =>
    Effect.gen(function* () {
      const invoice = yield* invoiced;
      const { customerId, id } = invoice;
      yield* Effect.replicateEffect(back(id), 30, { discard: true });
      assert.deepStrictEqual(yield* back(id, "?session=one"), page(invoice, "pending"));
      // That takes nothing from how often the customer may begin to pay.
      assert.strictEqual((yield* Payments.checkout({ customerId, id }, "stripe", computer))._tag, "Redirect");
    }),
  );

  test.effect("is asked about for whoever looks at a code, but not for each code and not too often", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const lines = [{ kind: "manual", description: "Work", amount: Amount.make(500), taxable: false }] as const;
      const second = yield* World.onAccount(customerId, Invoices.raise({ lines, due: World.begin }));
      const asked = yield* Ref.make<ReadonlyArray<string>>([]);
      const scan = (subject: InvoiceId) => Payments.scanned({ customerId, id: subject }, "stripe");
      yield* Effect.replicateEffect(back(id), 31, { discard: true });
      yield* Effect.forEach([id, second.id, id], scan).pipe(
        World.stripeWith({
          returned: ({ payableId }) => Effect.as(Ref.update(asked, Array.append(payableId)), []),
        }),
      );
      assert.deepStrictEqual(yield* Ref.get(asked), [id]);
    }),
  );

  test.effect("leads to several invoices that were paid at once", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const joint = yield* World.onAccount(customerId, Payables.gather({ invoices: [id] }));
      const { pathname } = yield* returnPage(joint, "stripe");
      const { headers, status } = yield* ask(`${pathname}?session=one`);
      assert.strictEqual(status, 303);
      assert.isTrue(String.endsWith(`/joint-payments/${joint}?account=${customerId}`)(headers.get("location") ?? ""));
      World.isWith(yield* World.invoiceNow(id), { status: "paid", paid: 1000 });
    }),
  );

  test.effect("leads to the order if the payment was begun there, whether it is paid or not", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice, order } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const { id } = invoice;
      const led = yield* Ref.make<ReadonlyArray<string>>([]);
      yield* Payments.checkout({ customerId, id, order: order.id }, "stripe", computer).pipe(
        World.stripeWith({
          checkout: ({ cancelUrl, returnUrl }) =>
            Effect.as(Ref.set(led, [returnUrl.pathname, cancelUrl.href]), { _tag: "Redirect", url: cancelUrl }),
        }),
      );
      const [path = "", givenUp] = yield* Ref.get(led);
      const own = `https://my.example/orders/${order.id}?account=${customerId}`;
      assert.deepStrictEqual([path, givenUp], [`/api/orders/${order.id}/return/stripe`, own]);
      const come = (search: string) =>
        Effect.map(ask(path + search), ({ headers, status }) => ({ status, location: headers.get("location") }));
      assert.deepStrictEqual(yield* come(""), { status: 303, location: `${own}&payment=pending` });
      assert.deepStrictEqual(yield* come("?session=one"), { status: 303, location: own });
      World.isWith(yield* World.invoiceNow(id), { status: "paid" });
    }),
  );

  test.effect("leads to no order that something else is paid for", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
      const error = yield* Effect.flip(Payments.checkout({ customerId, id, order: order.id }, "stripe", computer));
      assert.strictEqual(error._tag, "NotFound");
    }),
  );

  test.effect("leads nowhere for what does not exist", () =>
    Effect.gen(function* () {
      const { id } = yield* invoiced;
      assert.strictEqual((yield* ask(`/api/orders/${id}/return/stripe`)).status, 404);
      assert.strictEqual((yield* ask("/api/orders/1/return/stripe")).status, 404);
      assert.strictEqual((yield* back(nobody)).status, 404);
      assert.strictEqual((yield* ask("/api/payables/1/return/stripe")).status, 404);
      // No provider can have that name.
      assert.strictEqual((yield* ask(`/api/payables/${id}/return/No_Body`)).status, 404);
    }),
  );
});

layer(services, { buildPerTest: true })("The way to a processor that wants a form posted", (test) => {
  test.effect("posts that form there and nowhere else, for a quarter of an hour", () =>
    Effect.gen(function* () {
      const { url } = yield* Payments.forwarded(
        {
          _tag: "Posted",
          url: new URL("https://accept.authorize.net/payment/payment"),
          fields: { token: `a"><script>alert(1)</script>` },
        },
        "de",
      );
      const answer = yield* ask(url.href);
      const html = yield* Effect.promise(() => answer.text());
      assert.strictEqual(answer.status, 200);
      assert.include(html, '<html lang="de">');
      assert.include(
        html,
        '<form method="post" action="https://accept.authorize.net/payment/payment">' +
          '<input type="hidden" name="token" value="a&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">' +
          '<button type="submit">Weiter zum Zahlungsanbieter</button></form>',
      );
      // The page may run its one script and its one style, and post nowhere else.
      const hashOf = Effect.fnUntraced(function* (element: string) {
        const pattern = new RegExp(`<${element}>(.*)</${element}>`);
        const [, text = ""] = Option.getOrElse(String.match(pattern)(html), () => []);
        return Base64.encode(
          yield* Digest.Digest.use((one) => one.digest(Digest.sha256, new TextEncoder().encode(text))),
        );
      });
      assert.strictEqual(
        answer.headers.get("content-security-policy"),
        `default-src 'none'; script-src 'sha256-${yield* hashOf("script")}'; ` +
          `style-src 'sha256-${yield* hashOf("style")}'; form-action https://accept.authorize.net; ` +
          "base-uri 'none'; frame-ancestors 'none'",
      );
      assert.strictEqual(answer.headers.get("cache-control"), "no-store");
      // A note that wsctl did not seal leads nowhere.
      const changed = World.forged(url.href);
      assert.strictEqual((yield* ask(changed)).status, 410);
      assert.strictEqual((yield* ask("/api/forward")).status, 404);
      yield* TestClock.adjust("15 minutes");
      assert.strictEqual((yield* ask(url.href)).status, 410);
    }),
  );
});

/** What an answer says in JSON. */
const said = Effect.fnUntraced(function* (path: string, request: RequestInit) {
  const answer = yield* ask(path, request);
  return yield* Effect.promise(() => answer.text());
});

layer(services, { buildPerTest: true })("Customers and staff over HTTP", (test) => {
  test.effect("find an invoice and begin to pay it", () =>
    Effect.gen(function* () {
      const { customerId, id } = yield* invoiced;
      const token = yield* operation(Sessions.begin(yield* World.ownerOf(customerId), ["password"]));
      const headers = {
        cookie: `${customerCookie.key}=${Redacted.value(token)}`,
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      };
      const { number } = yield* World.invoiceNow(id);
      assert.include(yield* said("/api/invoices?status=unpaid", { headers }), `"id":"${id}"`);
      assert.include(yield* said("/api/invoices?status=paid", { headers }), `"entries":[]`);
      assert.strictEqual((yield* ask("/api/invoices?status=draft", { headers })).status, 400);
      const stripe = `{"gateway":"stripe","name":{},"pay":{"en":"Pay by card or bank account",`;
      assert.include(yield* said(`/api/invoices/${id}`, { headers }), `"gateways":[${stripe}`);
      const begun = yield* said(`/api/payables/${id}/checkouts`, {
        method: "POST",
        headers,
        body: `{"gateway":"stripe"}`,
      });
      assert.strictEqual(begun, `{"_tag":"Redirect","url":"https://pay.example/${number}"}`);
    }),
  );
});
