/**
 * Statements as tables for spreadsheets. No two banks have the same columns, so what each of them means is guessed from its
 * name and from what stands in it, and people can say otherwise. A table may have lines about the account above and below it.
 */
import { Array, Effect, Number, Option, Order, pipe, Predicate, Record, Schema, Stream, String, Struct } from "effect";
import { Csv } from "effect/encoding";

import * as Amount from "#domain/Amount";
import type { StatementColumn, StatementDraft, StatementLayout, StatementTable } from "#domain/BankEntries";
import type { CalendarDate } from "#domain/CalendarDate";
import { isIban } from "#domain/Electronic";
import { DayOrder, DecimalMark } from "#domain/Imports";
import { CurrencyCode } from "#domain/Text";
import { normalized } from "#domain/Unicode";

import { currencies } from "../Places.ts";
import {
  accountNumber,
  amountOf,
  dayOf,
  firstOf,
  joined,
  type Movement,
  named,
  oneLine,
  type Statement,
} from "./Statement.ts";

export interface Sheet {
  /** What the file calls its columns. The names are empty if it has none. */
  readonly columns: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
  /** The number of the account, if it stands above the table. */
  readonly account: string;
}

const two = String.padStart(2, "0");
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthOf = (written: string): string => {
  const at = months.indexOf(pipe(written, String.toLowerCase, String.slice(0, 3)));
  return at === -1 ? two(written) : two(`${at + 1}`);
};

const orders: Readonly<Record<DayOrder, (parts: readonly [string, string, string]) => ReadonlyArray<string>>> = {
  ymd: ([year, month, day]) => [year, month, day],
  dmy: ([day, month, year]) => [year, month, day],
  mdy: ([month, day, year]) => [year, month, day],
};

/** `16.12.2026`, `16/12/26`, `2026年12月16日`, `16 Dec 2026` or `20261216`, with or without a time behind it. */
const writtenDay = /^(\d{1,4})[\s./年-]+(\d{1,2}|[a-z]{3,9})[\s./月-]+(\d{1,4})日?(?:[\sT,].*)?$/iu;
const compactDay = /^(\d{4})(\d{2})(\d{2})$/;

const dayIn = (text: string, days: DayOrder): Option.Option<CalendarDate> => {
  const cell = String.trim(text);
  const [, first = "", second = "", third = ""] = compactDay.exec(cell) ?? writtenDay.exec(cell) ?? [];
  const hasName = /^[a-z]/iu.test(second);
  const [year = "", month = "", day = ""] = orders[first.length === 4 ? "ymd" : hasName ? "dmy" : days]([
    first,
    second,
    third,
  ]);
  return dayOf(`${year.length === 2 ? `20${year}` : year}-${monthOf(month)}-${two(day)}`);
};

/** What some banks write around the figures of an amount. */
const money = /\p{Sc}|(?<![A-Z])[A-Z]{3}(?![A-Z])|円|元|zł|kr\.?|[\s'’]/gu;

const figures: Readonly<Record<DecimalMark, RegExp>> = {
  ".": /^([-+−(]?)(\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.(\d*))?([-+−)]?)$/u,
  ",": /^([-+−(]?)(\d{1,3}(?:\.\d{2,3})*\.\d{3}|\d+)(?:,(\d*))?([-+−)]?)$/u,
};

/** An amount as computers write it. `1.234,56-` and `(1.234,56)` are both less than nothing. */
const figuresIn = (text: string, decimal: DecimalMark): Option.Option<string> =>
  pipe(
    normalized("NFKC")(text),
    String.replaceAll(money, ""),
    String.match(figures[decimal]),
    Option.map(([, before = "", whole = "", part = "", after = ""]) => {
      const sign = /[-−(]/u.test(`${before}${after}`) ? "-" : "";
      return `${sign}${String.replaceAll(/[.,]/g, "")(whole)}${part === "" ? "" : `.${part}`}`;
    }),
  );

const isFilled = (cell: string): boolean => String.isNonEmpty(String.trim(cell));

/** What most of some numbers are. The largest wins where several are as frequent. */
const usual = (numbers: ReadonlyArray<number>): number => {
  const alike = Record.values(Array.groupBy(numbers, (number) => `${number}`));
  type Alike = (typeof alike)[number];
  const [most] = Array.sortBy(
    Order.flip(Order.mapInput(Order.Number, (them: Alike) => them.length)),
    Order.flip(Order.mapInput(Order.Number, (them: Alike) => them[0])),
  )(alike);
  return most === undefined ? 0 : most[0];
};

/** What separates the fields: whatever cuts most lines into the most pieces. A comma can stand in every amount as well. */
const delimiterOf = (text: string): string => {
  const lines = Array.filter(Array.take(String.split(text, /\r\n|\r|\n/), 200), isFilled);
  const bare = Array.map(lines, String.replaceAll(/"[^"]*"/g, ""));
  return Array.max(
    [",", ";", "\t"],
    Order.mapInput(Order.Number, (mark: string) => usual(Array.map(bare, (line) => String.split(line, mark).length))),
  );
};

/** So many columns no bank has. */
const widest = 200;

const isDay = (cell: string): boolean => Array.some(DayOrder.literals, (days) => Option.isSome(dayIn(cell, days)));

/** The number of the operator's account, which some banks write above the table. */
const accountAbove = (lines: ReadonlyArray<ReadonlyArray<string>>): string =>
  pipe(
    Array.flatten(lines),
    Array.flatMap((cell) =>
      Array.fromIterable(String.matchAll(cell, /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4})+(?: ?[A-Z0-9]{1,3})?\b/g)),
    ),
    Array.map(([number]) => accountNumber(number)),
    Array.findFirst(isIban),
    Option.getOrElse(() => ""),
  );

/** Takes a table apart. What has no column with days is no statement. */
export const open = Effect.fn("Sheet.open")(function* (text: string) {
  const records = yield* Stream.succeed(text).pipe(
    Stream.pipeThroughChannel(Csv.decodeString({ delimiter: delimiterOf(text), ignoreEmptyLines: true })),
    Stream.runCollect,
    Effect.option,
  );
  return Option.gen(function* () {
    const lines = Array.filter(yield* records, Array.some(isFilled));
    const width = usual(Array.map(lines, Array.length));
    if (!Number.between(width, { minimum: 2, maximum: widest })) return yield* Option.none();
    // Lines above the table are padded by some banks, so that they are as wide as it is.
    const begin = yield* Array.findFirstIndex(
      lines,
      (cells) => cells.length === width && Array.filter(cells, isFilled).length * 2 >= width,
    );
    const [above, table] = Array.splitAt(lines, begin);
    const first = yield* Array.head(table);
    // A table without names for its columns begins with a payment.
    const isNamed = !Array.some(first, isDay);
    const rows = isNamed ? Array.drop(table, 1) : table;
    if (!Array.some(rows, Array.some(isDay))) return yield* Option.none();
    return {
      columns: Array.map(first, (name) => (isNamed ? oneLine(name) : "")),
      rows,
      account: accountAbove(above),
    } satisfies Sheet;
  });
});

/** A column with what helps to find out what stands in it. */
interface Column {
  readonly at: number;
  readonly name: string;
  readonly filled: ReadonlyArray<string>;
}

const mostly = (cells: ReadonlyArray<string>, isSuch: (cell: string) => boolean, of = cells.length): boolean =>
  Array.filter(cells, isSuch).length * 2 > of;

/** Words of several languages by which banks call their columns, without the marks above letters. */
const names = {
  valued: /wert|valuta|value|valeur|valor$|起息/,
  amount: /betrag|umsatz|amount|montant|importe?|valor|bedrag|金額|金额|发生额|發生額/,
  income: /haben|gutschrift|eingang|credit|entrada|paid in|deposit|入出?金|預か?り|預入|收入|存入|贷方|貸方/,
  expense: /soll|lastschrift|ausgang|debit|saida|paid out|withdraw|出金|支払|引き?出|支出|提出|借方/,
  balance: /saldo|kontostand|balance|solde|残高|余额|餘額|結餘/,
  payer: /zahlungspflicht|payer|donneur|pagador|debtor|付款人|振込依頼人/,
  party:
    /auftraggeber|beg(u|ue)nstigt|beteiligt|empf(a|ae)nger|counterpart|partner|payee|^name|contrepartie|tiers|contrapart|favorecido|tegenpartij|naam|相手|对方|對方|户名|戶名/,
  account: /iban|konto|account|compte|conta\b|cuenta|rekening|账号|账户|帳號|帳戶|口座/,
  bank: /\b(bic|swift|blz)\b|sort code|bankleitzahl/,
  own: /auftragskonto|eigen|\bown\b|^rekening$|^iban\/bban$|本方/,
  purpose:
    /zweck|purpose|payment reference|remittance|omschrijving|mededeling|motif|libelle|historico|摘要|附言|用途|備考|备注|備註/,
  text: /text|notiz|vermerk|description|details|memo|narrative|descri|lancamento|concept|内容/,
  reference: /referen|identificador|transaction id|transaktionsnummer|流水|交易号|交易號|受付番号/,
};

const incoming = [
  "h",
  "haben",
  "c",
  "cr",
  "credit",
  "crdt",
  "bij",
  "+",
  "in",
  "eingang",
  "收入",
  "收",
  "贷",
  "貸",
  "入金",
  "入",
];
const outgoing = [
  "s",
  "soll",
  "d",
  "dr",
  "debit",
  "dbit",
  "af",
  "-",
  "out",
  "ausgang",
  "支出",
  "支",
  "借",
  "出金",
  "出",
];

/** A word as it can be compared: small, and without marks above its letters. */
const plain = (text: string): string =>
  pipe(text, normalized("NFKD"), String.replaceAll(/[\u0300-\u036F]/gu, ""), String.toLowerCase, String.trim);

const isIncoming = (cell: string): boolean => Array.contains(incoming, plain(cell));
const isDirection = (cell: string): boolean => isIncoming(cell) || Array.contains(outgoing, plain(cell));
const codes: ReadonlySet<string> = new Set(Record.values(currencies));

/** Which mark the amounts of some cells have before their decimals: one that never has three digits behind it. */
const decimalOf = (cells: ReadonlyArray<string>): DecimalMark => {
  const has = (pattern: RegExp) => Array.some(cells, (cell) => pattern.test(cell));
  if (has(/\d,\d{1,2}(?!\d)[^.,]*$/)) return ",";
  if (has(/\d\.\d{1,2}(?!\d)[^.,]*$/)) return ".";
  return has(/\d\.\d{3}(?!\d)/) ? "," : ".";
};

/** In which order most of some days are written. Where it could be several, most countries begin with the day. */
const daysOf = (cells: ReadonlyArray<string>, country: string | null): DayOrder =>
  Array.max(
    country === "US" ? (["mdy", "dmy", "ymd"] as const) : (["dmy", "mdy", "ymd"] as const),
    Order.mapInput(
      Order.Number,
      (days: DayOrder) => Array.filter(cells, (cell) => Option.isSome(dayIn(cell, days))).length,
    ),
  );

const codeOf = Schema.decodeUnknownOption(CurrencyCode);

/** What the columns of a table mean, as far as their names and what stands in them tell. */
export const guessed = (sheet: Sheet, country: string | null): StatementDraft => {
  const all = Array.getSomes(
    Array.map(sheet.columns, (name, at) =>
      Option.map(
        Option.liftPredicate(
          Array.filter(
            Array.map(sheet.rows, (row) => row[at] ?? ""),
            isFilled,
          ),
          Array.isReadonlyArrayNonEmpty,
        ),
        (filled): Column => ({ at, name: plain(name), filled }),
      ),
    ),
  );
  const isCalled =
    (...patterns: ReadonlyArray<RegExp>) =>
    ({ name }: Column) =>
      Array.some(patterns, (pattern) => pattern.test(name));
  const not = Predicate.not<Column>;
  const first = (columns: ReadonlyArray<Column>, ...ways: ReadonlyArray<Predicate.Predicate<Column>>) =>
    Array.head(Array.getSomes(Array.map(ways, (way) => Array.findFirst(columns, way))));
  const others = (columns: ReadonlyArray<Column>, taken: ReadonlyArray<Option.Option<Column>>) => {
    const places = Array.map(Array.getSomes(taken), Struct.get("at"));
    return Array.filter(columns, ({ at }) => !Array.contains(places, at));
  };

  const days = Array.filter(all, ({ filled }) => mostly(filled, isDay, sheet.rows.length));
  const bookedOn = first(days, not(isCalled(names.valued)), () => true);
  const currency = first(all, ({ filled }) => mostly(filled, (cell) => codes.has(String.trim(cell))));
  const direction = first(
    all,
    ({ filled }) => mostly(filled, isDirection, sheet.rows.length) && Array.some(filled, isIncoming),
  );

  const accounts = Array.filter(
    others(all, [...Array.map(days, Option.some), currency, direction]),
    (column) =>
      isCalled(names.account)(column) &&
      not(isCalled(names.bank))(column) &&
      mostly(column.filled, (cell) => /^(?=.*\d)[A-Z0-9 */-]{5,40}$/iu.test(String.trim(cell))),
  );
  // Whoever pays is not always the same.
  const account = first(
    accounts,
    isCalled(names.own),
    ({ filled }) => sheet.rows.length > 2 && filled.length > 2 && Array.dedupe(filled).length === 1,
  );
  const partyAccount = first(others(accounts, [account]), () => true);

  const rest = others(all, [...Array.map([...days, ...accounts], Option.some), currency, direction]);
  const sums = Array.filter(
    rest,
    (column) =>
      not(isCalled(names.balance, names.reference))(column) &&
      mostly(column.filled, (cell) =>
        Array.some(DecimalMark.literals, (decimal) => Option.isSome(figuresIn(cell, decimal))),
      ),
  );
  const isBoth = Predicate.and(isCalled(names.income), isCalled(names.expense));
  const isSigned = ({ filled }: Column) => Array.some(filled, (cell) => /^\s*[-−(]|[-−)]\s*$/u.test(cell));
  const income = first(sums, Predicate.and(isCalled(names.income), not(isBoth)));
  const expense = first(sums, Predicate.and(isCalled(names.expense), not(isBoth)));
  const one = first(others(sums, [income, expense]), isBoth, isCalled(names.amount), ({ filled }) =>
    mostly(filled, (cell) => /[.,]\d{2}\D*$/.test(cell)),
  );
  const isSplit =
    Option.isSome(income) && (Option.isNone(one) || (Option.isNone(direction) && !Option.exists(one, isSigned)));

  const words = others(rest, Array.map(sums, Option.some));
  const party = first(
    words,
    Predicate.and(isCalled(names.payer), not(isCalled(names.bank))),
    Predicate.and(isCalled(names.party), not(isCalled(names.bank))),
  );
  const reference = first(
    others(words, [party]),
    (column) =>
      isCalled(names.reference)(column) &&
      not(isCalled(names.purpose))(column) &&
      column.filled.length === sheet.rows.length &&
      Array.dedupe(column.filled).length === column.filled.length,
  );
  const left = others(words, [party, reference]);
  const purposes = Array.filter(left, isCalled(names.purpose));
  const longest = Order.mapInput(Order.Number, ({ filled }: Column) => Number.sumAll(Array.map(filled, String.length)));
  const texts = Array.isReadonlyArrayNonEmpty(purposes)
    ? purposes
    : Option.toArray(
        Option.orElse(first(left, isCalled(names.text)), () => Array.head(Array.sort(left, Order.flip(longest)))),
      );

  const found: ReadonlyArray<readonly [StatementColumn, ReadonlyArray<Column>]> = [
    ["bookedOn", Option.toArray(bookedOn)],
    ["amount", isSplit ? [] : Option.toArray(one)],
    ["income", isSplit ? Option.toArray(income) : []],
    ["expense", isSplit ? Option.toArray(expense) : []],
    ["direction", isSplit || Option.exists(one, isSigned) ? [] : Option.toArray(direction)],
    ["currency", Option.toArray(currency)],
    ["party", Option.toArray(party)],
    ["partyAccount", Option.toArray(partyAccount)],
    ["text", texts],
    ["reference", Option.toArray(reference)],
    ["account", Option.toArray(account)],
  ];
  return {
    columns: Array.map(sheet.columns, (_, at) =>
      pipe(
        found,
        Array.findFirst(([, columns]) => Array.some(columns, (column) => column.at === at)),
        Option.match({ onNone: () => null, onSome: ([meaning]) => meaning }),
      ),
    ),
    days: daysOf(
      Array.flatMap(Option.toArray(bookedOn), ({ filled }) => filled),
      country,
    ),
    decimal: decimalOf(Array.flatMap(sums, ({ filled }) => filled)),
    account: sheet.account,
    currency: pipe(
      Option.toArray(isSplit ? income : one),
      Array.flatMap(({ at }) => String.split(sheet.columns[at] ?? "", /[^A-Z]+/)),
      Array.findFirst((word) => codes.has(word)),
      Option.flatMap(codeOf),
      Option.getOrNull,
    ),
  };
};

/** What the page shows of a table, so that people see what stands in its columns. */
export const shown = ({ columns, rows }: Sheet): StatementTable["columns"] =>
  Array.map(columns, (name, at) => ({
    name,
    example: pipe(
      Array.findFirst(rows, (row) => isFilled(row[at] ?? "")),
      Option.match({ onNone: () => "", onSome: (row) => pipe(oneLine(row[at] ?? ""), String.slice(0, 80)) }),
    ),
  }));

/** What a table says, once it is known how to read it. Lines with neither a day nor an amount are no payments. */
export const read = ({ rows }: Sheet, layout: StatementLayout): ReadonlyArray<Statement> => {
  const placesOf = (column: StatementColumn) =>
    Array.flatMap(layout.columns, (each, place) => (each === column ? [place] : []));
  const places = Record.fromIterableWith(
    Array.filter(layout.columns, Predicate.isNotNull),
    (column) => [column, placesOf(column)] as const,
  );
  const inRow = (row: ReadonlyArray<string>) => (column: StatementColumn) =>
    oneLine(
      Array.join(
        Array.map(places[column] ?? [], (place) => row[place] ?? ""),
        " ",
      ),
    );
  // A line whose currency nobody can read counts among those of the others.
  const currency = Option.orElse(Option.fromNullOr(layout.currency), () =>
    Array.head(Array.getSomes(Array.map(rows, (row) => codeOf(inRow(row)("currency"))))),
  );
  if (Option.isNone(currency)) return [];

  return joined(
    Array.getSomes(
      Array.map(rows, (row): Option.Option<Statement> => {
        const said = inRow(row);
        const own = places["currency"] === undefined ? currency : codeOf(said("currency"));
        const code = Option.getOrElse(own, () => currency.value);
        const amountIn = (column: StatementColumn) =>
          Option.flatMap(figuresIn(said(column), layout.decimal), (text) => amountOf(text, code));
        const sizeIn = (column: StatementColumn) =>
          Option.map(amountIn(column), (amount) => (amount < 0 ? Amount.negate(amount) : amount));
        const signed = () => {
          const word = plain(said("direction"));
          if (places["direction"] === undefined || Array.contains(incoming, word)) return amountIn("amount");
          return Array.contains(outgoing, word) ? Option.map(sizeIn("amount"), Amount.negate) : Option.none();
        };
        // Where one of the two has something, the other is empty or zero.
        const apart = () => {
          const both = [
            ...Option.toArray(sizeIn("income")),
            ...Option.toArray(Option.map(sizeIn("expense"), Amount.negate)),
          ];
          return Option.map(Option.liftPredicate(both, Array.isReadonlyArrayNonEmpty), Amount.sumAll);
        };
        const amount = places["amount"] === undefined ? apart() : signed();
        const bookedOn = dayIn(said("bookedOn"), layout.days);
        if (Option.isNone(amount) && Option.isNone(bookedOn)) return Option.none();
        const movement: Option.Option<Movement> = Option.gen(function* () {
          yield* own;
          return {
            reference: named(said("reference")),
            bookedOn: yield* bookedOn,
            amount: yield* amount,
            party: said("party"),
            partyAccount: accountNumber(said("partyAccount")),
            text: said("text"),
          };
        });
        return Option.some({
          number: accountNumber(firstOf(said("account"), layout.account)),
          name: "",
          currency: code,
          from: Option.none(),
          until: Option.none(),
          movements: Option.toArray(movement),
          unreadable: Option.isNone(movement) ? 1 : 0,
        });
      }),
    ),
  );
};
