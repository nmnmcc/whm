/**
 * What the operator can be asked for in the settings of a module. Each is a
 * schema that a form can draw, so a plugin declares the settings of each of
 * its modules as a `Schema.Struct` of these and of nothing else.
 *
 * **Example** (The settings of a payment provider)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Schema } from "effect"
 * import { Setting } from "@nmnmcc/wsctl/plugin"
 *
 * const settings = Schema.Struct({ appId: Setting.Line, sandbox: Setting.Flag })
 *
 * deepStrictEqual(Schema.decodeUnknownSync(settings)({ appId: " 2021 ", sandbox: true }), {
 *   appId: "2021",
 *   sandbox: true
 * })
 * ```
 *
 * @since 0.1.0
 */
import { Schema, type SchemaAST } from "effect";

import { isMarked, place, Secret as SecretLine, severalLines } from "#domain/Modules";
import { Line as LineOfText, Notes, OptionalLine as OptionalLineOfText, SecureAddress } from "#domain/Text";
import { TranslatedBody } from "#domain/Translated";

/** Marks the schemas of this module, which are the only ones that a form can draw. */
const shape = { "wsctl/setting": true } as const;

/**
 * One line that must be filled in, such as the ID of an account.
 *
 * @since 0.1.0
 */
export const Line = LineOfText.annotate(shape);

/**
 * One line that may be left empty.
 *
 * @since 0.1.0
 */
export const OptionalLine = OptionalLineOfText.annotate(shape);

/**
 * Text of several lines that must be filled in, such as a public key in PEM.
 *
 * @since 0.1.0
 */
export const Text = Notes.check(Schema.isPattern(/\S/)).annotate({ ...shape, ...severalLines });

/**
 * The address of a server that the module speaks to, with `https`. The
 * secrets of the module are for that server: with another address, they have
 * to be entered again, as whoever changes it would get to see them otherwise.
 *
 * @since 0.1.0
 */
export const Address = SecureAddress.annotate({ ...shape, ...place });

/**
 * A secret of one line, such as an API key. It is stored sealed, never shown
 * again, and kept when a form leaves it empty.
 *
 * @since 0.1.0
 */
export const Secret = SecretLine.annotate(shape);

/**
 * A secret of several lines, such as a private key in PEM.
 *
 * @since 0.1.0
 */
export const SecretText = Schema.Redacted(Notes.check(Schema.isPattern(/\S/))).annotate({ ...shape, ...severalLines });

/**
 * Something that is switched on or off.
 *
 * @since 0.1.0
 */
export const Flag = Schema.Boolean.annotate(shape);

/**
 * A whole number that may be left empty.
 *
 * @since 0.1.0
 */
export const Number = Schema.NullOr(Schema.Int).annotate(shape);

/**
 * Text that the operator writes in the languages of their customers, such as
 * how to pay by transfer.
 *
 * @since 0.1.0
 */
export const Translated = TranslatedBody.annotate(shape);

/**
 * One of some values. Their names, where they need any, are among the words
 * of the setting.
 *
 * @since 0.1.0
 */
export const Choice = <const Values extends ReadonlyArray<string>>(values: Values) =>
  Schema.Literals(values).annotate(shape);

/**
 * Whether a schema is one of those above, which is what the loader asks of
 * every setting of a plugin.
 *
 * @since 0.1.0
 */
export const isSetting = (schema: { readonly ast: SchemaAST.AST }): boolean => isMarked(schema.ast, "wsctl/setting");
