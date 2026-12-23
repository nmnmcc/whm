/** The commands that take an installation to the version of wsctl that they come with, and back to the one before. */
import { Console, Effect, Option, Path } from "effect";
import { Command, Flag, Prompt } from "effect/cli";

import * as Variables from "#server/Variables";
import * as Versions from "#server/Versions";

import { format } from "./Answering.ts";
import { codes, Ended } from "./Ending.ts";

const placeOf = Effect.fnUntraced(function* (backup: string) {
  const path = yield* Path.Path;
  return path.join(yield* Variables.dataDirectory.config, "backups", backup);
});

const forgotten = Flag.String("forget").pipe(
  Flag.withDescription(
    "A module whose plugin is gone for good. What is kept of it is forgotten, such as the payment methods of customers. Can be given several times",
  ),
  Flag.atLeast(0),
);

export const migrate = Command.make("migrate", { forgotten }, ({ forgotten: named }) =>
  Effect.flatMap(
    Versions.upgrade(named),
    Option.match({
      onNone: () => Effect.void,
      onSome: ({ backup, from, to }) =>
        Effect.flatMap(placeOf(backup), (place) =>
          Console.log(
            `The tables are up to date for wsctl ${to}. What was there before is in ${place}, and \`wsctl rollback\` goes back to ${from ?? "it"}.`,
          ),
        ),
    }),
  ),
).pipe(
  Command.withDescription(
    "Bring the database up to date, with a backup before, as is needed before each new version of wsctl or of a plugin is served",
  ),
);

const yes = Flag.Boolean("yes").pipe(Flag.withDescription("Do not ask first"), Flag.withDefault(false));

export const rollback = Command.make("rollback", { yes }, (asked) =>
  Effect.gen(function* () {
    const { at, backup, of, to } = yield* Versions.wayBack;
    const { instantWithZone } = yield* format;
    const before = to === null ? "the version before" : `wsctl ${to}`;
    const start = to === of ? "Start it now with the plugins of then." : "Start that version now.";
    const isMeant =
      asked.yes ||
      (yield* Prompt.run(
        Prompt.Confirm({
          message: `Go back to ${before}? Whatever was done since ${instantWithZone(at)} is not in its data.`,
        }),
      ));
    yield* isMeant ? Effect.void : new Ended({ code: codes.refused, says: "Nothing was changed." });
    const replaced = yield* Versions.goBack(backup);
    yield* Console.log(
      `The data is that of ${before} again, as of ${instantWithZone(at)}. ${start}\nWhat was there until now is kept in ${yield* placeOf(replaced)}.`,
    );
  }),
).pipe(Command.withDescription("Go back to the version before the last update, with the data of the moment before it"));
