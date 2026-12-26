/** How the pages for customers would be if the draft of the rules held, which is shown beside the forms for them. */
import { Schema, Struct } from "effect";
import { UrlParams } from "effect/http";

import { PagePicture } from "./Documents.ts";
import { CorrectionId, InvoiceId, LookFileId, QuoteId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Color, Corners, Palette } from "./Look.ts";
import { Settings } from "./Settings.ts";

/** What is shown: a page as visitors find it, the one that they find while the pages are closed, or a mail. */
export const PreviewPage = Schema.Literals(["home", "store", "signIn", "closed", "mail"]);
export type PreviewPage = typeof PreviewPage.Type;

/** What the address of a preview says. */
export const Preview = Schema.Struct({
  page: PreviewPage,
  language: Language,
  mode: Schema.Literals(["light", "dark"]),
  // Colours are seen while they are chosen. All else is as it waits in the draft.
  brandColor: Schema.optionalKey(Color),
  brandPalette: Schema.optionalKey(Palette),
  brandCorners: Schema.optionalKey(Corners),
});
export type Preview = typeof Preview.Type;

export const previewPath = "/admin/preview";

/**
 * Where a preview is, below the address of the installation. Its parts always
 * have the same order, as a frame loads whatever has another address anew.
 */
export const previewOf = ({ brandColor, brandCorners, brandPalette, language, mode, page }: Preview): `/${string}` =>
  `${previewPath}?${UrlParams.toString({ page, language, mode, brandColor, brandPalette, brandCorners })}`;

/** The rules for how documents are printed. */
const DocumentRules = Schema.Struct(
  Struct.pick(Settings.fields, [
    "documentPaper",
    "documentLogoWidth",
    "documentHeader",
    "documentFooter",
    "documentsNameAccount",
    "documentFileName",
  ]),
);

/** Which document is shown: one that was issued, or the newest of its kind if none is named. */
export const ShownDocument = Schema.TaggedUnion({
  Invoice: { id: Schema.NullOr(InvoiceId) },
  Quote: { id: Schema.NullOr(QuoteId) },
  CreditNote: { id: Schema.NullOr(CorrectionId) },
});
export type ShownDocument = typeof ShownDocument.Type;

/** A document, and the rules that it is tried with. The other rules are as they wait in the draft. */
export const DocumentTrial = Schema.Struct({ document: ShownDocument, rules: DocumentRules });
export type DocumentTrial = typeof DocumentTrial.Type;

/** How a document would be printed. */
export const DocumentPreview = Schema.Struct({
  picture: PagePicture,
  /** The file of the logo on it. */
  logo: Schema.NullOr(LookFileId),
  /** What its file would be called. */
  fileName: Schema.String,
  /** What it is, with its number. */
  title: Schema.String,
  /** Which one it is. One that is made up has no ID. */
  document: ShownDocument,
  /** The newest ones of its kind, for staff who may see them, with their numbers and whom they are for. */
  newest: Schema.Array(Schema.Struct({ document: ShownDocument, label: Schema.String })),
});
export type DocumentPreview = typeof DocumentPreview.Type;
