/**
 * The invoices of an import and the payments for them. An invoice comes with its lines and its payments or not at all,
 * as each of them says what the others are. What it says stays as it was written, down to its number.
 */
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Record, Result, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { type DomainId, InvoiceId, type ServiceId, TransactionId } from "#domain/Ids";
import type { ImportRemark, RowOf } from "#domain/Imports";
import type { Money } from "#domain/Money";
import { pursuedUntil } from "#domain/Pursuit";
import * as Rate from "#domain/Rate";
import { isOpenService, OpenDomainStatus } from "#domain/Vocabulary";
import { catalogs } from "#localization/Catalogs";

import type * as tables from "../database/schema/index.ts";
import * as Issuing from "../Issuing.ts";
import { balanceOf } from "../Ledger.ts";
import { Office } from "../Operation.ts";
import { type Ground, originName, pair } from "./Ground.ts";
import { type Domains, type Held, ofOwner, type Registered, type Services } from "./Holdings.ts";
import {
  all,
  both,
  type Candidate,
  candidates,
  type Coming,
  finder,
  type Judged,
  judging,
  noonOf,
  pass,
  type Passed,
  repeats,
  unless,
} from "./Passing.ts";
import { amountIn, type Customers, gatewayOf, type Owner, priceIn } from "./People.ts";
import { problemIn, readIn, type Row, type Tables } from "./Reading.ts";

type NewInvoice = typeof tables.invoices.$inferInsert & { readonly id: InvoiceId };
type NewItem = Omit<typeof tables.invoiceItems.$inferInsert, "invoiceId">;
type NewTransaction = typeof tables.transactions.$inferInsert & { readonly id: TransactionId };

/** What a line of an unpaid invoice is for. */
type Subject =
  | { readonly _tag: "Domain"; readonly domain: Registered }
  | { readonly _tag: "Service"; readonly service: Held };

/** So much of a payment goes to an invoice, or of a refund comes from it. */
export interface Share {
  readonly transactionId: TransactionId;
  readonly invoiceId: InvoiceId;
  readonly amount: Amount.Amount;
}

/** A payment or a refund, before it is known what becomes of its invoice. */
interface Moving {
  readonly record: RowOf<"payments">;
  readonly owner: Owner;
  readonly id: TransactionId;
  /** The invoice that it is for, by its ID in the other system. */
  readonly invoice: string | undefined;
  readonly gateway: string;
  readonly reference: string;
  readonly amount: Amount.Amount;
  readonly fee: Amount.Amount;
}

/** What an invoice is called, whichever number it has. */
const nameOf = ({ number, proforma }: Pick<RowOf<"invoices">, "number" | "proforma">): string | null =>
  number ?? proforma ?? null;

/** One that knows which payment it pays back. */
type Moved = Moving & { readonly refundOf: TransactionId | null };

const isPayment = ({ amount }: Pick<Moving, "amount">) => amount > 0;

/**
 * Finds the payments that refunds pay back: the one that they name, or else the first of the same invoice from which so
 * much is left. A refund that is of none of them went out all the same.
 */
const matched = (moving: ReadonlyArray<Moving>, isOfInvoice: boolean): ReadonlyArray<Moved> => {
  const payments = Array.filter(moving, isPayment);
  const left = HashMap.fromIterable(Array.map(payments, ({ amount, id }) => [id, amount] as const));
  const refunds = Array.filter(moving, (each) => !isPayment(each));
  const [, found] = Array.mapAccum(refunds, left, (rest, refund): [typeof left, Moved] => {
    const has = ({ id, owner }: Moving) =>
      owner.id === refund.owner.id &&
      Option.exists(HashMap.get(rest, id), (amount) => Amount.sum(amount, refund.amount) >= 0);
    const payment = pipe(
      Array.findFirst(payments, (each) => each.record.id === refund.record.refundOf && has(each)),
      Option.orElse(() => (isOfInvoice ? Array.findFirst(payments, has) : Option.none())),
    );
    return Option.match(payment, {
      onNone: () => [rest, { ...refund, refundOf: null }],
      onSome: ({ id }) => [
        HashMap.modify(rest, id, (amount) => Amount.sum(amount, refund.amount)),
        { ...refund, refundOf: id },
      ],
    });
  });
  return [...Array.map(payments, (payment) => ({ ...payment, refundOf: null })), ...found];
};

/** What is left of a payment after what was paid back of it, with these refunds. */
const netOf = (payment: Moved, moved: ReadonlyArray<Moved>) => {
  const refunds = Array.filter(moved, ({ refundOf }) => refundOf === payment.id);
  const back = Amount.sumAll(Array.map(refunds, Struct.get("amount")));
  return { refunds, back, net: Amount.sum(payment.amount, back) };
};

/** Gives an invoice as much of its payments as it can take. Each refund takes back what it had. */
const allot = (invoiceId: InvoiceId, moved: ReadonlyArray<Moved>, room: Amount.Amount): ReadonlyArray<Share> => {
  const [, shares] = Array.mapAccum(Array.filter(moved, isPayment), room, (left, payment) => {
    const { back, net, refunds } = netOf(payment, moved);
    const taken = Amount.min(left, net);
    return [
      Amount.subtract(left, taken),
      [
        { transactionId: payment.id, invoiceId, amount: Amount.subtract(taken, back) },
        ...Array.map(refunds, ({ amount, id }) => ({ transactionId: id, invoiceId, amount })),
      ],
    ];
  });
  return Array.filter(Array.flatten(shares), ({ amount }) => amount !== 0);
};

const totalOf = (parts: ReadonlyArray<{ readonly amount: Amount.Amount }>): Amount.Amount =>
  Amount.sumAll(Array.map(parts, Struct.get("amount")));

/** Says which invoice a payment is for. A refund that names none is one of the invoice that it pays back. */
export const invoicesOf = (files: Tables) => {
  const named = new Map(Array.map(readIn(files.payments), ({ id, invoice }) => [id, invoice] as const));
  return ({ invoice, refundOf }: Pick<RowOf<"payments">, "invoice" | "refundOf">): string | undefined =>
    invoice ?? (refundOf === undefined ? undefined : named.get(refundOf));
};

/** Whose an invoice is that a payment names, be it in the files or here already. */
const payerIn = (ground: Ground, files: Tables, owners: Customers) => {
  const named = new Map(Array.map(readIn(files.invoices), ({ customer, id }) => [id, customer] as const));
  return (invoice: string): string | undefined => {
    const customer = named.get(invoice);
    const origin = ground.before.get(originName("invoices", invoice));
    return origin === undefined
      ? customer === undefined
        ? undefined
        : Result.getOrUndefined(Result.map(owners.find(customer), ({ id }) => id))
      : (origin.customerId ?? undefined);
  };
};

/**
 * The payments as they are written, each with whose it is and what it comes to. Whatever can be wrong with one is found
 * here, as its invoice stays away with it.
 */
const movingOf = (
  ground: Ground,
  files: Tables,
  owners: Customers,
  given: ReadonlyArray<Candidate<"payments">>,
  source: string,
) => {
  const payer = payerIn(ground, files, owners);
  const booked = new Set(Array.map(ground.taken.payments, ({ gateway, reference }) => pair(gateway, reference)));
  const invoiceOf = invoicesOf(files);
  const judge = ({ recordId, row }: Candidate<"payments">) => {
    const line = judging("payments", row.line);
    return Result.gen(function* () {
      const record = yield* row.read;
      const { reference = "" } = record;
      const gateway = record.gateway ?? source;
      const invoice = invoiceOf(record);
      const owner = yield* line.must("customer", owners.find(record.customer));
      const payerId = invoice === undefined ? undefined : payer(invoice);
      const { amount, fee } = yield* all({
        amount: Result.filterOrFail(
          amountIn(line, owner.decimals)("amount", record.amount),
          (moved) => moved !== 0,
          () => [line.problem("amount", { _tag: "Field", problem: { _tag: "Misshapen", shape: "not_zero" } })],
        ),
        fee: amountIn(line, owner.decimals)("fee", record.fee),
        isOwn: unless(payerId !== undefined && payerId !== owner.id, () =>
          line.problem("invoice", { _tag: "OfAnother", kind: "invoices", id: invoice ?? "" }),
        ),
        isFree: unless(reference !== "" && booked.has(pair(gateway, reference)), () =>
          line.problem("reference", { _tag: "Taken", value: reference }),
        ),
      });
      return {
        record,
        owner,
        id: TransactionId.make(recordId),
        invoice,
        gateway,
        reference,
        amount,
        fee,
      } satisfies Moving;
    });
  };
  return Array.map(given, (candidate) => ({ candidate, judged: judge(candidate) }));
};

/** The lines that name an invoice of which nothing else is known. Each such invoice is refused, as it was given. */
const withoutInvoice = (ground: Ground, files: Tables): Passed<never> => {
  const invoices = new Set(Array.map(files.invoices, ({ cells }) => cells["id"] ?? ""));
  const lost = Array.filter(files.lines, ({ cells: { invoice: id = "" } }) => {
    return !invoices.has(id) && !ground.before.has(originName("invoices", id));
  });
  const entries = Array.map(
    Record.toEntries(Array.groupBy(lost, ({ cells }) => cells["invoice"] ?? "")),
    ([id, lines]) => ({
      kind: "invoices" as const,
      id,
      line: null,
      outcome: "refused" as const,
      problems: Array.flatMap(lines, ({ line, read }) =>
        Result.isFailure(read)
          ? read.failure
          : [problemIn("lines", line, "invoice", { _tag: "NoRecord", kind: "invoices", id })],
      ),
      remarks: [],
    }),
  );
  return { entries, coming: [], found: new Map<string, never>(), refused: HashSet.empty(), records: [] };
};

/** An invoice that comes, before it is known which periods its lines are for. */
interface Billed {
  readonly invoice: NewInvoice;
  readonly lines: ReadonlyArray<{ readonly item: NewItem; readonly subject: Subject | null }>;
  /** What settles it beside its payments: what the customer had in advance, or what nobody tells. */
  readonly credit: Amount.Amount;
  readonly shares: ReadonlyArray<Share>;
}

const moneyOf = ({ currency, decimals }: Owner, amount: Amount.Amount): Money => ({
  amount,
  currency: { code: currency, decimals },
});

/** The invoices and payments of an import, with what of the payments goes to which invoice. */
export const money = Effect.fn("Money.money")(function* (
  ground: Ground,
  files: Tables,
  owners: Customers,
  services: Services,
  domains: Domains,
  source: string,
) {
  const { settings, today } = yield* Office;
  const { taken } = ground;
  const words = catalogs[settings.language];
  const linesOf = Array.groupBy(files.lines, ({ cells }) => cells["invoice"] ?? "");
  const givenPayments = yield* candidates(ground, "payments", files.payments, ({ paidOn }) => paidOn);
  const moving = movingOf(
    ground,
    files,
    owners,
    Array.filter(givenPayments, ({ outcome }) => outcome === null),
    source,
  );
  const usable = Array.filterMap(moving, ({ judged }) => judged);
  const movedOf = Record.map(
    Array.groupBy(usable, ({ invoice = "" }) => invoice),
    (group, invoice) => matched(group, invoice !== ""),
  );
  const unusable = Array.groupBy(
    Array.filter(moving, ({ judged }) => Result.isFailure(judged)),
    ({ candidate: { row } }) => row.cells["invoice"] ?? "",
  );

  const records = readIn(files.invoices);
  const isRepeated = repeats(records, nameOf);
  const isProformaRepeated = repeats(records, ({ proforma }) => proforma ?? null);
  const names = new Set(Array.map(taken.numbers, Struct.get("name")));
  const proformas = new Set(Array.map(taken.proformas, Struct.get("name")));

  const subjectOf = (owner: Owner, { read, line: number }: Row<"lines">): Judged<Subject | null> => {
    const { may } = judging("lines", number);
    return Result.gen(function* () {
      const { domain, service } = yield* read;
      const found = yield* all({
        service: may("service", service, ofOwner(owner, "services", services.find)),
        domain: may("domain", domain, ofOwner(owner, "domains", domains.find)),
      });
      return found.service !== null
        ? { _tag: "Service", service: found.service }
        : found.domain !== null
          ? { _tag: "Domain", domain: found.domain }
          : null;
    });
  };

  const judgeInvoice = (record: RowOf<"invoices">, { recordId, row }: Candidate<"invoices">) => {
    const line = judging("invoices", row.line);
    const { given, must, problem } = line;
    const { id, issuedOn, status } = record;
    const rows = linesOf[id] ?? [];
    const isUnpaid = status === "unpaid";
    const gateway = gatewayOf(ground, record.gateway);
    return Result.gen(function* () {
      const { owner } = yield* all({
        owner: must("customer", owners.find(record.customer)),
        lines: joined(Array.map(rows, ({ read }) => read)),
        payments: joined(
          Array.map(unusable[id] ?? [], ({ candidate }) =>
            Result.fail([problem(null, { _tag: "Dependent", kind: "payments", id: candidate.id })]),
          ),
        ),
      });
      const price = priceIn(line, owner.decimals);
      const inMoney = (amount: Amount.Amount) => moneyOf(owner, amount);
      const { credit, tax1, tax2, total } = yield* all({
        total: price("total", record.total),
        tax1: price("tax1", record.tax1),
        tax2: price("tax2", record.tax2),
        credit: price("credit", record.credit),
        number: status === "paid" || status === "refunded" ? given("number", nameIfFinal(record)) : Result.void,
        name: status === "unpaid" ? given("number", nameOf(record)) : Result.void,
        isOnce: unless(isRepeated(record), () =>
          problem(record.number === undefined ? "proforma" : "number", { _tag: "Twice", value: nameOf(record) ?? "" }),
        ),
        isOnceAsked: unless(record.number !== undefined && isProformaRepeated(record), () =>
          problem("proforma", { _tag: "Twice", value: record.proforma ?? "" }),
        ),
        isFree: unless(names.has(nameOf(record)), () =>
          problem(record.number === undefined ? "proforma" : "number", { _tag: "Taken", value: nameOf(record) ?? "" }),
        ),
        isAskedFree: unless(record.number !== undefined && proformas.has(record.proforma ?? null), () =>
          problem("proforma", { _tag: "Taken", value: record.proforma ?? "" }),
        ),
      });
      const taxes = Amount.sum(tax1, tax2);
      const subtotal = Amount.subtract(total, taxes);
      const { rate1, rate2, written } = yield* all({
        rate1: tax1 === 0 ? Result.succeed(record.tax1Rate ?? Rate.zero) : given("tax1Rate", record.tax1Rate),
        rate2: tax2 === 0 ? Result.succeed(record.tax2Rate ?? Rate.zero) : given("tax2Rate", record.tax2Rate),
        written: joined(
          Array.map(rows, (each) =>
            Result.gen(function* () {
              const { amount, description, taxed } = yield* each.read;
              const own = yield* all({
                amount: amountIn(judging("lines", each.line), owner.decimals)("amount", amount),
                subject: isUnpaid ? subjectOf(owner, each) : Result.succeed(null),
              });
              return { ...own, description, taxable: taxed ?? taxes !== 0 };
            }),
          ),
        ),
      });
      const isBare = Array.isReadonlyArrayEmpty(written);
      const lines: ReadonlyArray<
        Pick<NewItem, "amount" | "description" | "taxable"> & { readonly subject: Subject | null }
      > = isBare
        ? [{ amount: subtotal, description: words.document.pastLine, taxable: taxes !== 0, subject: null }]
        : written;
      const sum = totalOf(lines);
      const isInclusive = sum !== subtotal && sum === total;
      const shared = movedOf[id] ?? [];
      const net = Amount.sumAll(Array.map(Array.filter(shared, isPayment), (payment) => netOf(payment, shared).net));
      yield* all({
        lines: unless(sum !== subtotal && !isInclusive, () =>
          problem("total", { _tag: "Sum", expected: inMoney(subtotal), found: inMoney(sum) }),
        ),
        taxed: unless(taxes !== 0 && !Array.some(lines, Struct.get("taxable")), () =>
          problem("tax1", { _tag: "Sum", expected: inMoney(Amount.zero), found: inMoney(taxes) }),
        ),
        isOpen: unless(isUnpaid && Amount.sum(net, credit) >= total, () => problem("status", { _tag: "Settled" })),
      });

      const invoiceId = InvoiceId.make(recordId);
      const known = Amount.min(credit, total);
      const isClosed = status === "cancelled" || status === "refunded";
      const shares = allot(invoiceId, shared, isClosed ? Amount.zero : Amount.subtract(total, known));
      const settling = isUnpaid ? known : isClosed ? Amount.zero : Amount.subtract(total, totalOf(shares));
      const unexplained = Amount.max(Amount.zero, Amount.subtract(settling, known));
      const dueOn = record.dueOn ?? issuedOn;
      const lastPaid = Array.reduce(Array.filter(shared, isPayment), issuedOn, (last, { record: { paidOn } }) =>
        CalendarDate.max(last, paidOn),
      );
      const base = Amount.sum(
        totalOf(Array.filter(lines, Struct.get("taxable"))),
        isInclusive ? Amount.negate(taxes) : Amount.zero,
      );
      const ordered = Array.filterMap(lines, ({ subject }) =>
        subject?._tag === "Service" ? Result.succeed(subject.service.status === "pending") : Result.failVoid,
      );
      const invoice = {
        id: invoiceId,
        customerId: owner.id,
        // What is only ordered is not delivered before it is paid, so nobody owes it.
        owed: Array.isReadonlyArrayEmpty(ordered) || !Array.every(ordered, (isPending) => isPending),
        number: record.number ?? record.proforma ?? null,
        proforma: record.proforma ?? null,
        status,
        issuedOn,
        dueOn,
        paidOn: status === "paid" || status === "refunded" ? (record.paidOn ?? lastPaid) : null,
        language: owner.language,
        seller: Issuing.sellerOf(settings),
        buyer: Issuing.buyerOf(owner),
        subtotal,
        tax1,
        tax2,
        total,
        tax1Name: tax1 === 0 && rate1 === 0 ? {} : { [settings.language]: record.tax1Name ?? words.document.anyTax },
        tax2Name: tax2 === 0 && rate2 === 0 ? {} : { [settings.language]: record.tax2Name ?? words.document.anyTax },
        tax1Rate: rate1,
        tax2Rate: rate2,
        // Which of the two it was shows in what came out.
        taxCompound: isNearer(tax2, Rate.of(Amount.sum(base, tax1), rate2), Rate.of(base, rate2)),
        taxInclusive: isInclusive,
        groupsLines: false,
        taxPerLine: false,
        reverseCharge: false,
        gateway: gateway.value,
        notes: record.notes ?? "",
        ...(isUnpaid ? pursuedUntil(today, dueOn, settings) : {}),
        past: isUnpaid ? "open" : "settled",
        createdAt: noonOf(issuedOn),
      } satisfies NewInvoice;
      const remarks: ReadonlyArray<ImportRemark> = [
        ...gateway.remarks,
        ...(isBare ? [{ _tag: "NoLines" } as const] : []),
        ...(unexplained > 0 ? [{ _tag: "Unexplained", amount: inMoney(unexplained) } as const] : []),
      ];
      return {
        value: {
          invoice,
          credit: settling,
          shares,
          lines: Array.map(lines, ({ amount, description, subject, taxable }) => ({
            subject,
            item: {
              kind: "manual" as const,
              description,
              amount,
              taxable,
              standing: isClosed ? ("withdrawn" as const) : ("billed" as const),
            },
          })),
        } satisfies Billed,
        remarks,
      };
    });
  };

  const givenInvoices = yield* candidates(
    ground,
    "invoices",
    files.invoices,
    ({ issuedOn }) => issuedOn,
    (id) => linesOf[id] ?? [],
  );
  const invoices = both(pass("invoices", givenInvoices, judgeInvoice), withoutInvoice(ground, files));
  const later = settledNow(ground, movedOf);
  const shares = [...Array.flatMap(invoices.coming, ({ value }) => value.shares), ...later.shares];
  const sharedOf = new Map(Array.map(shares, ({ amount, transactionId }) => [transactionId, amount] as const));

  const findInvoice = finder(
    ground,
    "invoices",
    invoices,
    ({ invoice }): Pick<NewInvoice, "id"> => invoice,
    ({ recordId }) => ground.invoices.get(recordId),
  );
  const known = new Map(Array.map(moving, ({ candidate, judged }) => [candidate, judged] as const));
  const refunds = new Map(
    Array.map(Array.flatten(Record.values(movedOf)), ({ id, refundOf }) => [id, refundOf] as const),
  );
  const payments = pass("payments", givenPayments, (_, candidate) => {
    const { may } = judging("payments", candidate.row.line);
    return Result.gen(function* () {
      const { amount, fee, gateway, id, invoice, owner, record, reference } = yield* (
        known.get(candidate) ?? Result.fail([])
      );
      yield* may("invoice", invoice, findInvoice);
      const rest = Amount.subtract(amount, sharedOf.get(id) ?? Amount.zero);
      const transaction = {
        id,
        customerId: owner.id,
        gateway,
        reference,
        paidOn: record.paidOn,
        amount,
        fee,
        refundOf: refunds.get(id) ?? null,
        note: record.note ?? "",
        isPast: true,
        createdAt: noonOf(record.paidOn),
      } satisfies NewTransaction;
      return {
        value: transaction,
        remarks: rest === 0 ? [] : [{ _tag: "Unallotted", amount: moneyOf(owner, rest) } as const],
      };
    });
  });
  return { invoices, payments, shares, paidNow: later.invoices, billing: billed(invoices.coming) };
});
export type Moneys = Effect.Success<ReturnType<typeof money>>;

/**
 * Pays what an import before has brought unpaid with the payments that have come since. A proforma gets its number from
 * wsctl when it is paid, so staff do that, as they do whatever is paid here already.
 */
const settledNow = (ground: Ground, movedOf: Readonly<Record<string, ReadonlyArray<Moved>>>) => {
  const settled = Array.filterMap(Record.toEntries(movedOf), ([id, moved]) => {
    const origin = ground.before.get(originName("invoices", id));
    const invoice = origin === undefined ? undefined : ground.invoices.get(origin.recordId);
    if (invoice === undefined || invoice.status !== "unpaid" || !invoice.isFinal) return Result.failVoid;
    const shares = allot(invoice.id, moved, balanceOf(invoice));
    const isPaid = totalOf(shares) === balanceOf(invoice);
    const paidOn = Array.reduce(moved, invoice.issuedOn, (last, { record }) => CalendarDate.max(last, record.paidOn));
    return Result.succeed({ shares, paid: isPaid ? [{ id: invoice.id, paidOn }] : [] });
  });
  return {
    shares: Array.flatMap(settled, ({ shares }) => shares),
    invoices: Array.flatMap(settled, ({ paid }) => paid),
  };
};

/**
 * Says for which periods the lines of unpaid invoices are: those that follow each other from the day until which
 * something is paid, in the order in which the invoices are due. So paying one moves that day as any renewal does.
 */
const billed = (coming: ReadonlyArray<Coming<Billed>>) => {
  const inOrder = Array.sort(
    Array.map(coming, ({ value }) => value),
    Order.mapInput(Order.String, ({ invoice }: Billed) => invoice.dueOn),
  );
  const lines = Array.flatMap(inOrder, ({ invoice, lines: own }) =>
    Array.map(own, (line) => ({ ...line, invoiceId: invoice.id })),
  );
  const [until, items] = Array.mapAccum(
    lines,
    HashMap.empty<DomainId | ServiceId, CalendarDate.CalendarDate>(),
    (days, { invoiceId, item, subject }) => {
      if (subject === null) return [days, { ...item, invoiceId }];
      const { id, next, start, ...named } = periodOf(subject, days);
      const line = { ...item, ...named, invoiceId, periodStart: next === null ? null : start, periodEnd: next };
      return [next === null ? days : HashMap.set(days, id, next), line];
    },
  );
  return { items, until: Array.fromIterable(HashMap.entries(until)) };
};

/** The period that something is billed for next. What has ended, and what is paid only once, has none. */
const periodOf = (subject: Subject, days: HashMap.HashMap<DomainId | ServiceId, CalendarDate.CalendarDate>) => {
  if (subject._tag === "Domain") {
    const { id, nextInvoice, status, years } = subject.domain;
    const start = Option.getOrElse(HashMap.get(days, id), () => nextInvoice);
    const kind = status === "pending" ? ("domain_register" as const) : ("domain_renew" as const);
    return { id, start, next: isOpenDomain(status) ? CalendarDate.addYears(start, years) : null, kind, domainId: id };
  }
  const { anchorDay, cycle, id, nextInvoice, status } = subject.service;
  const start = Option.getOrElse(HashMap.get(days, id), () => nextInvoice);
  const next = start === null || !isOpenService(status) ? null : Option.getOrNull(Cycle.next(cycle, start, anchorDay));
  return { id, start, next, kind: "service" as const, serviceId: id };
};

const isOpenDomain = Schema.is(OpenDomainStatus);

/** All of several things of one kind, or all that is wrong with any of them. */
const joined = <A>(each: ReadonlyArray<Judged<A>>): Judged<ReadonlyArray<A>> => {
  const problems = Array.flatMap(each, (one) => (Result.isFailure(one) ? one.failure : []));
  return Array.isReadonlyArrayEmpty(problems)
    ? Result.succeed(Array.filterMap(each, (one) => one))
    : Result.fail(problems);
};

/** The number of an invoice of the books. That of a proforma is none. */
const nameIfFinal = ({ number, proforma }: Pick<RowOf<"invoices">, "number" | "proforma">) =>
  number === proforma ? undefined : number;

const isNearer = (amount: Amount.Amount, one: Amount.Amount, other: Amount.Amount): boolean =>
  Math.abs(amount - one) < Math.abs(amount - other);
