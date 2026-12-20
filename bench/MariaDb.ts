/** The database of the two PHP systems. */
import { Effect, String } from "effect";

import * as Containers from "./Containers.ts";
import { databaseCores } from "./Machine.ts";
import { ready, run } from "./Processes.ts";
import type { Database } from "./Side.ts";

const version = "11.8";
const image = `mariadb:${version}@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8`;

/** How the programs reach it. */
export const access = { host: "127.0.0.1", port: "3399", user: "bench", password: "bench" };

/** Starts it with an empty database. */
export const start = Effect.fn("MariaDb.start")(function* (database: string) {
  const { command, meter, reading } = yield* Containers.start("mariadb", {
    image,
    cores: databaseCores,
    environment: {
      MARIADB_RANDOM_ROOT_PASSWORD: "1",
      MARIADB_DATABASE: database,
      MARIADB_USER: access.user,
      MARIADB_PASSWORD: access.password,
    },
    command: [
      `--bind-address=${access.host}`,
      `--port=${access.port}`,
      // As much as PostgreSQL has here, and enough for all records.
      "--innodb-buffer-pool-size=1G",
      "--max-connections=400",
    ],
  });
  const client = [
    "mariadb",
    `--host=${access.host}`,
    `--port=${access.port}`,
    `--user=${access.user}`,
    `--password=${access.password}`,
    "--skip-column-names",
    database,
  ];
  const found = yield* ready(run(command([...client, "--execute=select version()"])));
  const one: Database = {
    title: `MariaDB ${String.replace(/-.*$/u, "")(found)}`,
    meter,
    client: (statements) => reading(statements, client),
  };
  return one;
});
