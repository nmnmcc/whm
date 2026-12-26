/**
 * Pictures in the texts of the operator. A text names one by `pictures/` and
 * its ID, so that it stays right wherever the installation moves.
 */
import { Array, Option, Schema, String } from "effect";
import { Hex } from "effect/encoding";

import { PictureId } from "./Ids.ts";
import { ordering } from "./Page.ts";
import { Line, OptionalLine } from "./Text.ts";

export const PictureType = Schema.Literals(["image/gif", "image/jpeg", "image/png", "image/webp"]);
export type PictureType = typeof PictureType.Type;

/** What has texts with pictures in them. Drafts count as what they are drafts of. */
export const PictureUse = Schema.Literals([
  "article",
  "announcement",
  "network_issue",
  "product",
  "mail",
  "ready_text",
  "quote",
  "ticket",
  "ticket_rule",
  "project",
  "customer",
  "note",
  "settings",
]);
export type PictureUse = typeof PictureUse.Type;

/** A picture that texts can show. */
export const PictureView = Schema.Struct({
  id: PictureId,
  /** What people hear who cannot see it. */
  name: Schema.String,
  type: PictureType,
  /** In pixels, as it is looked at. */
  width: Schema.Int,
  height: Schema.Int,
  size: Schema.Int,
  createdAt: Schema.DateTimeUtc,
  /** Since when it is this file, and not one that this has taken the place of. */
  since: Schema.DateTimeUtc,
  /** How many of each kind have it in their texts, without those that have none. */
  uses: Schema.Array(Schema.Struct({ of: PictureUse, count: Schema.Int })),
});
export type PictureView = typeof PictureView.Type;

/** What of a picture staff can change. In texts that show it already, the name stays as it was. */
export const PictureInput = Schema.Struct({ name: Line });
export type PictureInput = typeof PictureInput.Type;

/** By when it was added, by its name, or by its size. The newest comes first. */
export const PictureOrder = ordering({
  traits: { added: "age", name: "text", size: "number" },
  usual: { by: "added", isDescending: true },
});

export const PictureFilter = Schema.Struct({
  /** Words in its name. */
  search: Schema.optionalKey(OptionalLine),
  /** Only those in the texts of such things, or only those in no text. */
  use: Schema.optionalKey(Schema.Literals([...PictureUse.literals, "none"])),
  type: Schema.optionalKey(PictureType),
  ...PictureOrder.fields,
});
export type PictureFilter = typeof PictureFilter.Type;

export const PictureFigures = Schema.Struct({
  all: Schema.Int,
  /** How many are in no text. */
  unused: Schema.Int,
});
export type PictureFigures = typeof PictureFigures.Type;

const id = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

/** What shows a picture in a text. */
export const markOf = ({ id: picture, name }: Pick<PictureView, "id" | "name">): string =>
  `![${String.replaceAll(/[[\]\\]/g, "")(name)}](pictures/${picture})`;

/** Which picture an address in a text means. */
export const pictureAt = (address: string): Option.Option<PictureId> =>
  Option.flatMap(String.match(new RegExp(`^pictures/(${id})$`))(address), ([, found]) =>
    Schema.decodeUnknownOption(PictureId)(found),
  );

/** Gives the pictures in a text whole addresses, for where it is read without the installation, such as in a mail. */
export const withAddresses = (text: string, addressOf: (id: PictureId) => string): string =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Effect's own does not ask a function.
  text.replaceAll(new RegExp(`(?<=\\]\\()pictures/${id}(?=\\))`, "g"), (address) =>
    Option.match(pictureAt(address), { onNone: () => address, onSome: addressOf }),
  );

/** What the files of each type begin with, in hexadecimal digits. */
const beginnings: ReadonlyArray<readonly [PictureType, RegExp]> = [
  ["image/gif", /^47494638(?:37|39)61/],
  ["image/jpeg", /^ffd8ff/],
  ["image/png", /^89504e470d0a1a0a/],
  // The size of the file stands between the two words.
  ["image/webp", /^52494646.{8}57454250/],
];

/** What a file is by its first bytes, whatever its name says. */
export const pictureTypeOf = (bytes: Uint8Array): Option.Option<PictureType> => {
  const digits = Hex.encode(bytes.slice(0, 12));
  return Array.findFirst(beginnings, ([type, beginning]) =>
    beginning.test(digits) ? Option.some(type) : Option.none(),
  );
};
