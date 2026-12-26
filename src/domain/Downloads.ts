/** Files that customers can have, such as programs, templates and documents. They stand in the sections of the help. */
import { Array, Option, Schema, String, Struct } from "effect";

import { CategoryId, DownloadId, FormerFileId, ProductId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { OptionalLine, WebAddress } from "./Text.ts";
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
const AccessName = Schema.Literals(Struct.keys(DownloadAccess.cases));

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

/** Why a file cannot be downloaded. */
export const DownloadProblem = Schema.TaggedUnion({
  /** Its server answers without the file, such as with 404. */
  Refused: { status: Schema.Int },
  /** Its server does not answer, or is not on the internet. */
  Silent: {},
  /** It is not in its store any more. */
  Missing: {},
});
export type DownloadProblem = typeof DownloadProblem.Type;

export const DownloadRecord = Schema.Struct({
  ...DownloadInput.fields,
  id: DownloadId,
  file: Schema.NullOr(StoredHere),
  /** What was found when wsctl last looked whether it can be downloaded, which is once a day. Nothing before the first time. */
  checked: Schema.NullOr(Schema.Struct({ at: Schema.DateTimeUtc, problem: Schema.NullOr(DownloadProblem) })),
  /**
   * For how many running services customers can have it, if it is for certain products. Nothing for others, and for staff
   * who may not see services.
   */
  services: Schema.NullOr(Schema.Int),
  /** How often it was downloaded. Somebody who does so several times a day counts once. */
  downloads: Schema.Int,
  updatedAt: Schema.DateTimeUtc,
});
export type DownloadRecord = typeof DownloadRecord.Type;

/** For so many days a file is kept after another one took its place. */
export const formerFor = 30;

/** A file that another one took the place of. */
export const FormerFile = Schema.Struct({
  id: FormerFileId,
  ...StoredHere.fields,
  keptUntil: Schema.DateTimeUtc,
});
export type FormerFile = typeof FormerFile.Type;

export const DownloadDetails = Schema.Struct({
  ...DownloadRecord.fields,
  /** The latest comes first. */
  former: Schema.Array(FormerFile),
});
export type DownloadDetails = typeof DownloadDetails.Type;

/** Whether wsctl has a file itself, or only the address of another server. */
export const DownloadPlace = Schema.Literals(["here", "elsewhere"]);
export type DownloadPlace = typeof DownloadPlace.Type;

export const DownloadFilter = Schema.Struct({
  /** Words in its titles, its descriptions or its name. */
  search: Schema.optionalKey(OptionalLine),
  access: Schema.optionalKey(AccessName),
  categoryId: Schema.optionalKey(CategoryId),
  place: Schema.optionalKey(DownloadPlace),
  /** Only those that could be downloaded when wsctl last looked, or only the others. */
  link: Schema.optionalKey(Schema.Literals(["fine", "broken"])),
  before: Schema.optionalKey(DownloadId),
});
export type DownloadFilter = typeof DownloadFilter.Type;

/** How many files there are, and how many for whom. */
export const DownloadFigures = Schema.Struct({
  all: Schema.Int,
  access: Schema.Struct({
    Everyone: Schema.Int,
    Customers: Schema.Int,
    Owners: Schema.Int,
    Nobody: Schema.Int,
  } satisfies Record<DownloadAccess["_tag"], unknown>),
});
export type DownloadFigures = typeof DownloadFigures.Type;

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
