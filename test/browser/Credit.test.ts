/** What staff do with the money that customers have with the operator, and what they see of that at the payment providers. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Schema, String } from "effect";

import { type NextPayout, type ProviderBalances, ProvidersHoldings } from "#domain/Balances";
import * as CalendarDate from "#domain/CalendarDate";
import { CustomerId, TransactionId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";

import { dollars } from "../support/world.ts";
import { owing } from "./owing.ts";
import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

/** What two providers hold, one of which has not answered the last time. */
const holdings = Effect.sync(() => {
  const now = DateTime.nowUnsafe();
  const day = CalendarDate.CalendarDate.make("2026-12-28");
  const stripe = GatewayName.make("stripe");
  const provider = (gateway: string, problem: string | null, payout: NextPayout): ProviderBalances => ({
    gateway: GatewayName.make(gateway),
    told: {
      at: now,
      balances: [
        {
          available: dollars(1200_00),
          inTransit: problem === null ? dollars(120_00) : null,
          held: dollars(-55_00),
          total: dollars(1265_00),
          payout,
        },
      ],
    },
    problem,
  });
  const money = { day, gross: dollars(123_00), fee: dollars(3_00), net: dollars(120_00) };
  return ProvidersHoldings.make({
    providers: [
      provider("stripe", null, { _tag: "On", day }),
      provider("paypal", "The client credentials are invalid", { _tag: "ByHand" }),
    ],
    movements: [
      {
        gateway: stripe,
        ...money,
        kind: "inTransit",
        reference: "pi_1",
        source: {
          _tag: "Payment",
          id: TransactionId.make("01998d5e-7a00-7000-8000-000000000001"),
          customer: { id: CustomerId.make("01998d5e-7a00-7000-8000-000000000002"), name: "Lena Schmidt", group: null },
        },
      },
      { gateway: stripe, ...money, kind: "held", reference: "du_1", source: null },
    ],
  });
});

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The credit of customers", (it) => {
  it.effect("is given from the list of all of it, and pays what is open, which is seen before", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/balances"), { waitUntil: "networkidle" }));
      const tables = main.getByRole("table");
      const row = (name: string) => tables.first().getByRole("row").filter({ hasText: name });
      yield* asked(() => row("Lena Schmidt").getByText("Compensation", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => row("João Souza").count()), 0);

      yield* asked(() => main.getByRole("link", { name: "Adjust credit" }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByRole("combobox").fill("João"));
      yield* asked(() => page.getByRole("option").filter({ hasText: "João Souza" }).click());
      yield* asked(() => page.waitForURL("**/credit?form=credit"));

      // It pays the invoice that João has not paid, and what is left stays as credit.
      yield* asked(() => front.getByLabel("Amount").fill("20"));
      yield* asked(() => front.getByText("-US$15.40").waitFor());
      yield* asked(() => front.locator(".sum-total").getByText("US$4.60").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // Nothing is given without a word for the customer.
      const save = front.getByRole("button", { name: "Save" });
      yield* asked(() => save.click());
      yield* asked(() => front.locator("input[aria-invalid=true]").waitFor());
      yield* asked(() => front.getByLabel("Category").selectOption({ label: "Goodwill" }));
      yield* asked(() => front.getByLabel("Reason").fill("A year with us"));
      yield* asked(() => save.click());
      yield* asked(() => front.waitFor({ state: "hidden" }));
      yield* asked(() => main.locator(".figure").getByText("US$4.60").waitFor());
      yield* asked(() => main.getByRole("row").filter({ hasText: "A year with us" }).getByText("Ada").waitFor());

      yield* asked(() => page.goto(at("/admin/balances?search=souza"), { waitUntil: "networkidle" }));
      yield* asked(() => row("João Souza").getByText("Goodwill", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => row("Lena Schmidt").count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("is not taken beyond what there is, and can be sold with an invoice", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.goto(at("/admin/balances?search=lena"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("table").first().getByRole("link", { name: "Lena Schmidt" }).click());
      yield* asked(() => main.getByRole("link", { name: "Adjust credit" }).click());
      const front = page.locator("dialog[open]");
      yield* asked(() => front.getByRole("radio", { name: "Deduct" }).check());
      assert.strictEqual(yield* asked(() => front.getByLabel("Category").count()), 0);
      yield* asked(() => front.getByLabel("Amount").fill("5.01"));
      yield* asked(() => front.getByText("Credit of the account too low").waitFor());
      yield* asked(() => front.getByRole("radio", { name: "Invoice" }).check());
      yield* asked(() => front.getByLabel("Amount").fill("50"));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      // It leads to the invoice, which is paid like any other.
      yield* asked(() => page.waitForURL("**/admin/invoices/*"));
      yield* asked(() => main.getByText("€50.00").first().waitFor());
      // The refusal is one that the browser tells of as well.
      assert.deepStrictEqual(
        Array.filter(problems, (problem) => !String.includes("409")(problem)),
        [],
      );
    }).pipe(Effect.scoped),
  );

  it.effect("takes what a payment leaves over, and goes down with what is paid out", () =>
    Effect.gen(function* () {
      const { id, invoices, staff } = yield* owing({ name: "Mara Vogt", email: "mara@example.com" }, [2000, 1500]);
      const [one, two] = invoices;
      assert(one !== undefined && two !== undefined);
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at(`/admin/customers/${id}/new-transaction`), { waitUntil: "networkidle" }));
      const share = (number: string | null) => main.getByLabel(`Allocation to ${number}`);
      const shares = Effect.forEach(invoices, ({ number }) => asked(() => share(number).inputValue()));
      const row = (text: string) => main.locator("tbody tr").filter({ hasText: text });

      // Each gets what is left to pay for it, in the order in which they are due, and the credit takes the rest.
      yield* asked(() => main.getByLabel("Amount").fill("40"));
      yield* asked(() => row("Customer credit").getByText("€5.00").waitFor());
      assert.deepStrictEqual(yield* shares, ["20.00", "15.00"]);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // What one gets less goes to the others, and what none of them needs is credit.
      yield* asked(() => main.getByLabel("Amount").fill("30"));
      yield* asked(() => share(one.number).fill("12"));
      yield* asked(() => row("Customer credit").getByText("€3.00").waitFor());
      yield* asked(() => row(`${two.number}`).getByRole("checkbox").uncheck());
      yield* asked(() => row("Customer credit").getByText("€18.00").waitFor());
      yield* asked(() => row(`${two.number}`).getByRole("checkbox").check());
      yield* asked(() => row("Customer credit").getByText("€3.00").waitFor());
      yield* asked(() => main.getByText("€30.00 / €30.00").waitFor());
      yield* asked(() => main.getByLabel("Reference").fill("T-4711"));
      yield* asked(() => main.getByRole("button", { name: "Record €30.00" }).click());
      yield* asked(() => page.waitForURL("**/admin/transactions/*"));
      const states = Effect.forEach(invoices, (invoice) => staff.staffBilling.invoice({ params: { id: invoice.id } }));
      assert.deepStrictEqual(
        Array.map(yield* states, ({ balance, status }) => ({ status, left: balance.amount })),
        [
          { status: "unpaid", left: 800 },
          { status: "paid", left: 0 },
        ],
      );

      yield* asked(() => page.goto(at(`/admin/customers/${id}/new-transaction`), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Paid out" }).click());
      yield* asked(() => main.getByText("Credit €3.00").waitFor());
      yield* asked(() => main.getByLabel("Amount").fill("2.50"));
      yield* asked(() => main.locator(".sum-total").getByText("€0.50").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => main.getByLabel("Reference").fill("O-1"));
      yield* asked(() => main.getByRole("button", { name: "Record €2.50" }).click());
      yield* asked(() => page.waitForURL("**/admin/transactions/*"));
      const held = yield* staff.staffBilling.creditHoldings({ query: { customerId: id } });
      assert.deepStrictEqual(
        Array.map(held.entries, ({ credit }) => credit.amount),
        [50],
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("lies at the payment providers in part, of which staff see when it comes and what went wrong", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const main = page.locator("main");
      // No provider answers here, so only what the server says of them is played.
      const json = yield* Schema.encodeEffect(Schema.toCodecJson(ProvidersHoldings))(yield* holdings);
      yield* asked(() => page.route("**/api/staff/balances", (route) => route.fulfill({ json })));
      // The first page comes from the server with what is on it, and any other asks for that.
      yield* asked(() => page.goto(at("/admin/balances"), { waitUntil: "networkidle" }));
      yield* asked(() => main.getByRole("link", { name: "Payment providers", exact: true }).first().click());
      const notice = main.locator(".notice");
      yield* asked(() => notice.getByText("The client credentials are invalid").waitFor());
      assert.include(yield* asked(() => notice.getByRole("link").getAttribute("href")), "edit=paypal");
      const tables = main.getByRole("table");
      const cells = (table: number) =>
        asked(() => tables.nth(table).locator("tbody tr").first().locator("th, td").allInnerTexts());
      assert.deepStrictEqual((yield* cells(0)).slice(1, 5), ["US$1,200.00", "US$120.00", "-US$55.00", "US$1,265.00"]);
      assert.include(yield* cells(1), "Manual");
      assert.include(
        yield* asked(() => main.getByRole("link", { name: "Payment, Lena Schmidt" }).getAttribute("href")),
        "/admin/transactions/",
      );
      yield* asked(() => main.getByText("du_1").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
