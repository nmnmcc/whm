/** whm, as its README tells operators to run it: from its sources, with one process for each core. */
import { Array, Config, Effect, Fiber, FileSystem, Option, Stream, String } from "effect";
import { ChildProcess } from "effect/process";

import { password } from "#demo/Browser";
import { furnish, staffEmail } from "#demo/Sample";

import packageJson from "../../package.json" with { type: "json" };
import { pinned, programCores } from "../Machine.ts";
import * as Meter from "../Meter.ts";
import { answering, run } from "../Processes.ts";
import { emailOf, firstInvoice, numberOf, type Pages, type Running, type Side } from "../Side.ts";
import { Spoiled } from "../Spoiled.ts";
import * as PostgreSql from "./PostgreSql.ts";

const root = `${import.meta.dirname}/../..`;

/** The ID of a record, as the function in `seed.sql` makes it. */
const idOf = (record: number) => `01900000-0000-7000-8000-${String.padStart(12, "0")(record.toString(16))}`;

const pages: Pages = {
  front: { path: "/", about: "Welcome to Example Hosting" },
  signIn: { path: "/login", about: `type="password"` },
  store: { path: "/store", about: "Starter" },
  home: (customer) => ({ path: "/", about: `site${customer}-1.example` }),
  invoices: (customer) => ({ path: "/invoices", about: numberOf(firstInvoice(customer)) }),
  invoice: (customer) => ({
    path: `/invoices/${idOf(firstInvoice(customer))}`,
    about: numberOf(firstInvoice(customer)),
  }),
  customers: { path: "/admin/customers", about: emailOf(10_000) },
  customer: (customer) => ({ path: `/admin/customers/${idOf(customer)}`, about: emailOf(customer) }),
  customerInApi: (customer) => ({ path: `/api/staff/customers/${idOf(customer)}`, about: emailOf(customer) }),
};

const firstPort = 8100;

const start = Effect.fn("Whm.start")(function* (cores) {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "whm-bench-" }));
  const { url: databaseUrl, ...database } = yield* PostgreSql.start(directory);
  yield* run(ChildProcess.make("pnpm", ["build"], { cwd: root }));

  // Of what is set outside only the fonts are taken over. A mail server, for example, would change what is measured.
  const { fonts, path } = yield* Effect.orDie(
    Config.all({ path: Config.String("PATH"), fonts: Config.option(Config.String("WHM_FONTS")) }),
  );
  const program = (core: number) => {
    const port = firstPort + core;
    const url = `http://localhost:${port}`;
    const options: ChildProcess.CommandOptions = {
      cwd: root,
      env: {
        PATH: path,
        WHM_FONTS: Option.getOrUndefined(fonts),
        WHM_DATABASE_URL: databaseUrl,
        WHM_SECRET_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
        WHM_URL: url,
        WHM_PORT: `${port}`,
        WHM_DATA_DIR: directory,
        WHM_ADMIN_PASSWORD: password,
      },
    };
    const whm = (args: ReadonlyArray<string>, more?: ChildProcess.CommandOptions) =>
      pinned(core, ["node", "src/main.ts", ...args], { ...options, ...more });
    const serving = Effect.gen(function* () {
      const log = `${directory}/${port}.log`;
      const { all, exitCode, pid } = yield* Effect.orDie(whm(["serve"], { stdin: "ignore" }));
      const ended = yield* Effect.gen(function* () {
        yield* Stream.run(all, fs.sink(log));
        const code = yield* exitCode;
        return yield* new Spoiled({ reason: `whm ended with ${code}:\n${yield* fs.readFileString(log)}` });
      }).pipe(Effect.catchTag("PlatformError", Effect.die), Effect.forkScoped);
      yield* Effect.raceFirst(answering(`${url}/healthz`), Fiber.join(ended));
      return { url, meter: Meter.ofProcess(pid) };
    });
    return { whm, serving };
  };

  const { serving, whm } = program(0);
  yield* run(
    whm([
      "install",
      "--company=Example Hosting",
      "--country=DE",
      "--language=en",
      "--time-zone=UTC",
      "--currency=EUR",
      "--name=Ada",
      `--email=${staffEmail}`,
    ]),
  );
  yield* serving.pipe(
    Effect.flatMap(({ url }) => Effect.orDie(furnish(url))),
    Effect.scoped,
  );
  yield* run(database.client(fs.stream(`${import.meta.dirname}/seed.sql`)));

  const processes = yield* Effect.forEach(programCores(cores), (core) => program(core).serving);
  const running: Running = {
    urls: Array.map(processes, ({ url }) => url),
    version: packageJson.version,
    runtime: `Node.js ${process.versions.node}`,
    meter: Meter.together(Array.map(processes, ({ meter }) => meter)),
    database,
    pages,
    customer: (customer) => ({ cookie: `__Host-whm-customer=bench-${customer}` }),
    staff: { cookie: "__Host-whm-staff=bench-staff" },
    program: { authorization: "Bearer bench" },
    change: (customer) => `update invoices set notes = notes || '' where id = '${idOf(firstInvoice(customer))}';`,
  };
  return running;
}) satisfies Side["start"];

export const whm: Side = { name: "whm", needs: ["pnpm", "initdb", "postgres", "psql"], start };
