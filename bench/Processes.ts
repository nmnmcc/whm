/** Runs other programs to their end, and waits for those that serve. */
import { Effect, Schedule, Stream, String } from "effect";
import { HttpClient } from "effect/http";
import type { PlatformError } from "effect/PlatformError";
import { type ChildProcess, CommandLine } from "effect/process";

import type { Headers } from "./Side.ts";
import { Spoiled } from "./Spoiled.ts";

const text = (output: Stream.Stream<Uint8Array, PlatformError>) => Stream.mkString(Stream.decodeText(output));

/** Runs a command to its end, and answers what it printed. */
export const run = (command: ChildProcess.StandardCommand) =>
  Effect.gen(function* () {
    const { exitCode, stderr, stdout } = yield* command;
    const [printed, complaints, code] = yield* Effect.all([text(stdout), text(stderr), exitCode], {
      concurrency: "unbounded",
    });
    if (code === 0) return String.trim(printed);
    const line = CommandLine.display([command.command, ...command.args]);
    return yield* new Spoiled({ reason: `${line}\nended with ${code}.\n${printed}${complaints}` });
  }).pipe(Effect.scoped, Effect.catchTag("PlatformError", Effect.die));

const often = { schedule: Schedule.spaced("200 millis"), times: 300 };

/** Waits until a server does what it is there for. */
export const ready = <A, E, R>(attempt: Effect.Effect<A, E, R>) => Effect.retry(attempt, often);

/** Waits until a page is there. */
export const answering = (url: string, headers: Headers = {}) =>
  HttpClient.HttpClient.use((client) => HttpClient.filterStatusOk(client).get(url, { headers })).pipe(
    ready,
    Effect.mapError(({ message }) => new Spoiled({ reason: `Nothing answers at ${url}: ${message}` })),
  );
