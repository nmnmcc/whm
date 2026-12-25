/** Files that people send, and which of them are accepted. */
import { Array, Option, pipe, Predicate, Schema, String } from "effect";

import type { Settings } from "./Settings.ts";
import { maxAttachments } from "./Support.ts";

/**
 * What someone writes beside files, as the text of JSON that a form with files
 * has for it. A secret in it, such as a password that a department asks for,
 * is written there as it is, and is one again for whoever reads it.
 */
export const besideFiles = <S extends Schema.Constraint>(input: S) => Schema.fromJsonString(Schema.toCodecJson(input));

export const FileLimits = Schema.Struct({
  /** What their names may end in, such as `.pdf`. Nothing means that it does not matter. */
  types: Schema.NullOr(Schema.Array(Schema.String)),
  /** How large each can be. */
  megabytes: Schema.Int,
  /** How many there can be at once. */
  most: Schema.Int,
});
export type FileLimits = typeof FileLimits.Type;

/** What files are for: they come with a message, customers can have them, or texts show them. */
export const FilePurpose = Schema.Literals(["messages", "downloads", "pictures"]);
export type FilePurpose = typeof FilePurpose.Type;

/** What every browser shows, and nothing that could hold a script. */
const pictures: FileLimits = { types: [".gif", ".jpeg", ".jpg", ".png", ".webp"], megabytes: 10, most: 10 };

/** What the operator accepts. */
export const limitsOf = ({
  attachmentMegabytes,
  attachmentTypes,
  downloadMegabytes,
}: Pick<Settings, "attachmentMegabytes" | "attachmentTypes" | "downloadMegabytes">): Readonly<
  Record<FilePurpose, FileLimits>
> => ({
  messages: { types: attachmentTypes, megabytes: attachmentMegabytes, most: maxAttachments },
  downloads: { types: null, megabytes: downloadMegabytes, most: 1 },
  pictures,
});

/** The type of a file as far as its name shows it, such as `.pdf`. */
export const typeOf = (name: string): Option.Option<string> =>
  pipe(
    String.toLowerCase(name),
    String.match(/\.[^.]+$/u),
    Option.map(([type]) => type),
  );

/** Whether a file is of a type that is accepted. */
export const isAcceptedType = (name: string, types: FileLimits["types"]): boolean =>
  Predicate.isNull(types) || Option.exists(typeOf(name), (type) => Array.contains(types, type));
