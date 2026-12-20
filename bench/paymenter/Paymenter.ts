/** Paymenter, installed with the image that its makers publish. */
import { Array, Effect, FileSystem, Option, Schema } from "effect";

import * as Containers from "../Containers.ts";
import { databaseCores, programCores } from "../Machine.ts";
import * as MariaDb from "../MariaDb.ts";
import * as Meter from "../Meter.ts";
import { answering, run } from "../Processes.ts";
import { emailOf, firstInvoice, lastInvoice, numberOf, type Pages, type Running, type Side } from "../Side.ts";

const version = "1.6.1";
const image = `ghcr.io/paymenter/paymenter:v${version}@sha256:5a18dd5a1384fcf63dfe8880ace152a4fcf15fa3df012ac100e18fb223c85a29`;
const redisImage = "redis:8-alpine@sha256:7c001f908c1ff6b7cb87fabf75dce17abea4de0f4a4a1e26d94a43a7c2a4ddb2";
const redisPort = "6399";
const url = "http://localhost:8091";

const pages: Pages = {
  front: { path: "/", about: "Fast and reliable web hosting" },
  signIn: { path: "/login", about: `type="password"` },
  store: { path: "/products/web-hosting", about: "Starter" },
  home: (customer) => ({ path: "/dashboard", about: numberOf(lastInvoice(customer)) }),
  invoices: (customer) => ({ path: "/invoices", about: numberOf(firstInvoice(customer)) }),
  invoice: (customer) => ({
    path: `/invoices/${firstInvoice(customer)}`,
    about: numberOf(firstInvoice(customer)),
  }),
  customers: { path: "/admin/users", about: emailOf(1) },
  customer: (customer) => ({ path: `/admin/users/${customer + 100}/edit`, about: emailOf(customer) }),
  customerInApi: (customer) => ({ path: `/api/v1/admin/users/${customer + 100}`, about: emailOf(customer) }),
};

/** The best of several numbers that were tried. */
const workersPerCore = 8;

const start = Effect.fn("Paymenter.start")(function* (cores) {
  const fs = yield* FileSystem.FileSystem;
  const database = yield* MariaDb.start("paymenter");
  const redis = yield* Containers.start("redis", {
    image: redisImage,
    cores: databaseCores,
    // It holds sessions and what Paymenter keeps, neither of which has to outlast the benchmark.
    command: ["--bind", "127.0.0.1", "--port", redisPort, "--save", ""],
  });
  const { command, meter, serving } = yield* Containers.start("paymenter", {
    image,
    cores: Array.join(Array.map(programCores(cores), globalThis.String), ","),
    environment: {
      APP_KEY: "base64:MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
      APP_ENV: "production",
      APP_DEBUG: "false",
      APP_URL: url,
      DB_CONNECTION: "mariadb",
      DB_HOST: MariaDb.access.host,
      DB_PORT: MariaDb.access.port,
      DB_DATABASE: "paymenter",
      DB_USERNAME: MariaDb.access.user,
      DB_PASSWORD: MariaDb.access.password,
      CACHE_STORE: "redis",
      SESSION_DRIVER: "redis",
      QUEUE_CONNECTION: "redis",
      REDIS_HOST: "127.0.0.1",
      REDIS_PORT: redisPort,
      LOG_LEVEL: "error",
      TELEMETRY_ENABLED: "false",
      WORKERS: `${workersPerCore * cores}`,
    },
    files: {
      [`${import.meta.dirname}/nginx.conf`]: "/etc/nginx/http.d/default.conf",
      [`${import.meta.dirname}/php-fpm.conf`]: "/usr/local/etc/php-fpm.conf",
      [`${import.meta.dirname}/../php.ini`]: "/usr/local/etc/php/conf.d/zz-bench.ini",
      [`${import.meta.dirname}/sessions.php`]: "/bench/sessions.php",
    },
    // It waits, so that the steps below can follow each other.
    options: ["--entrypoint=sleep"],
    command: ["infinity"],
  });
  const artisan = (...args: ReadonlyArray<string>) => run(command(["php", "artisan", ...args]));

  // The image prepares itself as always, and then runs a command that ends at once in place of its servers.
  yield* run(command(["sh", ".github/docker/entrypoint.sh", "true"]));
  // Cron is not measured, and the worker for its jobs is not started either.
  yield* run(command(["pkill", "crond"]));
  yield* artisan("app:init", "Example Hosting", url);
  yield* artisan("app:user:create", "Ada", "Admin", "ada@example.com", "correct horse battery staple", "1");
  yield* run(database.client(fs.stream(`${import.meta.dirname}/seed.sql`)));
  yield* artisan("optimize");
  yield* run(command(["chown", "-R", "nginx:nginx", "storage", "bootstrap/cache"]));
  const [staff = "", ...customers] = yield* run(command(["php", "/bench/sessions.php"], "nginx")).pipe(
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Schema.Array(Schema.String)))),
    Effect.catchTag("SchemaError", Effect.die),
  );
  yield* run(serving(["php-fpm", "--nodaemonize"]));
  yield* run(serving(["nginx", "-g", "daemon off;"]));
  yield* answering(`${url}/login`);

  const php = yield* run(command(["php", "-r", "echo PHP_VERSION;"]));
  const redisVersion = yield* run(redis.command(["redis-cli", "-p", redisPort, "info", "server"]));
  const running: Running = {
    urls: [url],
    version,
    runtime: `PHP ${php}`,
    meter,
    database: {
      ...database,
      title: `${database.title} and Redis ${/redis_version:(\S+)/u.exec(redisVersion)?.[1] ?? ""}`,
      meter: Meter.together([database.meter, redis.meter]),
    },
    pages,
    customer: (customer) => ({
      cookie: Option.getOrElse(Array.get(customers, customer - 1), () => ""),
    }),
    staff: { cookie: staff },
    program: { authorization: "Bearer bench", accept: "application/json" },
    change: (customer) => `update invoices set updated_at = now() where id = ${firstInvoice(customer)};`,
  };
  return running;
}) satisfies Side["start"];

export const paymenter: Side = { name: "paymenter", needs: ["docker"], start };
