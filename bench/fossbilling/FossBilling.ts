/** FOSSBilling, installed with the image and the installer that its makers publish. */
import { Array, Effect, FileSystem, String } from "effect";
import { Base64 } from "effect/encoding";
import { HttpClient, HttpClientRequest } from "effect/http";

import * as Containers from "../Containers.ts";
import { programCores } from "../Machine.ts";
import * as MariaDb from "../MariaDb.ts";
import { answering, run } from "../Processes.ts";
import { emailOf, firstInvoice, numberOf, type Pages, type Running, type Side, visitors } from "../Side.ts";
import { Spoiled } from "../Spoiled.ts";

const version = "0.8.9";
const image = `fossbilling/fossbilling:${version}@sha256:2087eaaa064837fd2d6bd8bf6f42cb23b612c0156546eb3cd5e74677c29e8707`;
const url = "http://localhost:8092";

/** The names of sessions and the addresses of invoices have 32 characters. */
const padded = (name: number | string) => String.padStart(32, "0")(`${name}`);

const pages: Pages = {
  front: { path: "/", about: "Client Area" },
  signIn: { path: "/login", about: `type="password"` },
  store: { path: "/order", about: "Starter" },
  home: (customer) => ({ path: "/", about: emailOf(customer) }),
  invoices: (customer) => ({ path: "/invoice", about: numberOf(firstInvoice(customer)) }),
  invoice: (customer) => ({
    path: `/invoice/${padded(firstInvoice(customer))}`,
    about: numberOf(firstInvoice(customer)),
  }),
  customers: { path: "/admin/client", about: emailOf(1) },
  customer: (customer) => ({ path: `/admin/client/manage/${customer + 100}`, about: emailOf(customer) }),
  customerInApi: (customer) => ({ path: `/api/admin/client/get?id=${customer + 100}`, about: emailOf(customer) }),
};

/** What the installer takes over from here into the settings. */
const settings = [
  // Templates do not change while it runs, so nobody has to look whether they have.
  "s/'auto_reload' => true/'auto_reload' => false/",
  // It would soon refuse the visitors of the benchmark, who all come from the same address, and refusing is fast.
  "/'rate_limiter' => \\[/,/\\]/ s/'enabled' => true/'enabled' => false/",
];

const installed = HttpClient.HttpClient.use((client) =>
  HttpClientRequest.post(`${url}/install/install.php?a=install`).pipe(
    HttpClientRequest.bodyUrlParams({
      agreement: "on",
      database_hostname: MariaDb.access.host,
      database_port: MariaDb.access.port,
      database_name: "fossbilling",
      database_username: MariaDb.access.user,
      database_password: MariaDb.access.password,
      admin_name: "Ada",
      admin_email: "ada@example.com",
      admin_password: "Correct-horse-battery-1",
      currency_code: "EUR",
      system_url: `${url}/`,
    }),
    HttpClient.filterStatusOk(client).execute,
  ),
).pipe(Effect.mapError(({ message }) => new Spoiled({ reason: `The installer of FOSSBilling failed: ${message}` })));

const start = Effect.fn("FossBilling.start")(function* (cores) {
  const fs = yield* FileSystem.FileSystem;
  const database = yield* MariaDb.start("fossbilling");
  const { command, meter, serving } = yield* Containers.start("fossbilling", {
    image,
    cores: Array.join(Array.map(programCores(cores), globalThis.String), ","),
    // Each visitor has a worker for as long as the connection lasts.
    environment: { WORKERS: `${visitors[cores]}` },
    files: {
      [`${import.meta.dirname}/apache.conf`]: "/etc/apache2/ports.conf",
      [`${import.meta.dirname}/../php.ini`]: "/usr/local/etc/php/conf.d/zz-bench.ini",
    },
    // It waits, so that the steps below can follow each other. The image would start cron as well, which is not measured.
    options: ["--entrypoint=sleep"],
    command: ["infinity"],
  });

  yield* run(
    command(["sed", "--in-place", ...Array.map(settings, (change) => `--expression=${change}`), "config-sample.php"]),
  );
  // A line in a file for each request would only cost time.
  yield* run(command(["a2disconf", "other-vhosts-access-log"]));
  yield* run(serving(["apache2-foreground"]));
  yield* answering(`${url}/robots.txt`);
  yield* installed;
  // Its installer asks for that, and warns staff on each page before.
  yield* run(command(["rm", "--recursive", "install"]));
  yield* run(database.client(fs.stream(`${import.meta.dirname}/seed.sql`)));
  // The first program that asks makes it add a member of staff for cron. If many are the first, all but one of them fail.
  const program = { authorization: `Basic ${Base64.encode("admin:benchbenchbenchbenchbenchbenchbe")}` };
  yield* answering(`${url}${pages.customerInApi(1).path}`, program);

  const php = yield* run(command(["php", "-r", "echo PHP_VERSION;"]));
  const running: Running = {
    urls: [url],
    version,
    runtime: `PHP ${php}`,
    meter,
    database,
    pages,
    customer: (customer) => ({ cookie: `fossbilling_session=${padded(customer)}` }),
    staff: { cookie: `fossbilling_session=${padded("staff")}` },
    program,
    change: (customer) => `update invoice set updated_at = now() where id = ${firstInvoice(customer)};`,
  };
  return running;
}) satisfies Side["start"];

export const fossbilling: Side = { name: "fossbilling", needs: ["docker"], start };
