/**
 * The whole database in one file, as `pg_dump` writes it in its custom format,
 * which `pg_restore` reads. The program has to be on the machine, of the
 * version of the server or a newer one.
 */
import { Context, Effect, FileSystem, Layer, Path, Redacted, type Scope, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { type ModuleError, unreachable, unsupported } from "../modules/ModuleError.ts";
import * as Variables from "../Variables.ts";

export interface Dump {
  /** In bytes, as an archive has to say before what it holds. */
  readonly size: number;
  readonly content: Stream.Stream<Uint8Array>;
}

export class Dumper extends Context.Service<
  Dumper,
  {
    /** The database as it is now. Its file is there until the scope closes. */
    readonly dump: Effect.Effect<Dump, ModuleError, Scope.Scope>;
  }
>()("wsctl/server/database/Dumper") {
  /**
   * Dumps the database of an address such as `WSCTL_DATABASE_URL`. Its
   * password goes to `pg_dump` in its environment, where nobody else on the
   * machine reads it, and not among the arguments, which everybody sees.
   */
  static readonly layerOf = (address: Redacted.Redacted) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        // The error of `new URL` has the address in it.
        const url = yield* Effect.orDie(Effect.fromNullishOr(URL.parse(Redacted.value(address))));
        const password = Redacted.make(decodeURIComponent(url.password));
        url.password = "";
        return Dumper.of({
          dump: Effect.gen(function* () {
            const file = path.join(yield* Effect.orDie(files.makeTempDirectoryScoped()), "database.dump");
            const running = yield* ChildProcess.make(
              "pg_dump",
              ["--format=custom", "--no-owner", `--file=${file}`, `--dbname=${url.href}`],
              { env: { PGPASSWORD: password }, extendEnv: true },
            ).pipe(
              Effect.catchTag("PlatformError", ({ message }) => unsupported(`pg_dump cannot be started: ${message}`)),
            );
            const [said, code] = yield* Effect.orDie(
              Effect.all([Stream.mkString(Stream.decodeText(running.stderr)), running.exitCode], { concurrency: 2 }),
            );
            if (code !== 0) return yield* unreachable(`pg_dump ended with ${code}: ${said}`);
            const { size } = yield* Effect.orDie(files.stat(file));
            return { size: Number(size), content: Stream.orDie(files.stream(file)) };
          }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)),
        });
      }),
    );

  static readonly layer = Layer.unwrap(Effect.map(Variables.databaseUrl.config, Dumper.layerOf));
}
