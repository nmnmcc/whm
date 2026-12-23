/**
 * The settings of registrars, payment providers, tax authorities and access
 * points to Peppol, and the log of what modules were asked to do. Settings hold
 * secrets and are sealed as a whole. Payment providers and tax authorities come
 * from plugins, which are on or off as a whole, and each of their modules is in
 * use or not.
 */
import { eq, inArray, like, or } from "drizzle-orm";
import { Array, Effect, Option, Record, Redacted, Result, Schema, String, Struct } from "effect";

import { NotFound, Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Matter } from "#domain/Matter";
import {
  AccessPointAccount,
  AccessPointInput,
  AccessPointName,
  accessPoints,
  AccessPointView,
  type AuthorityName,
  type AuthorityView,
  type GatewayName,
  type GatewayView,
  type ModuleInput,
  type ModuleKind,
  type ModuleName,
  type Named,
  ModuleSettings,
  RegistrarAccount,
  RegistrarInput,
  RegistrarName,
  registrars,
  RegistrarView,
  type Words,
} from "#domain/Modules";
import * as Problem from "#domain/Problem";
import { HostName } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { AccessPoints } from "./modules/AccessPoint.ts";
import { Authorities } from "./modules/Authority.ts";
import { type Gateway, Gateways } from "./modules/Gateway.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import { Registrars } from "./modules/Registrar.ts";
import { audit, inquiry, officeWording, operation } from "./Operation.ts";
import type { Module } from "./plugins/Module.ts";
import { Vault } from "./security/Vault.ts";

const Stored = Schema.Struct({ enabled: Schema.Boolean, sealed: Schema.Uint8ArrayFromBase64 });
const Settings = Schema.fromJsonString(Schema.JsonObject);

type Key =
  | `accessPoint:${AccessPointName}`
  | `authority:${AuthorityName}`
  | `gateway:${GatewayName}`
  | `registrar:${RegistrarName}`;

/** The settings in a row, unsealed. */
const unsealed = Effect.fnUntraced(function* (rows: ReadonlyArray<{ readonly value: Schema.Json }>) {
  const vault = yield* Vault;
  const row = Array.head(rows);
  if (Option.isNone(row)) return Option.none();
  const { enabled, sealed } = yield* Effect.orDie(Schema.decodeUnknownEffect(Stored)(row.value.value));
  const text = Redacted.value(yield* vault.open("plugin", sealed));
  return Option.some({ enabled, settings: yield* Effect.orDie(Schema.decodeEffect(Settings)(text)) });
});

const stored = { value: tables.settings.value };
const at = (key: Key) => eq(tables.settings.key, key);

/** The settings of a module, if it has any. */
export const settingsOf = Effect.fn("Modules.settingsOf")(function* (key: Key) {
  const { read } = yield* Database;
  return yield* unsealed(yield* Effect.orDie(read.select(stored).from(tables.settings).where(at(key))));
});

const RegistrarJson = {
  given: Schema.toCodecJson(RegistrarInput),
  whole: Schema.toCodecJson(RegistrarAccount),
  shown: Schema.toCodecJson(RegistrarView),
};

const AccessPointJson = {
  given: Schema.toCodecJson(AccessPointInput),
  whole: Schema.toCodecJson(AccessPointAccount),
  shown: Schema.toCodecJson(AccessPointView),
};
const WithSettings = Schema.Struct({ settings: Schema.JsonObject });

/** The settings of a module as they are stored. */
const settingsIn = <A>(schema: Schema.Codec<A, Schema.Json>, value: A) =>
  Schema.encodeEffect(schema)(value).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(WithSettings)),
    Effect.map(({ settings }) => settings),
    Effect.orDie,
  );

/**
 * The settings of a form together with the secrets that it left out, which
 * stay as they are. They stay only as long as they go to the place that they
 * were entered for.
 */
const completed = Effect.fnUntraced(function* <Whole>(
  before: Effect.Success<ReturnType<typeof unsealed>>,
  name: string,
  given: Schema.JsonObject,
  { named, places, whole }: Settled<Whole>,
) {
  const kept = Option.match(
    Option.filter(before, ({ settings }) => Array.every(places, (place) => settings[place] === given[place])),
    { onNone: Record.empty<string, Schema.Json>, onSome: ({ settings }) => settings },
  );
  const all = { name, settings: Record.union(kept, given, (_, value) => value) };
  const complete = yield* Schema.decodeEffect(whole)(all, { errors: "all" }).pipe(
    Effect.catchTag("SchemaError", ({ issue }) =>
      Effect.flatMap(inquiry(officeWording), ({ format, language }) => {
        const settings = Array.filterMap(Array.fromIterable(Problem.ofIssue(issue).keys()), (path) => {
          const [first, setting] = String.split(path, ".");
          return first === "settings" && setting !== undefined ? Result.succeed(setting) : Result.failVoid;
        });
        const wrong = named(Array.dedupe(settings), language);
        return Effect.fail(
          new Refused({
            rule: "module_settings_incomplete",
            ...(Array.isReadonlyArrayNonEmpty(wrong) ? { detail: format.list(wrong) } : {}),
          }),
        );
      }),
    ),
  );
  return yield* settingsIn(whole, complete);
});

/** The schema of all settings of a module, and what the settings are called in a language, where the module says. */
interface Settled<Whole> {
  readonly whole: Schema.Codec<Whole, Schema.Json>;
  readonly named: (settings: ReadonlyArray<string>, language: Language) => ReadonlyArray<string>;
  /** The settings that say where the module connects to. */
  readonly places: ReadonlyArray<string>;
}

/**
 * Seals the settings of a form. An account that is to be used is tried first:
 * one that does not work is not saved, so that nobody learns of it from a
 * customer.
 */
const save = Effect.fnUntraced(function* <Whole, E, R>(
  key: Key,
  input: { readonly name: string; readonly enabled: boolean },
  given: Schema.JsonObject,
  whole: Settled<Whole>,
  {
    label,
    record,
    trial,
  }: {
    readonly record: "accessPoint" | "authority" | "gateway" | "registrar";
    readonly label: (language: Language) => string;
    readonly trial: (settings: Schema.Json) => Effect.Effect<void, E, R>;
  },
) {
  if (input.enabled) yield* trial(yield* completed(yield* settingsOf(key), input.name, given, whole));
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const vault = yield* Vault;
      const before = yield* unsealed(yield* writer.select(stored).from(tables.settings).where(at(key)).for("update"));
      const settings = yield* completed(before, input.name, given, whole);
      const text = yield* Effect.orDie(Schema.encodeEffect(Settings)(settings));
      const sealed = yield* vault.seal("plugin", Redacted.make(text));
      const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ enabled: input.enabled, sealed }));
      yield* writer
        .insert(tables.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
      const { language } = yield* officeWording;
      yield* audit({ _tag: "RecordSaved", record, name: label(language) });
    }),
  );
});

/** The settings of a module of a plugin with its name, as one struct, for which the struct of the module is used. */
const accountOf = (module: Module<unknown, unknown>) =>
  Schema.toCodecJson(Schema.Struct({ name: Schema.String, settings: module.settings }));

/** The settings of a module of a plugin, which brings their names. */
const wholeOf = (module: Module<unknown, unknown>): Settled<unknown> => ({
  whole: accountOf(module),
  places: Array.filterMap(module.fields, ({ input, name }) =>
    input._tag === "Address" ? Result.succeed(name) : Result.failVoid,
  ),
  named: (settings, language) =>
    Array.filterMap(module.fields, ({ label, name }) =>
      Array.contains(settings, name) ? Result.succeed(labelOf(label, name, language)) : Result.failVoid,
    ),
});

/** The module of a plugin that has that name, or none that a stranger could tell from one that is switched off. */
const moduleIn = <Nature, Opened>(modules: ReadonlyMap<ModuleName, Module<Nature, Opened>>, name: ModuleName) =>
  Effect.fromOption(Option.fromNullishOr(modules.get(name)), () => new NotFound());

/** Saves the settings of a module of a plugin, which its own schema checks. */
const saveModule = Effect.fnUntraced(function* <Nature, Opened, E, R>(
  record: "authority" | "gateway",
  module: Module<Nature, Opened>,
  input: ModuleInput,
  trial: (opened: Opened) => Effect.Effect<void, E, R>,
) {
  const given = yield* Effect.orDie(
    Effect.flatMap(
      Schema.encodeEffect(Schema.toCodecJson(ModuleSettings))(input.settings),
      Schema.decodeUnknownEffect(Schema.JsonObject),
    ),
  );
  yield* save(`${record}:${input.name}`, input, given, wholeOf(module), {
    record,
    label: (language) => labelOf(module.label, module.name, language),
    trial: (settings) => Effect.flatMap(module.open(settings), trial),
  });
});

/** Saves the settings of a payment provider, which is tried and then checked as the caller says. */
export const saveGateway = Effect.fn("Modules.saveGateway")(function* <E, R>(
  input: ModuleInput,
  fits: (opened: Gateway) => Effect.Effect<void, E, R>,
) {
  const module = yield* moduleIn(yield* Gateways, input.name);
  yield* saveModule("gateway", module, input, (opened) => Effect.andThen(opened.trial ?? Effect.void, fits(opened)));
});

/** Any name will do to ask a registrar for something that changes nothing. */
const anyName = HostName.make("example.com");

export const saveRegistrar = Effect.fn("Modules.saveRegistrar")(function* (input: RegistrarInput) {
  const drivers = yield* Registrars;
  const whole = { whole: RegistrarJson.whole, named: () => [], places: [] };
  yield* save(`registrar:${input.name}`, input, yield* settingsIn(RegistrarJson.given, input), whole, {
    record: "registrar",
    label: () => registrars[input.name].label,
    trial: (settings) =>
      Effect.flatMap(drivers[input.name].open(settings), ({ check }) => Effect.asVoid(check([anyName]))),
  });
});

export const saveAuthority = Effect.fn("Modules.saveAuthority")(function* (input: ModuleInput) {
  const module = yield* moduleIn(yield* Authorities, input.name);
  yield* saveModule("authority", module, input, ({ trial = Effect.void }) => trial);
});

export const saveAccessPoint = Effect.fn("Modules.saveAccessPoint")(function* (input: AccessPointInput) {
  const drivers = yield* AccessPoints;
  const whole = { whole: AccessPointJson.whole, named: () => [], places: [] };
  yield* save(`accessPoint:${input.name}`, input, yield* settingsIn(AccessPointJson.given, input), whole, {
    record: "accessPoint",
    label: () => accessPoints[input.name].label,
    trial: (settings) => Effect.flatMap(drivers[input.name].open(settings), ({ trial }) => trial),
  });
});

/** What a form shows of a module: its secrets only by name. */
const shown = Effect.fnUntraced(function* <A, E>(
  key: Key,
  name: AccessPointName | RegistrarName,
  secrets: ReadonlyArray<string>,
  decode: (view: Schema.Json) => Effect.Effect<A, E>,
) {
  const unset = { name, enabled: false, settings: null, secrets: [] };
  const found = yield* settingsOf(key);
  if (Option.isNone(found)) return yield* Effect.orDie(decode(unset));
  const { enabled, settings } = found.value;
  const view = { name, enabled, settings, secrets: Array.filter(secrets, (secret) => Record.has(settings, secret)) };
  return yield* Effect.orDie(decode(view));
});

/**
 * What a form shows of a module of a plugin: its words, its fields, and its
 * settings without the secrets, which are named.
 */
const moduleView = Effect.fnUntraced(function* (record: "authority" | "gateway", module: Module<unknown, unknown>) {
  const { about, fields, label, name, plugin, secrets } = module;
  const unset = { name, plugin, label, about, fields, enabled: false, settings: null, secrets: [] };
  const found = yield* settingsOf(`${record}:${name}`);
  if (Option.isNone(found)) return unset;
  const { enabled, settings } = found.value;
  const open = yield* Effect.orDie(
    Schema.decodeEffect(Schema.toCodecJson(ModuleSettings))(
      Record.filter(settings, (_, key) => !Array.contains(secrets, key)),
    ),
  );
  return {
    ...unset,
    enabled,
    settings: open,
    secrets: Array.filter(secrets, (secret) => Record.has(settings, secret)),
  };
});

/** Every payment provider that the plugins bring, set up or not. */
export const gatewayList = Effect.flatMap(Gateways, (modules) =>
  Effect.forEach(modules.values(), (module) =>
    Effect.gen(function* () {
      const view = yield* moduleView("gateway", module);
      const set = view.settings === null ? Option.none() : yield* Effect.option(formerGateway(module.name));
      return {
        ...view,
        notifications: module.nature.notifications,
        currencies: Option.getOrNull(Option.flatMapNullishOr(set, ({ currencies }) => currencies)),
      } satisfies GatewayView;
    }),
  ),
).pipe(Effect.withSpan("Modules.gatewayList"));

/** Every registrar there is, set up or not. */
export const registrarList = Effect.forEach(RegistrarName.literals, (name) =>
  shown(`registrar:${name}`, name, registrars[name].secrets, Schema.decodeEffect(RegistrarJson.shown)),
).pipe(Effect.withSpan("Modules.registrarList"));

/** Every tax authority that the plugins bring, in use or not. */
export const authorityList = Effect.flatMap(Authorities, (modules) =>
  Effect.forEach(modules.values(), (module) =>
    Effect.map(moduleView("authority", module), (view): AuthorityView => view),
  ),
).pipe(Effect.withSpan("Modules.authorityList"));

/** What is stored in the open of a plugin, and of a module beside its sealed settings. */
const Switch = Schema.Struct({ enabled: Schema.Boolean });

type SwitchKey = Key | `plugin:${ModuleName}`;

/** How some plugins and modules are switched, if anything is stored of them. */
const switchesOf = Effect.fnUntraced(function* (keys: ReadonlyArray<SwitchKey>) {
  const { read } = yield* Database;
  const { key, value } = tables.settings;
  const rows = yield* Effect.orDie(
    read
      .select({ key, value })
      .from(tables.settings)
      .where(inArray(key, [...keys])),
  );
  const switches = yield* Effect.forEach(rows, (row) =>
    Effect.map(
      Effect.orDie(Schema.decodeUnknownEffect(Switch)(row.value)),
      ({ enabled }) => [row.key, enabled] as const,
    ),
  );
  const all = new Map(switches);
  return (one: SwitchKey) => all.get(one);
});

type Switches = Effect.Success<ReturnType<typeof switchesOf>>;

/** A plugin is on until staff switch it off. */
const isOnIn = (switches: Switches, plugin: ModuleName) => switches(`plugin:${plugin}`) ?? true;

/** Whether a plugin is asked for anything. */
export const isOn = Effect.fn("Modules.isOn")(function* (plugin: ModuleName) {
  return isOnIn(yield* switchesOf([`plugin:${plugin}`]), plugin);
});

/** Switches a plugin on or off. What has begun with its modules goes on, and its settings and records stay. */
export const switchPlugin = Effect.fn("Modules.switchPlugin")(function* (plugin: ModuleName, enabled: boolean) {
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const value = yield* Effect.orDie(Schema.encodeEffect(Switch)({ enabled }));
      yield* writer
        .insert(tables.settings)
        .values({ key: `plugin:${plugin}`, value })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
      yield* audit({ _tag: "RecordSaved", record: "plugin", name: plugin });
    }),
  );
});

/** The names of those modules that are offered: their plugin is on, and they are set up and switched on. */
const offeredOf = Effect.fnUntraced(function* <Nature, Opened>(
  record: "authority" | "gateway",
  modules: ReadonlyArray<Module<Nature, Opened>>,
) {
  const switches = yield* switchesOf(
    Array.flatMap(modules, ({ name, plugin }) => [`plugin:${plugin}`, `${record}:${name}`] as const),
  );
  return Array.filterMap(modules, ({ name, plugin }) =>
    isOnIn(switches, plugin) && switches(`${record}:${name}`) === true ? Result.succeed(name) : Result.failVoid,
  );
});

/** Every access point there is, in use or not. */
export const accessPointList = Effect.forEach(AccessPointName.literals, (name) =>
  shown(`accessPoint:${name}`, name, accessPoints[name].secrets, Schema.decodeEffect(AccessPointJson.shown)),
).pipe(Effect.withSpan("Modules.accessPointList"));

const openGateway = Effect.fnUntraced(function* (
  name: GatewayName,
  isWanted: (
    module: Module<unknown, unknown>,
    settings: { readonly enabled: boolean },
  ) => Effect.Effect<boolean, never, Database>,
) {
  const module = Option.fromNullishOr((yield* Gateways).get(name));
  if (Option.isNone(module)) return yield* refuse("gateway_disabled");
  const found = yield* settingsOf(`gateway:${name}`);
  if (Option.isNone(found) || !(yield* isWanted(module.value, found.value))) return yield* refuse("gateway_disabled");
  return yield* module.value.open(found.value.settings);
});

/** A payment provider that is in use, for a new payment. */
export const gateway = Effect.fn("Modules.gateway")((name: GatewayName) =>
  openGateway(name, (module, { enabled }) => (enabled ? isOn(module.plugin) : Effect.succeed(false))),
);

/** The payment providers that customers can pay through. */
export const offeredGateways = Effect.flatMap(Gateways, (modules) =>
  offeredOf("gateway", Array.fromIterable(modules.values())),
).pipe(Effect.withSpan("Modules.offeredGateways"));

/**
 * A payment provider that was set up, for what has begun with it: switching
 * it or its plugin off ends new payments, but those under way arrive and
 * those made can be paid back.
 */
export const formerGateway = Effect.fn("Modules.formerGateway")((name: GatewayName) =>
  openGateway(name, () => Effect.succeed(true)),
);

/** A registrar that is in use. */
export const registrar = Effect.fn("Modules.registrar")(function* (name: RegistrarName) {
  const drivers = yield* Registrars;
  const found = yield* settingsInUse(`registrar:${name}`);
  return Option.isSome(found) ? yield* drivers[name].open(found.value.settings) : yield* refuse("module_unavailable");
});

const settingsInUse = (key: Key) => Effect.map(settingsOf(key), Option.filter(Struct.get("enabled")));

/**
 * The payment providers and registrars that are in use but do nothing real.
 * A provider says so itself. One that cannot be opened takes no payments at
 * all, which its first payment shows.
 */
export const inTestMode = Effect.gen(function* () {
  const providers = yield* Effect.filter(yield* offeredGateways, (name) =>
    gateway(name).pipe(
      Effect.map(({ isTest }) => isTest === true),
      Effect.orElseSucceed(() => false),
    ),
  );
  const sandboxes = yield* Effect.filter(RegistrarName.literals, (name) =>
    Effect.map(
      settingsInUse(`registrar:${name}`),
      Option.exists(({ settings }) => settings["sandbox"] === true),
    ),
  );
  return [...providers, ...sandboxes];
}).pipe(Effect.withSpan("Modules.inTestMode"));

/** The tax authority that knows the numbers with a prefix, such as `GB`, if a plugin brings one. */
export const authorityFor = Effect.fn("Modules.authorityFor")(function* (prefix: string) {
  return Option.map(
    Array.findFirst((yield* Authorities).values(), ({ nature }) => Array.contains(nature.prefixes, prefix)),
    Struct.get("name"),
  );
});

/** Every tax authority that the plugins bring. */
export const authorityNames = Effect.map(Authorities, (modules) => Array.fromIterable(modules.keys()));

/** Whether an authority is asked about numbers. */
export const isAsked = Effect.fn("Modules.isAsked")(function* (name: AuthorityName) {
  const module = Option.fromNullishOr((yield* Authorities).get(name));
  return Array.contains(yield* offeredOf("authority", Option.toArray(module)), name);
});

/** An authority that is in use, if it is. */
export const authority = Effect.fn("Modules.authority")(function* (name: AuthorityName) {
  const module = Option.fromNullishOr((yield* Authorities).get(name));
  if (Option.isNone(module) || !(yield* isAsked(name))) return Option.none();
  const found = yield* settingsOf(`authority:${name}`);
  return yield* Effect.transposeOption(Option.map(found, ({ settings }) => module.value.open(settings)));
});

/** The modules of plugins that were ever set up, with their names. */
export const named = Effect.gen(function* () {
  const { read } = yield* Database;
  const keys = yield* Effect.orDie(
    read
      .select({ key: tables.settings.key })
      .from(tables.settings)
      .where(or(like(tables.settings.key, "gateway:%"), like(tables.settings.key, "authority:%"))),
  );
  const set = new Set(Array.map(keys, Struct.get("key")));
  const of = <Nature, Opened>(
    kind: ModuleKind,
    modules: ReadonlyMap<ModuleName, Module<Nature, Opened>>,
    nameOf: (module: Module<Nature, Opened>) => Named,
  ) =>
    Array.filterMap(Array.fromIterable(modules.values()), (module) =>
      set.has(`${kind}:${module.name}`) ? Result.succeed([module.name, nameOf(module)] as const) : Result.failVoid,
    );
  return Record.fromEntries([
    ...of("gateway", yield* Gateways, ({ label, nature }) => ({ kind: "gateway", label, means: nature.means })),
    ...of("authority", yield* Authorities, ({ label }) => ({ kind: "authority", label })),
  ]);
}).pipe(Effect.withSpan("Modules.named"));

/** The name of something of a plugin in a language, or else in English, which every plugin has. */
export const labelOf = (words: Words, name: string, language: Language): string => words[language] ?? words.en ?? name;
/** The access point that is in use. Of several, the first one is. */
export const accessPoint = Effect.gen(function* () {
  const drivers = yield* AccessPoints;
  const found = yield* Effect.forEach(AccessPointName.literals, (name) =>
    Effect.map(
      settingsInUse(`accessPoint:${name}`),
      Option.map(({ settings }) => ({ name, settings })),
    ),
  );
  const used = Array.getSomes(found);
  if (!Array.isReadonlyArrayNonEmpty(used)) return yield* refuse("einvoice_no_access_point");
  const { name, settings } = Array.headNonEmpty(used);
  return { name, accessPoint: yield* drivers[name].open(settings) };
}).pipe(Effect.withSpan("Modules.accessPoint"));

/** An access point that was set up, for what it has been given: switching it off ends only new deliveries. */
export const formerAccessPoint = Effect.fn("Modules.formerAccessPoint")(function* (name: AccessPointName) {
  const drivers = yield* AccessPoints;
  const found = yield* settingsOf(`accessPoint:${name}`);
  return Option.isSome(found) ? yield* drivers[name].open(found.value.settings) : yield* refuse("module_unavailable");
});

/** What staff call a module of a plugin, in the operator's own language. */
export const nameOf = (module: string) =>
  inquiry(
    Effect.map(Effect.all([officeWording, named]), ([{ translate }, modules]) =>
      moduleName(module, { modules, translate }),
    ),
  );

/** What a call is about: whose account, and which records. By it they find what was asked for them. */
export interface Concern {
  readonly customerId: CustomerId | null;
  readonly matters: ReadonlyArray<Matter>;
}

/** What a call is about that is for nobody, such as one for the rates of a day. */
export const nothing: Concern = { customerId: null, matters: [] };

interface Call {
  readonly module: string;
  readonly action: string;
  readonly request: string;
  readonly response: string;
  readonly failed: boolean;
}

/** Writes into the log what a module was asked to do, or has told. */
export const log = ({ customerId, matters }: Concern, call: Call) =>
  Database.use(({ transaction }) =>
    transaction(Writer.use((writer) => writer.insert(tables.moduleLogs).values({ ...call, customerId, matters }))),
  );

/** Keeps in the log what a module was asked to do and how that went, with what it was about. */
export const logged =
  (module: string, action: string, request: string, concern: Concern) =>
  <A, R>(call: Effect.Effect<A, ModuleError, R>) =>
    call.pipe(
      Effect.tapError(({ reason, detail }) =>
        log(concern, { module, action, request, response: `${reason}: ${detail}`, failed: true }),
      ),
      Effect.tap(() => log(concern, { module, action, request, response: "", failed: false })),
    );
