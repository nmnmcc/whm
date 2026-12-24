/** Files that customers can have, such as programs, templates and documents. They stand in the sections of the help. */
import { Array, Option, Schema, String } from "effect";

import { CategoryId, DownloadId, ProductId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { WebAddress } from "./Text.ts";
import { FoundText, TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** Who can have a file. */
export const DownloadAccess = Schema.TaggedUnion({
  Everyone: {},
  /** Whoever is signed in. */
  Customers: {},
  /** Customers with an active service of one of the products, which may be add-ons. */
  Owners: { products: Schema.UniqueArray(ProductId) },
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
    ({ access }) => access._tag !== "Owners" || Array.isReadonlyArrayNonEmpty(access.products),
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

/** Where a file is found below the address of the installation. */
export const pathOf = (id: DownloadId): string => `/api/downloads/${id}/file`;

/** Which file an address leads to, whatever name the installation has or had. */
export const downloadAt = (address: string): Option.Option<DownloadId> =>
  Option.flatMap(String.match(/\/api\/downloads\/([^/]+)\/file$/)(address), ([, id]) =>
    Schema.decodeUnknownOption(DownloadId)(id),
  );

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
