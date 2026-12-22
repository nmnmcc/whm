/**
 * The whole database in one file, as `pg_dump` writes it in its custom format,
 * which `pg_restore` reads. These programs have to be on the machine, of the
 * version of the server or a newer one.
 */
import { Context, Effect, FileSystem, Layer, Redacted, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { type ModuleError, unreachable, unsupported } from "../modules/ModuleError.ts";
import * as Variables from "../Variables.ts";
import { announcement } from "./TableChanges.ts";

/** Removes everything, and leaves the database as `createdb` makes one. */
const clearing = `
begin;
do $$
declare
  name text;
begin
  for name in select nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema' loop
    execute format('drop schema %I cascade', name);
  end loop;
end $$;
create schema public authorization pg_database_owner;
grant usage on schema public to public;
`;

export class Dumper extends Context.Service<
  Dumper,
  {
    /** Writes the database as it is now into a file. */
    readonly dump: (file: string) => Effect.Effect<void, ModuleError>;
    /** Puts what a file has in the place of all that the database holds. If anything is wrong, nothing changes. */
    readonly restore: (file: string) => Effect.Effect<void, ModuleError>;
  }
>()("wsctl/server/database/Dumper") {
  /**
   * Works with the database of an address such as `WSCTL_DATABASE_URL`. Its
   * password goes to the programs in their environment, where nobody else on
   * the machine reads it, and not among the arguments, which everybody sees.
   */
  static readonly layerOf = (address: Redacted.Redacted) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        // The error of `new URL` has the address in it.
        const url = yield* Effect.orDie(Effect.fromNullishOr(URL.parse(Redacted.value(address))));
        const secrets = { PGPASSWORD: Redacted.make(decodeURIComponent(url.password)) };
        url.password = "";
        const database = `--dbname=${url.href}`;

        const start = (program: string, args: ReadonlyArray<string>, stdin: ChildProcess.CommandInput = "ignore") =>
          spawner
            .spawn(ChildProcess.make(program, args, { env: secrets, extendEnv: true, stdin }))
            .pipe(
              Effect.catchTag("PlatformError", ({ message }) =>
                unsupported(`${program} cannot be started: ${message}`),
              ),
            );
        type Running = Effect.Success<ReturnType<typeof start>>;
        /** Waits until a program has ended well. */
        const ended = Effect.fnUntraced(function* (program: string, running: Running) {
          const [said, code] = yield* Effect.orDie(
            Effect.all([Stream.mkString(Stream.decodeText(running.stderr)), running.exitCode], { concurrency: 2 }),
          );
          yield* code === 0 ? Effect.void : unreachable(`${program} ended with ${code}: ${said}`);
        });

        return Dumper.of({
          dump: Effect.fn("Dumper.dump")(function* (file) {
            const args = ["--format=custom", "--no-owner", `--file=${file}`, database];
            yield* ended("pg_dump", yield* start("pg_dump", args));
            // It holds everything, also where the directory is open to others.
            yield* Effect.orDie(files.chmod(file, 0o600));
          }, Effect.scoped),
          restore: Effect.fn("Dumper.restore")(function* (file) {
            const reading = yield* start("pg_restore", ["--no-owner", "--file=-", file]);
            // What was read only counts once all of it was. Without this end, `psql` changes nothing.
            const end = Effect.map(reading.exitCode, (code) =>
              Stream.make(code === 0 ? `\n${announcement};\ncommit;\n` : "\nrollback;\n"),
            );
            const script = Stream.concat(
              Stream.encodeText(Stream.make(clearing)),
              Stream.concat(reading.stdout, Stream.encodeText(Stream.unwrap(end))),
            );
            const writing = yield* start(
              "psql",
              ["--no-psqlrc", "--quiet", "--set=ON_ERROR_STOP=1", "--output=/dev/null", database],
              script,
            );
            yield* Effect.all([ended("psql", writing), ended("pg_restore", reading)], { concurrency: 2 });
          }, Effect.scoped),
        });
      }),
    );

  static readonly layer = Layer.unwrap(Effect.map(Variables.databaseUrl.config, Dumper.layerOf));
}
