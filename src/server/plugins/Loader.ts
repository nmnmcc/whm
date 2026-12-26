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

import type { Refused } from "#domain/Errors";
import { EventName } from "#domain/Hooks";
import { Language } from "#domain/Language";
import {
  addonPrefix,
  type Field,
  fieldsOf,
  limits,
  ModuleKind,
  ModuleName,
  type PanelAccess,
  type SettingsSchema,
  type Words,
} from "#domain/Modules";
import type { PluginSource } from "#domain/Plugins";
import { RegistryField } from "#domain/RegistryFields";
import { Extension } from "#domain/Text";
import { type Heard, type Listens, tell } from "#plugin/Activity";
import type { Holds } from "#plugin/Customers";
import type * as Kinds from "#plugin/Kinds";
import { isPlugin, type Plugin } from "#plugin/Plugin";
import { isDemanding, isSetting } from "#plugin/Setting";

import { Database, type Failure, type Writer } from "../database/Database.ts";
import { type Holder, Holders } from "../Holders.ts";
import type { AccessPoint, AccessPointModule } from "../modules/AccessPoint.ts";
import type { Authority, AuthorityModule } from "../modules/Authority.ts";
import { discreet, settingsIn } from "../modules/Discretion.ts";
import type { Gateway, GatewayModule } from "../modules/Gateway.ts";
import { type ModuleError, unreachable } from "../modules/ModuleError.ts";
import type { PanelDriver, PanelModule } from "../modules/Panel.ts";
import type { Registrar, RegistrarModule } from "../modules/Registrar.ts";
import type { Module } from "./Module.ts";
import { type ModuleOf, type Modules, Registry } from "./Registry.ts";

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
  readonly modules: ReadonlyArray<Brought>;
  readonly problems: ReadonlyArray<string>;
}

/** What a plugin brings, as others name it. */
export interface Brought {
  readonly kind: ModuleKind;
  readonly name: ModuleName;
  readonly label: Words;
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

const EntryWords = Schema.Struct({ label: Text, hint: Schema.optionalKey(Text) });

const PanelWords = Schema.Struct({
  ...ModuleWords.fields,
  access: Schema.Struct({
    user: Schema.optionalKey(Schema.Struct({ name: EntryWords, secret: EntryWords })),
    key: Schema.optionalKey(EntryWords),
  }),
});

const wordsOf = <S extends Schema.Constraint>(words: S) => Schema.optionalKey(Schema.Record(Schema.String, words));

/** The words that wsctl itself reads of a plugin, which it has in English. */
const Needed = Schema.Struct({
  about: Text,
  gateways: wordsOf(GatewayWords),
  authorities: wordsOf(ModuleWords),
  panels: wordsOf(PanelWords),
  registrars: wordsOf(ModuleWords),
  accessPoints: wordsOf(ModuleWords),
});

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

/** A text of a module in every language, which is this one in English and stands there among its words. */
type Say = (english: string, ...path: ReadonlyArray<string>) => Words;

/** What every module of a plugin is. */
type Described = Omit<Module, "nature">;

/** A kind of modules, and how one of it is loaded. */
interface Family<Kind, Said, M> {
  /** Where its modules are among what a plugin provides, and among its words. */
  readonly shelf: keyof Kinds.Provides;
  /** What it is called in problems. */
  readonly called: string;
  /** What is wrong with a module of the kind, or with its words, beside what may be with any. */
  readonly wrong: (
    kind: Kind,
    fields: ReadonlyArray<ReturnType<typeof fieldsOf>[number]>,
    said: Option.Option<Said>,
  ) => ReadonlyArray<string>;
  readonly load: (
    kind: Kind,
    module: Described,
    words: { readonly said: Said; readonly say: Say },
    shared: Context.Context<Kinds.Services>,
  ) => Effect.Effect<M>;
}

/** A module that has been checked, and loads once there are services for it. */
interface Loadable<M> {
  readonly name: ModuleName;
  readonly label: Words;
  readonly load: (shared: Context.Context<Kinds.Services>) => Effect.Effect<M>;
}

/** What makes a module at which the operator has an account out of its kind. */
const account = <Opened extends object>(
  kind: Kinds.Kind<SettingsSchema, Opened>,
  module: Described,
  shared: Context.Context<Kinds.Services>,
) => ({
  ...module,
  secrets: Array.filterMap(module.fields, ({ input, name }) =>
    input._tag === "Secret" ? Result.succeed(name) : Result.failVoid,
  ),
  open: keptOpen(kind, shared),
});

const gateways: Family<Kinds.GatewayKind, typeof GatewayWords.Type, GatewayModule> = {
  shelf: "gateways",
  called: "payment provider",
  wrong: ({ notifications }, fields) =>
    notifications === null || Array.some(fields, ({ name }) => name === notifications.before)
      ? []
      : [`The notice about notifications stands before ${notifications.before}, which is no setting.`],
  load: (kind, module, { said, say }, shared) => {
    const { means, notifications, taken } = kind;
    const nature = { means, notifications, taken, pay: say(said.pay, "pay") };
    return Effect.succeed({ ...account(kind, module, shared), nature });
  },
};

const authorities: Family<Kinds.AuthorityKind, typeof ModuleWords.Type, AuthorityModule> = {
  shelf: "authorities",
  called: "tax authority",
  wrong: () => [],
  load: (kind, module, _, shared) =>
    Effect.succeed({ ...account(kind, module, shared), nature: { prefixes: kind.prefixes } }),
};

const accessPoints: Family<Kinds.AccessPointKind, typeof ModuleWords.Type, AccessPointModule> = {
  shelf: "accessPoints",
  called: "access point",
  wrong: () => [],
  load: (kind, module, _, shared) => Effect.succeed({ ...account(kind, module, shared), nature: null }),
};

const RegistryFields = Schema.Record(Extension, Schema.Array(RegistryField));

/** What a registry is said to ask is data, so it is checked as what comes from outside. */
const wrongQuestions = (fields: Kinds.RegistrarKind["fields"]): ReadonlyArray<string> =>
  Result.match(Schema.decodeResult(Schema.toType(RegistryFields))(fields), {
    onFailure: ({ message }) => [`What the registries ask: ${message}`],
    onSuccess: (asked) =>
      Array.flatMap(Record.toEntries(asked), ([extension, questions]) => {
        const keys = Array.map(questions, Struct.get("key"));
        const missing = Array.flatMap(questions, ({ key, required }) =>
          Predicate.isObject(required) && !Array.contains(keys, required.when)
            ? [`${extension} asks for ${key} depending on ${required.when}, for which it does not ask.`]
            : [],
        );
        return Array.dedupe(keys).length === keys.length
          ? missing
          : [...missing, `${extension} asks for something twice under one key.`];
      }),
  });

const registrars: Family<Kinds.RegistrarKind, typeof ModuleWords.Type, RegistrarModule> = {
  shelf: "registrars",
  called: "registrar",
  wrong: ({ fields }) => wrongQuestions(fields),
  load: (kind, module, _, shared) => {
    const { abilities, fields, recordKinds } = kind;
    return Effect.succeed({ ...account(kind, module, shared), nature: { abilities, fields, recordKinds } });
  },
};

const panels: Family<Kinds.PanelKind, typeof PanelWords.Type, PanelModule> = {
  shelf: "panels",
  called: "panel",
  wrong: ({ access, options, plan }, fields, said) => {
    const untold = Array.filter(access, (way) => Option.exists(said, (words) => words.access[way] === undefined));
    const names = [...Array.map(fields, Struct.get("name")), ...Struct.keys(limits), addonPrefix];
    return [
      ...(Array.isReadonlyArrayEmpty(access) ? ["Nothing lets wsctl in."] : []),
      ...Array.map(untold, (way) => `The English words of its access by ${way} are missing.`),
      ...(plan === null || Array.contains(names, plan) ? [] : [`The plan is named by ${plan}, which is no setting.`]),
      ...Array.map(
        Array.filter(options, (option) => !Array.contains(names, option)),
        (option) => `Options may set ${option}, which is neither a setting nor a limit.`,
      ),
      // What a product says is stored in the open and shown to everyone on the staff.
      ...Array.flatMap(fields, ({ input, name }) =>
        input._tag === "Secret" ? [`The setting ${name} is a secret, which is none in a product.`] : [],
      ),
    ];
  },
  load: (kind, module, { said, say }, shared) => {
    const { actions, hasOwnAddress, languages, oneUser, options, plan, port, reservedPrefixes } = kind;
    const { shortcuts, systems, takesKey, usernameLength } = kind;
    const entry = ({ hint, label }: typeof EntryWords.Type, ...path: ReadonlyArray<string>) => ({
      label: say(label, ...path, "label"),
      hint: hint === undefined ? null : say(hint, ...path, "hint"),
    });
    const { key, user } = said.access;
    const access: PanelAccess = {
      user:
        user === undefined || !Array.contains(kind.access, "user")
          ? null
          : {
              name: entry(user.name, "access", "user", "name"),
              secret: entry(user.secret, "access", "user", "secret"),
            },
      key: key === undefined || !Array.contains(kind.access, "key") ? null : entry(key, "access", "key"),
    };
    const nature = {
      access,
      actions,
      hasOwnAddress,
      languages,
      oneUser,
      options,
      plan,
      port,
      reservedPrefixes,
      shortcuts,
      systems,
      takesKey,
      usernameLength,
    };
    return Effect.map(Effect.provideContext(kind.driver, shared), (driver) => ({ ...module, nature, driver }));
  },
};

/** Where the modules of each kind are among what a plugin provides. */
const shelves = Array.map([gateways, authorities, panels, registrars, accessPoints], ({ shelf }) => shelf);

/** What is wrong with a setting that is asked for on an occasion only. */
const wrongOccasion = (
  { occasion }: ReturnType<typeof fieldsOf>[number],
  fields: ReadonlyArray<ReturnType<typeof fieldsOf>[number]>,
  settings: SettingsSchema,
): ReadonlyArray<string> => {
  if (occasion === null) return [];
  const other = Array.findFirst(fields, ({ name }) => name === occasion.setting);
  const canBe = Option.exists(other, ({ input }) =>
    Predicate.isBoolean(occasion.is)
      ? input._tag === "Flag"
      : input._tag === "Choice" && Array.contains(input.choices, occasion.is),
  );
  return [
    ...(canBe ? [] : [`is asked for when ${occasion.setting} is ${occasion.is}, which nobody can choose.`]),
    ...(!occasion.isDemanded || isDemanding(settings)
      ? []
      : ["is demanded on an occasion, which only settings made with Setting.Struct do."]),
  ];
};

/** Describes the modules of a kind with their words, or says what is wrong with them. */
const describe = <Kind extends { readonly settings: SettingsSchema }, Said extends typeof ModuleWords.Type, M>(
  { called, load, shelf, wrong }: Family<Kind, Said, M>,
  { name: plugin, texts }: Plugin,
  modules: Readonly<Record<string, Kind>> = {},
  english: Readonly<Record<string, Said>> = {},
): Result.Result<ReadonlyArray<Loadable<M>>, ReadonlyArray<string>> => {
  const found = Array.map(Record.toEntries(modules), ([name, module]) => {
    const problems: Array<string> = [];
    const named = Schema.decodeOption(ModuleName)(name);
    if (Option.isNone(named)) problems.push(`The ${called} "${name}" has a name that cannot be used.`);
    const fields = fieldsOf(module.settings);
    const said = Record.get(english, name);
    problems.push(...Array.map(wrong(module, fields, said), (problem) => `${name}: ${problem}`));
    for (const field of fields) {
      if (!isSetting(Struct.get(module.settings.fields, field.name))) {
        problems.push(`The setting ${field.name} of ${name} is no shape of Setting, so no form can draw it.`);
      }
      problems.push(
        ...Array.map(
          wrongOccasion(field, fields, module.settings),
          (problem) => `The setting ${field.name} of ${name} ${problem}`,
        ),
      );
    }
    if (Option.isNone(said))
      return Result.fail([...problems, `The English words of the ${called} ${name} are missing.`]);
    const own = said.value;
    const say: Say = (text, ...path) => inEvery(texts, text, [shelf, name, ...path]);
    const described = Array.map(fields, ({ name: field, ...shape }): Field => {
      const setting = Record.get(own.settings, field);
      if (Option.isNone(setting)) {
        problems.push(`The English words of the setting ${field} of ${name} are missing.`);
      }
      const {
        choices = {},
        hint,
        label,
      } = Option.getOrElse(setting, (): typeof SettingWords.Type => ({ label: field }));
      return {
        name: field,
        ...shape,
        label: say(label, "settings", field, "label"),
        hint: hint === undefined ? null : say(hint, "settings", field, "hint"),
        choices: Record.map(choices, (text, value) => say(text, "settings", field, "choices", value)),
      };
    });
    if (Option.isNone(named) || Array.isReadonlyArrayNonEmpty(problems)) return Result.fail(problems);
    const label = say(own.label, "label");
    const about = say(own.about, "about");
    const base = { name: named.value, plugin, label, about, fields: described, settings: module.settings };
    return Result.succeed<Loadable<M>>({
      name: named.value,
      label,
      load: (shared) => load(module, base, { said: own, say }, shared),
    });
  });
  const problems = Array.flatten(Array.getFailures(found));
  return Array.isReadonlyArrayNonEmpty(problems) ? Result.fail(problems) : Result.succeed(Array.getSuccesses(found));
};

export interface Checked {
  readonly plugin: Plugin;
  /** Where it comes from. */
  readonly candidate: Omit<Candidate, "exported">;
  readonly about: Words;
  readonly modules: { readonly [Kind in ModuleKind]: ReadonlyArray<Loadable<ModuleOf[Kind]>> };
}

/** What a plugin brings, of every kind. */
const broughtBy = ({ modules }: Pick<Checked, "modules">): ReadonlyArray<Brought> =>
  Array.flatMap(ModuleKind.literals, (kind) => Array.map(modules[kind], ({ label, name }) => ({ kind, name, label })));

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
    const { provides } = exported;
    const modules = {
      gateway: describe(gateways, exported, provides.gateways, words.gateways),
      authority: describe(authorities, exported, provides.authorities, words.authorities),
      panel: describe(panels, exported, provides.panels, words.panels),
      registrar: describe(registrars, exported, provides.registrars, words.registrars),
      accessPoint: describe(accessPoints, exported, provides.accessPoints, words.accessPoints),
    };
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
    // The log of calls and every record name a module by its name alone.
    const names = Array.flatMap(
      Array.map(shelves, (shelf) => provides[shelf] ?? {}),
      Struct.keys,
    );
    const clashes = [
      ...Array.map(
        Array.filter(names, (name) => taken.has(name)),
        (name) => `The name ${name} is taken by a plugin loaded before.`,
      ),
      ...Array.map(
        Array.filter(names, (name, index) => Array.contains(Array.take(names, index), name)),
        (name) => `The name ${name} is that of two of its modules.`,
      ),
    ];
    const problems = [
      ...Array.flatten(Array.getFailures(Record.values(modules))),
      ...listening,
      ...holding,
      ...clashes,
    ];
    return Array.isReadonlyArrayNonEmpty(problems)
      ? Result.fail(problems)
      : Result.map(Result.all(modules), (all) => ({
          plugin: exported,
          about: inEvery(exported.texts, words.about, ["about"]),
          modules: all,
        }));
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
              modules: [],
              problems,
            },
          ],
        }),
        onSuccess: (checked): typeof sum => {
          const modules = broughtBy(checked);
          return {
            found: [
              ...sum.found,
              {
                ...Struct.omit(candidate, ["directory"]),
                name: checked.plugin.name,
                about: checked.about,
                modules,
                problems: [],
              },
            ],
            checked: [...sum.checked, { ...checked, candidate }],
            taken: new Set([...sum.taken, checked.plugin.name, ...Array.map(modules, Struct.get("name"))]),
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

/** What plugins bring, with the name of each in every language, such as for a page that names them. */
export const brought = (candidates: ReadonlyArray<Candidate>): ReadonlyArray<Brought> =>
  Array.flatMap(checkAll(candidates).checked, broughtBy);

/** What keeps a plugin from loading by itself, if anything. */
export const problems = (exported: unknown): ReadonlyArray<string> =>
  Array.flatMap(
    checkAll([{ source: "bundled", origin: "", version: "", directory: null, exported: Result.succeed(exported) }])
      .found,
    Struct.get("problems"),
  );

/** The modules, with some of them as `instead` has them. */
const over = <M>(modules: ReadonlyMap<ModuleName, M>, instead: (module: M, name: ModuleName) => M) =>
  new Map(Array.map([...modules], ([name, module]) => [name, instead(module, name)] as const));

/** The modules, with those that `opened` names opened as it gives them. */
const opened = <Opened, M extends { readonly open: (stored: Schema.Json) => Effect.Effect<Opened, ModuleError> }>(
  modules: ReadonlyMap<ModuleName, M>,
  played: Readonly<Record<string, Opened>> = {},
) =>
  over(modules, (module, name) => {
    const instead = played[name];
    return instead === undefined ? module : { ...module, open: () => Effect.succeed(instead) };
  });

/** What stands in for some modules, by their names. A panel is given to `panel`, which answers with its driver. */
export interface Played {
  readonly gateway?: Readonly<Record<string, Gateway>>;
  readonly authority?: Readonly<Record<string, Authority>>;
  readonly panel?: (module: PanelModule) => PanelDriver;
  readonly registrar?: Readonly<Record<string, Registrar>>;
  readonly accessPoint?: Readonly<Record<string, AccessPoint>>;
}

/**
 * The plugins that are given, with some of their modules played: those that
 * `played` names are opened as it gives them, whatever their settings, as the
 * demo and tests do where the systems below them are not there.
 */
export const playing = <E, R, E2, R2>(
  candidates: Effect.Effect<ReadonlyArray<Candidate>, E, R>,
  played: Effect.Effect<Played, E2, R2>,
) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const { accessPoint, authority, gateway, panel = Struct.get("driver"), registrar } = yield* played;
      const modules = yield* Registry;
      // Only what the plugins give, and none of the services that they were given.
      return Context.make(Plugins, yield* Plugins).pipe(
        Context.add(Registry, {
          gateway: opened(modules.gateway, gateway),
          authority: opened(modules.authority, authority),
          registrar: opened(modules.registrar, registrar),
          accessPoint: opened(modules.accessPoint, accessPoint),
          panel: over(modules.panel, (module) => ({ ...module, driver: panel(module) })),
        }),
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
    return discreet(yield* discreet({ first: kind.open(stored) }, own).first, own);
  }, Effect.provideContext(shared));
  const last = MutableRef.make<{ readonly settings: Schema.Json; readonly opened: Opened } | null>(null);
  return (settings) => {
    const kept = MutableRef.get(last);
    return kept !== null && Equal.equals(kept.settings, settings)
      ? Effect.succeed(kept.opened)
      : Effect.tap(open(settings), (fresh) => Effect.sync(() => MutableRef.set(last, { settings, opened: fresh })));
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

/** Takes part for a plugin in erasing and joining accounts. */
const holderOf = (plugin: ModuleName, { erase, merge }: Holds, database: Database["Service"]): Holder => {
  const inside = (
    what: "erase" | "merge",
    does: () => Effect.Effect<unknown, ModuleError | Refused | Failure, Database | Writer>,
  ) =>
    Effect.suspend(does).pipe(
      Effect.provideService(Database, database),
      Effect.withSpan(`Plugin.${what}`, { attributes: { plugin } }),
    );
  return {
    name: plugin,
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
        modules: broughtBy(one),
      }));
      const shared = yield* Effect.context<Kinds.Services>();
      const loadedOf = <M>(of: (modules: Checked["modules"]) => ReadonlyArray<Loadable<M>>) =>
        Effect.map(
          Effect.forEach(
            Array.flatMap(checked, ({ modules }) => of(modules)),
            ({ load, name }) => Effect.map(load(shared), (module) => [name, module] as const),
          ),
          (entries): ReadonlyMap<ModuleName, M> => new Map(entries),
        );
      const registry: Modules = yield* Effect.all({
        gateway: loadedOf(Struct.get("gateway")),
        authority: loadedOf(Struct.get("authority")),
        panel: loadedOf(Struct.get("panel")),
        registrar: loadedOf(Struct.get("registrar")),
        accessPoint: loadedOf(Struct.get("accessPoint")),
      });
      const listeners = new Map(
        Array.flatMap(checked, ({ plugin: { listens, name } }) =>
          listens === undefined ? [] : [[name, listenerOf(name, listens, shared)] as const],
        ),
      );
      const holders = Array.flatMap(checked, ({ plugin: { holds, name } }) =>
        holds === undefined ? [] : [holderOf(name, holds, Context.get(shared, Database))],
      );
      return Context.make(Plugins, loaded).pipe(
        Context.add(Registry, registry),
        Context.add(Listeners, listeners),
        Context.add(Holders, holders),
      );
    }),
  );
