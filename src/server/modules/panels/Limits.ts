/**
 * What the options of an account limit besides its plan, read from what they
 * tell the panel. Sizes are in megabytes here, as panels count them, a limit
 * that is none is null, and what may or may not be done is true or false.
 */
import { Array, Effect, Option, Record, String } from "effect";

import { isLimit, type Limit, limits } from "#domain/Modules";

import type { ModuleError } from "../ModuleError.ts";
import { refused } from "../ModuleError.ts";

export type Limits = Readonly<Partial<Record<Limit, number | boolean | null>>>;

const switches: Readonly<Record<string, boolean>> = { "1": true, on: true, "0": false, off: false };

/** A limit as an option tells it, if it can be read. */
const read = (unit: (typeof limits)[Limit], text: string): Option.Option<number | boolean | null> => {
  const said = String.toLowerCase(String.trim(text));
  if (unit === "switch") return Record.get(switches, said);
  if (said === "unlimited") return Option.some(null);
  const amount = Number(said);
  if (said === "" || !Number.isFinite(amount) || amount < 0) return Option.none();
  if (unit === "gigabytes") return Option.some(Math.round(amount * 1024));
  return Number.isInteger(amount) ? Option.some(amount) : Option.none();
};

const isLimited = (entry: readonly [string, string]): entry is readonly [Limit, string] =>
  isLimit(entry[0]) && String.isNonEmpty(entry[1]);

/** The limits that the options of an account set. One that cannot be read is refused, as a panel would guess. */
export const limitsOf = (options: Readonly<Record<string, string>>): Effect.Effect<Limits, ModuleError> =>
  Effect.map(
    Effect.forEach(Array.filter(Record.toEntries(options), isLimited), ([name, text]) =>
      Option.match(read(limits[name], text), {
        onNone: () =>
          refused(
            limits[name] === "switch"
              ? `The option ${name} says ${text}, where the panel needs 1 or 0.`
              : `The option ${name} says ${text}, where the panel needs a number or unlimited.`,
          ),
        onSome: (value) => Effect.succeed([name, value] as const),
      }),
    ),
    Record.fromEntries,
  );
