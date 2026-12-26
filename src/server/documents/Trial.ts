/** How the documents of the operator would be printed if the draft of the rules held, with some more that are tried. */
import { Array, Effect, Option, String } from "effect";

import { NotFound } from "#domain/Errors";
import { paperLogoOf } from "#domain/Look";
import { grants } from "#domain/Permission";
import type { DocumentPreview, DocumentTrial, ShownDocument } from "#domain/Preview";

import { Database } from "../database/Database.ts";
import { inquiry, Office, supposing } from "../Operation.ts";
import * as Settings from "../Settings.ts";
import { self } from "../Staff.ts";
import { correctionSheet, invoiceSheet, nameOf, printName, quoteSheet, roomFor, sampleSheet } from "./Documents.ts";
import { Printer } from "./Printer.ts";

/** How many of each kind can be chosen. */
const most = { limit: 20, orderBy: { id: "desc" } } as const;

const nameIn = ({ company, name }: { readonly company: string; readonly name: string }) =>
  company === "" ? name : company;

const chosenBy = (document: ShownDocument, number: string, name: string): DocumentPreview["newest"][number] => ({
  document,
  label: Array.join(Array.filter([number, name], String.isNonEmpty), " · "),
});

/** The newest documents of a kind that were issued. */
const newestOf = Effect.fnUntraced(function* (kind: ShownDocument["_tag"]) {
  const { read } = yield* Database;
  const found = {
    Invoice: Effect.map(
      read.query.invoices.findMany({
        columns: { id: true, number: true, buyer: true },
        where: { number: { isNotNull: true } },
        ...most,
      }),
      Array.map(({ buyer, id, number }) => chosenBy({ _tag: "Invoice", id }, number ?? "", nameIn(buyer))),
    ),
    Quote: Effect.map(
      read.query.quotes.findMany({
        columns: { id: true, number: true, prospect: true },
        with: { customer: { columns: { name: true, company: true } } },
        where: { stage: { ne: "draft" } },
        ...most,
      }),
      Array.map(({ customer, id, number, prospect }) => {
        const buyer = customer ?? prospect;
        return chosenBy({ _tag: "Quote", id }, number, buyer === null ? "" : nameIn(buyer));
      }),
    ),
    CreditNote: Effect.map(
      read.query.corrections.findMany({
        columns: { id: true, number: true },
        with: { invoice: { columns: { buyer: true } } },
        where: { kind: "credit_note" },
        ...most,
      }),
      Array.map(({ id, invoice: { buyer }, number }) => chosenBy({ _tag: "CreditNote", id }, number, nameIn(buyer))),
    ),
  };
  return yield* found[kind];
});

/** A document that was issued. One without an ID is none of them. */
const sheetOf = Effect.fnUntraced(function* (document: ShownDocument) {
  if (document.id === null) return yield* sampleSheet(document._tag);
  if (document._tag === "Quote") return yield* quoteSheet(document.id);
  const { sheet } = yield* document._tag === "Invoice" ? invoiceSheet(document.id) : correctionSheet(document.id);
  return sheet;
});

const pictured = Effect.fnUntraced(function* (wanted: ShownDocument) {
  const { settings } = yield* Office;
  // Whoever sets up how documents look need not see what customers pay.
  const newest = grants((yield* self).permissions, "billing") ? yield* newestOf(wanted._tag) : [];
  if (wanted.id !== null && Array.isReadonlyArrayEmpty(newest)) return yield* new NotFound();
  const document = Option.match(Array.head(newest), {
    onNone: () => wanted,
    onSome: (first) => (wanted.id === null ? first.document : wanted),
  });
  const sheet = yield* sheetOf(document);
  const { draw } = yield* Printer;
  const logo = paperLogoOf(settings);
  return {
    logo: logo === null ? null : logo.id,
    picture: yield* draw({
      // Only where the logo goes is drawn, as whoever looks at it has the file already.
      stationery: { logo: logo === null ? null : { picture: "", ...roomFor(logo, settings) } },
      sheets: [sheet],
      facturX: null,
    }),
    fileName: printName(nameOf(settings, sheet)),
    title: sheet.heading,
    document,
    newest,
  } satisfies DocumentPreview;
});

/** How a document would be printed. Nothing of it is kept. */
export const tried = Effect.fn("Trial.tried")(function* ({ document, rules }: DocumentTrial) {
  const proposed = yield* inquiry(Settings.proposed);
  return yield* supposing({ ...proposed, ...rules })(inquiry(pictured(document)));
});
