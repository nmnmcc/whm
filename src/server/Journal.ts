/**
 * The books of the operator in double entry, written from the same entries as
 * the statements of account, so that the journal says what the ledger says.
 * An invoice or a debit note moves what it charges from revenue and tax to what
 * customers owe, and a credit note moves it back. Money moves from where it
 * arrives to the invoices that got it, to the credit of the customer, or to
 * what was only noted. Credit moves between what customers owe and what they
 * have paid in advance.
 *
 * DATEV takes the format that it describes for a batch of postings
 * (Buchungsstapel). Its revenue accounts take the tax out by themselves, so
 * they get what a document charges with its tax, and a document with two taxes
 * cannot be told to them. Its file has only what is booked in euros, as an
 * exchange rate of today is none of the day of a payment. Whoever takes the file
 * can read what it lacks, and why.
 */
import { sql } from "drizzle-orm";
import { Array, DateTime, Effect, Number, Option, pipe, Schema, Stream, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import {
  Batch,
  type BooksFilter,
  type BooksPart,
  type BooksView,
  journalColumns,
  mostOmissions,
  Omission,
} from "#domain/Books";
import { CalendarDate } from "#domain/CalendarDate";
import { CreditReason } from "#domain/Credit";
import { Refused } from "#domain/Errors";
import { memberStates } from "#domain/EuropeanUnion";
import { InvoiceId } from "#domain/Ids";
import { Taken } from "#domain/Payments";
import * as Rate from "#domain/Rate";
import type { Cell } from "#domain/Reports";
import { type BookAccounts, companyCountry, type Datev } from "#domain/Settings";
import { type Span, spanOf } from "#domain/Spans";
import * as TaxId from "#domain/TaxId";
import { CountryCode, CurrencyCode } from "#domain/Text";

import { dayIn, documents, grants, isOwnCredit, movements } from "./Books.ts";
import { encode } from "./Csv.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { asked, Office } from "./Operation.ts";
import { type Reads, wordingFor } from "./Wording.ts";

const { booksHanded, creditEntries, currencies, customers, invoices } = tables;

const Invoice = { invoiceId: InvoiceId, invoice: Schema.String };

/** An invoice or a note, with what it adds of each part, which is negative for a credit note. */
const Document = {
  ...Invoice,
  total: Amount.Amount,
  tax: Amount.Amount,
  funds: Amount.Amount,
  untaxed: Amount.Amount,
  rate: Rate.Rate,
  twoTaxes: Schema.Boolean,
  reverseCharge: Schema.Boolean,
  /** The buyer, as the invoice names them. */
  country: Schema.optionalKey(CountryCode),
  taxId: Schema.String,
};
type Document = Schema.Struct.Type<typeof Document>;

/** Money that moved, and how much of it invoices got and the credit of the customer. */
const Money = {
  invoices: Schema.Array(Schema.Struct(Invoice)),
  reference: Schema.String,
  gateway: Schema.String,
  amount: Amount.Amount,
  fee: Amount.Amount,
  allocated: Amount.Amount,
  credited: Amount.Amount,
  /** What the processor took in another currency, which the books do not count. */
  taken: Schema.optionalKey(Taken),
};
type Money = Schema.Struct.Type<typeof Money>;

/** What was booked, with what its postings need to know. */
const What = Schema.TaggedUnion({
  Invoiced: Document,
  Debited: { ...Document, note: Schema.String },
  Credited: { ...Document, note: Schema.String },
  Paid: Money,
  PaidBack: Money,
  Struck: Money,
  /** Credit given or taken for no invoice. */
  Granted: { reason: CreditReason, amount: Amount.Amount },
  /** Credit that went from the customer to an invoice, or back if the amount is positive. */
  Moved: { invoice: Schema.String, reason: CreditReason, amount: Amount.Amount },
});

export const Booked = Schema.Struct({
  day: CalendarDate,
  what: What,
  currency: Schema.Struct({ code: CurrencyCode, decimals: Schema.Int }),
  /** Why DATEV cannot be told of it, or nothing. */
  omission: Schema.NullOr(Omission.fields.reason),
});
export type Booked = typeof Booked.Type;

const decodeBooked = Schema.decodeUnknownEffect(Schema.Struct({ entry: Booked }));

/** The days that are asked about, and which entries of them. */
interface Asked extends Span {
  readonly part?: BooksPart | undefined;
}

const isAsked = (part: BooksPart | undefined) =>
  part === undefined
    ? sql`true`
    : part === "open"
      ? sql`${booksHanded.handoverId} is null`
      : sql`${booksHanded.handoverId} = ${part}`;

/** Everything that was booked on the days of a span, with the handover that it went with if there was one. */
export const bookings = Effect.fnUntraced(function* ({ from, part, until }: Asked) {
  const { settings } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  return sql`${documents(null)}, ${movements(null)}, bookings as (
      select booked.day, booked.id, booked.customer_id, booked.what, ${booksHanded.handoverId} as handover_id,
        jsonb_build_object('code', ${currencies.code}, 'decimals', ${currencies.decimals}) as currency,
        case when ${currencies.code} <> 'EUR' then 'currency'
          when (booked.what ->> 'twoTaxes')::boolean then 'two_taxes' end as omission
      from (
        select documents.day, documents.id, documents.customer_id, jsonb_strip_nulls(jsonb_build_object(
          '_tag', documents.kind, 'invoiceId', documents.invoice_id, 'invoice', documents.invoice,
          'note', documents.note, 'total', documents.total, 'tax', documents.tax1 + documents.tax2,
          'funds', documents.funds, 'untaxed', documents.untaxed,
          'rate', case when documents.tax1 <> 0 then ${invoices.tax1Rate}
            when documents.tax2 <> 0 then ${invoices.tax2Rate} else 0 end,
          'twoTaxes', documents.tax1 <> 0 and documents.tax2 <> 0, 'reverseCharge', ${invoices.reverseCharge},
          'country', ${invoices.buyer} ->> 'country', 'taxId', ${invoices.buyer} ->> 'taxId'
        )) as what
        from documents join ${invoices} on ${invoices.id} = documents.invoice_id
        -- What only sells credit charges nothing.
        where documents.total <> documents.funds or documents.untaxed <> 0
        union all
        select day, id, customer_id, jsonb_strip_nulls(jsonb_build_object(
          '_tag', kind, 'invoices', invoices, 'reference', reference, 'gateway', gateway, 'amount', amount,
          'fee', fee, 'allocated', allocated, 'credited', credited, 'taken', taken
        ))
        from movements
        union all
        select ${dayIn(creditEntries.createdAt, zone)}, ${creditEntries.id}, ${creditEntries.customerId},
          case when ${creditEntries.invoiceId} is null
            then jsonb_build_object('_tag', 'Granted', 'reason', ${creditEntries.reason}, 'amount', ${creditEntries.amount})
            else jsonb_build_object('_tag', 'Moved', 'invoice', coalesce(${invoices.number}, ''),
              'reason', ${creditEntries.reason}, 'amount', ${creditEntries.amount}) end
        from ${creditEntries}
        left join ${invoices} on ${invoices.id} = ${creditEntries.invoiceId}
        -- What became credit of money is booked with the money.
        where (${creditEntries.invoiceId} is not null or ${grants(null)})
          and ${isOwnCredit}
      ) as booked
      join ${customers} on ${customers.id} = booked.customer_id
      join ${currencies} on ${currencies.code} = ${customers.currency}
      left join ${booksHanded} on ${booksHanded.entryId} = booked.id
      where booked.day between ${from}::date and ${until}::date and ${isAsked(part)}
    )`;
});

/** What was booked on the days of a span, in the order in which it was written. */
const bookedIn = Effect.fnUntraced(function* (span: Asked) {
  const { stream } = yield* Database;
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings(span)}
      select jsonb_build_object('day', day::text, 'what', what, 'currency', currency, 'omission', omission) as entry
      from bookings order by day, id`),
  );
  return yield* Effect.forEach(rows, (row) => Effect.map(Effect.orDie(decodeBooked(row)), ({ entry }) => entry));
});

/** What DATEV asks of revenue that is taxed in another country of the European Union. */
interface Abroad {
  /** The code of the country, or the number of the buyer, who owes the tax. */
  readonly place: string;
  /** What was charged there. Nothing if the buyer owes it. */
  readonly rate: Rate.Rate | null;
}

/** One amount that leaves one account and arrives at another. */
export interface Posting {
  readonly day: CalendarDate;
  /** The number of the document that it is about: an invoice, a note, or a payment. */
  readonly document: string;
  readonly text: string;
  readonly debit: string;
  readonly credit: string;
  readonly amount: Amount.Amount;
  readonly currency: Booked["currency"];
  readonly abroad: Abroad | null;
}

/** A posting whose amount is never negative: what would be, goes the other way. */
const posting = (
  of: Omit<Posting, "amount" | "credit" | "debit">,
  debit: string,
  credit: string,
  amount: Amount.Amount,
): Posting =>
  amount < 0
    ? { ...of, debit: credit, credit: debit, amount: Amount.negate(amount) }
    : { ...of, debit, credit, amount };

type Words = ReturnType<typeof wordingFor>;

/** An account, and what it says of revenue there. */
interface Revenue {
  readonly account: string;
  readonly abroad: Abroad | null;
}

/** The account for revenue that is taxed at a rate and sold to a country. One for that country comes before one for any. */
export const revenueAt = ({ revenue }: BookAccounts, rate: Rate.Rate, country: CountryCode | null) => {
  const ofRate = Array.filter(revenue, (each) => each.rate === rate);
  return Option.orElse(
    Array.findFirst(ofRate, (each) => each.country !== undefined && each.country === country),
    () => Array.findFirst(ofRate, (each) => each.country === undefined),
  );
};

const revenueAccount = Effect.fnUntraced(function* (
  accounts: BookAccounts,
  document: Document,
  format: Words["format"],
) {
  const { settings } = yield* Office;
  const isAbroad = (country: CountryCode) =>
    Array.contains(memberStates, country) && country !== companyCountry(settings);
  if (document.reverseCharge) {
    const buyer = Option.filter(TaxId.read(document.taxId), ({ country }) => isAbroad(country));
    const abroad = Option.map(buyer, ({ text }): Abroad => ({ place: text, rate: null }));
    return { account: accounts.reverseCharge, abroad: Option.getOrNull(abroad) } satisfies Revenue;
  }
  if (document.rate === Rate.zero) return { account: accounts.untaxed, abroad: null } satisfies Revenue;
  const found = revenueAt(accounts, document.rate, document.country ?? null);
  const { account, country, rate } = yield* Effect.fromOption(found).pipe(
    Effect.mapError(
      () =>
        new Refused({
          rule: "books_rate_without_account",
          detail: Array.join([format.rate(document.rate), document.invoice], ", "),
        }),
    ),
  );
  const abroad = country !== undefined && isAbroad(country) ? { place: TaxId.prefixOf(country), rate } : null;
  return { account, abroad } satisfies Revenue;
});

/**
 * Where what a document charges goes: its revenue, its tax and what it does
 * not tax. What it sells of credit is paid in advance and charges nothing.
 * Programs that take the tax out of revenue by themselves get the revenue with
 * its tax.
 */
const partsOf = Effect.fnUntraced(function* (
  accounts: BookAccounts,
  document: Document,
  isGross: boolean,
  format: Words["format"],
) {
  const revenue = yield* revenueAccount(accounts, document, format);
  const charged = Amount.subtract(Amount.subtract(document.total, document.funds), document.untaxed);
  const untaxed = { account: accounts.untaxed, abroad: null };
  const parts: ReadonlyArray<readonly [Revenue, Amount.Amount]> = isGross
    ? [
        [revenue, charged],
        [untaxed, document.untaxed],
      ]
    : [
        [revenue, Amount.subtract(charged, document.tax)],
        [{ account: accounts.tax, abroad: null }, document.tax],
        [untaxed, document.untaxed],
      ];
  return parts;
});

const moneyAccount = (accounts: BookAccounts, gateway: string) => accounts.money[gateway] ?? accounts.elsewhere;

/** The postings of what was booked. Those of nothing are left out. */
export const postingsOf = (accounts: BookAccounts, isGross: boolean, { format, messages }: Words) => {
  const change = messages.statement.change(format);
  return ({ currency, day, what }: Booked): Effect.Effect<ReadonlyArray<Posting>, Refused, Office> => {
    const about = (document: string, text: string, abroad: Abroad | null = null) => ({
      day,
      document,
      text,
      currency,
      abroad,
    });
    const charged = (document: Document, number: string, text: string) =>
      Effect.map(partsOf(accounts, document, isGross, format), (parts) =>
        Array.map(parts, ([{ abroad, account }, part]) =>
          posting(about(number, text, abroad), accounts.receivable, account, part),
        ),
      );
    const moved = (money: Money, text: string) => {
      const { allocated, amount, credited, fee, reference } = money;
      const at = moneyAccount(accounts, money.gateway);
      const noted = Amount.subtract(amount, Amount.sum(allocated, credited));
      return Effect.succeed([
        posting(about(reference, text), at, accounts.receivable, allocated),
        posting(about(reference, text), at, accounts.credit, credited),
        posting(about(reference, text), at, accounts.noted, noted),
        posting(about(reference, messages.statement.fee(reference)), accounts.fees, at, fee),
      ]);
    };
    const all = What.match(what, {
      Invoiced: (invoiced) => charged(invoiced, invoiced.invoice, change.Invoiced(invoiced)),
      Debited: (debited) => charged(debited, debited.note, change.Debited(debited)),
      Credited: (credited) => charged(credited, credited.note, change.Credited(credited)),
      Paid: (paid) => moved(paid, change.Paid(paid)),
      PaidBack: (paidBack) => moved(paidBack, change.PaidBack(paidBack)),
      Struck: (struck) => moved(struck, change.Struck(struck)),
      Granted: (granted) =>
        Effect.succeed([
          posting(
            about("", change.Granted({ ...granted, _tag: "Granted" })),
            accounts.grants,
            accounts.credit,
            granted.amount,
          ),
        ]),
      Moved: ({ amount, invoice, reason }) =>
        Effect.succeed([
          posting(
            about(invoice, change.Granted({ _tag: "Granted", reason })),
            accounts.receivable,
            accounts.credit,
            amount,
          ),
        ]),
    });
    return Effect.map(
      all,
      Array.filter(({ amount }) => amount !== 0),
    );
  };
};

/** The accounts of the operator, without which there are no books. */
export const accountsOf = Effect.flatMap(Office, ({ settings }) =>
  Effect.fromNullishOr(settings.bookAccounts).pipe(Effect.mapError(() => new Refused({ rule: "books_not_set_up" }))),
);

/** The accounts that hold for what is asked about. What was handed over keeps those that it had. */
const accountsFor = Effect.fnUntraced(function* ({ part }: Asked) {
  if (part === undefined || part === "open") return yield* accountsOf;
  const { read } = yield* Database;
  const { accounts } = yield* asked(read.query.booksHandovers.findFirst({ where: { id: part } }));
  return accounts;
});

/** The postings of some days: those that DATEV takes, whose accounts take the tax out by themselves, or all. */
export const postingsIn = Effect.fnUntraced(function* (span: Asked, isForDatev: boolean, words: Words) {
  const accounts = yield* accountsFor(span);
  const booked = yield* bookedIn(span);
  const told = isForDatev ? Array.filter(booked, ({ omission }) => omission === null) : booked;
  return Array.flatten(yield* Effect.forEach(told, postingsOf(accounts, isForDatev, words)));
});

/** The journal of some days as a table, one posting in each row, in the language of whoever asks. */
export const journal = Effect.fn("Journal.journal")(function* (
  { part, ...filter }: BooksFilter,
  { language, timeZone }: Omit<Reads, "region">,
) {
  const { settings, today } = yield* Office;
  const span = spanOf(filter, today);
  const wording = wordingFor({ language, timeZone, region: companyCountry(settings) }, settings);
  const postings = yield* postingsIn({ ...span, part }, false, wording);
  const rows = Array.map(postings, ({ amount, credit, currency, day, debit, document, text }): ReadonlyArray<Cell> => [
    { _tag: "Day", value: day },
    { _tag: "Text", value: document },
    { _tag: "Text", value: text },
    { _tag: "Text", value: debit },
    { _tag: "Text", value: credit },
    { _tag: "Money", value: { amount, currency } },
    { _tag: "Text", value: currency.code },
  ]);
  return {
    name: `journal-${span.from}-${span.until}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(
      Array.map(journalColumns, (column) => wording.messages.report.column[column]),
      Stream.fromIterable(rows),
      wording,
      yield* Modules.named,
    ),
  };
});

/** The fiscal year that a day is in, by the month in which such years begin. */
const yearOf = (day: CalendarDate, begins: number) => {
  const year = globalThis.Number(String.slice(0, 4)(day));
  const month = globalThis.Number(String.slice(5, 7)(day));
  const starts = month >= begins ? year : year - 1;
  return {
    first: CalendarDate.make(`${starts}-${two(begins)}-01`),
    next: CalendarDate.make(`${starts + 1}-${two(begins)}-01`),
  };
};

/** Whether DATEV can take the days of a span in one file. */
const datevFor = (datev: Datev | null, { from, until }: Span): BooksView["datev"] =>
  datev === null ? "not_set_up" : until < yearOf(from, datev.yearBegins).next ? "ready" : "two_years";

const decodeBatch = Schema.decodeUnknownEffect(Schema.Struct({ batch: Batch }));

/** What the file for DATEV has of some days, and what it lacks. */
const batchOf = Effect.fnUntraced(function* (span: Asked) {
  const { stream } = yield* Database;
  const rows = yield* Stream.runCollect(
    stream(sql`with ${yield* bookings(span)},
      told as (
        select (what ->> 'total')::numeric as total from bookings
        where omission is null and what ->> '_tag' in ('Invoiced', 'Debited', 'Credited')
      ),
      named as (select * from bookings where omission is not null order by day, id limit ${mostOmissions})
      select jsonb_build_object(
        'documents', (select count(*) from told),
        'total', (select coalesce(sum(total), 0) from told),
        'omissions', (select count(*) from bookings where omission is not null),
        'omitted', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'day', day::text, 'kind', what ->> '_tag', 'reason', omission,
            'document', coalesce(what ->> 'note', what ->> 'invoice', what ->> 'reference', ''),
            'amount', jsonb_build_object('amount', coalesce(what -> 'total', what -> 'amount'), 'currency', currency)
          ) order by day, id), '[]'::jsonb)
          from named
        )
      ) as batch`),
  );
  return yield* Effect.orDie(
    Effect.map(Effect.flatMap(Effect.fromOption(Array.head(rows)), decodeBatch), Struct.get("batch")),
  );
});

/** Whether the files can be made for some days, and what that for DATEV would lack. */
export const view = Effect.fn("Journal.view")(function* ({ part, ...filter }: BooksFilter) {
  const { settings, today } = yield* Office;
  const span = spanOf(filter, today);
  const datev = datevFor(settings.datev, span);
  return {
    span,
    isSetUp: settings.bookAccounts !== null,
    datev,
    batch: datev === "ready" ? yield* batchOf({ ...span, part }) : null,
  } satisfies BooksView;
});

/** The signs of Windows-1252 that are not those of Latin-1 at the same place, which DATEV reads by default. */
const windows: Readonly<Record<string, number>> = {
  "€": 0x80,
  "‚": 0x82,
  ƒ: 0x83,
  "„": 0x84,
  "…": 0x85,
  "†": 0x86,
  "‡": 0x87,
  ˆ: 0x88,
  "‰": 0x89,
  Š: 0x8a,
  "‹": 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "˜": 0x98,
  "™": 0x99,
  š: 0x9a,
  "›": 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

/** A text in Windows-1252. What it cannot write becomes a question mark. */
const windows1252 = (text: string): Uint8Array =>
  Uint8Array.from(Array.fromIterable(text), (sign) => {
    const code = pipe(
      sign,
      String.codePointAt(0),
      Option.getOrElse(() => 0x3f),
    );
    return code < 0x80 || Number.between({ minimum: 0xa0, maximum: 0xff })(code) ? code : (windows[sign] ?? 0x3f);
  });

/** The kinds of the fields of a row of a batch, as DATEV's sample writes them: N a number, T a text in quotes. */
const fieldKinds =
  "NTTNNTNNTNTTNTNTNNTTTTTTTTTTTTTTTTTTTTNTNTNTNNNTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTNNNTNNNTTNTNNNTTNTNTTNTNNNNNTNTTNTNN";

/** The titles of the fields of a row of a batch, as DATEV names them in the line below the header. */
const fieldTitles =
  "Umsatz (ohne Soll/Haben-Kz);Soll/Haben-Kennzeichen;WKZ Umsatz;Kurs;Basis-Umsatz;WKZ Basis-Umsatz;" +
  "Konto;Gegenkonto (ohne BU-Schlüssel);BU-Schlüssel;Belegdatum;Belegfeld 1;Belegfeld 2;Skonto;" +
  "Buchungstext;Postensperre;Diverse Adressnummer;Geschäftspartnerbank;Sachverhalt;Zinssperre;" +
  "Beleglink;Beleginfo - Art 1;Beleginfo - Inhalt 1;Beleginfo - Art 2;Beleginfo - Inhalt 2;" +
  "Beleginfo - Art 3;Beleginfo - Inhalt 3;Beleginfo - Art 4;Beleginfo - Inhalt 4;Beleginfo - Art 5;" +
  "Beleginfo - Inhalt 5;Beleginfo - Art 6;Beleginfo - Inhalt 6;Beleginfo - Art 7;Beleginfo - Inhalt 7;" +
  "Beleginfo - Art 8;Beleginfo - Inhalt 8;KOST1 - Kostenstelle;KOST2 - Kostenstelle;Kost-Menge;" +
  "EU-Land u. UStID (Bestimmung);EU-Steuersatz (Bestimmung);Abw. Versteuerungsart;Sachverhalt L+L;" +
  "Funktionsergänzung L+L;BU 49 Hauptfunktionstyp;BU 49 Hauptfunktionsnummer;BU 49 Funktionsergänzung;" +
  "Zusatzinformation - Art 1;Zusatzinformation- Inhalt 1;Zusatzinformation - Art 2;" +
  "Zusatzinformation- Inhalt 2;Zusatzinformation - Art 3;Zusatzinformation- Inhalt 3;" +
  "Zusatzinformation - Art 4;Zusatzinformation- Inhalt 4;Zusatzinformation - Art 5;" +
  "Zusatzinformation- Inhalt 5;Zusatzinformation - Art 6;Zusatzinformation- Inhalt 6;" +
  "Zusatzinformation - Art 7;Zusatzinformation- Inhalt 7;Zusatzinformation - Art 8;" +
  "Zusatzinformation- Inhalt 8;Zusatzinformation - Art 9;Zusatzinformation- Inhalt 9;" +
  "Zusatzinformation - Art 10;Zusatzinformation- Inhalt 10;Zusatzinformation - Art 11;" +
  "Zusatzinformation- Inhalt 11;Zusatzinformation - Art 12;Zusatzinformation- Inhalt 12;" +
  "Zusatzinformation - Art 13;Zusatzinformation- Inhalt 13;Zusatzinformation - Art 14;" +
  "Zusatzinformation- Inhalt 14;Zusatzinformation - Art 15;Zusatzinformation- Inhalt 15;" +
  "Zusatzinformation - Art 16;Zusatzinformation- Inhalt 16;Zusatzinformation - Art 17;" +
  "Zusatzinformation- Inhalt 17;Zusatzinformation - Art 18;Zusatzinformation- Inhalt 18;" +
  "Zusatzinformation - Art 19;Zusatzinformation- Inhalt 19;Zusatzinformation - Art 20;" +
  "Zusatzinformation- Inhalt 20;Stück;Gewicht;Zahlweise;Forderungsart;Veranlagungsjahr;" +
  "Zugeordnete Fälligkeit;Skontotyp;Auftragsnummer;Buchungstyp;USt-Schlüssel (Anzahlungen);" +
  "EU-Land (Anzahlungen);Sachverhalt L+L (Anzahlungen);EU-Steuersatz (Anzahlungen);" +
  "Erlöskonto (Anzahlungen);Herkunft-Kz;Buchungs GUID;KOST-Datum;SEPA-Mandatsreferenz;Skontosperre;" +
  "Gesellschaftername;Beteiligtennummer;Identifikationsnummer;Zeichnernummer;Postensperre bis;" +
  "Bezeichnung SoBil-Sachverhalt;Kennzeichen SoBil-Buchung;Festschreibung;Leistungsdatum;" +
  "Datum Zuord. Steuerperiode;Fälligkeit;Generalumkehr (GU);Steuersatz;Land;Abrechnungsreferenz;" +
  "BVV-Position;EU-Land u. UStID (Ursprung);EU-Steuersatz (Ursprung);Abw. Skontokonto";

const two = (part: number) => String.padStart(2, "0")(`${part}`);

/** A number with the comma that DATEV reads. */
const decimal = (text: string) => String.replace(".", ",")(text);

const quoted = (text: string) => `"${String.replaceAll('"', '""')(text)}"`;

const digits = (day: CalendarDate) => String.replaceAll("-", "")(day);

/** A document number as DATEV takes it: some signs, and at most 36 of them. */
const documentOf = (number: string) => String.slice(0, 36)(String.replace(/[^\w$&%*+\-/]/g, "")(number));

/** The postings of some days as a batch for DATEV. The words of its postings are German, as DATEV is. */
export const datev = Effect.fn("Journal.datev")(function* ({ part, ...filter }: BooksFilter) {
  const { now, settings, today } = yield* Office;
  const span = spanOf(filter, today);
  const numbers = yield* Effect.fromNullishOr(settings.datev).pipe(
    Effect.mapError(() => new Refused({ rule: "datev_not_set_up" })),
  );
  if (datevFor(numbers, span) === "two_years") return yield* new Refused({ rule: "datev_span_in_two_years" });
  const accounts = yield* accountsFor({ ...span, part });
  const wording = wordingFor({ language: "de", timeZone: null, region: CountryCode.make("DE") }, settings);
  const postings = yield* postingsIn({ ...span, part }, true, wording);
  const created = DateTime.toParts(DateTime.setZone(now, settings.timeZone));
  const header = [
    quoted("EXTF"),
    "700",
    "21",
    quoted("Buchungsstapel"),
    "13",
    `${created.year}${two(created.month)}${two(created.day)}${two(created.hour)}${two(created.minute)}${two(created.second)}${String.padStart(3, "0")(`${created.millisecond}`)}`,
    "",
    quoted(""),
    quoted(""),
    quoted(""),
    `${numbers.consultant}`,
    `${numbers.client}`,
    digits(yearOf(span.from, numbers.yearBegins).first),
    `${accounts.receivable.length}`,
    digits(span.from),
    digits(span.until),
    quoted(`wsctl ${digits(span.from)} ${digits(span.until)}`),
    quoted(""),
    "1",
    "0",
    "0",
    quoted("EUR"),
    "",
    quoted(""),
    "",
    "",
    quoted(""),
    "",
    "",
    quoted(""),
    quoted(""),
  ];
  const titles = String.split(fieldTitles, ";");
  const rowOf = ({ abroad, amount, credit, day, debit, document, text }: Posting) => {
    const given: Readonly<Record<string, string>> = {
      "Umsatz (ohne Soll/Haben-Kz)": decimal(Amount.format(amount, 2)),
      "Soll/Haben-Kennzeichen": "S",
      Konto: debit,
      "Gegenkonto (ohne BU-Schlüssel)": credit,
      Belegdatum: `${String.slice(8, 10)(day)}${String.slice(5, 7)(day)}`,
      "Belegfeld 1": documentOf(document),
      Buchungstext: String.slice(0, 60)(text),
      "EU-Land u. UStID (Bestimmung)": abroad?.place ?? "",
      "EU-Steuersatz (Bestimmung)":
        abroad === null || abroad.rate === null ? "" : decimal((abroad.rate / 1000).toFixed(2)),
    };
    return Array.zipWith(titles, Array.fromIterable(fieldKinds), (title, kind) => {
      const value = given[title] ?? "";
      return kind === "T" ? quoted(value) : value;
    });
  };
  const lines = [header, titles, ...Array.map(postings, rowOf)];
  return {
    name: `EXTF_Buchungsstapel_${digits(span.from)}_${digits(span.until)}.csv`,
    type: "text/csv; charset=windows-1252",
    content: Stream.make(windows1252(Array.join(Array.map(lines, Array.join(";")), "\r\n") + "\r\n")),
  };
});
