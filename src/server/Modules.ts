/**
 * The settings of the modules at which the operator has an account, and the
 * log of what modules were asked to do. Settings hold secrets and are sealed as
 * a whole. Modules come from plugins, which are on or off as a whole, and each
 * module is in use or not.
 */
import { eq, inArray } from "drizzle-orm";
import {
  Array,
  Clock,
  DateTime,
  Duration,
  Effect,
  Option,
  Record,
  Redacted,
  Result,
  Schema,
  String,
  Struct,
} from "effect";

import { NotFound, Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { Matter } from "#domain/Matter";
import {
  type AccessPointName,
  type AccountKind,
  type AccountView,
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
  type SecretInput,
  type Words,
} from "#domain/Modules";
import * as Problem from "#domain/Problem";
import { HostName } from "#domain/Text";
import { moduleName } from "#localization/Cells";

import { actingAdmin } from "./Actor.ts";
import * as ConnectionTests from "./ConnectionTests.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import type { AccessPoint } from "./modules/AccessPoint.ts";
import type { Authority } from "./modules/Authority.ts";
import type { Gateway, GatewayModule } from "./modules/Gateway.ts";
import { ModuleError } from "./modules/ModuleError.ts";
import type { Registrar } from "./modules/Registrar.ts";
import { Occasion } from "./Occasion.ts";
import { audit, inquiry, Office, officeWording, operation } from "./Operation.ts";
import type { AccountModule, Module } from "./plugins/Module.ts";
import { registrarOf, Registry } from "./plugins/Registry.ts";
import { Vault } from "./security/Vault.ts";

const Stored = Schema.Struct({ enabled: Schema.Boolean, sealed: Schema.Uint8ArrayFromBase64 });
const Settings = Schema.fromJsonString(Schema.JsonObject);

type Key = `${AccountKind}:${ModuleName}`;

const settingsIn = Effect.fnUntraced(function* (sealed: Uint8Array) {
  const text = yield* Vault.use((vault) => vault.open("plugin", sealed));
  return yield* Effect.orDie(Schema.decodeEffect(Settings)(Redacted.value(text)));
});

const sealedOf = Effect.fnUntraced(function* (settings: Schema.JsonObject) {
  const text = yield* Effect.orDie(Schema.encodeEffect(Settings)(settings));
  return yield* Vault.use((vault) => vault.seal("plugin", Redacted.make(text)));
});

/** The settings in a row, unsealed. */
const unsealed = Effect.fnUntraced(function* (rows: ReadonlyArray<{ readonly value: Schema.Json }>) {
  const row = Array.head(rows);
  if (Option.isNone(row)) return Option.none();
  const { enabled, sealed } = yield* Effect.orDie(Schema.decodeUnknownEffect(Stored)(row.value.value));
  return Option.some({ enabled, settings: yield* settingsIn(sealed) });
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

/** What is stored of an account and what is to be, with its settings unsealed. */
interface Account {
  readonly enabled: boolean;
  readonly settings: Schema.JsonObject;
}
type Before = Option.Option<Account>;

/**
 * The settings of a form together with the secrets that it left out, which
 * stay as they are. They stay only as long as they go to the place that they
 * were entered for.
 */
const completed = (before: Before, given: Schema.JsonObject, module: Module) => {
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

const { formerSettings, moduleSecrets } = tables;

const spans = { now: null, hour: Duration.hours(1), day: Duration.days(1) } as const;

/** What happens to an account before and after it is stored. */
interface Saving<Opened, Next, NextNeeds, Fits, FitsNeeds> {
  /** What is to be stored, by what is there. */
  readonly next: (module: AccountModule<unknown, unknown>, before: Before) => Effect.Effect<Account, Next, NextNeeds>;
  readonly trialOf: TrialOf<Opened>;
  /** Whether the account can be used here, once it lets wsctl in. */
  readonly fits: (opened: Opened) => Effect.Effect<void, Fits, FitsNeeds>;
  /** For how long what was signed with a secret still counts once there is another. */
  readonly formerFor: Duration.Duration | null;
}

/** Notes who has entered which secrets anew. Those that they replace end, or in a while. */
const noteSecrets = Effect.fnUntraced(function* (
  account: Key,
  { secrets }: Pick<AccountModule<unknown, unknown>, "secrets">,
  {
    after,
    before,
    formerFor,
  }: { readonly before: Before; readonly after: Account; readonly formerFor: Duration.Duration | null },
) {
  const former = Option.match(before, {
    onNone: Record.empty<string, Schema.Json>,
    onSome: ({ settings }) => settings,
  });
  const changed = Array.filter(
    secrets,
    (setting) => after.settings[setting] !== undefined && after.settings[setting] !== former[setting],
  );
  if (!Array.isReadonlyArrayNonEmpty(changed)) return;
  const writer = yield* Writer;
  const { now: changedAt } = yield* Office;
  const adminId = yield* actingAdmin;
  yield* writer
    .insert(moduleSecrets)
    .values(Array.map(changed, (setting) => ({ account, setting, changedAt, adminId })))
    .onConflictDoUpdate({ target: [moduleSecrets.account, moduleSecrets.setting], set: { changedAt, adminId } });
  yield* writer.delete(formerSettings).where(eq(formerSettings.account, account));
  if (formerFor === null) return;
  const until = DateTime.addDuration(changedAt, formerFor);
  yield* writer.insert(formerSettings).values({ account, sealed: yield* sealedOf(former), until });
});

/**
 * Seals the settings of an account. One that is to be used is tried first: one
 * that does not work is not saved, so that nobody learns of it from a customer.
 */
const saveModule = Effect.fnUntraced(function* <Nature, Opened, Next, NextNeeds, Fits, FitsNeeds, Noted, NotedNeeds>(
  kind: AccountKind,
  modules: ReadonlyMap<ModuleName, AccountModule<Nature, Opened>>,
  name: ModuleName,
  { fits, formerFor, next, trialOf }: Saving<Opened, Next, NextNeeds, Fits, FitsNeeds>,
  noted: (module: Module) => Effect.Effect<void, Noted, NotedNeeds>,
) {
  const module = yield* moduleIn(modules, name);
  const key: Key = `${kind}:${name}`;
  const wanted = yield* next(module, yield* settingsOf(key));
  const [took, isTested] = yield* Effect.timed(
    wanted.enabled
      ? Effect.flatMap(module.open(wanted.settings), (account) => Effect.tap(tried(trialOf(account)), fits(account)))
      : Effect.succeed(false),
  );
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const before = yield* unsealed(yield* writer.select(stored).from(tables.settings).where(at(key)).for("update"));
      const after = yield* next(module, before);
      const sealed = yield* sealedOf(after.settings);
      const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ enabled: after.enabled, sealed }));
      yield* writer
        .insert(tables.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
      yield* noteSecrets(key, module, { before, after, formerFor });
      yield* noted(module);
      if (isTested) yield* ConnectionTests.keep({ _tag: "Module", kind, name }, null, took);
    }),
  );
});

/** Saves the settings of a form, and says so in the log. */
const saveForm = Effect.fnUntraced(function* <Nature, Opened, Fits, FitsNeeds>(
  kind: AccountKind,
  modules: ReadonlyMap<ModuleName, AccountModule<Nature, Opened>>,
  { enabled, name, settings: entered }: ModuleInput,
  trialOf: TrialOf<Opened>,
  fits: (opened: Opened) => Effect.Effect<void, Fits, FitsNeeds>,
) {
  const given = yield* jsonOf(entered);
  yield* saveModule(
    kind,
    modules,
    name,
    {
      next: (module, before) =>
        Effect.map(completed(before, given, module), (settings): Account => ({ enabled, settings })),
      trialOf,
      fits,
      formerFor: null,
    },
    Effect.fnUntraced(function* ({ label }) {
      const { language } = yield* officeWording;
      yield* audit({ _tag: "RecordSaved", record: kind, name: labelOf(label, name, language) });
    }),
  );
});

/** Saves the settings of a payment provider, which is tried and then checked as the caller says. */
export const saveGateway = Effect.fn("Modules.saveGateway")(function* <E, R>(
  input: ModuleInput,
  fits: (opened: Gateway) => Effect.Effect<void, E, R>,
) {
  const { gateway: modules } = yield* Registry;
  yield* saveForm("gateway", modules, input, trials.gateway, fits);
});

export const saveRegistrar = Effect.fn("Modules.saveRegistrar")(function* (input: ModuleInput) {
  const { registrar: modules } = yield* Registry;
  yield* saveForm("registrar", modules, input, trials.registrar, nothingMore);
});

export const saveAuthority = Effect.fn("Modules.saveAuthority")(function* (input: ModuleInput) {
  const { authority: modules } = yield* Registry;
  yield* saveForm("authority", modules, input, trials.authority, nothingMore);
});

export const saveAccessPoint = Effect.fn("Modules.saveAccessPoint")(function* (input: ModuleInput) {
  const { accessPoint: modules } = yield* Registry;
  yield* saveForm("accessPoint", modules, input, trials.accessPoint, nothingMore);
});

/**
 * Replaces one secret of an account and leaves everything else as it is. The
 * new one is tried first if the account is in use. What was signed with the
 * former one can count for a while longer, as notices of payment may be under way.
 */
export const replaceSecret = Effect.fn("Modules.replaceSecret")(function* (
  kind: AccountKind,
  name: ModuleName,
  setting: string,
  { former, value }: SecretInput,
) {
  const registry = yield* Registry;
  const given = yield* jsonOf({ [setting]: value });
  const change = <Nature, Opened>(
    modules: ReadonlyMap<ModuleName, AccountModule<Nature, Opened>>,
    trialOf: TrialOf<Opened>,
  ) =>
    saveModule(
      kind,
      modules,
      name,
      {
        next: Effect.fnUntraced(function* (module, before) {
          const { enabled, settings } = yield* Effect.fromOption(
            Option.filter(before, () => Array.contains(module.secrets, setting)),
            () => new NotFound(),
          );
          return {
            enabled,
            settings: yield* checked(
              module,
              Record.union(settings, given, (_, entered) => entered),
            ),
          };
        }),
        trialOf,
        fits: nothingMore,
        formerFor: spans[former],
      },
      Effect.fnUntraced(function* ({ fields, label }) {
        const { language } = yield* officeWording;
        const secret = Option.match(
          Array.findFirst(fields, (field) => field.name === setting),
          { onNone: () => setting, onSome: (field) => labelOf(field.label, setting, language) },
        );
        yield* audit({ _tag: "SecretReplaced", name: labelOf(label, name, language), secret });
      }),
    );
  const changes = {
    gateway: () => change(registry.gateway, trials.gateway),
    registrar: () => change(registry.registrar, trials.registrar),
    authority: () => change(registry.authority, trials.authority),
    accessPoint: () => change(registry.accessPoint, trials.accessPoint),
  };
  yield* changes[kind]();
});

/** When each secret that is stored of an account was entered, and by whom, as far as that is known. */
export const secretsOf = Effect.fn("Modules.secretsOf")(function* (kind: AccountKind, name: ModuleName) {
  const { read } = yield* Database;
  return yield* read.query.moduleSecrets.findMany({
    where: { account: `${kind}:${name}` },
    columns: { setting: true, changedAt: true },
    with: { admin: { columns: { name: true } } },
  });
});

/** Until when what was signed with a secret counts that was replaced, if it still does. */
export const formerUntil = Effect.fn("Modules.formerUntil")(function* (kind: AccountKind, name: ModuleName) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const former = yield* read.query.formerSettings.findFirst({
    where: { account: `${kind}:${name}`, until: { gt: now } },
    columns: { until: true },
  });
  return former?.until ?? null;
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

/** What a payment provider tells of itself once it is set up. One that does not open tells nothing. */
const gatewayView = Effect.fnUntraced(function* (module: GatewayModule) {
  const view = yield* moduleView("gateway", module);
  const set = view.settings === null ? Option.none() : yield* Effect.option(formerGateway(module.name));
  return {
    ...view,
    notifications: module.nature.notifications,
    currencies: Option.getOrNull(Option.flatMapNullishOr(set, ({ currencies }) => currencies)),
    keeps: Option.exists(set, ({ charge }) => charge !== undefined),
    isTest: Option.getOrNull(Option.flatMapNullishOr(set, ({ isTest }) => isTest)),
  } satisfies AccountView;
});

/** Every payment provider that the plugins bring, set up or not. */
export const gatewayList = Effect.flatMap(Registry, ({ gateway: modules }) =>
  Effect.forEach(modules.values(), (module) =>
    Effect.map(gatewayView(module), (view): GatewayView => Struct.omit(view, ["isTest"])),
  ),
).pipe(Effect.withSpan("Modules.gatewayList"));

/** A module of any kind with the account there, set up or not. */
export const account = Effect.fn("Modules.account")(function* (kind: AccountKind, name: ModuleName) {
  const {
    accessPoint: accessPoints,
    authority: authorities,
    gateway: gateways,
    registrar: registrars,
  } = yield* Registry;
  const plain = { notifications: null, currencies: null, keeps: false, isTest: null };
  const views = {
    gateway: () => Effect.flatMap(moduleIn(gateways, name), gatewayView),
    registrar: Effect.fnUntraced(function* () {
      const module = yield* moduleIn(registrars, name);
      const view = yield* moduleView(kind, module);
      const found = yield* settingsOf(`registrar:${name}`);
      const set = Option.isNone(found) ? Option.none() : yield* Effect.option(module.open(found.value.settings));
      return { ...view, ...plain, isTest: Option.getOrNull(Option.flatMapNullishOr(set, ({ isTest }) => isTest)) };
    }),
    authority: () =>
      Effect.map(
        Effect.flatMap(moduleIn(authorities, name), (module) => moduleView(kind, module)),
        (view) => ({
          ...view,
          ...plain,
        }),
      ),
    accessPoint: () =>
      Effect.map(
        Effect.flatMap(moduleIn(accessPoints, name), (module) => moduleView(kind, module)),
        (view) => ({
          ...view,
          ...plain,
        }),
      ),
  } satisfies Record<AccountKind, unknown>;
  const view: AccountView = yield* views[kind]();
  return view;
});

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
    port: nature.port,
    plan: nature.plan,
    options: nature.options,
    lists: driver.accounts !== undefined,
    tellsPackages: driver.packages !== undefined,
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

/** A payment provider with the settings that it had before a secret was replaced, as long as what was signed with that one counts. */
export const replacedGateway = Effect.fn("Modules.replacedGateway")(function* (name: GatewayName) {
  const { read } = yield* Database;
  const module = Option.fromNullishOr((yield* Registry).gateway.get(name));
  const former = yield* Effect.orDie(
    read.query.formerSettings.findFirst({
      where: { account: `gateway:${name}`, until: { gt: yield* DateTime.now } },
      columns: { sealed: true },
    }),
  );
  if (Option.isNone(module) || former === undefined) return Option.none();
  return Option.some(yield* module.value.open(yield* settingsIn(former.sealed)));
});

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
  /** How long the answer took, in milliseconds. What another system tells by itself took none. */
  readonly took: number | null;
}

/** Writes into the log what a module was asked to do, or has told. */
export const log = ({ customerId, matters }: Concern, call: Call) =>
  Effect.gen(function* () {
    const { transaction } = yield* Database;
    const occasion = yield* Occasion;
    yield* transaction(
      Writer.use((writer) => writer.insert(tables.moduleLogs).values({ ...call, customerId, matters, occasion })),
    );
  });

/** Keeps in the log what a module was asked to do and how that went, with what it was about. */
export const logged =
  (module: string, action: string, request: string, concern: Concern) =>
  <A, E, R>(call: Effect.Effect<A, E | ModuleError, R>) =>
    Effect.gen(function* () {
      const askedAt = yield* Clock.currentTimeMillis;
      const note = (answer: Pick<Call, "failed" | "response">) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          log(concern, { module, action, request, ...answer, took: Math.round(now - askedAt) }),
        );
      return yield* call.pipe(
        // What wsctl refuses by itself is no answer of the module.
        Effect.tapError((error) =>
          Schema.is(ModuleError)(error)
            ? note({ response: `${error.reason}: ${error.detail}`, failed: true })
            : Effect.void,
        ),
        Effect.tap(() => note({ response: "", failed: false })),
      );
    });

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
