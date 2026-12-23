/**
 * How a command ends that could not do its work: with a plain line that says what to do, and with a code for programs.
 * What stands behind a mistake of wsctl itself is only shown to whoever asks for it.
 */
import {
  Array,
  Cause,
  Config,
  Console,
  Data,
  Effect,
  Exit,
  Layer,
  Logger,
  Option,
  Predicate,
  Runtime,
  Schema,
  String,
  Struct,
} from "effect";
import { CliError, CliOutput, TerminalCapabilities } from "effect/cli";
import { HttpServerError } from "effect/http";

import { Refused } from "#domain/Errors";
import type { Check } from "#domain/Health";
import { catalogs } from "#localization/Catalogs";
import { refusalText } from "#localization/Refusals";
import { complaintOf } from "#server/database/Database";
import { ModuleError } from "#server/modules/ModuleError";
import { StillNeeded } from "#server/plugins/Enrolment";
import { Unready } from "#server/Requirements";
import { NoWayBack, Unchanged } from "#server/Versions";

/** Those above 60 are of `sysexits.h`, so that systemd and mail servers know them as well. */
export const codes = {
  /** Everything runs, but there is something to look at, such as a task of the daily work that has failed. */
  attention: 1,
  /** The command was typed wrong. */
  usage: 64,
  /** What was asked for is not possible. */
  refused: 65,
  /** The database does not answer, or something else listens where wsctl should. */
  unavailable: 69,
  /** Something went wrong in wsctl itself. */
  mistake: 70,
  /** Something is missing or set up wrong, and stays so until somebody changes it. */
  configuration: 78,
  /** Whoever runs the command has left at a question, as with Ctrl+C anywhere else. */
  left: 130,
} as const;

/** Ends a command with a code, and with what there is to say, unless that was said already. */
export class Ended extends Data.TaggedError("Ended")<{ readonly code: number; readonly says?: string }> {
  override readonly [Runtime.errorExitCode] = this.code;
  override readonly [Runtime.errorReported] = false;
}

/** The code for what is missing. A database may be back in a moment, so whoever waits for it can try again. */
export const codeOf = (lacks: ReadonlyArray<Check>): number =>
  Array.every(lacks, ({ name }) => name === "DatabaseSilent") ? codes.unavailable : codes.configuration;

/** What an error says, whatever it is. */
const messageOf = (error: unknown): string =>
  Option.match(Array.head(Cause.prettyErrors(Cause.fail(error))), {
    onNone: () => "",
    onSome: ({ message }) => message,
  });

/** Why a version could not be changed: in the words of PostgreSQL or of its programs, if it was them. */
const reasonOf = (cause: Cause.Cause<unknown>): string => {
  const error = Cause.squash(cause);
  const whole = Schema.is(ModuleError)(error)
    ? error.detail
    : Option.getOrElse(complaintOf(error), () => messageOf(error));
  return String.trim(String.replaceAll(/\s*\n\s*/g, " ")(whole));
};

/** What somebody can do something about, or nothing if it is a mistake of wsctl. */
const knownEnd = (error: unknown): Option.Option<Ended> => {
  if (error instanceof Ended) return Option.some(error);
  if (error instanceof Unready) {
    const { lacks } = error;
    return Option.some(
      new Ended({ code: codeOf(lacks), says: Array.join(Array.map(lacks, Struct.get("says")), "\n") }),
    );
  }
  if (Schema.is(Refused)(error)) {
    return Option.some(new Ended({ code: codes.refused, says: refusalText(error, catalogs.en) }));
  }
  if (error instanceof HttpServerError.ServeError) {
    return Option.some(
      new Ended({
        code: codes.unavailable,
        says: `wsctl cannot listen (${messageOf(error.cause)}). Stop what listens there, or change WSCTL_HOST or WSCTL_PORT.`,
      }),
    );
  }
  if (error instanceof Unchanged) {
    const why = Cause.squash(error.cause);
    if (why instanceof StillNeeded) {
      return Option.some(new Ended({ code: codes.configuration, says: `${why.message}\nEverything is as it was.` }));
    }
    return Option.some(
      new Ended({
        code: codes.mistake,
        says: `wsctl could not be brought to ${error.to}: ${reasonOf(error.cause)}\nEverything is as it was. The option --log-level debug shows more.`,
      }),
    );
  }
  if (error instanceof NoWayBack) {
    return Option.some(
      new Ended({
        code: codes.refused,
        says:
          error.backup === null
            ? "There was no version before this one, so there is no way back."
            : `The backup ${error.backup} is not in WSCTL_DATA_DIR any more, so there is no way back but another backup.`,
      }),
    );
  }
  if (error instanceof Config.ConfigError) {
    return Option.some(
      new Ended({
        code: codes.configuration,
        says: `A variable cannot be used as it is: ${String.replaceAll(/\s*\n\s*/g, " ")(error.message)}`,
      }),
    );
  }
  return Option.none();
};

const mistake = (error: unknown) =>
  new Ended({
    code: codes.mistake,
    says: `wsctl has made a mistake: ${Array.headNonEmpty(String.split(messageOf(error), "\n"))}. The option --log-level debug shows where.`,
  });

/** Whether something went wrong in wsctl itself, of which only a log can tell more. */
export const isMistake = (cause: Cause.Cause<unknown>): boolean => Option.isNone(knownEnd(Cause.squash(cause)));

/** Whether `Command.run` has said it: how a command is written, or an error that has words of its own for people. */
const isSaid = (error: unknown): boolean =>
  CliError.isCliError(error) || (Predicate.isObject(error) && CliError.getUserMessage(error) !== undefined);

/** Says in a line how a command ended, if it did not end well. */
export const plainly = <A, E, R>(command: Effect.Effect<A, E, R>) =>
  Effect.catchCause(command, (cause): Effect.Effect<never, E | Ended> => {
    const error = Cause.squash(cause);
    if (Schema.is(CliError.ShowHelp)(error) && Array.isReadonlyArrayNonEmpty(error.errors)) {
      return Effect.fail(new Ended({ code: codes.usage }));
    }
    if (isSaid(error)) return Effect.failCause(cause);
    const end = Option.getOrElse(knownEnd(error), () => mistake(error));
    return Effect.andThen(end.says === undefined ? Effect.void : Console.error(end.says), Effect.fail(end));
  });

/** What stands behind an end, for whoever asks for it with `--log-level debug`. */
export const traces = Layer.effectDiscard(
  Effect.addFinalizer(
    Exit.match({
      onFailure: (cause) => Effect.provideService(Effect.logDebug(cause), Logger.LogToStderr, true),
      onSuccess: () => Effect.void,
    }),
  ),
);

const guess = (suggestions: ReadonlyArray<string>): string =>
  Option.match(Array.head(suggestions), { onNone: () => "", onSome: (nearest) => ` Did you mean ${nearest}?` });

const typedWrong = (error: CliError.NonShowHelpErrors): string => {
  switch (error._tag) {
    case "UnknownSubcommand":
      return `There is no command ${error.subcommand}.${guess(error.suggestions)}`;
    case "UnrecognizedOption":
      return `There is no option ${error.option}.${guess(error.suggestions)}`;
    default:
      return `${String.replaceAll(/\s*\n\s*/g, " ")(error.message)}.`;
  }
};

const presenter = CliOutput.layerPresenter({
  present: (event) =>
    event._tag === "InvalidInvocation"
      ? Console.error(
          Array.join(
            [...Array.map(event.errors, typedWrong), `See \`${Array.join(event.commandPath, " ")} --help\`.`],
            " ",
          ),
        )
      : CliOutput.defaultPresenter.present(event),
});

/** Mail servers send on what an error says for people, so nothing stands before it. */
const formatter = Layer.effect(
  CliOutput.Formatter,
  Effect.map(TerminalCapabilities.TerminalCapabilities, ({ canColor }) =>
    Struct.assign(CliOutput.defaultFormatter({ colors: canColor }), {
      formatError: ({ message }: CliError.CliError) => message,
    }),
  ),
);

/** What was typed wrong is said in a line as well, and not with the whole help. */
export const layer = Layer.merge(presenter, formatter);
