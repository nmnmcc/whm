/**
 * The whole of wsctl as an operator has it: the program, what is built for browsers, and a database with the sample in
 * it.
 */
import { NodeServices } from "@effect/platform-node";
import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { Cause, Config, Context, Effect, Layer, Schedule, Stream, String } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { SqlClient } from "effect/sql";

import { password } from "#demo/Browser";
import { furnish, staffEmail } from "#demo/Sample";

import * as TestDatabase from "../support/database.ts";

/**
 * A dispute about the first payment of the sample. Only a payment provider tells of one, which the sample has none of, so
 * it is written as wsctl would have written it.
 */
const disputed = (name: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO disputes (customer_id, transaction_id, gateway, reference, amount, reason, state, due_by)
      SELECT customer_id, id, 'stripe', 'du_sample', amount, 'product_not_received', 'answer', now() + interval '7 days'
      FROM transactions WHERE amount > 0 ORDER BY id LIMIT 1`;
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- The database is known only here, and nothing else writes to it.
  }).pipe(Effect.provide(TestDatabase.layerOf(name)));

const program = (
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
  options: Pick<ChildProcess.CommandOptions, "stdin"> = {},
) =>
  ChildProcess.make("node", ["src/main.ts", ...args], {
    ...options,
    env,
    extendEnv: true,
    stdout: "ignore",
    stderr: "inherit",
  });

/** A port that nothing listens on: the system has just given it to a server that is closed again. */
const freePort = Effect.scoped(
  Effect.gen(function* () {
    const { address } = yield* NodeSocketServer.make({ port: 0, host: "127.0.0.1" });
    return yield* address._tag === "InetAddressV4"
      ? Effect.succeed(String.String(address.port))
      : Effect.fail(new Cause.IllegalArgumentError("The system gave no port"));
  }),
);

/**
 * Has the installation ask nobody by itself, before it runs: no test reaches GitHub or the European Central Bank,
 * nor the servers and the hosted domains of the sample, whose names are only examples.
 */
const quiet = (database: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const sql = Context.get(yield* Layer.build(TestDatabase.layerOf(database)), SqlClient.SqlClient);
      // The rules that are not in the row have their usual value.
      yield* sql`insert into settings (key, value)
        values ('settings', '{"askForReleases":false,"watchServers":false,"lookAtHostedDomains":false,"ratesDaily":false}')
        on conflict (key) do update set value = settings.value || excluded.value`;
    }),
  );

/** It is below a path of its host, so that whatever forgets about that is found. */
export const path = "/billing";

export class Installation extends Context.Service<
  Installation,
  {
    readonly url: string;
    /** Has the program make a link for an administrator to choose a password, as an operator does on the machine. */
    readonly recover: (email: string) => Effect.Effect<string>;
  }
>()("wsctl/test/Installation") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const finished = (command: ChildProcess.Command) =>
        Effect.filterOrFail(
          spawner.exitCode(command),
          (code) => code === 0,
          (code) => new Cause.IllegalArgumentError(`A command ended with ${code}`),
        );
      const name = yield* TestDatabase.copy;
      const database = new URL(yield* Config.String("WSCTL_TEST_DATABASE_URL"));
      database.pathname = name;
      const port = yield* freePort;
      const url = `http://localhost:${port}${path}`;
      const env = {
        WSCTL_DATABASE_URL: database.href,
        WSCTL_URL: url,
        WSCTL_PORT: port,
        WSCTL_ADMIN_PASSWORD: password,
        // Its mails go to its log, whichever mail server runs beside the tests.
        WSCTL_SMTP_HOST: undefined,
      };
      yield* finished(ChildProcess.make("pnpm", ["build"], { stdout: "ignore", stderr: "inherit" }));
      yield* finished(
        program(
          [
            "install",
            "--company=Aoi Hosting",
            "--country=JP",
            "--language=en",
            "--time-zone=Asia/Tokyo",
            "--currency=EUR",
            "--name=Ada",
            `--email=${staffEmail}`,
          ],
          env,
        ),
      );
      yield* quiet(name);
      yield* program(["serve"], env);
      const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
      yield* client.get(`${url}/healthz`).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 100 }));
      const letters = yield* furnish(url);
      yield* disputed(name);
      const encoder = new TextEncoder();
      yield* Effect.forEach(letters, (letter) =>
        finished(program(["receive"], env, { stdin: Stream.succeed(encoder.encode(letter)) })),
      );
      // What the program says is the answer, so it is not ignored as with the others.
      const recover = (email: string) =>
        Effect.orDie(
          spawner.string(ChildProcess.make("node", ["src/main.ts", "recover", email], { env, extendEnv: true })),
        );
      return Installation.of({ url, recover });
    }),
  ).pipe(Layer.provide([NodeServices.layer, FetchHttpClient.layer, TestDatabase.copying]));
}
