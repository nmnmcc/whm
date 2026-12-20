/** Files that customers can have, such as programs, templates and documents. They stand in the sections of the help. */
import { Array, Schema } from "effect";

import { AddonId, CategoryId, DownloadId, ProductId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { WebAddress } from "./Text.ts";
import { FoundText, TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** Who can have a file. */
export const DownloadAccess = Schema.TaggedUnion({
  Everyone: {},
  /** Whoever is signed in. */
  Customers: {},
  /** Customers with an active service of one of the products, or with an active add-on that is one of these. */
  Owners: { products: Schema.UniqueArray(ProductId), addons: Schema.UniqueArray(AddonId) },
  Nobody: {},
});
export type DownloadAccess = typeof DownloadAccess.Type;

export const DownloadInput = Schema.Struct({
  categoryId: CategoryId,
  title: TranslatedLine,
  /** What it is for. */
  body: TranslatedNotes,
  access: DownloadAccess,
  /** Those with small numbers come first in their section, and equal ones by their titles. */
  position: Schema.Int,
  /** Where the file is, unless it is here. */
  url: Schema.NullOr(WebAddress),
}).check(
  fitting(
    "access",
    "some_product",
    ({ access }) => access._tag !== "Owners" || Array.length(access.products) + Array.length(access.addons) > 0,
  ),
);
export type DownloadInput = typeof DownloadInput.Type;

/** A file that is here. */
const StoredHere = Schema.Struct({ name: Schema.String, size: Schema.Int });

export const DownloadRecord = Schema.Struct({
  ...DownloadInput.fields,
  id: DownloadId,
  file: Schema.NullOr(StoredHere),
  /** How often it was downloaded. Somebody who does so several times a day counts once. */
  downloads: Schema.Int,
  updatedAt: Schema.DateTimeUtc,
});
export type DownloadRecord = typeof DownloadRecord.Type;

export const DownloadFilter = Schema.Struct({
  categoryId: Schema.optionalKey(CategoryId),
  before: Schema.optionalKey(DownloadId),
});
export type DownloadFilter = typeof DownloadFilter.Type;

/** A file as readers see it. */
export const DownloadEntry = Schema.Struct({
  id: DownloadId,
  title: FoundText,
  body: FoundText,
  /** Nothing is known of one that is elsewhere. */
  file: Schema.NullOr(StoredHere),
  updatedAt: Schema.DateTimeUtc,
});
export type DownloadEntry = typeof DownloadEntry.Type;
