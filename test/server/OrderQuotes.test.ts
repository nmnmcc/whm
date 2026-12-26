import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Layer, Redacted, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import type { CustomerId, QuoteId } from "#domain/Ids";
import type { OrderToQuote } from "#domain/Orders";
import type { PromotionInput } from "#domain/Promotions";
import { PromotionCode } from "#domain/Promotions";
import { QuotedOrder } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { Email, HostName } from "#domain/Text";
import { Actor, type ActorKind } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { enclosures } from "#server/documents/Documents";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Promotions from "#server/Promotions";
import * as QuoteMessages from "#server/QuoteMessages";
import * as Quotes from "#server/Quotes";
import * as Store from "#server/Store";

import { answerOf } from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const books = Email.make("books@example.net");

const toQuote = (cart: Partial<OrderToQuote["cart"]>, values: Partial<OrderToQuote> = {}): OrderToQuote => ({
  cart: { products: [], domains: [], promotion: null, ...cart },
  registrant: World.registrant,
  notes: "",
  referrer: null,
  recipient: books,
  note: "",
  days: 14,
  language: "en",
  ...values,
});

const asOwner = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { id } = yield* World.ownerOf(customerId);
  return { _tag: "User", id, contactId: null, ip: "192.0.2.1" } satisfies ActorKind;
});

/** Quotes a cart as the owner of the account does. */
const make = Effect.fnUntraced(function* (id: CustomerId, ...wanted: Parameters<typeof toQuote>) {
  return yield* Quotes.quoteOrder(id, toQuote(...wanted)).pipe(Effect.provideService(Actor, yield* asOwner(id)));
});

const accept = (customerId: CustomerId, id: QuoteId) =>
  World.onAccount(customerId, Quotes.accept(id, { version: 1, purchaseOrder: "PO-7" }, Effect.void));

const view = (customerId: CustomerId, id: QuoteId) => inquiry(ofAccount(customerId)(Quotes.view(id)));

const promotion: PromotionInput = {
  code: PromotionCode.make("SPRING"),
  discount: { _tag: "Percent", rate: Rate.Rate.make(50_000) },
  recurring: false,
  renewals: null,
  cycles: [],
  products: [],
  domains: null,
  startsOn: null,
  endsOn: null,
  maxUses: null,
  oncePerCustomer: false,
  newCustomersOnly: false,
  presentCustomersOnly: false,
  groups: [],
  notes: "",
};

/** The catalogue, the group of the customer and the promotion are other ones than when the quote was made. */
const changeEverything = operation(
  Writer.use((writer) =>
    Effect.all([
      writer.update(tables.prices).set({ price: Amount.Amount.make(9000), setupFee: Amount.Amount.make(900) }),
      writer.update(tables.tldPrices).set({ register: Amount.Amount.make(9900), renew: Amount.Amount.make(9900) }),
      writer.update(tables.tldFees).set({ idProtection: Amount.Amount.make(990) }),
      writer.update(tables.customerGroups).set({ discount: Rate.zero }),
      writer.update(tables.promotions).set({ endsOn: CalendarDate.make("2025-01-16") }),
    ]),
  ),
);

const ordered = Database.use(({ read }) => read.query.orders.findMany());

layer(Layer.provideMerge(Post.layer, Layer.provide(enclosures, World.layer)), { buildPerTest: true })(
  "A quote that a customer makes of a cart",
  (test) => {
    test.effect("becomes an order at the same prices, whatever has changed meanwhile", () =>
      Effect.gen(function* () {
        const { id: groupId } = yield* World.addGroup("Resellers", { discount: Rate.Rate.make(20_000) });
        const { id: customerId } = yield* World.addCustomer("Ada", { groupId });
        yield* World.charge({ idProtection: Amount.Amount.make(300) });
        yield* operation(Promotions.add(promotion));
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const id = yield* make(customerId, {
          products: [World.cartProduct(plan)],
          domains: [World.cartDomain("example.com", { extras: ["idProtection"] })],
          promotion: promotion.code,
        });

        const quote = yield* view(customerId, id);
        World.isWith(quote, { stage: "delivered", validUntil: "2025-01-29", subject: "Plan 1 and example.com" });
        assert.deepStrictEqual(Array.map(quote.order?.domains ?? [], Struct.pick(["kind", "name"])), [
          { kind: "register", name: HostName.make("example.com") },
        ]);
        assert.deepStrictEqual(Array.map(quote.lines, Struct.pick(["description", "quantity", "unitPrice"])), [
          { description: "Plan 1", quantity: 1, unitPrice: Amount.Amount.make(800) },
          { description: "Promotion SPRING – Plan 1", quantity: 1, unitPrice: Amount.Amount.make(-400) },
          { description: "Registration of example.com for 1 year", quantity: 1, unitPrice: Amount.Amount.make(960) },
          { description: "ID protection", quantity: 1, unitPrice: Amount.Amount.make(240) },
        ]);
        assert.strictEqual(quote.total, 1600);
        assert.strictEqual((yield* ordered).length, 0, "nothing is ordered yet");

        yield* changeEverything;
        yield* World.setDay("2025-01-25");
        const invoiceId = yield* accept(customerId, id);
        World.isWith(yield* World.invoiceNow(invoiceId), {
          total: 1600,
          status: "unpaid",
          purchaseOrder: "PO-7",
          issuedOn: "2025-01-25",
        });
        const [order, ...others] = yield* ordered;
        World.isWith(order, { customerId, invoiceId, total: 1600 });
        assert.strictEqual(others.length, 0);
        const service = yield* Database.use(({ read }) => read.query.services.findFirst());
        World.isWith(service, { orderId: order?.id, status: "pending", recurringAmount: 1000, firstAmount: 400 });
        World.isWith(yield* World.onlyDomain, { name: "example.com", recurringAmount: 1200, firstAmount: 960 });

        const accepted = yield* view(customerId, id);
        World.isWith(accepted, { stage: "accepted", order: null, total: 1600 });
        assert.strictEqual(yield* answerOf(accept(customerId, id)), "quote_not_open");
        assert.strictEqual((yield* Database.use(({ read }) => read.query.quoteOrders.findMany())).length, 0);
      }),
    );

    test.effect("says all that is ordered with it to the account, and no more than its lines to anybody else", () =>
      Effect.gen(function* () {
        yield* operation(World.addExtension(".us", { registrar: "namesilo" }));
        const { id: customerId } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        yield* World.addField({ _tag: "Product", productId: plan }, "project");
        const nameservers = [HostName.make("ns1.elsewhere.example"), HostName.make("ns2.elsewhere.example")];
        const id = yield* make(
          customerId,
          {
            products: [{ ...World.cartProduct(plan), answers: { project: Redacted.make("Loom") } }],
            domains: [
              World.cartDomain("example.us", {
                nameservers,
                answers: { us_nexus: Redacted.make("C21"), us_purpose: Redacted.make("P2") },
              }),
            ],
          },
          { notes: "Before Monday, please.", referrer: "FRIEND" },
        );
        const { order } = yield* view(customerId, id);
        World.isWith(order ?? undefined, {
          registrant: World.registrant,
          notes: "Before Monday, please.",
          referrer: "FRIEND",
        });
        const [domain, ...others] = order?.domains ?? [];
        assert.strictEqual(others.length, 0);
        World.isWith(domain, { name: "example.us", kind: "register", nameservers, language: null });
        assert.deepStrictEqual(
          Array.map(domain?.answers ?? [], ({ value }) => (value._tag === "Chosen" ? value.value : value._tag)),
          ["C21", "P2"],
        );
        World.isWith(order?.products[0], {
          name: { en: "Plan 1" },
          answers: [{ name: { en: "project" }, value: { _tag: "Written", text: "Loom" } }],
        });
        assert.deepStrictEqual((yield* inquiry(Quotes.staffView(id))).order, order, "staff can accept it too");

        yield* World.work;
        const { text } = yield* Post.letterTo(books);
        for (const said of ["elsewhere.example", "Loom", "Square", "Monday"]) assert.notInclude(text, said);
      }),
    );

    test.effect("says of a domain that moves here whether its transfer code is there, and not which one it is", () =>
      Effect.gen(function* () {
        const { id: customerId } = yield* World.addCustomer();
        const moving = { kind: "transfer" } as const;
        const id = yield* make(customerId, {
          domains: [
            World.cartDomain("one.com", { ...moving, authCode: "EPP-4711" }),
            World.cartDomain("two.com", moving),
            World.cartDomain("three.com"),
          ],
        });
        const { order } = yield* view(customerId, id);
        assert.deepStrictEqual(Array.map(order?.domains ?? [], Struct.get("hasTransferCode")), [true, false, null]);
        // Nothing is in it that its schema does not name.
        yield* Schema.decodeEffect(Schema.toType(Schema.NullOr(QuotedOrder)), { onExcessProperty: "error" })(order);
      }),
    );

    test.effect("carries no password, as nobody could read it before they accept", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const asking = Effect.fnUntraced(function* (required: boolean) {
          const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
          const shape = { _tag: "Password", pattern: null } as const;
          yield* World.addField({ _tag: "Product", productId }, "panel_password", { shape, required });
          return World.cartProduct(productId);
        });
        const [free, bound] = [yield* asking(false), yield* asking(true)];
        const answers = { panel_password: Redacted.make("only I know it") };
        assert.strictEqual(yield* answerOf(make(id, { products: [{ ...free, answers }] })), "password_not_held");
        assert.strictEqual(yield* answerOf(make(id, { products: [bound] })), "password_not_held");
        assert.strictEqual(yield* answerOf(make(id, { products: [free] })), "done");
      }),
    );

    test.effect("is not made of what cannot be ordered, or costs something else tomorrow", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 }, values: { requireDomain: true } });
        const product = World.cartProduct(plan);
        const tried = (cart: Parameters<typeof toQuote>[0], values?: Partial<OrderToQuote>) =>
          answerOf(make(id, cart, values));
        assert.strictEqual(yield* tried({ products: [{ ...product, domain: null }] }), "domain_required");
        assert.strictEqual(
          yield* tried({ products: [product] }, { total: Amount.Amount.make(900) }),
          "price_changed",
          "it costs what they have seen",
        );
        const service = yield* World.running(id, plan);
        const addon = yield* World.addAddon(plan, 100, 0);
        assert.strictEqual(
          yield* tried({ products: [{ ...World.cartProduct(addon), domain: null, parentId: service.id }] }),
          "price_not_held",
          "an add-on is paid until its service is due",
        );
        yield* World.setRules({ billOnRegistrationDay: true });
        assert.strictEqual(yield* tried({ products: [product] }), "price_not_held");
        yield* World.work;
        assert.strictEqual((yield* Database.use(({ read }) => read.query.quotes.findMany())).length, 0);
        assert.notInclude(yield* Post.addressesWritten, books);
      }),
    );

    test.effect("orders nothing if what it says is not true any more", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const quoteId = yield* make(id, { products: [World.cartProduct(plan)] });
        const set = (values: Partial<typeof tables.products.$inferInsert>) =>
          operation(
            Writer.use((writer) => writer.update(tables.products).set(values).where(eq(tables.products.id, plan))),
          );
        yield* set({ stock: 0 });
        assert.strictEqual(yield* answerOf(accept(id, quoteId)), "products_in_stock");
        // From now on the first payment is for a part of the month.
        yield* set({ stock: null, billingDay: 1 });
        assert.strictEqual(yield* answerOf(accept(id, quoteId)), "price_changed");
        assert.strictEqual((yield* ordered).length, 0);
        yield* set({ billingDay: null });
        yield* World.setDay("2025-01-30");
        assert.strictEqual(yield* answerOf(accept(id, quoteId)), "quote_expired");
      }),
    );

    test.effect("does not order a name for which its registry wants more by now", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const quoteId = yield* make(id, { domains: [World.cartDomain("premium.com")] });
        yield* World.setRules({ premiumDomains: { ranges: [], beyond: { _tag: "Share", rate: Rate.zero } } });
        // The registrar tells it only once somebody asks for the name.
        yield* Store.findDomains({ wanted: World.wish("premium.com") }, { language: "en", customerId: null });
        assert.strictEqual(yield* answerOf(accept(id, quoteId)), "price_changed");
        assert.strictEqual((yield* ordered).length, 0);
      }),
    );

    test.effect("goes to whoever decides, with what the customer says to them", () =>
      Effect.gen(function* () {
        const { email, id } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const cart = { products: [World.cartProduct(plan)] };
        yield* make(id, cart, { note: "For the new site.", language: "de" });
        yield* World.work;
        const letter = yield* Post.letterTo(books);
        const numbers = yield* Database.use(({ read }) => read.query.quotes.findMany({ orderBy: { id: "asc" } }));
        assert.include(letter.subject, `Angebot ${numbers[0]?.number} für Ada Lovelace, 10,00 $, gültig bis `);
        assert.include(letter.text, "Plan 1");
        assert.include(letter.text, "For the new site.");
        assert.notInclude(letter.text, "/quotes/", "they have no account to open it");

        yield* make(id, cart, { recipient: null });
        yield* World.work;
        const own = yield* Post.letterTo(email);
        assert.include(own.subject, "for Ada Lovelace, US$10.00, valid until ");
        assert.include(own.text, "/quotes/");
      }),
    );

    test.effect("is mailed to nobody else as long as the customer has not shown that their own address is theirs", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer("Mallory", { isProven: false });
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const cart = { products: [World.cartProduct(plan)] };
        assert.strictEqual(yield* answerOf(make(id, cart)), "email_not_verified");
        yield* World.work;
        assert.deepStrictEqual(yield* Post.addressesWritten, []);
        assert.strictEqual(yield* answerOf(make(id, cart, { recipient: null })), "done");
      }),
    );

    test.effect("is changed by nobody", () =>
      Effect.gen(function* () {
        const { id } = yield* World.addCustomer();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const quoteId = yield* make(id, { products: [World.cartProduct(plan)] });
        const refused = "quote_of_order";
        const { deposit, introduction, lines, notes, staffNotes, steps, subject, validUntil } = yield* inquiry(
          Quotes.staffView(quoteId),
        );
        const input = {
          introduction,
          lines,
          notes,
          staffNotes,
          steps,
          subject,
          validUntil,
          deposit: deposit === null ? null : Struct.pick(deposit, ["restAfter", "share"]),
          recipient: { _tag: "Customer" as const, id },
        };
        assert.strictEqual(yield* answerOf(operation(Quotes.edit(quoteId, input))), refused);
        assert.strictEqual(yield* answerOf(operation(Quotes.duplicate(quoteId))), refused);
        const change = { version: 1, line: 0, quantity: 2, on: null, message: "Two, please." };
        assert.strictEqual(
          yield* answerOf(World.onAccount(id, QuoteMessages.askForChange(quoteId, change, []))),
          refused,
        );
        yield* World.onAccount(id, Quotes.decline(quoteId));
        assert.strictEqual(yield* answerOf(World.onAccount(id, QuoteMessages.askAgain(quoteId))), refused);
      }),
    );
  },
);
