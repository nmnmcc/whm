/**
 * Statements in XML as ISO 20022 has them: `camt.053` of a whole day, `camt.052` of the day so far and `camt.054` of single
 * bookings. Their versions differ in little, and what differs is read either way.
 */
import { Array, Effect, Option, pipe, Predicate, Schema, Stream, String } from "effect";
import { Xml } from "effect/encoding";

import * as Amount from "#domain/Amount";
import { CurrencyCode } from "#domain/Text";

import { elementsIn } from "../modules/Elements.ts";
import { accountNumber, amountOf, dayOf, firstOf, type Movement, named, oneLine, type Statement } from "./Statement.ts";

/** Some banks write a prefix before each name. */
const nameOf = ({ name }: Xml.Element): string => String.replace(/^.*:/, "")(name);

const at = (parent: Xml.Element, ...path: ReadonlyArray<string>): ReadonlyArray<Xml.Element> =>
  Array.reduce(path, Array.of(parent), (found: ReadonlyArray<Xml.Element>, name) =>
    Array.flatMap(found, (one) => Array.filter(elementsIn(one), (child) => nameOf(child) === name)),
  );

const textIn = ({ children }: Xml.Element): string =>
  oneLine(Array.join(Array.filter(children, Predicate.isString), ""));

/** The text at the first of some paths that has one. */
const textAt = (parent: Xml.Element, ...paths: ReadonlyArray<ReadonlyArray<string>>): string =>
  firstOf(
    ...Array.map(
      Array.flatMap(paths, (path) => at(parent, ...path)),
      textIn,
    ),
  );

const dayAt = (parent: Xml.Element, ...paths: ReadonlyArray<ReadonlyArray<string>>) =>
  dayOf(String.slice(0, 10)(textAt(parent, ...paths)));

const currencyOf = Schema.decodeUnknownOption(CurrencyCode);

/** The amount of a booking, or of one of the payments in it. */
const moneyAt = (parent: Xml.Element, currency: CurrencyCode, ...paths: ReadonlyArray<ReadonlyArray<string>>) =>
  pipe(
    Array.flatMap(paths, (path) => at(parent, ...path)),
    Array.head,
    Option.filter(({ attributes }) => attributes["Ccy"] === currency),
    Option.flatMap((amount) => amountOf(textIn(amount), currency)),
  );

const isBooked = (entry: Xml.Element) => {
  const status = textAt(entry, ["Sts", "Cd"], ["Sts"]);
  return status === "" || status === "BOOK";
};

/** What one payment says of whoever paid and for what. In a booking of one, some of it stands beside the payment. */
const detailsOf = (entry: Xml.Element, payment: Xml.Element, came: boolean) => {
  const party = came ? "Dbtr" : "Cdtr";
  const parties = ["RltdPties", party];
  const account = ["RltdPties", `${party}Acct`, "Id"];
  const written = Array.map(at(payment, "RmtInf", "Ustrd"), textIn);
  const references = Array.map(at(payment, "RmtInf", "Strd", "CdtrRefInf", "Ref"), textIn);
  const text = oneLine(Array.join([...written, ...references], " "));
  return {
    party: textAt(payment, [...parties, "Nm"], [...parties, "Pty", "Nm"]),
    partyAccount: accountNumber(textAt(payment, [...account, "IBAN"], [...account, "Othr", "Id"])),
    text: firstOf(text, textAt(payment, ["AddtlTxInf"]), textAt(entry, ["AddtlNtryInf"])),
  };
};

/**
 * The payments of a booking. A bank that books several at once says what each of them was, and then each is one here,
 * unless they do not add up to what was booked.
 */
const movementsOf = (entry: Xml.Element, currency: CurrencyCode): Option.Option<ReadonlyArray<Movement>> =>
  Option.gen(function* () {
    const bookedOn = yield* Option.orElse(dayAt(entry, ["BookgDt", "Dt"], ["BookgDt", "DtTm"]), () =>
      dayAt(entry, ["ValDt", "Dt"], ["ValDt", "DtTm"]),
    );
    const total = yield* moneyAt(entry, currency, ["Amt"]);
    // What is taken back goes the other way.
    const came = (textAt(entry, ["CdtDbtInd"]) === "CRDT") !== (textAt(entry, ["RvslInd"]) === "true");
    const signed = (amount: Amount.Amount) => (came ? amount : Amount.negate(amount));
    const reference = named(textAt(entry, ["AcctSvcrRef"]));
    const payments = at(entry, "NtryDtls", "TxDtls");
    const amounts = Array.getSomes(
      Array.map(payments, (payment) => moneyAt(payment, currency, ["Amt"], ["AmtDtls", "TxAmt", "Amt"])),
    );
    if (payments.length > 1 && amounts.length === payments.length && Amount.sumAll(amounts) === total) {
      return Array.map(Array.zip(payments, amounts), ([payment, amount]) => ({
        reference: firstOf(named(textAt(payment, ["Refs", "AcctSvcrRef"], ["Refs", "TxId"])), reference),
        bookedOn,
        amount: signed(amount),
        ...detailsOf(entry, payment, came),
      }));
    }
    const payment = pipe(
      Array.head(payments),
      Option.filter(() => payments.length === 1),
      Option.getOrElse(() => entry),
    );
    return Array.of({
      reference: firstOf(reference, named(textAt(payment, ["Refs", "AcctSvcrRef"]))),
      bookedOn,
      amount: signed(total),
      ...detailsOf(entry, payment, came),
    });
  });

const statementOf = (found: Xml.Element): Option.Option<Statement> =>
  Option.gen(function* () {
    const entries = Array.filter(at(found, "Ntry"), isBooked);
    // Not every bank writes the currency of the account, but each amount has one.
    const currency = yield* pipe(
      [
        textAt(found, ["Acct", "Ccy"]),
        ...Array.map([...at(found, "Bal", "Amt"), ...at(found, "Ntry", "Amt")], ({ attributes }) => attributes["Ccy"]),
      ],
      Array.findFirst((code) => currencyOf(code)),
    );
    const number = accountNumber(textAt(found, ["Acct", "Id", "IBAN"], ["Acct", "Id", "Othr", "Id"]));
    if (number === "") return yield* Option.none();
    const movements = Array.map(entries, (entry) => movementsOf(entry, currency));
    return {
      number,
      name: textAt(found, ["Acct", "Nm"], ["Acct", "Ownr", "Nm"]),
      currency,
      from: dayAt(found, ["FrToDt", "FrDtTm"], ["FrToDt", "FrDt"]),
      until: dayAt(found, ["FrToDt", "ToDtTm"], ["FrToDt", "ToDt"]),
      movements: Array.flatten(Array.getSomes(movements)),
      unreadable: Array.filter(movements, Option.isNone).length,
    };
  });

const formats = { Stmt: "CAMT.053", Rpt: "CAMT.052", Ntfctn: "CAMT.054" } as const;

/** What a document says, or nothing if it is none of a bank. */
export const read = Effect.fn("Camt.read")(function* (text: string) {
  const found = yield* Stream.make(text).pipe(
    Stream.pipeThroughChannel(Xml.decodeString()),
    Stream.pipeThroughChannel(Xml.elements(["*", "*", "*"])),
    Stream.runCollect,
    Effect.option,
  );
  return Option.gen(function* () {
    const parts = Array.getSomes(
      Array.map(yield* found, (part) => {
        const name = nameOf(part);
        return name === "Stmt" || name === "Rpt" || name === "Ntfctn"
          ? Option.map(statementOf(part), (statement) => ({ format: formats[name], statement }))
          : Option.none();
      }),
    );
    const [first] = yield* Option.liftPredicate(Array.isReadonlyArrayNonEmpty)(parts);
    return { format: first.format, statements: Array.map(parts, ({ statement }) => statement) };
  });
});
