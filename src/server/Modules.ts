/**
 * The settings of the modules at which the operator has an account, and the
 * log of what modules were asked to do. Settings hold secrets and are sealed as
 * a whole. Modules come from plugins, which are on or off as a whole, and each
 * module is in use or not.
 */
import { eq, inArray } from "drizzle-orm";
import { Array, Effect, Option, Record, Redacted, Result, Schema, String, Struct } from "effect";

import { NotFound, Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Matter } from "#domain/Matter";
import {
  type AccessPointName,
  type AccountKind,
  type AuthorityName,
  type GatewayName,
  type GatewayView,
  type ModuleInput,
  type ModuleName,
  ModuleSettings,
  type ModuleView,
  type Named,
  type PanelView,
  type RegistrarName,
  type Words,
} from "#domain/Modules";
import * as Problem from "#domain/Problem";
import { HostName } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import * as ConnectionTests from "./ConnectionTests.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import type { AccessPoint } from "./modules/AccessPoint.ts";
import type { Authority } from "./modules/Authority.ts";
import type { Gateway } from "./modules/Gateway.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import type { Registrar } from "./modules/Registrar.ts";
import { audit, inquiry, officeWording, operation } from "./Operation.ts";
import type { AccountModule, Module } from "./plugins/Module.ts";
import { registrarOf, Registry } from "./plugins/Registry.ts";
import { Vault } from "./security/Vault.ts";

const Stored = Schema.Struct({ enabled: Schema.Boolean, sealed: Schema.Uint8ArrayFromBase64 });
const Settings = Schema.fromJsonString(Schema.JsonObject);

type Key = `${AccountKind}:${ModuleName}`;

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

/** The settings of a module with its name, as one struct, for which the struct of the module is used. */
const accountOf = (settings: Module["settings"]) => Schema.toCodecJson(Schema.Struct({ settings }));

const WithSettings = Schema.Struct({ settings: Schema.JsonObject });

/** Settings as a form sends them, in the JSON in which they are stored. */
const jsonOf = (settings: ModuleSettings) =>
  Schema.encodeEffect(Schema.toCodecJson(ModuleSettings))(settings).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.JsonObject)),
    Effect.orDie,
  );

/**
 * Checks settings with the schema of their module, and answers with them as
 * they are stored. What is wrong is refused with the names of the settings,
 * which the module has in every language.
 */
const checked = Effect.fnUntraced(function* (
  { fields, settings: schema }: Pick<Module, "fields" | "settings">,
  given: Schema.JsonObject,
) {
  const codec = accountOf(schema);
  const whole = yield* Schema.decodeEffect(codec)({ settings: given }, { errors: "all" }).pipe(
    Effect.catchTag("SchemaError", ({ issue }) =>
      Effect.flatMap(inquiry(officeWording), ({ format, language }) => {
        const wrong = Array.dedupe(
          Array.filterMap(Array.fromIterable(Problem.ofIssue(issue).keys()), (path) => {
            const [first, setting] = String.split(path, ".");
            return first === "settings" && setting !== undefined ? Result.succeed(setting) : Result.failVoid;
          }),
        );
        const named = Array.filterMap(fields, ({ label, name }) =>
          Array.contains(wrong, name) ? Result.succeed(labelOf(label, name, language)) : Result.failVoid,
        );
        return Effect.fail(
          new Refused({
            rule: "module_settings_incomplete",
            ...(Array.isReadonlyArrayNonEmpty(named) ? { detail: format.list(named) } : {}),
          }),
        );
      }),
    ),
  );
  const { settings } = yield* Schema.encodeEffect(codec)(whole).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(WithSettings)),
    Effect.orDie,
  );
  return settings;
});

/**
 * The settings of a form together with the secrets that it left out, which
 * stay as they are. They stay only as long as they go to the place that they
 * were entered for.
 */
const completed = (before: Effect.Success<ReturnType<typeof unsealed>>, given: Schema.JsonObject, module: Module) => {
  const places = Array.filter(module.fields, ({ input }) => input._tag === "Address");
  const kept = Option.match(
    Option.filter(before, ({ settings }) => Array.every(places, ({ name }) => settings[name] === given[name])),
    { onNone: Record.empty<string, Schema.Json>, onSome: ({ settings }) => settings },
  );
  return checked(
    module,
    Record.union(kept, given, (_, value) => value),
  );
};

/** The module of a plugin that has that name, or none that a stranger could tell from one that is switched off. */
const moduleIn = <M>(modules: ReadonlyMap<ModuleName, M>, name: ModuleName) =>
  Effect.fromOption(Option.fromNullishOr(modules.get(name)), () => new NotFound());

/** What an account at a module can be asked to find out whether it works, if there is anything. It changes nothing. */
type TrialOf<Opened> = (opened: Opened) => Effect.Effect<void, ModuleError> | undefined;

/** Any name will do to ask a registrar. */
const anyName = HostName.make("example.com");

const trials = {
  gateway: ({ trial }: Gateway) => trial,
  registrar: ({ check }: Registrar) => Effect.asVoid(check([anyName])),
  authority: ({ trial }: Authority) => trial,
  accessPoint: ({ trial }: AccessPoint) => trial,
} as const;

/** Says whether there was something to try. */
const tried = (trial: Effect.Effect<void, ModuleError> | undefined): Effect.Effect<boolean, ModuleError> =>
  trial === undefined ? Effect.succeed(false) : Effect.as(trial, true);

const nothingMore = () => Effect.void;

/**
 * Seals the settings of a form. An account that is to be used is tried first:
 * one that does not work is not saved, so that nobody learns of it from a
 * customer.
 */
const saveModule = Effect.fnUntraced(function* <Nature, Opened, E, R>(
  record: AccountKind,
  modules: ReadonlyMap<ModuleName, AccountModule<Nature, Opened>>,
  { enabled, name, settings: entered }: ModuleInput,
  trialOf: TrialOf<Opened>,
  fits: (opened: Opened) => Effect.Effect<void, E, R>,
) {
  const module = yield* moduleIn(modules, name);
  const key: Key = `${record}:${name}`;
  const given = yield* jsonOf(entered);
  const isTested = enabled
    ? yield* Effect.flatMap(module.open(yield* completed(yield* settingsOf(key), given, module)), (opened) =>
        Effect.tap(tried(trialOf(opened)), fits(opened)),
      )
    : false;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const vault = yield* Vault;
      const before = yield* unsealed(yield* writer.select(stored).from(tables.settings).where(at(key)).for("update"));
      const text = yield* Effect.orDie(Schema.encodeEffect(Settings)(yield* completed(before, given, module)));
      const sealed = yield* vault.seal("plugin", Redacted.make(text));
      const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ enabled, sealed }));
      yield* writer
        .insert(tables.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
      const { language } = yield* officeWording;
      yield* audit({ _tag: "RecordSaved", record, name: labelOf(module.label, name, language) });
      if (isTested) yield* ConnectionTests.keep({ _tag: "Module", kind: record, name }, null);
    }),
  );
});

/** Saves the settings of a payment provider, which is tried and then checked as the caller says. */
export const saveGateway = Effect.fn("Modules.saveGateway")(function* <E, R>(
  input: ModuleInput,
  fits: (opened: Gateway) => Effect.Effect<void, E, R>,
) {
  const { gateway: modules } = yield* Registry;
  yield* saveModule("gateway", modules, input, trials.gateway, fits);
});

export const saveRegistrar = Effect.fn("Modules.saveRegistrar")(function* (input: ModuleInput) {
  const { registrar: modules } = yield* Registry;
  yield* saveModule("registrar", modules, input, trials.registrar, nothingMore);
});

export const saveAuthority = Effect.fn("Modules.saveAuthority")(function* (input: ModuleInput) {
  const { authority: modules } = yield* Registry;
  yield* saveModule("authority", modules, input, trials.authority, nothingMore);
});

export const saveAccessPoint = Effect.fn("Modules.saveAccessPoint")(function* (input: ModuleInput) {
  const { accessPoint: modules } = yield* Registry;
  yield* saveModule("accessPoint", modules, input, trials.accessPoint, nothingMore);
});

/**
 * What a form shows of a module: its words, its fields, and its settings
 * without the secrets, which are named.
 */
const moduleView = Effect.fnUntraced(function* (record: AccountKind, module: AccountModule<unknown, unknown>) {
  const { about, fields, label, name, plugin, secrets } = module;
  const unset: ModuleView = { name, plugin, label, about, fields, enabled: false, settings: null, secrets: [] };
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
  } satisfies ModuleView;
});

/** Every module of a kind that the plugins bring, set up or not. */
const viewsOf = (record: AccountKind) =>
  Effect.flatMap(Registry, ({ [record]: modules }) =>
    Effect.forEach([...modules.values()], (module) => moduleView(record, module)),
  );

export const registrarList = viewsOf("registrar").pipe(Effect.withSpan("Modules.registrarList"));
export const authorityList = viewsOf("authority").pipe(Effect.withSpan("Modules.authorityList"));
export const accessPointList = viewsOf("accessPoint").pipe(Effect.withSpan("Modules.accessPointList"));

/** Every payment provider that the plugins bring, set up or not. */
export const gatewayList = Effect.flatMap(Registry, ({ gateway: modules }) =>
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

/** Every panel that the plugins bring, for whoever adds a server or a product. */
export const panelList = Effect.gen(function* () {
  const modules = Array.fromIterable((yield* Registry).panel.values());
  const switches = yield* switchesOf(Array.map(modules, ({ plugin }) => `plugin:${plugin}` as const));
  return Array.map(modules, ({ about, driver, fields, label, name, nature, plugin }): PanelView => ({
    name,
    plugin,
    label,
    about,
    fields,
    access: nature.access,
    plan: nature.plan,
    options: nature.options,
    lists: driver.accounts !== undefined,
    signsIn: driver.signIn !== undefined,
    enabled: isOnIn(switches, plugin),
  }));
}).pipe(Effect.withSpan("Modules.panelList"));

/** What a product tells its panel, checked by the panel and as it is stored. */
export const checkedPlan = Effect.fn("Modules.checkedPlan")(function* (name: ModuleName, settings: ModuleSettings) {
  const module = yield* moduleIn((yield* Registry).panel, name);
  return yield* checked(module, yield* jsonOf(settings));
});

/** A panel for something new, such as a server. One whose plugin is off is asked for nothing new. */
export const panelInUse = Effect.fn("Modules.panelInUse")(function* (name: ModuleName) {
  const module = yield* moduleIn((yield* Registry).panel, name);
  return (yield* isOn(module.plugin)) ? module : yield* refuse("module_unavailable");
});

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
const offeredOf = Effect.fnUntraced(function* (record: AccountKind, modules: Iterable<Module>) {
  const all = Array.fromIterable(modules);
  const switches = yield* switchesOf(
    Array.flatMap(all, ({ name, plugin }) => [`plugin:${plugin}`, `${record}:${name}`] as const),
  );
  return Array.filterMap(all, ({ name, plugin }) =>
    isOnIn(switches, plugin) && switches(`${record}:${name}`) === true ? Result.succeed(name) : Result.failVoid,
  );
});

const openGateway = Effect.fnUntraced(function* (
  name: GatewayName,
  isWanted: (module: Module, settings: { readonly enabled: boolean }) => Effect.Effect<boolean, never, Database>,
) {
  const module = Option.fromNullishOr((yield* Registry).gateway.get(name));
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
export const offeredGateways = Effect.flatMap(Registry, ({ gateway: modules }) =>
  offeredOf("gateway", modules.values()),
).pipe(Effect.withSpan("Modules.offeredGateways"));

/**
 * A payment provider that was set up, for what has begun with it: switching
 * it or its plugin off ends new payments, but those under way arrive and
 * those made can be paid back.
 */
export const formerGateway = Effect.fn("Modules.formerGateway")((name: GatewayName) =>
  openGateway(name, () => Effect.succeed(true)),
);

/** The registrars that domains can go to. */
export const registrarsInUse = Effect.flatMap(Registry, ({ registrar: modules }) =>
  offeredOf("registrar", modules.values()),
).pipe(Effect.withSpan("Modules.registrarsInUse"));

/** The modules of every kind at which the operator has an account that is in use. */
export const inUse = Effect.gen(function* () {
  const { accessPoint, authority: authorities } = yield* Registry;
  return {
    gateways: yield* offeredGateways,
    registrars: yield* registrarsInUse,
    authorities: yield* offeredOf("authority", authorities.values()),
    accessPoints: yield* offeredOf("accessPoint", accessPoint.values()),
  };
}).pipe(Effect.withSpan("Modules.inUse"));

/** A registrar that is in use. */
export const registrar = Effect.fn("Modules.registrar")(function* (name: RegistrarName) {
  const module = yield* registrarOf(name);
  const found = yield* settingsOf(`registrar:${name}`);
  if (Option.isNone(found) || !found.value.enabled || !(yield* isOn(module.plugin))) {
    return yield* refuse("module_unavailable");
  }
  return yield* module.open(found.value.settings);
});

const testing = <E, R>(
  names: ReadonlyArray<ModuleName>,
  open: (name: ModuleName) => Effect.Effect<{ readonly isTest?: boolean }, E, R>,
) =>
  Effect.filter(names, (name) =>
    open(name).pipe(
      Effect.map(({ isTest }) => isTest === true),
      Effect.orElseSucceed(() => false),
    ),
  );

/**
 * The payment providers and registrars that are in use but do nothing real,
 * which they say themselves. One that cannot be opened does nothing at all,
 * which the first use of it shows.
 */
export const inTestMode = Effect.gen(function* () {
  return [...(yield* testing(yield* offeredGateways, gateway)), ...(yield* testing(yield* registrarsInUse, registrar))];
}).pipe(Effect.withSpan("Modules.inTestMode"));

/** The tax authority that knows the numbers with a prefix, such as `GB`, if a plugin brings one. */
export const authorityFor = Effect.fn("Modules.authorityFor")(function* (prefix: string) {
  return Option.map(
    Array.findFirst((yield* Registry).authority.values(), ({ nature }) => Array.contains(nature.prefixes, prefix)),
    Struct.get("name"),
  );
});

/** Every tax authority that the plugins bring. */
export const authorityNames = Effect.map(Registry, ({ authority: modules }) => Array.fromIterable(modules.keys()));

/** Whether an authority is asked about numbers. */
export const isAsked = Effect.fn("Modules.isAsked")(function* (name: AuthorityName) {
  const module = Option.fromNullishOr((yield* Registry).authority.get(name));
  return Array.contains(yield* offeredOf("authority", Option.toArray(module)), name);
});

/** An authority that is in use, if it is. */
export const authority = Effect.fn("Modules.authority")(function* (name: AuthorityName) {
  const module = Option.fromNullishOr((yield* Registry).authority.get(name));
  if (Option.isNone(module) || !(yield* isAsked(name))) return Option.none();
  const found = yield* settingsOf(`authority:${name}`);
  return yield* Effect.transposeOption(Option.map(found, ({ settings }) => module.value.open(settings)));
});

/** Which modules were ever set up. */
const setUp = Effect.gen(function* () {
  const { read } = yield* Database;
  const keys = yield* Effect.orDie(read.select({ key: tables.settings.key }).from(tables.settings));
  const set = new Set(Array.map(keys, Struct.get("key")));
  return <M extends Module>(kind: AccountKind, modules: ReadonlyMap<ModuleName, M>) =>
    Array.filter(modules.values(), ({ name }) => set.has(`${kind}:${name}`));
});

const called =
  (kind: "accessPoint" | "authority" | "panel") =>
  ({ label, name }: Module): readonly [ModuleName, Named] => [name, { kind, label }];

const known = Effect.gen(function* () {
  const { accessPoint, authority: authorities, gateway: gateways, panel, registrar: registrars } = yield* Registry;
  const among = yield* setUp;
  const open = [
    ...Array.map(among("gateway", gateways), ({ label, name, nature }): readonly [ModuleName, Named] => [
      name,
      { kind: "gateway", label, means: nature.means },
    ]),
    ...Array.map(among("authority", authorities), called("authority")),
  ];
  return {
    open,
    closed: [
      ...Array.map(Array.fromIterable(panel.values()), called("panel")),
      ...Array.map(among("registrar", registrars), ({ label, name, nature }): readonly [ModuleName, Named] => [
        name,
        { kind: "registrar", label, abilities: nature.abilities },
      ]),
      ...Array.map(among("accessPoint", accessPoint), called("accessPoint")),
    ],
  };
});

/** The names of the panels, and of the modules that were ever set up, as the staff read them. */
export const named = Effect.map(known, ({ closed, open }) => Record.fromEntries([...open, ...closed])).pipe(
  Effect.withSpan("Modules.named"),
);

/** What customers read of them: where the operator has servers and domains is known to the staff alone. */
export const namedOpenly = Effect.map(known, ({ open }) => Record.fromEntries(open)).pipe(
  Effect.withSpan("Modules.namedOpenly"),
);

/** The name of something of a plugin in a language, or else in English, which every plugin has. */
export const labelOf = (words: Words, name: string, language: Language): string => words[language] ?? words.en ?? name;

/** The access point that is in use. Of several, the first one is. */
export const accessPoint = Effect.gen(function* () {
  const { accessPoint: modules } = yield* Registry;
  const [name] = yield* offeredOf("accessPoint", modules.values());
  if (name === undefined) return yield* refuse("einvoice_no_access_point");
  return { name, accessPoint: yield* formerAccessPoint(name) };
}).pipe(Effect.withSpan("Modules.accessPoint"));

/** An access point that was set up, for what it has been given: switching it off ends only new deliveries. */
export const formerAccessPoint = Effect.fn("Modules.formerAccessPoint")(function* (name: AccessPointName) {
  const module = yield* moduleIn((yield* Registry).accessPoint, name);
  const found = yield* settingsOf(`accessPoint:${name}`);
  return Option.isSome(found) ? yield* module.open(found.value.settings) : yield* refuse("module_unavailable");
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
  <A, E, R>(call: Effect.Effect<A, E | ModuleError, R>) =>
    call.pipe(
      // What wsctl refuses by itself is no answer of the module.
      Effect.tapError((error) =>
        Schema.is(ModuleError)(error)
          ? log(concern, { module, action, request, response: `${error.reason}: ${error.detail}`, failed: true })
          : Effect.void,
      ),
      Effect.tap(() => log(concern, { module, action, request, response: "", failed: false })),
    );

const testOf = Effect.fnUntraced(function* <Nature, Opened>(
  record: AccountKind,
  modules: ReadonlyMap<ModuleName, AccountModule<Nature, Opened>>,
  name: ModuleName,
  trialOf: TrialOf<Opened>,
) {
  const module = yield* moduleIn(modules, name);
  const { settings } = yield* Effect.fromOption(yield* settingsOf(`${record}:${name}`), () => new NotFound());
  return yield* Effect.flatMap(module.open(settings), (opened) => tried(trialOf(opened)));
});

/** Tries an account as it is stored, in use or not. Says whether there was something to try. */
export const test = Effect.fn("Modules.test")(function* (kind: AccountKind, name: ModuleName) {
  const registry = yield* Registry;
  const tests = {
    gateway: () => testOf(kind, registry.gateway, name, trials.gateway),
    registrar: () => testOf(kind, registry.registrar, name, trials.registrar),
    authority: () => testOf(kind, registry.authority, name, trials.authority),
    accessPoint: () => testOf(kind, registry.accessPoint, name, trials.accessPoint),
  };
  return yield* tests[kind]();
});
