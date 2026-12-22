/**
 * Plugins as wsctl loads them. Each is checked as a whole before anything of
 * it is used: that it is one, its name, its English words, the settings of its
 * modules, and where its migrations are. Whatever another language lacks is
 * said in English. wsctl does not start when a plugin that it is to load
 * cannot be, as it would not with a part of its own broken, and says why.
 */
import {
  Array,
  Context,
  Data,
  Duration,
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

import { Refused } from "#domain/Errors";
import { EventName } from "#domain/Hooks";
import { Language } from "#domain/Language";
import { type Field, fieldsOf, ModuleName, type SettingsSchema, type Words } from "#domain/Modules";
import type { PluginSource } from "#domain/Plugins";
import { type Heard, type Listens, tell } from "#plugin/Activity";
import type { Holds } from "#plugin/Customers";
import type * as Kinds from "#plugin/Kinds";
import { isPlugin, type Plugin } from "#plugin/Plugin";
import { isSetting } from "#plugin/Setting";

import { Database, type Failure, type Writer } from "../database/Database.ts";
import { type Holder, Holders } from "../Erasure.ts";
import { type Authority, Authorities, type AuthorityModule } from "../modules/Authority.ts";
import { discreet, settingsIn } from "../modules/Discretion.ts";
import { type Gateway, type GatewayModule, Gateways } from "../modules/Gateway.ts";
import { type ModuleError, unreachable } from "../modules/ModuleError.ts";

/** A plugin to be loaded: where it comes from, and its default export, or why it has none. */
export interface Candidate {
  readonly source: PluginSource;
  /** Its package, or its directory. */
  readonly origin: string;
  readonly version: string;
  /** Where it lies, which its migrations are below. The demo, which has no files, has none. */
  readonly directory: string | null;
  readonly exported: Result.Result<unknown, string>;
}

/** A plugin as wsctl found it: with its modules, or with what keeps it from loading. */
export interface Found extends Omit<Candidate, "exported" | "directory"> {
  readonly name: string;
  readonly about: Words | null;
  readonly gateways: ReadonlyArray<ModuleName>;
  readonly authorities: ReadonlyArray<ModuleName>;
  readonly problems: ReadonlyArray<string>;
}

/** A plugin that is loaded. */
export type Loaded = Omit<Found, "problems" | "about"> & { readonly about: Words };

/** Every plugin that the installation names, in the order in which they were loaded. */
export class Plugins extends Context.Service<Plugins, ReadonlyArray<Loaded>>()("wsctl/server/plugins/Plugins") {}

/** Plugins that are named and cannot be loaded, without which wsctl does not start. */
export class Unloadable extends Data.TaggedError("Unloadable")<{ readonly message: string }> {}

/** A plugin that listens for what happens. */
export interface Listener {
  /** What it listens for. */
  readonly hears: ReadonlyArray<EventName>;
  readonly hear: (heard: Heard) => Effect.Effect<void, ModuleError | Refused | Failure>;
}

/** The plugins that listen, by their names, in the order in which they were loaded. */
export class Listeners extends Context.Service<Listeners, ReadonlyMap<ModuleName, Listener>>()(
  "wsctl/server/plugins/Listeners",
) {}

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

export interface Checked {
  readonly plugin: Plugin;
  /** Where it comes from. */
  readonly candidate: Omit<Candidate, "exported">;
  readonly about: Words;
  readonly gateways: ReadonlyArray<Described<Kinds.GatewayKind>>;
  readonly authorities: ReadonlyArray<Described<Kinds.AuthorityKind>>;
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
const check = (
  exported: unknown,
  taken: ReadonlySet<string>,
): Result.Result<Omit<Checked, "candidate">, ReadonlyArray<string>> => {
  if (!isPlugin(exported)) return Result.fail(["Its default export is not made by Plugin.make."]);
  if (Option.isNone(Schema.decodeOption(ModuleName)(exported.name))) {
    return Result.fail([`Its name "${exported.name}" is not of lower-case letters, digits and hyphens.`]);
  }
  if (taken.has(exported.name)) return Result.fail([`The name ${exported.name} is taken by a plugin loaded before.`]);
  if (exported.migrations !== undefined && !folder.test(exported.migrations)) {
    return Result.fail([`Its migrations are to be in a folder below its own, and not in "${exported.migrations}".`]);
  }
  const english = Result.mapError(Schema.decodeUnknownResult(Needed)(exported.texts.en), ({ message }) => [
    `The English words: ${message}`,
  ]);
  return Result.flatMap(english, (words) => {
    const provides: Kinds.Provides = exported.provides;
    const gateways = describe(exported.texts, words, "gateways", provides.gateways, ({ notifications }, settings) =>
      notifications === null || Array.contains(settings, notifications.before)
        ? []
        : [`The notice about notifications stands before ${notifications.before}, which is no setting.`],
    );
    const authorities = describe(exported.texts, words, "authorities", provides.authorities, () => []);
    const listening = Array.flatMap(Record.toEntries<string, unknown>(exported.listens ?? {}), ([tag, listener]) =>
      !Schema.is(EventName)(tag)
        ? [`It listens for ${tag}, which is nothing that a plugin hears of.`]
        : Predicate.isFunction(listener)
          ? []
          : [`What it does when it hears of ${tag} is no function.`],
    );
    const { holds } = exported;
    const holding =
      holds === undefined || (Predicate.isFunction(holds.erase) && Predicate.isFunction(holds.merge))
        ? []
        : ["What it does when a customer is erased or merged is no function."];
    const named = [...Result.getOrElse(gateways, () => []), ...Result.getOrElse(authorities, () => [])];
    const clashes = Array.filterMap(named, ({ name }) =>
      taken.has(name) ? Result.succeed(`The name ${name} is taken by a plugin loaded before.`) : Result.failVoid,
    );
    const problems = [
      ...Result.match(gateways, { onFailure: Function.identity, onSuccess: () => [] }),
      ...Result.match(authorities, { onFailure: Function.identity, onSuccess: () => [] }),
      ...listening,
      ...holding,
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

/** A folder below that of a plugin, which nothing leads out of. */
const folder = /^[\w-]+(?:\/[\w-]+)*$/u;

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
              ...Struct.omit(candidate, ["directory"]),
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
                ...Struct.omit(candidate, ["directory"]),
                name: checked.plugin.name,
                about: checked.about,
                gateways: Array.map(checked.gateways, Struct.get("name")),
                authorities: Array.map(checked.authorities, Struct.get("name")),
                problems: [],
              },
            ],
            checked: [...sum.checked, { ...checked, candidate }],
            taken: new Set([...sum.taken, ...names]),
          };
        },
      });
    },
  );

/** Every plugin, with what keeps one from loading. */
export const found = (candidates: ReadonlyArray<Candidate>): ReadonlyArray<Found> => checkAll(candidates).found;

/** Those of the plugins that are given which can be loaded, checked. */
export const fitting = (candidates: ReadonlyArray<Candidate>): ReadonlyArray<Checked> => checkAll(candidates).checked;

/** The plugins that are given, checked, if every one of them can be loaded. */
export const loadable = (candidates: ReadonlyArray<Candidate>) => {
  const { checked, found: listed } = checkAll(candidates);
  const unloadable = Array.filter(listed, ({ problems: kept }) => Array.isReadonlyArrayNonEmpty(kept));
  return Array.isReadonlyArrayNonEmpty(unloadable)
    ? Effect.die(
        new Unloadable({
          message: Array.join(
            Array.map(unloadable, ({ name, problems: kept }) =>
              Array.join([`The plugin ${name} cannot be loaded:`, ...Array.map(kept, (one) => `  ${one}`)], "\n"),
            ),
            "\n",
          ),
        }),
      )
    : Effect.succeed(checked);
};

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
    checkAll([{ source: "bundled", origin: "", version: "", directory: null, exported: Result.succeed(exported) }])
      .found,
    Struct.get("problems"),
  );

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
        Context.add(Listeners, yield* Listeners),
        Context.add(Holders, yield* Holders),
      );
    }),
  ).pipe(Layer.provide(layer(candidates)));

/**
 * Opens a module once for each of its settings: what it keeps, such as a token
 * that serves for hours, lasts until its settings change. A failure is not
 * kept, so the next use tries again. Whatever fails, then or later, says
 * nothing secret of the settings.
 */
const keptOpen = <Opened extends object>(
  kind: Kinds.Kind<SettingsSchema, Opened>,
  shared: Context.Context<Kinds.Services>,
): ((settings: Schema.Json) => Effect.Effect<Opened, ModuleError>) => {
  const open = Effect.fnUntraced(function* (stored: Schema.Json) {
    const own = yield* settingsIn(kind.settings, stored);
    const opened = yield* discreet({ first: kind.open(stored) }, own).first;
    return discreet(opened, own);
  }, Effect.provideContext(shared));
  const last = MutableRef.make<{ readonly settings: Schema.Json; readonly opened: Opened } | null>(null);
  return (settings) => {
    const kept = MutableRef.get(last);
    return kept !== null && Equal.equals(kept.settings, settings)
      ? Effect.succeed(kept.opened)
      : Effect.tap(open(settings), (opened) => Effect.sync(() => MutableRef.set(last, { settings, opened })));
  };
};

/** How long a plugin may take for one activity. One that does not come to an end holds up the others until then. */
const patience = Duration.minutes(2);

const listenerOf = (plugin: ModuleName, listens: Listens, shared: Context.Context<Kinds.Services>): Listener => ({
  hears: Array.filter(EventName.literals, (name) => listens[name] !== undefined),
  hear: (heard) =>
    // What a plugin throws before it gives an effect is a defect as any other.
    Effect.suspend(() => tell(listens, heard.activity._tag, heard)).pipe(
      Effect.timeoutOrElse({
        duration: patience,
        orElse: () => unreachable("The plugin did not come to an end within two minutes."),
      }),
      Effect.provideContext(shared),
      Effect.withSpan("Plugin.hear", { attributes: { plugin, activity: heard.activity._tag } }),
    ),
});

/** Takes part for a plugin in erasing and joining accounts. What it refuses, it says in its own words. */
const holderOf = (plugin: ModuleName, { erase, merge }: Holds, database: Database["Service"]): Holder => {
  const inside = (
    what: "erase" | "merge",
    does: () => Effect.Effect<unknown, ModuleError | Refused | Failure, Database | Writer>,
  ) =>
    Effect.suspend(does).pipe(
      Effect.catchTag("ModuleError", ({ detail }) =>
        Effect.fail(new Refused({ rule: "plugin_refused", detail: `${plugin}: ${detail}` })),
      ),
      Effect.asVoid,
      Effect.provideService(Database, database),
      Effect.withSpan(`Plugin.${what}`, { attributes: { plugin } }),
    );
  return {
    erase: (customer) => inside("erase", () => erase(customer)),
    merge: (merged, remaining) => inside("merge", () => merge(merged, remaining)),
  };
};

/**
 * The plugins and their modules, from the plugins that are given in their
 * order. Each module is opened with the services that wsctl gives every
 * module, and what it does is done as by a part of wsctl.
 */
export const layer = <E, R>(candidates: Effect.Effect<ReadonlyArray<Candidate>, E, R>) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const checked = yield* Effect.flatMap(candidates, loadable);
      const loaded = Array.map(checked, (one): Loaded => ({
        ...Struct.omit(one.candidate, ["directory"]),
        name: one.plugin.name,
        about: one.about,
        gateways: Array.map(one.gateways, Struct.get("name")),
        authorities: Array.map(one.authorities, Struct.get("name")),
      }));
      const shared = yield* Effect.context<Kinds.Services>();
      const gateways = new Map<ModuleName, GatewayModule>();
      const authorities = new Map<ModuleName, AuthorityModule>();
      for (const { plugin, ...modules } of checked) {
        for (const { kind, ...described } of modules.gateways) {
          const { means, notifications, taken } = kind;
          gateways.set(described.name, {
            ...described,
            plugin: plugin.name,
            settings: kind.settings,
            nature: { means, notifications, taken, pay: described.pay },
            open: keptOpen(kind, shared),
          });
        }
        for (const { kind, ...described } of modules.authorities) {
          authorities.set(described.name, {
            ...Struct.omit(described, ["pay"]),
            plugin: plugin.name,
            settings: kind.settings,
            nature: { prefixes: kind.prefixes },
            open: keptOpen(kind, shared),
          });
        }
      }
      const listeners = new Map(
        Array.flatMap(checked, ({ plugin: { listens, name } }) =>
          listens === undefined ? [] : [[name, listenerOf(name, listens, shared)] as const],
        ),
      );
      const holders = Array.flatMap(checked, ({ plugin: { holds, name } }) =>
        holds === undefined ? [] : [holderOf(name, holds, Context.get(shared, Database))],
      );
      return Context.make(Plugins, loaded).pipe(
        Context.add(Gateways, gateways),
        Context.add(Authorities, authorities),
        Context.add(Listeners, listeners),
        Context.add(Holders, holders),
      );
    }),
  );
