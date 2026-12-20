/**
 * Pictures in the texts of the operator. A text names one by `pictures/` and
 * its ID, so that it stays right wherever the installation moves.
 */
import { Array, Option, Schema, String } from "effect";
import { Hex } from "effect/encoding";

import { PictureId } from "./Ids.ts";

export const PictureType = Schema.Literals(["image/gif", "image/jpeg", "image/png", "image/webp"]);
export type PictureType = typeof PictureType.Type;

/** A picture that texts can show. */
export const PictureView = Schema.Struct({
  id: PictureId,
  name: Schema.String,
  size: Schema.Int,
  createdAt: Schema.DateTimeUtc,
});
export type PictureView = typeof PictureView.Type;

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
