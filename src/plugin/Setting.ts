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
import { Array, Schema, type SchemaAST, SchemaIssue } from "effect";

import { isMarked } from "#domain/Marks";
import {
  fieldsOf,
  type Occasion,
  occasionally,
  place,
  Secret as SecretLine,
  type SettingFields,
  severalLines,
} from "#domain/Modules";
import { Line as LineOfText, Notes, OptionalLine as OptionalLineOfText, SecureAddress } from "#domain/Text";
import { TranslatedBody, TranslatedNotes } from "#domain/Translated";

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
 * A whole number that must be filled in. What it may be is said with a check,
 * such as `Setting.Number.check(Schema.isBetween({ minimum: 1, maximum: 64 }))`.
 *
 * @since 0.1.0
 */
export const Number = Schema.Int.annotate(shape);

/**
 * A number that may be left empty, such as `Setting.optional(Setting.Number)`.
 * Lines that may be left empty are `OptionalLine`.
 *
 * @since 0.1.0
 */
export const optional = <S extends typeof Number>(number: S) => Schema.NullOr(number).annotate(shape);

/**
 * Text that the operator writes in the languages of their customers, such as
 * how to pay by transfer.
 *
 * @since 0.1.0
 */
export const Translated = TranslatedBody.annotate(shape);

/**
 * The same, which may be missing in every language.
 *
 * @since 0.1.0
 */
export const OptionalTranslated = TranslatedNotes.annotate(shape);

/**
 * One of some values. Their names, where they need any, are among the words
 * of the setting.
 *
 * @since 0.1.0
 */
export const Choice = <const Values extends ReadonlyArray<string>>(values: Values) =>
  Schema.Literals(values).annotate(shape);

/**
 * A setting that is asked for only where another one, a `Choice` or a `Flag`,
 * has some value, and which may have to be filled in then. Whoever fills in the form
 * sees it only then. The settings are made with `Struct`, which demands it.
 *
 * @since 0.1.0
 */
export const when = <S extends Schema.Top>(occasion: Occasion, setting: S) =>
  setting.annotate({ ...shape, ...occasionally(occasion) });

const isEmpty = (value: unknown): boolean => value === null || value === "";

/** Marks settings that demand what they are asked for on an occasion. */
const demanding = { "wsctl/demanding": true } as const;

/**
 * Settings of which some depend on another, as `when` says. All others are a
 * `Schema.Struct`.
 *
 * **Example** (A disk that containers have and virtual machines do not)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Schema } from "effect"
 * import { Setting } from "@nmnmcc/wsctl/plugin"
 *
 * const settings = Setting.Struct({
 *   guest: Setting.Choice(["container", "machine"]),
 *   disk: Setting.when(
 *     { setting: "guest", is: "container", isDemanded: true },
 *     Setting.optional(Setting.Number)
 *   )
 * })
 * const isRight = Schema.is(settings)
 *
 * deepStrictEqual(isRight({ guest: "machine", disk: null }), true)
 * deepStrictEqual(isRight({ guest: "container", disk: null }), false)
 * ```
 *
 * @since 0.1.0
 */
export const Struct = <const F extends SettingFields>(fields: F) => {
  const demanded = Array.filter(fieldsOf({ fields }), ({ occasion }) => occasion?.isDemanded === true);
  return Schema.Struct(fields).check(
    Schema.makeFilter(
      (settings: Readonly<Record<string, unknown>>) =>
        Array.flatMap(demanded, ({ name, occasion }) =>
          occasion !== null && settings[occasion.setting] === occasion.is && isEmpty(settings[name])
            ? [{ path: [name], issue: new SchemaIssue.MissingKey(undefined) }]
            : [],
        ),
      { expected: "every setting that the others call for", problem: { _tag: "Missing" }, ...demanding },
    ),
  );
};

/**
 * Whether settings demand what they have to on an occasion, which is what the
 * loader asks of those that say so.
 *
 * @since 0.1.0
 */
export const isDemanding = (settings: { readonly ast: SchemaAST.AST }): boolean =>
  isMarked(settings.ast, "wsctl/demanding");

/**
 * Whether a schema is one of those above, which is what the loader asks of
 * every setting of a plugin.
 *
 * @since 0.1.0
 */
export const isSetting = (schema: { readonly ast: SchemaAST.AST }): boolean => isMarked(schema.ast, "wsctl/setting");
