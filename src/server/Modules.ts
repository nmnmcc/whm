/**
 * The settings of registrars and payment processors, and the log of what
 * modules were asked to do. Settings hold secrets and are sealed as a whole.
 */
import { eq } from "drizzle-orm";
import { Effect, Option, Redacted, Schema } from "effect";

import { type GatewayName, gateways, type RegistrarName, registrars } from "#domain/Modules";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { Gateways } from "./modules/Gateway.ts";
import type { ModuleError } from "./modules/ModuleError.ts";
import { Registrars } from "./modules/Registrar.ts";
import { audit, first } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const Stored = Schema.Struct({ enabled: Schema.Boolean, sealed: Schema.Uint8ArrayFromBase64 });
const Settings = Schema.fromJsonString(Schema.Json);

type Key = `gateway:${GatewayName}` | `registrar:${RegistrarName}`;

/** The settings of a module, if it has any. */
export const settingsOf = Effect.fn("Modules.settingsOf")(function* (key: Key) {
  const { read } = yield* Database;
  const vault = yield* Vault;
  const row = yield* Effect.orDie(first(read.select().from(tables.settings).where(eq(tables.settings.key, key))));
  if (row === undefined) return Option.none();
  const { enabled, sealed } = yield* Effect.orDie(Schema.decodeUnknownEffect(Stored)(row.value));
  const opened = Redacted.value(yield* vault.open("plugin", sealed));
  return Option.some({ enabled, settings: yield* Effect.orDie(Schema.decodeEffect(Settings)(opened)) });
});

const save = Effect.fnUntraced(function* (
  record: "gateway" | "registrar",
  key: Key,
  label: string,
  enabled: boolean,
  settings: Schema.Json,
) {
  const writer = yield* Writer;
  const vault = yield* Vault;
  const text = yield* Effect.orDie(Schema.encodeEffect(Settings)(settings));
  const sealed = yield* vault.seal("plugin", Redacted.make(text));
  const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ enabled, sealed }));
  yield* writer
    .insert(tables.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: tables.settings.key, set: { value } });
  yield* audit({ _tag: "RecordSaved", record, name: label });
});

export const saveGateway = (name: GatewayName, enabled: boolean, settings: Schema.Json) =>
  save("gateway", `gateway:${name}`, gateways[name].label || name, enabled, settings);

export const saveRegistrar = (name: RegistrarName, enabled: boolean, settings: Schema.Json) =>
  save("registrar", `registrar:${name}`, registrars[name].label, enabled, settings);

/** A processor that is in use. */
export const gateway = Effect.fn("Modules.gateway")(function* (name: GatewayName) {
  const drivers = yield* Gateways;
  const found = yield* settingsOf(`gateway:${name}`);
  return Option.isSome(found) && found.value.enabled
    ? yield* drivers[name].open(found.value.settings)
    : yield* refuse("gateway_disabled");
});

/** A registrar that is in use. */
export const registrar = Effect.fn("Modules.registrar")(function* (name: RegistrarName) {
  const drivers = yield* Registrars;
  const found = yield* settingsOf(`registrar:${name}`);
  return Option.isSome(found) && found.value.enabled
    ? yield* drivers[name].open(found.value.settings)
    : yield* refuse("module_unavailable");
});

/** Keeps in the log what a module was asked to do and how that went. */
export const logged =
  (module: string, action: string, request: string) =>
  <A, R>(call: Effect.Effect<A, ModuleError, R>) =>
    Effect.gen(function* () {
      const { transaction } = yield* Database;
      const log = (failed: boolean, response: string) =>
        transaction(
          Writer.use((writer) =>
            writer.insert(tables.moduleLogs).values({ module, action, request, response, failed }),
          ),
        );
      return yield* call.pipe(
        Effect.tapError(({ reason, detail }) => log(true, `${reason}: ${detail}`)),
        Effect.tap(() => log(false, "")),
      );
    });
