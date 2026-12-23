/**
 * A plugin: a package whose default export is made by `make`. It has a name,
 * its words in English and in as many other languages of wsctl as it likes,
 * and what it brings. Its version and
 * the versions of wsctl that it works with are those of its `package.json`.
 *
 * @since 0.1.0
 */
import { Array, Option, Predicate, Record, Result, String } from "effect";

import { Language } from "#domain/Language";
import type { InEach } from "#domain/Translated";

import type { Listens } from "./Activity.ts";
import type { Holds } from "./Customers.ts";
import type { Provides, Settings, Way } from "./Kinds.ts";

type Fn = (...values: never) => unknown;

/**
 * Words with the shape of the English ones, of which any may be missing.
 *
 * @since 0.1.0
 */
export type Partly<T> = { readonly [K in keyof T]?: T[K] extends string | Fn ? T[K] : Partly<T[K]> };

/**
 * The words of a plugin: all of them in English, and in each other language
 * of wsctl as many as it has. Whatever a language lacks is said in English.
 *
 * @since 0.1.0
 */
export type Texts<T> = { readonly en: T } & { readonly [L in Exclude<Language, "en">]?: Partly<T> };

/**
 * The words of a setting: its label, what helps to fill it in, and the names
 * of its choices where it has any.
 *
 * @since 0.1.0
 */
export interface SettingWords {
  readonly label: string;
  readonly hint?: string;
  readonly choices?: Readonly<Record<string, string>>;
}

/**
 * The words of a module: its name, one line for whoever does not know it, and
 * those of each of its settings.
 *
 * @since 0.1.0
 */
export interface ModuleWords<Fields> {
  readonly label: string;
  readonly about: string;
  readonly settings: { readonly [Name in keyof Fields]: SettingWords };
}

/**
 * The words of a payment provider, which customers read too: what the button
 * says with which they pay through it, such as "Pay by card".
 *
 * @since 0.1.0
 */
export interface GatewayWords<Fields> extends ModuleWords<Fields> {
  readonly pay: string;
}

/**
 * The words of what a panel asks of whoever adds a server: what it is, and
 * what helps to fill it in.
 *
 * @since 0.1.0
 */
export type EntryWords = Pick<SettingWords, "hint" | "label">;

/**
 * The words of a panel, with what a server is asked for: the name and the
 * secret of a user, a key, or both where the panel takes either.
 *
 * @since 0.1.0
 */
export interface PanelWords<Fields, Access extends Way> extends ModuleWords<Fields> {
  readonly access: {
    readonly [W in Access]: W extends "user" ? { readonly name: EntryWords; readonly secret: EntryWords } : EntryWords;
  };
}

/** The words of the modules of a kind that needs none of its own. */
type UsualWords<Kinds> = {
  readonly [Name in keyof Kinds]: Kinds[Name] extends { readonly settings: infer S extends Settings }
    ? ModuleWords<S["fields"]>
    : never;
};

/** The words of the modules of each kind. */
interface WordsOf<Kinds> {
  readonly gateways: {
    readonly [Name in keyof Kinds]: Kinds[Name] extends { readonly settings: infer S extends Settings }
      ? GatewayWords<S["fields"]>
      : never;
  };
  readonly authorities: UsualWords<Kinds>;
  readonly panels: {
    readonly [Name in keyof Kinds]: Kinds[Name] extends {
      readonly settings: infer S extends Settings;
      readonly access: ReadonlyArray<infer Access extends Way>;
    }
      ? PanelWords<S["fields"], Access>
      : never;
  };
  readonly registrars: UsualWords<Kinds>;
  readonly accessPoints: UsualWords<Kinds>;
}

/**
 * The words that a plugin must have in English for what it brings: one line
 * about itself, and those of each module. Anything else that it
 * says to people stands beside them.
 *
 * @since 0.1.0
 */
export type Needed<P extends Provides> = { readonly about: string } & {
  readonly [Kind in keyof P & keyof Provides]: WordsOf<P[Kind]>[Kind];
};

/**
 * Words in English, and in other languages with the shape of the English
 * ones, so that a text that English does not have does not compile.
 *
 * **Example** (Words in English and in some other languages)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Plugin } from "@nmnmcc/wsctl/plugin"
 *
 * const texts = Plugin.texts({
 *   en: { scan: "Scan the code with Alipay.", wait: "We are waiting for the payment." },
 *   "zh-Hans": { scan: "请用支付宝扫码。", wait: "正在等待付款。" },
 *   de: { scan: "Scannen Sie den Code mit Alipay." }
 * })
 *
 * deepStrictEqual(Plugin.translated(texts, ({ wait }) => wait).de, "We are waiting for the payment.")
 * ```
 *
 * @since 0.1.0
 */
export const texts = <T>(
  all: { readonly en: T } & { readonly [L in Exclude<Language, "en">]?: Partly<NoInfer<T>> },
): Texts<T> => all;

/**
 * One text of a plugin in every language, such as the instructions of a way
 * to pay, which wsctl shows in the language of the reader. A language that
 * lacks it has the English one.
 *
 * @since 0.1.0
 */
export const translated = <T>(all: Texts<T>, pick: (words: Partly<T>) => string | undefined): InEach<string> => {
  const textIn = (words: Partly<T> | undefined) =>
    Option.filter(Option.fromNullishOr(words === undefined ? undefined : pick(words)), String.isNonEmpty);
  const english = textIn(all.en);
  return Record.fromEntries(
    Array.filterMap(Language.literals, (language) =>
      Option.match(
        Option.orElse(textIn(all[language]), () => english),
        {
          onNone: () => Result.failVoid,
          onSome: (text) => Result.succeed([language, text] as const),
        },
      ),
    ),
  );
};

const TypeId = "~@nmnmcc/wsctl/plugin/Plugin";

/**
 * A plugin, as `make` makes it.
 *
 * @since 0.1.0
 */
export interface Plugin {
  readonly [TypeId]: typeof TypeId;
  readonly name: string;
  readonly texts: Texts<unknown>;
  readonly provides: Provides;
  /** What it does when it hears of what happens in wsctl. */
  readonly listens?: Listens;
  /** What becomes of what it keeps of customers when an account is erased, or joined with another. */
  readonly holds?: Holds;
  /** The folder of the migrations of its tables, beside its `package.json`, if it has tables. */
  readonly migrations?: string;
}

/**
 * Makes a plugin. Its name becomes part of addresses and keys: lower-case
 * letters, digits and hyphens, beginning with a letter. A plugin with tables
 * names the folder of their migrations, such as `drizzle`, beside its
 * `package.json`.
 *
 * @since 0.1.0
 */
export const make = <const P extends Provides, T extends Needed<P>>(plugin: {
  readonly name: string;
  readonly texts: Texts<T>;
  readonly provides: P;
  readonly listens?: Listens;
  readonly holds?: Holds;
  readonly migrations?: string;
}): Plugin => ({ [TypeId]: TypeId, ...plugin });

/**
 * Whether something is a plugin, such as the default export of a package that
 * is named as one.
 *
 * @since 0.1.0
 */
export const isPlugin = (value: unknown): value is Plugin => Predicate.hasProperty(value, TypeId);
