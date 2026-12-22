/**
 * The settings of registrars, payment processors, tax authorities and access points, and the
 * log of what modules were asked to do. Settings hold secrets and are sealed as a whole.
 */
import { eq } from "drizzle-orm";
import { Array, Effect, Function, Option, Predicate, Record, Redacted, Schema, Struct } from "effect";

import type { CustomerId } from "#domain/Ids";
import {
  AccessPointAccount,
  AccessPointInput,
  AccessPointName,
  accessPoints,
  AccessPointView,
  authorities,
  AuthorityAccount,
  AuthorityInput,
  AuthorityName,
  AuthorityView,
  GatewayAccount,
  GatewayInput,
  GatewayName,
  gateways,
  GatewayView,
  RegistrarAccount,
  RegistrarInput,
  RegistrarName,
  registrars,
  RegistrarView,
} from "#domain/Modules";
import { HostName } from "#domain/Text";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { AccessPoints } from "./modules/AccessPoint.ts";
import { Authorities } from "./modules/Authority.ts";
import { Gateways } from "./modules/Gateway.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import { Registrars } from "./modules/Registrar.ts";
import { audit, officeWording, operation } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const Stored = Schema.Struct({ enabled: Schema.Boolean, sealed: Schema.Uint8ArrayFromBase64 });
const Settings = Schema.fromJsonString(Schema.JsonObject);

type Key =
  | `accessPoint:${AccessPointName}`
  | `authority:${AuthorityName}`
  | `gateway:${GatewayName}`
  | `registrar:${RegistrarName}`;

type Input = AccessPointInput | AuthorityInput | GatewayInput | RegistrarInput;

const opened = Effect.fnUntraced(function* (rows: ReadonlyArray<{ readonly value: Schema.Json }>) {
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
  return yield* opened(yield* Effect.orDie(read.select(stored).from(tables.settings).where(at(key))));
});

const GatewayJson = {
  given: Schema.toCodecJson(GatewayInput),
  whole: Schema.toCodecJson(GatewayAccount),
  shown: Schema.toCodecJson(GatewayView),
};
const RegistrarJson = {
  given: Schema.toCodecJson(RegistrarInput),
  whole: Schema.toCodecJson(RegistrarAccount),
  shown: Schema.toCodecJson(RegistrarView),
};

const AuthorityJson = {
  given: Schema.toCodecJson(AuthorityInput),
  whole: Schema.toCodecJson(AuthorityAccount),
  shown: Schema.toCodecJson(AuthorityView),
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

/** The settings of a form together with the secrets that it left out, which stay as they are. */
const completed = Effect.fnUntraced(function* <Whole>(
  before: Effect.Success<ReturnType<typeof opened>>,
  { name }: Input,
  given: Schema.JsonObject,
  whole: Schema.Codec<Whole, Schema.Json>,
) {
  const kept = Option.match(before, { onNone: Record.empty<string, Schema.Json>, onSome: ({ settings }) => settings });
  const all = { name, settings: Record.union(kept, given, (_, value) => value) };
  const complete = yield* Schema.decodeEffect(whole)(all).pipe(
    Effect.catchTag("SchemaError", () => refuse("module_settings_incomplete")),
  );
  return yield* settingsIn(whole, complete);
});

/**
 * Seals the settings of a form. An account that is to be used is tried first:
 * one that does not work is not saved, so that nobody learns of it from a
 * customer.
 */
const save = Effect.fnUntraced(function* <Whole, E, R>(
  key: Key,
  input: Input,
  given: Schema.JsonObject,
  whole: Schema.Codec<Whole, Schema.Json>,
  {
    label,
    record,
    trial,
  }: {
    readonly record: "accessPoint" | "authority" | "gateway" | "registrar";
    readonly label: string;
    readonly trial: (settings: Schema.Json) => Effect.Effect<void, E, R>;
  },
) {
  if (input.enabled) yield* trial(yield* completed(yield* settingsOf(key), input, given, whole));
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const vault = yield* Vault;
      const before = yield* opened(yield* writer.select(stored).from(tables.settings).where(at(key)).for("update"));
      const settings = yield* completed(before, input, given, whole);
      const text = yield* Effect.orDie(Schema.encodeEffect(Settings)(settings));
      const sealed = yield* vault.seal("plugin", Redacted.make(text));
      const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ enabled: input.enabled, sealed }));
      yield* writer
        .insert(tables.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
      const { messages } = yield* officeWording;
      yield* audit({ _tag: "RecordSaved", record, name: label || messages.modules.bankTransfer });
    }),
  );
});

export const saveGateway = Effect.fn("Modules.saveGateway")(function* (input: GatewayInput) {
  const drivers = yield* Gateways;
  yield* save(`gateway:${input.name}`, input, yield* settingsIn(GatewayJson.given, input), GatewayJson.whole, {
    record: "gateway",
    label: gateways[input.name].label,
    trial: (settings) => Effect.flatMap(drivers[input.name].open(settings), ({ trial = Effect.void }) => trial),
  });
});

/** Any name will do to ask a registrar for something that changes nothing. */
const anyName = HostName.make("example.com");

export const saveRegistrar = Effect.fn("Modules.saveRegistrar")(function* (input: RegistrarInput) {
  const drivers = yield* Registrars;
  yield* save(`registrar:${input.name}`, input, yield* settingsIn(RegistrarJson.given, input), RegistrarJson.whole, {
    record: "registrar",
    label: registrars[input.name].label,
    trial: (settings) =>
      Effect.flatMap(drivers[input.name].open(settings), ({ check }) => Effect.asVoid(check([anyName]))),
  });
});

export const saveAuthority = Effect.fn("Modules.saveAuthority")(function* (input: AuthorityInput) {
  const drivers = yield* Authorities;
  yield* save(`authority:${input.name}`, input, yield* settingsIn(AuthorityJson.given, input), AuthorityJson.whole, {
    record: "authority",
    label: authorities[input.name].label,
    trial: (settings) => Effect.flatMap(drivers[input.name].open(settings), ({ trial = Effect.void }) => trial),
  });
});

export const saveAccessPoint = Effect.fn("Modules.saveAccessPoint")(function* (input: AccessPointInput) {
  const drivers = yield* AccessPoints;
  const json = AccessPointJson;
  yield* save(`accessPoint:${input.name}`, input, yield* settingsIn(json.given, input), json.whole, {
    record: "accessPoint",
    label: accessPoints[input.name].label,
    trial: (settings) => Effect.flatMap(drivers[input.name].open(settings), ({ trial }) => trial),
  });
});

/** What a form shows of a module: its secrets only by name. */
const shown = Effect.fnUntraced(function* <A, E>(
  key: Key,
  name: Input["name"],
  secrets: ReadonlyArray<string>,
  decode: (view: Schema.Json) => Effect.Effect<A, E>,
) {
  const unset = { name, enabled: false, settings: null, secrets: [] };
  const found = yield* settingsOf(key);
  if (Option.isNone(found)) return yield* Effect.orDie(decode(unset));
  const { enabled, settings } = found.value;
  const view = { name, enabled, settings, secrets: Array.filter(secrets, (secret) => Record.has(settings, secret)) };
  // What an older version stored may not fit any more. It is filled in anew then.
  return yield* decode(view).pipe(Effect.catch(() => Effect.orDie(decode(unset))));
});

/** Every processor there is, set up or not. */
export const gatewayList = Effect.forEach(GatewayName.literals, (name) =>
  shown(`gateway:${name}`, name, gateways[name].secrets, Schema.decodeEffect(GatewayJson.shown)),
).pipe(Effect.withSpan("Modules.gatewayList"));

/** The keys of Stripe say whether they move real money. */
const isTest = (settings: Schema.JsonObject): boolean =>
  settings["sandbox"] === true ||
  (Predicate.isString(settings["secretKey"]) && /^[rs]k_test_/.test(settings["secretKey"]));

/** The processors and registrars that are in use but do nothing real. */
export const inTestMode = Effect.filter(
  [
    ...Array.map(GatewayName.literals, (name) => ({ key: `gateway:${name}`, name }) as const),
    ...Array.map(RegistrarName.literals, (name) => ({ key: `registrar:${name}`, name }) as const),
  ],
  ({ key }) =>
    Effect.map(
      settingsOf(key),
      Option.exists(({ enabled, settings }) => enabled && isTest(settings)),
    ),
).pipe(Effect.map(Array.map(Struct.get("name"))), Effect.withSpan("Modules.inTestMode"));

/** Every registrar there is, set up or not. */
export const registrarList = Effect.forEach(RegistrarName.literals, (name) =>
  shown(`registrar:${name}`, name, registrars[name].secrets, Schema.decodeEffect(RegistrarJson.shown)),
).pipe(Effect.withSpan("Modules.registrarList"));

/** Every authority there is, in use or not. */
export const authorityList = Effect.forEach(AuthorityName.literals, (name) =>
  shown(`authority:${name}`, name, authorities[name].secrets, Schema.decodeEffect(AuthorityJson.shown)),
).pipe(Effect.withSpan("Modules.authorityList"));

/** Every access point there is, in use or not. */
export const accessPointList = Effect.forEach(AccessPointName.literals, (name) =>
  shown(`accessPoint:${name}`, name, accessPoints[name].secrets, Schema.decodeEffect(AccessPointJson.shown)),
).pipe(Effect.withSpan("Modules.accessPointList"));

const openGateway = Effect.fnUntraced(function* (
  name: GatewayName,
  isWanted: Predicate.Predicate<{ readonly enabled: boolean }>,
) {
  const drivers = yield* Gateways;
  const found = Option.filter(yield* settingsOf(`gateway:${name}`), isWanted);
  return Option.isSome(found) ? yield* drivers[name].open(found.value.settings) : yield* refuse("gateway_disabled");
});

/** A processor that is in use, for a new payment. */
export const gateway = Effect.fn("Modules.gateway")((name: GatewayName) => openGateway(name, Struct.get("enabled")));

/**
 * A processor that was set up, for what has begun with it: switching it off
 * ends new payments, but those under way arrive and those made can be paid back.
 */
export const formerGateway = Effect.fn("Modules.formerGateway")((name: GatewayName) =>
  openGateway(name, Function.constTrue),
);

/** A registrar that is in use. */
export const registrar = Effect.fn("Modules.registrar")(function* (name: RegistrarName) {
  const drivers = yield* Registrars;
  const found = yield* settingsInUse(`registrar:${name}`);
  return Option.isSome(found) ? yield* drivers[name].open(found.value.settings) : yield* refuse("module_unavailable");
});

const settingsInUse = (key: Key) => Effect.map(settingsOf(key), Option.filter(Struct.get("enabled")));

/** Whether an authority is asked about numbers. */
export const isAsked = (name: AuthorityName) => Effect.map(settingsInUse(`authority:${name}`), Option.isSome);

/** An authority that is in use, if it is. */
export const authority = Effect.fn("Modules.authority")(function* (name: AuthorityName) {
  const drivers = yield* Authorities;
  const found = yield* settingsInUse(`authority:${name}`);
  return yield* Effect.transposeOption(Option.map(found, ({ settings }) => drivers[name].open(settings)));
});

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

/** Writes into the log what a module was asked to do, or has told. */
export const log = (entry: Omit<typeof tables.moduleLogs.$inferInsert, "createdAt" | "id">) =>
  Database.use(({ transaction }) =>
    transaction(Writer.use((writer) => writer.insert(tables.moduleLogs).values(entry))),
  );

/**
 * Keeps in the log what a module was asked to do and how that went, with the
 * account it was about, if it was about one.
 */
export const logged =
  (module: string, action: string, request: string, customerId: CustomerId | null) =>
  <A, R>(call: Effect.Effect<A, ModuleError, R>) =>
    call.pipe(
      Effect.tapError(({ reason, detail }) =>
        log({ module, action, request, customerId, response: `${reason}: ${detail}`, failed: true }),
      ),
      Effect.tap(() => log({ module, action, request, customerId, response: "", failed: false })),
    );
