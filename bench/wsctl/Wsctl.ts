/** wsctl, as its README tells operators to run it: from its sources, with one process for each core. */
import { Array, Config, Effect, Fiber, FileSystem, Option, Stream, String } from "effect";
import { ChildProcess } from "effect/process";

import { password } from "#demo/Browser";
import { staffEmail } from "#demo/Sample";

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

/** The records that are copied from those of the sample, so that they are as many as the other systems have. */
export const records = `${import.meta.dirname}/seed.sql`;

/** The pages that are asked for, of a company with this name. */
export const pagesOf = (company: string): Pages => ({
  front: { path: "/", about: `<h1>${company}</h1>` },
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
});

/** What a browser or a program sends to be known as whom the records have signed in. */
export const signedIn = {
  customer: (customer: number) => ({ cookie: `__Host-wsctl-customer=bench-${customer}` }),
  staff: { cookie: "__Host-wsctl-staff=bench-staff" },
  // A key as wsctl makes them, of which `seed.sql` has the digest.
  program: { authorization: "Bearer wsctl_benchmarkbenchmarkbenchmarkbenchmarkbenchma0dTpbc" },
};

/** Changes an invoice, so that nothing about it may be kept. */
export const change = (customer: number) =>
  `update invoices set notes = notes || '' where id = '${idOf(firstInvoice(customer))}';`;

const company = "Example Hosting";

const firstPort = 8100;

const start = Effect.fn("Wsctl.start")(function* (cores) {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* Effect.orDie(fs.makeTempDirectoryScoped({ prefix: "wsctl-bench-" }));
  const { url: databaseUrl, ...database } = yield* PostgreSql.start(directory);
  yield* run(ChildProcess.make("pnpm", ["build"], { cwd: root }));

  // Of what is set outside only the fonts are taken over. A mail server, for example, would change what is measured.
  const { fonts, path } = yield* Effect.orDie(
    Config.all({ path: Config.String("PATH"), fonts: Config.option(Config.String("WSCTL_FONTS")) }),
  );
  const program = (core: number) => {
    const port = firstPort + core;
    const url = `http://localhost:${port}`;
    const options: ChildProcess.CommandOptions = {
      cwd: root,
      env: {
        PATH: path,
        WSCTL_FONTS: Option.getOrUndefined(fonts),
        WSCTL_DATABASE_URL: databaseUrl,
        WSCTL_SECRET_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
        WSCTL_URL: url,
        WSCTL_PORT: `${port}`,
        WSCTL_DATA_DIR: directory,
        WSCTL_ADMIN_PASSWORD: password,
      },
    };
    const wsctl = (args: ReadonlyArray<string>, more?: ChildProcess.CommandOptions) =>
      pinned(core, ["node", "src/main.ts", ...args], { ...options, ...more });
    const furnish = pinned(core, ["node", "src/demo/furnish.ts", url], options);
    const serving = Effect.gen(function* () {
      const log = `${directory}/${port}.log`;
      const { all, exitCode, pid } = yield* Effect.orDie(wsctl(["serve"], { stdin: "ignore" }));
      const ended = yield* Effect.gen(function* () {
        yield* Stream.run(all, fs.sink(log));
        const code = yield* exitCode;
        return yield* new Spoiled({ reason: `wsctl ended with ${code}:\n${yield* fs.readFileString(log)}` });
      }).pipe(Effect.catchTag("PlatformError", Effect.die), Effect.forkScoped);
      yield* Effect.raceFirst(answering(`${url}/healthz`), Fiber.join(ended));
      return { url, meter: Meter.ofProcess(pid) };
    });
    return { wsctl, furnish, serving };
  };

  const { furnish, serving, wsctl } = program(0);
  yield* run(
    wsctl([
      "install",
      `--company=${company}`,
      "--country=DE",
      "--language=en",
      "--time-zone=UTC",
      "--currency=EUR",
      "--name=Ada",
      `--email=${staffEmail}`,
    ]),
  );
  yield* Effect.scoped(Effect.andThen(serving, run(furnish)));
  yield* run(database.client(fs.stream(records)));

  const processes = yield* Effect.forEach(programCores(cores), (core) => program(core).serving);
  const running: Running = {
    urls: Array.map(processes, ({ url }) => url),
    version: packageJson.version,
    runtime: `Node.js ${process.versions.node}`,
    meter: Meter.together(Array.map(processes, ({ meter }) => meter)),
    database,
    pages: pagesOf(company),
    ...signedIn,
    change,
  };
  return running;
}) satisfies Side["start"];

export const wsctl: Side = { name: "wsctl", needs: ["pnpm", "initdb", "postgres", "psql"], start };
