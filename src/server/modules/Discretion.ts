/**
 * Keeps secrets out of what went wrong. Other systems repeat what they were
 * sent, such as a password that they do not like, and staff read their words
 * in lists, mails and the log. Every driver is behind this, so that none has
 * to know which of its answers do so.
 */
import { Array, Effect, Order, Predicate, Record, Redacted, Schema, String } from "effect";

import { ModuleError, refused } from "./ModuleError.ts";

const veil = "••••••••";

/** Whether something only holds other things, and is not one itself, such as a moment or a file. */
const isPlain = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Predicate.isObject(value) && Object.getPrototypeOf(value) === Object.prototype;

/** All secrets in what a driver is given, however deep. */
const secretsIn = (value: unknown): ReadonlyArray<string> => {
  if (Redacted.isRedacted(value)) {
    const secret = Redacted.value(value);
    return Predicate.isString(secret) && secret !== "" ? [secret] : [];
  }
  if (Array.isArray(value)) return Array.flatMap(value, secretsIn);
  return isPlain(value) ? Array.flatMap(Record.values(value), secretsIn) : [];
};

const longestFirst = Order.flip(Order.mapInput(Order.Number, String.length));

/** A text without the secrets of whoever may have been told them. One may be a part of another. */
export const without = (known: unknown, text: string): string =>
  Array.reduce(Array.sort(secretsIn(known), longestFirst), text, (clean, secret) =>
    String.replaceAll(secret, veil)(clean),
  );

/** A driver fails with nothing else, as the types of all drivers say. */
const isCall = (value: unknown): value is Effect.Effect<unknown, ModuleError> => Effect.isEffect(value);

const discreetly = (call: Effect.Effect<unknown, ModuleError>, known: unknown) =>
  Effect.mapError(
    call,
    ({ certificate, detail, reason }) =>
      new ModuleError({ reason, detail: without(known, detail), ...(certificate !== undefined && { certificate }) }),
  );

/** The same driver, with each of its calls as `around` makes it, which learns what the call was given. */
export const surrounded = <Driver extends object>(
  driver: Driver,
  around: (
    call: Effect.Effect<unknown, ModuleError>,
    given: ReadonlyArray<unknown>,
  ) => Effect.Effect<unknown, ModuleError>,
): Driver =>
  new Proxy(driver, {
    get: (target, name) => {
      const member: unknown = Reflect.get(target, name);
      if (isCall(member)) return around(member, []);
      if (Predicate.isFunction(member)) {
        return (...given: ReadonlyArray<unknown>) => {
          const result: unknown = Reflect.apply(member, undefined, given);
          return isCall(result) ? around(result, given) : result;
        };
      }
      return isPlain(member) ? surrounded(member, around) : member;
    },
  });

/** The same driver, whose failures repeat nothing secret: neither of `known` nor of what a function of it is given. */
export const discreet = <Driver extends object>(driver: Driver, known: unknown = null): Driver =>
  surrounded(driver, (call, given) => discreetly(call, [known, given]));

/** Reads the settings of a driver. An error of a schema names what is wrong, and never repeats a value. */
export const settingsIn = <S extends Schema.Constraint>(schema: S, settings: Schema.Json) =>
  Schema.decodeEffect(Schema.toCodecJson(schema))(settings).pipe(
    Effect.catchTag("SchemaError", (error) => refused(`The settings are incomplete: ${error.message}`)),
  );
