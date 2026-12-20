/** The database of wsctl, with the memory and the cores that MariaDB has for the others. */
import { Effect, String } from "effect";
import { ChildProcess } from "effect/process";

import { databaseCores, pinned } from "../Machine.ts";
import * as Meter from "../Meter.ts";
import { ready, run } from "../Processes.ts";
import type { Database } from "../Side.ts";

const port = "5432";
const user = "wsctl";
const database = "postgres";

/** Starts it in an empty directory, in which its socket is too. */
export const start = Effect.fn("PostgreSql.start")(function* (directory: string) {
  const data = `${directory}/postgresql`;
  yield* run(
    ChildProcess.make("initdb", [
      `--pgdata=${data}`,
      `--username=${user}`,
      "--auth=trust",
      "--encoding=UTF8",
      "--locale=C.UTF-8",
    ]),
  );
  const { pid } = yield* pinned(
    databaseCores,
    [
      "postgres",
      "-D",
      data,
      "-p",
      port,
      "-c",
      "listen_addresses=",
      "-c",
      `unix_socket_directories=${directory}`,
      // As much as MariaDB has here, and enough for all records.
      "-c",
      "shared_buffers=1GB",
      "-c",
      "max_connections=400",
    ],
    // With this signal it ends without waiting until everyone has gone.
    { stdin: "ignore", stdout: "ignore", stderr: "ignore", killSignal: "SIGINT" },
  ).pipe(Effect.orDie);
  const client = [
    "--no-psqlrc",
    "--quiet",
    "--tuples-only",
    "--no-align",
    "--set=ON_ERROR_STOP=1",
    `--host=${directory}`,
    `--port=${port}`,
    `--username=${user}`,
    database,
  ];
  const version = yield* ready(run(ChildProcess.make("psql", [...client, "--command=show server_version"])));
  const one: Database = {
    title: `PostgreSQL ${String.trim(version)}`,
    meter: Meter.ofProcess(pid),
    client: (statements) => ChildProcess.make("psql", client, { stdin: statements }),
  };
  return { ...one, url: `postgres://${user}@localhost:${port}/${database}?host=${directory}` };
});
