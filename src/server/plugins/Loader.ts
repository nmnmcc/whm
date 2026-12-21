/**
 * Plugins as wsctl loads them. Each is checked as a whole before anything of
 * it is used: that it is one, its name, its English words, and the settings of
 * its modules. Whatever another language lacks is said in English. A plugin is loaded whole or not at all, and one that
 * is not loaded says why. What a module then does goes through a border that
 * turns a defect of the plugin into the failure of an outage.
 */
import {
  Array,
  Cause,
  Context,
  Effect,
  Equal,
  Function,
  Layer,
  MutableRef,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  String,
  Struct,
} from "effect";
import type { Aead, Digest, Mac, SecureRandom, Signature } from "effect/crypto";
import { KeyValueStore } from "effect/persistence";

import { Language } from "#domain/Language";
import { type Field, fieldsOf, ModuleName, type SettingsSchema, type Words } from "#domain/Modules";
import type { PluginSource } from "#domain/Plugins";
import type { AuthorityKind, GatewayKind, Provides } from "#plugin/Kinds";
import { isPlugin, type Plugin } from "#plugin/Plugin";
import { isSetting } from "#plugin/Setting";

import type { Database } from "../database/Database.ts";
import { log } from "../Modules.ts";
import { type Authority, Authorities, type AuthorityModule } from "../modules/Authority.ts";
import { type Gateway, type GatewayModule, Gateways } from "../modules/Gateway.ts";
import type { Http } from "../modules/Http.ts";
import { ModuleError } from "../modules/ModuleError.ts";
import { recordsOf } from "./Records.ts";

/** A plugin to be loaded: where it comes from, and its default export, or why it has none. */
export interface Candidate {
  readonly source: PluginSource;
  /** Its package, or its directory. */
  readonly origin: string;
  readonly version: string;
  readonly exported: Result.Result<unknown, string>;
}

/** A plugin as wsctl found it: loaded, with its modules, or not, with the reasons. */
export interface Found extends Omit<Candidate, "exported"> {
  readonly name: string;
  readonly about: Words | null;
  readonly gateways: ReadonlyArray<ModuleName>;
  readonly authorities: ReadonlyArray<ModuleName>;
  readonly problems: ReadonlyArray<string>;
}

/** Every plugin that the installation names, in the order in which they were loaded. */
export class Plugins extends Context.Service<Plugins, ReadonlyArray<Found>>()("wsctl/server/plugins/Plugins") {}

const Text = Schema.NonEmptyString;

const SettingWords = Schema.Struct({
  label: Text,
  hint: Schema.optionalKey(Text),
  choices: Schema.optionalKey(Schema.Record(Schema.String, Text)),
});

const ModuleWords = Schema.Struct({
  label: Text,
  about: Text,
  settings: Schema.Record(Schema.String, SettingWords),
});

const GatewayWords = Schema.Struct({ ...ModuleWords.fields, pay: Text });

/** The words that wsctl itself reads of a plugin, which it has in English. */
const Needed = Schema.Struct({
  about: Text,
  gateways: Schema.optionalKey(Schema.Record(Schema.String, GatewayWords)),
  authorities: Schema.optionalKey(Schema.Record(Schema.String, ModuleWords)),
});
type Needed = typeof Needed.Type;

/** A text of the plugin in a language, if the words of that language have it where English does. */
const textAt = (words: unknown, path: ReadonlyArray<string>): Option.Option<string> =>
  Array.reduce(path, Option.some(words), (at, key) =>
    Option.flatMap(at, (value) => (Predicate.hasProperty(value, key) ? Option.some(value[key]) : Option.none())),
  ).pipe(Option.filter(Predicate.isString), Option.filter(String.isNonEmpty));

/** A text of the plugin in every language: in English where a language lacks it. */
const inEvery = (texts: Plugin["texts"], english: string, path: ReadonlyArray<string>): Words =>
  Record.fromEntries(
    Array.map(Language.literals, (language) => [
      language,
      Option.getOrElse(textAt(texts[language], path), () => english),
    ]),
  );

/** Where a kind is among the words, and what it is called in problems. */
const kinds = { gateways: "payment provider", authorities: "tax authority" } as const;
type KindName = keyof typeof kinds;

/** What a module of a plugin is, before it is opened. */
interface Described<Kind> {
  readonly name: ModuleName;
  readonly label: Words;
  readonly about: Words;
  /** What the button says with which customers pay, for a payment provider. */
  readonly pay: Words;
  readonly fields: ReadonlyArray<Field>;
  readonly secrets: ReadonlyArray<string>;
  readonly kind: Kind;
}

interface Checked {
  readonly plugin: Plugin;
  readonly about: Words;
  readonly gateways: ReadonlyArray<Described<GatewayKind>>;
  readonly authorities: ReadonlyArray<Described<AuthorityKind>>;
}

/** Describes the modules of a kind with their words, or says what is wrong with them. */
const describe = <Kind extends { readonly settings: SettingsSchema }>(
  texts: Plugin["texts"],
  english: Needed,
  kind: KindName,
  modules: Readonly<Record<string, Kind>> | undefined,
  /** What else is wrong with a module of the kind, given the names of its settings. */
  wrong: (module: Kind, settings: ReadonlyArray<string>) => ReadonlyArray<string>,
): Result.Result<ReadonlyArray<Described<Kind>>, ReadonlyArray<string>> => {
  const found = Array.map(Record.toEntries(modules ?? {}), ([name, module]) => {
    const problems: Array<string> = [];
    const named = Schema.decodeOption(ModuleName)(name);
    if (Option.isNone(named)) problems.push(`The ${kinds[kind]} "${name}" has a name that cannot be used.`);
    const fields = fieldsOf(module.settings);
    problems.push(
      ...Array.map(wrong(module, Array.map(fields, Struct.get("name"))), (problem) => `${name}: ${problem}`),
    );
    for (const { name: field } of fields) {
      if (!isSetting(Struct.get(module.settings.fields, field))) {
        problems.push(`The setting ${field} of ${name} is no shape of Setting, so no form can draw it.`);
      }
    }
    const said = Record.get(english[kind] ?? {}, name);
    if (Option.isNone(said)) problems.push(`The English words of the ${kinds[kind]} ${name} are missing.`);
    const own = Option.getOrElse(said, (): typeof ModuleWords.Type => ({ label: name, about: name, settings: {} }));
    const at = (text: string, ...path: ReadonlyArray<string>) => inEvery(texts, text, [kind, name, ...path]);
    const described = Array.map(fields, ({ input, name: field }): Field => {
      const setting = Record.get(own.settings, field);
      if (Option.isSome(said) && Option.isNone(setting)) {
        problems.push(`The English words of the setting ${field} of ${name} are missing.`);
      }
      const {
        choices = {},
        hint,
        label,
      } = Option.getOrElse(setting, (): typeof SettingWords.Type => ({ label: field }));
      return {
        name: field,
        input,
        label: at(label, "settings", field, "label"),
        hint: hint === undefined ? null : at(hint, "settings", field, "hint"),
        choices: Record.map(choices, (text, value) => at(text, "settings", field, "choices", value)),
      };
    });
    return Option.match(named, {
      onNone: () => Result.fail(problems),
      onSome: (moduleName) =>
        Array.isReadonlyArrayNonEmpty(problems)
          ? Result.fail(problems)
          : Result.succeed<Described<Kind>>({
              name: moduleName,
              label: at(own.label, "label"),
              about: at(own.about, "about"),
              pay: "pay" in own && Predicate.isString(own.pay) ? at(own.pay, "pay") : {},
              fields: described,
              secrets: Array.filterMap(fields, ({ input, name: field }) =>
                input._tag === "Secret" ? Result.succeed(field) : Result.failVoid,
              ),
              kind: module,
            }),
    });
  });
  const problems = Array.flatten(Array.getFailures(found));
  return Array.isReadonlyArrayNonEmpty(problems) ? Result.fail(problems) : Result.succeed(Array.getSuccesses(found));
};

/** Checks a plugin as a whole. Anything that it throws while it is read is a problem of its own. */
const check = (exported: unknown, taken: ReadonlySet<string>): Result.Result<Checked, ReadonlyArray<string>> => {
  if (!isPlugin(exported)) return Result.fail(["Its default export is not made by Plugin.make."]);
  if (Option.isNone(Schema.decodeOption(ModuleName)(exported.name))) {
    return Result.fail([`Its name "${exported.name}" is not of lower-case letters, digits and hyphens.`]);
  }
  if (taken.has(exported.name)) return Result.fail([`The name ${exported.name} is taken by a plugin loaded before.`]);
  const english = Result.mapError(Schema.decodeUnknownResult(Needed)(exported.texts.en), ({ message }) => [
    `The English words: ${message}`,
  ]);
  return Result.flatMap(english, (words) => {
    const provides: Provides = exported.provides;
    const gateways = describe(exported.texts, words, "gateways", provides.gateways, ({ notifications }, settings) =>
      notifications === null || Array.contains(settings, notifications.before)
        ? []
        : [`The notice about notifications stands before ${notifications.before}, which is no setting.`],
    );
    const authorities = describe(exported.texts, words, "authorities", provides.authorities, () => []);
    const named = [...Result.getOrElse(gateways, () => []), ...Result.getOrElse(authorities, () => [])];
    const clashes = Array.filterMap(named, ({ name }) =>
      taken.has(name) ? Result.succeed(`The name ${name} is taken by a plugin loaded before.`) : Result.failVoid,
    );
    const problems = [
      ...Result.match(gateways, { onFailure: Function.identity, onSuccess: () => [] }),
      ...Result.match(authorities, { onFailure: Function.identity, onSuccess: () => [] }),
      ...clashes,
    ];
    return Array.isReadonlyArrayNonEmpty(problems)
      ? Result.fail(problems)
      : Result.all({ gateways, authorities }).pipe(
          Result.map((modules) => ({
            plugin: exported,
            about: inEvery(exported.texts, words.about, ["about"]),
            ...modules,
          })),
        );
  });
};

/** What something that was thrown says, with the file and line where it was thrown if it is an error. */
export const told = (cause: unknown): string =>
  Predicate.isError(cause) ? (cause.stack ?? cause.message) : globalThis.String(cause);

/** The name of a plugin that was not loaded, if it has one, or what named it. */
const nameOf = (exported: unknown, origin: string): string =>
  isPlugin(exported) && Predicate.isString(exported.name) ? exported.name : origin;

/** Every plugin, checked one after the other, as names that one has taken are taken for those after it. */
const checkAll = (candidates: ReadonlyArray<Candidate>) =>
  Array.reduce(
    candidates,
    { found: Array.empty<Found>(), checked: Array.empty<Checked>(), taken: new Set<string>() },
    (sum, { exported, ...candidate }) => {
      const result = Result.flatMap(Result.mapError(exported, Array.of), (value) =>
        Result.try({
          try: () => check(value, sum.taken),
          catch: (cause) => [`Reading it failed: ${told(cause)}`],
        }).pipe(Result.flatMap(Function.identity)),
      );
      return Result.match(result, {
        onFailure: (problems): typeof sum => ({
          ...sum,
          found: [
            ...sum.found,
            {
              ...candidate,
              name: nameOf(Result.getOrUndefined(exported), candidate.origin),
              about: null,
              gateways: [],
              authorities: [],
              problems,
            },
          ],
        }),
        onSuccess: (checked): typeof sum => {
          const names = [
            checked.plugin.name,
            ...Array.map(checked.gateways, Struct.get("name")),
            ...Array.map(checked.authorities, Struct.get("name")),
          ];
          return {
            found: [
              ...sum.found,
              {
                ...candidate,
                name: checked.plugin.name,
                about: checked.about,
                gateways: Array.map(checked.gateways, Struct.get("name")),
                authorities: Array.map(checked.authorities, Struct.get("name")),
                problems: [],
              },
            ],
            checked: [...sum.checked, checked],
            taken: new Set([...sum.taken, ...names]),
          };
        },
      });
    },
  );

/** Every plugin as the page about plugins shows it, with what keeps one from loading. */
export const found = (candidates: ReadonlyArray<Candidate>): ReadonlyArray<Found> => checkAll(candidates).found;

const named = ({ label, name }: { readonly label: Words; readonly name: ModuleName }) => ({ name, label });

/** What plugins bring, by kind, with the words of each, such as for a page that names them. */
export const brought = (candidates: ReadonlyArray<Candidate>) => {
  const { checked } = checkAll(candidates);
  return {
    gateways: Array.flatMap(checked, ({ gateways }) => Array.map(gateways, named)),
    authorities: Array.flatMap(checked, ({ authorities }) => Array.map(authorities, named)),
  };
};

/** What keeps a plugin from loading by itself, if anything. */
export const problems = (exported: unknown): ReadonlyArray<string> =>
  Array.flatMap(
    checkAll([{ source: "bundled", origin: "", version: "", exported: Result.succeed(exported) }]).found,
    Struct.get("problems"),
  );

/** What a module may use, as `Kinds.Services` says. */
type Shared = Http | Digest.Digest | Mac.Mac | Aead.Aead | Signature.Signature | SecureRandom.SecureRandom;

/** A call of a module, behind the border: what the plugin throws or dies of is written into the log of calls, and fails as an outage. */
const border =
  (context: Context.Context<Database>, module: ModuleName) =>
  <A>(action: string, call: () => Effect.Effect<A, ModuleError>): Effect.Effect<A, ModuleError> =>
    Effect.suspend(call).pipe(
      Effect.catchDefect((defect) =>
        log({ module, action, request: "", response: Cause.pretty(Cause.die(defect)), failed: true }).pipe(
          Effect.orDie,
          Effect.provideContext(context),
          Effect.andThen(
            Effect.fail(
              new ModuleError({ reason: "Unreachable", detail: "The plugin failed. The log of its calls says how." }),
            ),
          ),
        ),
      ),
    );

type Guard = ReturnType<typeof border>;

/** Puts every function of a payment provider behind the border. */
const guardedGateway = (gateway: Gateway, guard: Guard): Gateway => {
  const {
    accept,
    answer,
    balance,
    change,
    charge,
    checkout,
    forget,
    keep,
    kept,
    notified,
    refund,
    returned,
    trial,
    ...values
  } = gateway;
  return {
    ...values,
    checkout: (payable, visitor) => guard("checkout", () => checkout(payable, visitor)),
    ...(trial === undefined ? {} : { trial: guard("trial", () => trial) }),
    ...(balance === undefined ? {} : { balance: guard("balance", () => balance) }),
    ...(notified === undefined ? {} : { notified: (notification) => guard("notified", () => notified(notification)) }),
    ...(returned === undefined
      ? {}
      : { returned: (payable, parameters) => guard("returned", () => returned(payable, parameters)) }),
    ...(charge === undefined
      ? {}
      : { charge: (payable, token, started) => guard("charge", () => charge(payable, token, started)) }),
    ...(refund === undefined
      ? {}
      : { refund: (payment, amount, key) => guard("refund", () => refund(payment, amount, key)) }),
    ...(forget === undefined ? {} : { forget: (token) => guard("forget", () => forget(token)) }),
    ...(keep === undefined ? {} : { keep: (keeping) => guard("keep", () => keep(keeping)) }),
    ...(kept === undefined
      ? {}
      : { kept: (customer, parameters, held) => guard("kept", () => kept(customer, parameters, held)) }),
    ...(change === undefined ? {} : { change: (token, details) => guard("change", () => change(token, details)) }),
    ...(answer === undefined
      ? {}
      : { answer: (dispute, evidence, submit) => guard("answer", () => answer(dispute, evidence, submit)) }),
    ...(accept === undefined ? {} : { accept: (dispute) => guard("accept", () => accept(dispute)) }),
  };
};

const guardedAuthority = ({ check: asked, trial }: Authority, guard: Guard): Authority => ({
  check: (number, asker) => guard("check", () => asked(number, asker)),
  ...(trial === undefined ? {} : { trial: guard("trial", () => trial) }),
});

/** The modules, with those that `opened` names opened as it gives them. */
const over = <Opened, M extends { readonly open: (stored: Schema.Json) => Effect.Effect<Opened, ModuleError> }>(
  modules: ReadonlyMap<ModuleName, M>,
  opened: Readonly<Record<string, Opened>>,
) =>
  new Map(
    Array.map([...modules], ([name, module]) => {
      const instead = opened[name];
      return [name, instead === undefined ? module : { ...module, open: () => Effect.succeed(instead) }] as const;
    }),
  );

/**
 * The plugins that are given, with some of their modules played: those that
 * `played` names are opened as it gives them, whatever their settings, as the
 * demo and tests do where the systems below them are not there.
 */
export const playing = <E, R, E2, R2>(
  candidates: Effect.Effect<ReadonlyArray<Candidate>, E, R>,
  played: Effect.Effect<
    { readonly gateways: Readonly<Record<string, Gateway>>; readonly authorities: Readonly<Record<string, Authority>> },
    E2,
    R2
  >,
) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const { authorities, gateways } = yield* played;
      // Only what the plugins give, and none of the services that they were given.
      return Context.make(Plugins, yield* Plugins).pipe(
        Context.add(Gateways, over(yield* Gateways, gateways)),
        Context.add(Authorities, over(yield* Authorities, authorities)),
      );
    }),
  ).pipe(Layer.provide(layer(candidates)));

/**
 * Opens a module once for each of its settings: what it keeps, such as a token
 * that serves for hours, lasts until its settings change. A failure is not
 * kept, so the next use tries again.
 */
const keptOpen = <Opened>(open: (stored: Schema.Json) => Effect.Effect<Opened, ModuleError>) => {
  const last = MutableRef.make<{ readonly settings: Schema.Json; readonly opened: Opened } | null>(null);
  return (settings: Schema.Json): Effect.Effect<Opened, ModuleError> => {
    const kept = MutableRef.get(last);
    return kept !== null && Equal.equals(kept.settings, settings)
      ? Effect.succeed(kept.opened)
      : Effect.tap(open(settings), (opened) => Effect.sync(() => MutableRef.set(last, { settings, opened })));
  };
};

/**
 * The plugins and their modules, from the plugins that are given in their
 * order. Each module is opened with the services of its plugin, and its
 * records are those of its plugin.
 */
export const layer = <E, R>(candidates: Effect.Effect<ReadonlyArray<Candidate>, E, R>) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const { checked, found: listed } = checkAll(yield* candidates);
      const shared = yield* Effect.context<Shared | Database>();
      const gateways = new Map<ModuleName, GatewayModule>();
      const authorities = new Map<ModuleName, AuthorityModule>();
      for (const { plugin, ...modules } of checked) {
        const records = yield* Effect.provideContext(recordsOf(plugin.name), shared);
        const context = Context.add(shared, KeyValueStore.KeyValueStore, records);
        for (const { kind, ...described } of modules.gateways) {
          const guard = border(shared, described.name);
          const { means, notifications, taken } = kind;
          gateways.set(described.name, {
            ...described,
            plugin: plugin.name,
            settings: kind.settings,
            nature: { means, notifications, taken, pay: described.pay },
            open: keptOpen((stored) =>
              guard("open", () => Effect.provideContext(kind.open(stored), context)).pipe(
                Effect.map((opened) => guardedGateway(opened, guard)),
              ),
            ),
          });
        }
        for (const { kind, ...described } of modules.authorities) {
          const guard = border(shared, described.name);
          authorities.set(described.name, {
            ...Struct.omit(described, ["pay"]),
            plugin: plugin.name,
            settings: kind.settings,
            nature: { prefixes: kind.prefixes },
            open: keptOpen((stored) =>
              guard("open", () => Effect.provideContext(kind.open(stored), context)).pipe(
                Effect.map((opened) => guardedAuthority(opened, guard)),
              ),
            ),
          });
        }
      }
      return Context.make(Plugins, listed).pipe(Context.add(Gateways, gateways), Context.add(Authorities, authorities));
    }),
  );
