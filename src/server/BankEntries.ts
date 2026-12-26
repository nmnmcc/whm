/**
 * The money that came to the operator's accounts, as the files of banks tell of it, and which payments of customers it was.
 * It is matched by itself where nothing is left to decide, and by staff otherwise.
 */
import { and, eq, inArray, isNull, notInArray, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Order, pipe, Schema, String, Struct } from "effect";
import { Digest } from "effect/crypto";

import * as Amount from "#domain/Amount";
import {
  type BankAccount,
  type BankEntriesEdit,
  type BankEntryCounts,
  type BankEntryFilter,
  type BankEntryView,
  type BankMatch,
  type BankTarget,
  type BankTargetFilter,
  type StatementContent,
  type StatementDraft,
  type StatementInput,
  type StatementOutcome,
  type StatementReading,
  StatementLayout,
} from "#domain/BankEntries";
import type { BankEntryId } from "#domain/Ids";
import { inDecimals, usualDecimals } from "#domain/Money";
import { pageOf, size } from "#domain/Page";
import { companyCountry } from "#domain/Settings";

import * as Files from "./bank/Files.ts";
import * as Recognising from "./bank/Recognising.ts";
import * as Sheet from "./bank/Sheet.ts";
import { firstOf, type Movement, type Statement } from "./bank/Statement.ts";
import * as Corrections from "./Corrections.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import {
  Account,
  accountWording,
  asked,
  audit,
  first,
  inquiry,
  known as there,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import { bankAccountOf, ofCustomer, ofInvoice, ofName } from "./Reference.ts";
import * as Settlements from "./Settlements.ts";

const { bankAccounts, bankEntries, bankLayouts, bankPayers, customers, transactions } = tables;

/** What tells a payment from the others of its account: what the bank calls it, or else everything that it says. */
const saidOf = ({ amount, bookedOn, party, partyAccount, reference, text }: Movement): string =>
  Array.join(
    reference === "" ? [bookedOn, `${amount}`, partyAccount, party, text] : [bookedOn, `${amount}`, reference],
    // No bank writes it.
    "\0",
  );

/** The payments that came, each with what it is known by. Several that say the same are told apart by their order. */
const numbered = Effect.fnUntraced(function* (movements: ReadonlyArray<Movement>) {
  const digest = yield* Digest.Digest;
  const [, all] = Array.mapAccum(movements, HashMap.empty<string, number>(), (seen, movement) => {
    const said = saidOf(movement);
    const before = Option.getOrElse(HashMap.get(seen, said), () => 0);
    return [HashMap.set(seen, said, before + 1), { movement, said: `${before}\0${said}` }];
  });
  return yield* Effect.forEach(all, ({ movement, said }) =>
    Effect.map(Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(said))), (fingerprint) => ({
      ...movement,
      fingerprint,
    })),
  );
});

/**
 * What a statement has for the books: the payments that came, in the decimals that the operator chose for the currency.
 * What went away stays with the bank.
 */
const incomingOf = Effect.fnUntraced(function* ({ currency: code, movements, unreadable }: Statement) {
  const { read } = yield* Database;
  const currency = yield* read.query.currencies.findFirst({ where: { code } });
  if (currency === undefined) return yield* Ledger.refuse("statement_currency_unknown");
  const came = Array.filter(movements, ({ amount }) => amount > 0);
  const fitting = Array.getSomes(
    Array.map(came, (movement) =>
      Option.map(
        inDecimals({ amount: movement.amount, currency: { code, decimals: usualDecimals(code) } }, currency.decimals),
        (amount) => ({ ...movement, amount }),
      ),
    ),
  );
  return {
    entries: yield* numbered(fitting),
    outgoing: Array.filter(movements, ({ amount }) => amount < 0).length,
    unreadable: unreadable + came.length - fitting.length,
  };
});

/** So many are asked for or written at once. */
const most = 1000;

const readIn = Effect.fnUntraced(function* (file: Uint8Array) {
  const { settings } = yield* Office;
  return yield* Files.read(file, companyCountry(settings));
});

/** What a table is known by for the next time: the names of its columns, and how many there are. */
const layoutMark = Effect.fnUntraced(function* ({ columns }: Sheet.Sheet) {
  const digest = yield* Digest.Digest;
  return yield* Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(Array.join(columns, "\0"))));
});

/** How a table is read: as the last one with these columns was, or as they suggest. */
const layoutOf = Effect.fnUntraced(function* (sheet: Sheet.Sheet) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const former = yield* read.query.bankLayouts.findFirst({ where: { fingerprint: { eq: yield* layoutMark(sheet) } } });
  // One bank can have several accounts of the operator, so what the file says of itself counts more.
  if (former !== undefined) {
    const account = firstOf(sheet.account, former.layout.account);
    return { layout: { ...former.layout, account }, isKnown: true };
  }
  const found = Sheet.guessed(sheet, companyCountry(settings));
  const [usual] = yield* read.query.currencies.findMany({ where: { isDefault: true } });
  const currency = Array.contains(found.columns, "currency") ? null : (found.currency ?? usual?.code ?? null);
  return { layout: { ...found, currency } satisfies StatementDraft, isKnown: false };
});

const isWhole = Schema.is(StatementLayout);

/** Says what is in the file of a bank, before anything of it is kept. */
export const look = Effect.fn("BankEntries.look")(function* (file: Uint8Array, layout?: StatementLayout) {
  const { read } = yield* Database;
  const content = yield* readIn(file);
  const table =
    content._tag === "Sheet"
      ? {
          ...(yield* layoutOf(content.sheet)),
          ...(layout === undefined ? {} : { layout }),
          columns: Sheet.shown(content.sheet),
        }
      : null;
  const statements =
    content._tag === "Statements"
      ? content.statements
      : table !== null && isWhole(table.layout)
        ? Sheet.read(content.sheet, table.layout)
        : [];
  const accounts = yield* Effect.forEach(statements, (statement) =>
    Effect.gen(function* () {
      const { currency, from, movements, name, number, until } = statement;
      const { entries, ...left } = yield* incomingOf(statement);
      const account = yield* read.query.bankAccounts.findFirst({ where: { number, currency } });
      const found =
        account === undefined
          ? []
          : yield* Effect.forEach(Array.chunksOf(entries, most), (some) =>
              read.$count(
                bankEntries,
                and(
                  eq(bankEntries.accountId, account.id),
                  inArray(bankEntries.fingerprint, Array.map(some, Struct.get("fingerprint"))),
                ),
              ),
            );
      const known = Number.sumAll(found);
      const days = Array.sort(Array.map(movements, Struct.get("bookedOn")), Order.String);
      return {
        number,
        name: name === "" ? number : name,
        currency,
        from: Option.getOrNull(Option.orElse(from, () => Array.head(days))),
        until: Option.getOrNull(Option.orElse(until, () => Array.last(days))),
        fresh: entries.length - known,
        known,
        ...left,
        former: account === undefined ? null : Struct.pick(account, ["gateway", "isAutomatic"]),
      };
    }),
  );
  return { format: content._tag === "Sheet" ? "CSV" : content.format, accounts, table } satisfies StatementContent;
});

/** Keeps the money that a statement tells of, and answers with what was not known yet. */
const keep = Effect.fn("BankEntries.keep")(function* (statement: Statement, reading: StatementReading) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { currency, name, number } = statement;
  const { entries } = yield* incomingOf(statement);
  const values = { ...reading, readAt: now };
  const { id: accountId } = yield* there(
    first(
      writer
        .insert(bankAccounts)
        .values({ number, currency, name, ...values })
        .onConflictDoUpdate({
          target: [bankAccounts.number, bankAccounts.currency],
          set: name === "" ? values : { name, ...values },
        })
        .returning({ id: bankAccounts.id }),
    ),
  );
  // Lists show what is newest by its ID.
  const inOrder = Array.sortWith(entries, Struct.get("bookedOn"), Order.String);
  const made = yield* Effect.forEach(Array.chunksOf(inOrder, most), (some) =>
    writer
      .insert(bankEntries)
      .values(Array.map(some, (entry) => ({ ...entry, accountId })))
      .onConflictDoNothing()
      .returning({ id: bankEntries.id }),
  );
  const ids = Array.map(Array.flatten(made), Struct.get("id"));
  yield* audit({ _tag: "BankStatementRead", account: name === "" ? number : name, count: ids.length });
  return ids;
});

/**
 * Money that is neither a payment in the books, nor what a payment provider sent, nor from no customer. A payment that was
 * taken out of the books is none.
 */
const states = {
  open: {
    isIgnored: false,
    settlementId: { isNull: true as const },
    OR: [{ transactionId: { isNull: true as const } }, { payment: { isStruck: true } }],
  },
  matched: { OR: [{ payment: { isStruck: false } }, { settlementId: { isNotNull: true as const } }] },
  ignored: { isIgnored: true },
};

/** An amount that somebody looks for, as they write it. */
const amountIn = (search: string | undefined, decimals: number): Option.Option<Amount.Amount> =>
  Amount.parse(pipe(search ?? "", String.trim, String.replace(",", ".")), decimals);

/** Money that came, the latest first. */
export const list = Effect.fn("BankEntries.list")(function* ({ accountId, before, search, state }: BankEntryFilter) {
  const { read } = yield* Database;
  const accounts = yield* read.query.bankAccounts.findMany({ with: { money: true } });
  const found = yield* read.query.bankEntries.findMany({
    where: {
      id: after(before),
      ...(accountId === undefined ? {} : { accountId }),
      ...(state === undefined ? {} : states[state]),
      RAW: (entry) =>
        given(
          or(
            matching(search, searchable.bankEntry(entry)),
            ...Array.map(accounts, ({ id, money }) =>
              Option.getOrUndefined(
                Option.map(amountIn(search, money.decimals), (amount) =>
                  and(eq(entry.accountId, id), eq(entry.amount, amount)),
                ),
              ),
            ),
          ),
        ),
    },
    with: {
      account: { with: { money: true } },
      payment: { with: { customer: ofName, allocations: { with: { invoice: ofInvoice } } } },
      settlement: { columns: { gateway: true, reference: true, day: true } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ account, amount, isIgnored, payment, settlement, ...entry }): BankEntryView => {
      const booked = payment === null || payment.isStruck ? null : payment;
      return {
        ...Struct.pick(entry, ["id", "bookedOn", "party", "partyAccount", "text"]),
        account: bankAccountOf(account),
        amount: { amount, currency: Struct.pick(account.money, ["code", "decimals"]) },
        state: isIgnored ? "ignored" : booked === null && settlement === null ? "open" : "matched",
        settlement,
        payment:
          booked === null
            ? null
            : {
                id: booked.id,
                customer: booked.customer,
                invoices: Array.dedupeWith(
                  Array.map(booked.allocations, Struct.get("invoice")),
                  (self, that) => self.id === that.id,
                ),
              },
      };
    }),
  );
});

const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})`.mapWith(globalThis.Number);

export const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const isMatched = sql`${bankEntries.settlementId} is not null or (${transactions.id} is not null and not ${transactions.isStruck})`;
  const [found = { open: 0, matched: 0, ignored: 0 }] = yield* read
    .select({
      open: count(sql`not ${bankEntries.isIgnored} and not (${isMatched})`),
      matched: count(isMatched),
      ignored: count(sql`${bankEntries.isIgnored}`),
    })
    .from(bankEntries)
    .leftJoin(transactions, eq(transactions.id, bankEntries.transactionId));
  return found satisfies BankEntryCounts;
}).pipe(Effect.withSpan("BankEntries.counts"));

/** The accounts of which statements were read, the last one first. */
export const accounts = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.bankAccounts.findMany({ orderBy: { readAt: "desc", id: "desc" } });
  return Array.map(found, ({ name, number, ...account }): BankAccount => ({
    ...Struct.pick(account, ["id", "currency", "readAt"]),
    number,
    name: name === "" ? number : name,
  }));
}).pipe(Effect.withSpan("BankEntries.accounts"));

type Entry = typeof bankEntries.$inferSelect & { readonly account: typeof bankAccounts.$inferSelect };

/** The unpaid invoices whose numbers whoever paid has written, those that are due first at the beginning. */
const namedIn = Effect.fnUntraced(function* ({ account, text }: Entry) {
  const { read } = yield* Database;
  const written = Recognising.squeezed(text);
  if (written === "") return [];
  const found = yield* read.query.invoices.findMany({
    where: {
      status: "unpaid",
      customer: { currency: account.currency },
      RAW: ({ number }) => sql`position(regexp_replace(lower(${number}), '[^[:alnum:]]+', '', 'g') in ${written}) > 0`,
    },
    columns: { id: true, number: true, payable: true, paid: true, credit: true },
    with: { customer: { columns: { id: true, name: true, company: true } } },
    orderBy: { dueOn: "asc", id: "asc" },
  });
  return Array.filter(found, ({ number }) => number !== null && Recognising.names(text, number));
});

/** Whose money it is, if they have paid before and somebody has said so. */
const payerOf = Effect.fnUntraced(function* (entry: Entry) {
  const { read } = yield* Database;
  const found = yield* read.query.bankPayers.findFirst({ where: { party: Recognising.markOf(entry) } });
  return found?.customerId;
});

const entryOf = (id: BankEntryId) =>
  Database.use(({ read }) => asked(read.query.bankEntries.findFirst({ where: { id }, with: { account: true } })));

/** So many invoices are offered at once. Whoever misses one looks for it. */
const offered = 50;

/** For what money can be: the invoices that its text names, then those of whoever has paid so before, then all others by age. */
export const targets = Effect.fn("BankEntries.targets")(function* ({ entryId, search }: BankTargetFilter) {
  const { read } = yield* Database;
  const entry = entryId === undefined ? undefined : yield* entryOf(entryId);
  const named = entry === undefined ? [] : Array.map(yield* namedIn(entry), Struct.get("id"));
  const payer = entry === undefined ? undefined : yield* payerOf(entry);
  const isSought = String.isNonEmpty(String.trim(search ?? ""));
  const money = yield* read.query.currencies.findMany(
    entry === undefined ? {} : { where: { code: entry.account.currency } },
  );
  const currency = { in: Array.map(money, Struct.get("code")) };
  const theirs = read
    .select({ id: customers.id })
    .from(customers)
    .where(matching(search, searchable.customer(customers)));
  const found = yield* read.query.invoices.findMany({
    where: {
      status: { in: isSought ? ["draft", "unpaid"] : ["unpaid"] },
      customer: { currency },
      RAW: (invoice) =>
        given(
          isSought
            ? or(
                matching(search, searchable.invoice(invoice)),
                inArray(invoice.customerId, theirs),
                ...Array.map(money, ({ code, decimals }) =>
                  Option.getOrUndefined(
                    Option.map(amountIn(search, decimals), (amount) =>
                      and(
                        sql`${invoice.payable} - ${invoice.paid} - ${invoice.credit} = ${amount}`,
                        inArray(
                          invoice.customerId,
                          read.select({ id: customers.id }).from(customers).where(eq(customers.currency, code)),
                        ),
                      ),
                    ),
                  ),
                ),
              )
            : undefined,
        ),
    },
    with: { customer: ofCustomer },
    orderBy: (invoice, { asc, desc }) => [
      desc(inArray(invoice.id, named)),
      ...(payer === undefined ? [] : [desc(eq(invoice.customerId, payer))]),
      asc(invoice.dueOn),
      asc(invoice.id),
    ],
    limit: offered,
  });
  const invoicesIn = (status: "draft" | "unpaid") =>
    Array.map(
      Array.filter(found, (invoice) => invoice.status === status),
      ({ customer: { money: own, ...customer }, ...invoice }): BankTarget => ({
        _tag: "Invoice",
        ...Struct.pick(invoice, ["id", "number", "status"]),
        customer,
        balance: { amount: Ledger.balanceOf(invoice), currency: own },
        isNamed: Array.contains(named, invoice.id),
      }),
    );
  const credits = isSought
    ? yield* read.query.customers.findMany({
        ...ofCustomer,
        columns: { ...ofCustomer.columns, credit: true },
        where: {
          status: { in: ["active", "inactive"] },
          currency,
          RAW: (customer) => given(matching(search, searchable.customer(customer))),
        },
        orderBy: { id: "asc" },
        limit: offered,
      })
    : [];
  return [
    ...invoicesIn("unpaid"),
    ...Array.map(credits, ({ credit, money: own, ...customer }): BankTarget => ({
      _tag: "Credit",
      customer,
      credit: { amount: credit, currency: own },
    })),
    ...invoicesIn("draft"),
  ];
});

/**
 * What a payment is called in the books. Some banks give several payments the same name, and each of them gets one of its
 * own. If somebody has entered a payment by hand under that name, it is meant by it, and is not entered twice.
 */
const nameOf = Effect.fnUntraced(function* (gateway: string, reference: string) {
  const writer = yield* Writer;
  const namesake = yield* writer.query.bankEntries.findFirst({
    columns: { id: true },
    where: { payment: Ledger.called(gateway, reference) },
  });
  return namesake === undefined ? reference : "";
});

/** Money that waits to be matched. Whoever matches the same at once waits here, and then finds it settled. */
const openFor = Effect.fnUntraced(function* (ids: ReadonlyArray<BankEntryId>) {
  const writer = yield* Writer;
  yield* writer
    .select({ id: bankEntries.id })
    .from(bankEntries)
    .where(inArray(bankEntries.id, [...ids]))
    .orderBy(bankEntries.id)
    .for("update");
  const found = yield* writer.query.bankEntries.findMany({
    where: { id: { in: [...ids] }, ...states.open },
    with: { account: { with: { money: true } } },
    orderBy: { bookedOn: "asc", id: "asc" },
  });
  return found.length === ids.length ? found : yield* Ledger.refuse("bank_entry_settled");
});

/** What an invoice gets of some money. A draft is issued for it, and the credit of the customer may have paid some of it then. */
const issued = Effect.fnUntraced(function* ({ amount, id }: BankMatch["invoices"][number]) {
  const { status } = yield* Ledger.invoiceOf(id);
  if (status !== "draft") return { id, amount, isFresh: false };
  const invoice = yield* Invoices.publish(id, false);
  return { id, amount: Amount.min(amount, Ledger.balanceOf(invoice)), isFresh: true };
});

/** Takes back what is left to pay of an invoice. */
const waive = Effect.fnUntraced(function* (invoice: Ledger.Invoice) {
  if (!invoice.isFinal) return yield* Ledger.refuse("invoice_not_final");
  const { messages } = yield* accountWording;
  yield* Corrections.creditAmount(invoice, Ledger.balanceOf(invoice), messages.invoice.waived);
  return yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
});

/** Knows from now on whom somebody pays for, or no longer. */
const remember = Effect.fnUntraced(function* (marks: ReadonlyArray<string>, isRemembered: boolean) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const known = Array.filter(Array.dedupe(marks), String.isNonEmpty);
  yield* isRemembered && Array.isReadonlyArrayNonEmpty(known)
    ? writer
        .insert(bankPayers)
        .values(Array.map(known, (party) => ({ party, customerId: customer.id })))
        .onConflictDoUpdate({ target: bankPayers.party, set: { customerId: customer.id } })
    : writer.delete(bankPayers).where(and(inArray(bankPayers.party, known), eq(bankPayers.customerId, customer.id)));
});

/** Enters money into the books of a customer, and has it pay what it is for. What no invoice gets becomes credit. */
export const match = Effect.fn("BankEntries.match")(function* (input: Omit<BankMatch, "customerId">) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const entries = yield* openFor(input.entries);
  const wanted = yield* Effect.forEach(input.invoices, issued);
  const amounts = yield* Effect.forEach(entries, ({ account, amount }) =>
    Ledger.inAccountCurrency({ amount, currency: account.money }),
  );
  if (Amount.sumAll(Array.map(wanted, Struct.get("amount"))) > Amount.sumAll(amounts)) {
    return yield* Ledger.refuse("shares_exceed_money");
  }

  // Each payment goes on where the one before it has ended.
  let left: ReadonlyArray<Required<Ledger.Share>> = Array.map(wanted, Struct.pick(["id", "amount"]));
  for (const [{ account, bookedOn, id, reference }, amount] of Array.zip(entries, amounts)) {
    const [, shares] = Array.mapAccum(left, amount, (rest, share) => {
      const part = Amount.min(rest, share.amount);
      return [Amount.subtract(rest, part), { ...share, amount: part }];
    });
    const { gateway } = account;
    const name = yield* nameOf(gateway, reference);
    const booked = yield* Ledger.distribute(shares, { gateway, reference: name, amount, paidOn: bookedOn }, true);
    if (Option.isNone(booked)) return yield* Ledger.refuse("transactions_reference_taken");
    yield* writer.update(bankEntries).set({ transactionId: booked.value }).where(eq(bankEntries.id, id));
    left = Array.zipWith(left, shares, (share, { amount: part }) => ({
      ...share,
      amount: Amount.subtract(share.amount, part),
    }));
  }

  for (const { id, isFresh } of wanted) {
    const invoice = yield* Ledger.invoiceOf(id);
    if (invoice.status !== "unpaid") continue;
    if (input.waives) yield* waive(invoice);
    else if (isFresh) yield* mailCustomer(customer.id, { _tag: "InvoiceCreated", invoiceId: id });
  }
  return yield* remember(Array.map(entries, Recognising.markOf), input.remembers);
});

/** What money pays if nothing is left to decide: the numbers, whoever paid and the amount all say the same. */
const evident = Effect.fn("BankEntries.evident")(function* (id: BankEntryId) {
  const entry = yield* entryOf(id);
  const found = yield* namedIn(entry);
  if (!Array.isReadonlyArrayNonEmpty(found)) return Option.none();
  const [{ customer }] = found;
  const payer = yield* payerOf(entry);
  const agrees =
    Array.every(found, (invoice) => invoice.customer.id === customer.id) &&
    (payer === undefined
      ? Recognising.isCalled(entry.party, [customer.name, customer.company])
      : payer === customer.id) &&
    Amount.sumAll(Array.map(found, Ledger.balanceOf)) === entry.amount;
  return agrees
    ? Option.some({
        customerId: customer.id,
        invoices: Array.map(found, (invoice) => ({ id: invoice.id, amount: Ledger.balanceOf(invoice) })),
        isRemembered: payer !== undefined,
      })
    : Option.none();
});

const matchAlone = Effect.fn("BankEntries.matchAlone")(function* (id: BankEntryId) {
  const found = yield* inquiry(evident(id));
  if (Option.isNone(found)) return false;
  const { customerId, invoices, isRemembered } = found.value;
  yield* operation(withAccount(customerId)(match({ entries: [id], invoices, waives: false, remembers: isRemembered })));
  return true;
});

/** What a file tells of. How a table was read is known for the next one. */
const statementsIn = Effect.fnUntraced(function* (file: Uint8Array, layout: StatementLayout | null) {
  const found = yield* readIn(file);
  if (found._tag === "Statements") return found.statements;
  if (layout === null) return yield* Ledger.refuse("statement_unreadable");
  const writer = yield* Writer;
  const fingerprint = yield* layoutMark(found.sheet);
  yield* writer
    .insert(bankLayouts)
    .values({ fingerprint, layout })
    .onConflictDoUpdate({ target: bankLayouts.fingerprint, set: { layout } });
  return Sheet.read(found.sheet, layout);
});

/** Reads the file of a bank in, and matches what it can. What cannot be matched waits for staff. */
export const enter = Effect.fn("BankEntries.enter")(function* (
  file: Uint8Array,
  { layout, ...reading }: StatementInput,
) {
  const { ids, sent } = yield* operation(
    Effect.gen(function* () {
      const kept = yield* Effect.forEach(yield* statementsIn(file, layout), (statement) => keep(statement, reading));
      const all = Array.flatten(kept);
      return { ids: all, sent: yield* Settlements.recognise(inArray(bankEntries.id, all)) };
    }),
  );
  const matched = reading.isAutomatic
    ? yield* Effect.forEach(Array.difference(ids, sent), (id) =>
        matchAlone(id).pipe(Effect.catchTag(["NotFound", "Refused"], () => Effect.succeed(false))),
      )
    : [];
  return {
    entered: ids.length,
    matched: Array.intersection(ids, sent).length + Array.filter(matched, Boolean).length,
  } satisfies StatementOutcome;
});

/** Puts money aside that is from no customer, or has it matched after all. */
export const setAside = Effect.fn("BankEntries.setAside")(function* ({ entries, isIgnored }: BankEntriesEdit) {
  const writer = yield* Writer;
  const booked = writer.select({ id: transactions.id }).from(transactions).where(eq(transactions.isStruck, false));
  const changed = yield* writer
    .update(bankEntries)
    .set({ isIgnored, transactionId: null, settlementId: null })
    .where(
      and(
        inArray(bankEntries.id, [...entries]),
        or(isNull(bankEntries.transactionId), notInArray(bankEntries.transactionId, booked)),
      ),
    )
    .returning({ id: bankEntries.id });
  if (changed.length !== entries.length) return yield* Ledger.refuse("bank_entry_settled");
  return yield* audit({ _tag: isIgnored ? "BankEntriesIgnored" : "BankEntriesReopened", count: changed.length });
});
