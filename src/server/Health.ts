/** Whether wsctl is well, and whether customers can come. */
import { count, gt, ne, type SQL, sql, sum } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Schema, Stream, Struct } from "effect";

import { LimitedTask } from "#domain/DailyWork";
import { type CheckName, checks, type Finding, type Health, type Program, Step, type StepState } from "#domain/Health";
import { grants } from "#domain/Permission";
import { keyStateAt } from "#domain/Staff";
import { mailDomainOf } from "#domain/Text";

import packageJson from "../../package.json" with { type: "json" };
import * as Backups from "./Backups.ts";
import * as Connections from "./Connections.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Downloads from "./Downloads.ts";
import { Footing } from "./Footing.ts";
import { Jobs } from "./Jobs.ts";
import { isTwoStep } from "./Logins.ts";
import * as MailSending from "./MailSending.ts";
import * as Modules from "./Modules.ts";
import { first, known, Office } from "./Operation.ts";
import * as Usage from "./Usage.ts";
import { lastUpdate } from "./VersionHistory.ts";

const { attachments, failures, moduleLogs, orders, products, servers, taxRules, tlds } = tables;

/** Who may do everything, but whoever learns their password may, too. */
const oneStepOnly = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false, passwordHash: { isNotNull: true } },
    columns: { totpSecret: true },
    with: { passkeys: { columns: { id: true } }, role: { columns: { permissions: true } } },
  });
  return Array.countBy(found, ({ role, ...admin }) => grants(role.permissions, "all") && !isTwoStep(admin));
});

/** The keys that soon do nothing any more, or already do nothing, the first to end before the others. */
const endingKeys = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read.query.apiKeys.findMany({
    // One that was replaced is to end.
    where: { expiresAt: { isNotNull: true }, successorId: { isNull: true }, admin: { disabled: false } },
    columns: { description: true, expiresAt: true },
    with: { admin: { columns: { name: true } } },
    orderBy: { expiresAt: "asc" },
  });
  return Array.flatMap(found, ({ admin, description, expiresAt }) => {
    const state = keyStateAt(now, expiresAt);
    return expiresAt === null || state === "valid"
      ? []
      : [{ name: description, owner: admin.name, expiresAt, hasEnded: state === "expired" }];
  });
});

/** The systems that did not answer the last time. */
const silent = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const isSilent = sql`(${moduleLogs.failed} and starts_with(${moduleLogs.response}, 'Unreachable:'))`;
  const found = yield* read
    .select({
      module: moduleLogs.module,
      calls: sql`count(*) filter (where ${isSilent})`.mapWith(globalThis.Number),
      isLast: sql<boolean>`(array_agg(${isSilent} order by ${moduleLogs.id} desc))[1]`,
    })
    .from(moduleLogs)
    .where(gt(moduleLogs.createdAt, DateTime.subtract(now, { days: 1 })))
    .groupBy(moduleLogs.module)
    .orderBy(moduleLogs.module);
  return Array.filter(found, ({ isLast }) => isLast);
});

/** The servers that do not take connections where they are looked at, or nothing if no server is. */
const silentServers = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  if (!settings.watchServers) return null;
  const watched = yield* read.query.servers.findMany({
    where: { answers: { isAnswering: { isNotNull: true } } },
    columns: { id: true, name: true },
    with: { answers: { where: { isAnswering: false }, orderBy: { check: "asc" } } },
    orderBy: { name: "asc" },
  });
  if (Array.isReadonlyArrayEmpty(watched)) return null;
  return Array.flatMap(watched, ({ answers, id, name }) => {
    const failing = Array.map(answers, ({ check }) => check);
    const moments = Array.flatMap(answers, ({ since }) => Array.fromNullishOr(since));
    return Array.isReadonlyArrayNonEmpty(failing) && Array.isReadonlyArrayNonEmpty(moments)
      ? [{ _tag: "ServerSilent" as const, id, name, checks: failing, since: Array.min(moments, DateTime.Order) }]
      : [];
  });
});

/** The mail server of the environment, if mails go there, and what the domains lack that mails come from. */
const post = Effect.gen(function* () {
  const { read } = yield* Database;
  const { mailServer, records } = yield* Footing;
  const way = yield* MailSending.way;
  const server = way._tag === "Server" ? yield* mailServer : null;
  if (way._tag === "Nowhere") return { server, senders: [] };
  const from = way._tag === "Server" ? way.from : way.address;
  const templates = yield* read.query.mailTemplates.findMany({
    where: { disabled: false },
    columns: { delivery: true },
  });
  const own = Array.flatMap(templates, ({ delivery }) => Array.fromNullishOr(delivery.senderAddress));
  const senders = yield* Effect.forEach(
    Array.dedupe(Array.map([from, ...own], mailDomainOf)),
    (domain) =>
      Effect.map(
        records(domain),
        Option.map((found) => ({
          domain,
          lacks: Array.flatMap(found, ({ proof, text }) => (text === null ? [proof] : [])),
        })),
      ),
    { concurrency: 5 },
  );
  return { server, senders: Array.getSomes(senders) };
});

/** Less of a disk than this should not be free, as a part of the whole. */
const leastFree = 0.1;
/** In seconds. The codes of authenticators are already wrong by then. */
const mostApart = 60;

/** What was found of each kind, or nothing where there was nothing to look at. */
type Looked = {
  readonly [Tag in CheckName]: ReadonlyArray<Extract<Finding, { readonly _tag: Tag }>> | null;
};

/** The tasks of the daily work that wait until staff have them done. */
const heldBack = Effect.gen(function* () {
  const { settings } = yield* Office;
  const { of: lastOf } = yield* DailyHistory.lastly;
  return Array.flatMap(LimitedTask.literals, (task) => {
    const waiting = Option.getOrNull(Option.flatMapNullishOr(lastOf(task), Struct.get("heldBack")));
    const limit = settings.taskLimits[task];
    return waiting === null || limit === null ? [] : [{ _tag: "TaskHeldBack" as const, task, count: waiting, limit }];
  });
});

/** Looks at everything, the worst first. */
const looked = Effect.gen(function* () {
  const { read } = yield* Database;
  const { _tag: way } = yield* MailSending.way;
  const { late } = yield* Jobs.use(({ backlog }) => backlog);
  const daily = yield* DailyHistory.state;
  const mails = yield* MailSending.failed;
  const returned = yield* MailSending.returned;
  const work = yield* read.$count(failures);
  const broken = yield* Downloads.broken;
  const unknown = yield* Usage.untold;
  const hooks = yield* read.query.hooks.findMany({
    where: { enabled: true, failingSince: { isNotNull: true } },
    columns: { id: true, name: true, failingSince: true },
    orderBy: { name: "asc" },
  });
  const keys = yield* endingKeys;
  const tests = yield* Modules.inTestMode;
  const admins = yield* oneStepOnly;
  const backups = yield* Backups.state;
  const footing = yield* Footing;
  const disk = yield* footing.disk;
  const lead = Math.round(Math.abs(yield* footing.clockLead));
  const { senders, server } = yield* post;
  const found: Looked = {
    ServerSilent: yield* silentServers,
    DailyWorkLate: daily.isLate ? [{ _tag: "DailyWorkLate", endedAt: daily.endedAt }] : [],
    TaskHeldBack: yield* heldBack,
    JobsWaiting: late === null ? [] : [{ _tag: "JobsWaiting", ...late }],
    DiskFull: disk === null ? null : disk.free < disk.size * leastFree ? [{ _tag: "DiskFull", ...disk }] : [],
    MailsOnlyLogged: way === "Nowhere" ? [{ _tag: "MailsOnlyLogged" }] : [],
    MailServerClosed:
      server === null
        ? null
        : server.trouble === null
          ? []
          : [{ _tag: "MailServerClosed", address: server.address, detail: server.trouble }],
    MailsNotSent: mails > 0 ? [{ _tag: "MailsNotSent", mails }] : way === "Nowhere" ? null : [],
    MailsReturned: returned > 0 ? [{ _tag: "MailsReturned", mails: returned }] : null,
    SenderUnproven: Array.isReadonlyArrayEmpty(senders)
      ? null
      : Array.map(
          Array.filter(senders, ({ lacks }) => Array.isReadonlyArrayNonEmpty(lacks)),
          (sender) => ({ _tag: "SenderUnproven", ...sender }),
        ),
    WorkFailed: work > 0 ? [{ _tag: "WorkFailed", jobs: work }] : [],
    SystemSilent: Array.map(yield* silent, ({ calls, module }) => ({ _tag: "SystemSilent", module, calls })),
    UseUnknown: unknown === null ? null : unknown > 0 ? [{ _tag: "UseUnknown", services: unknown }] : [],
    FilesUnavailable: broken === null ? null : broken > 0 ? [{ _tag: "FilesUnavailable", files: broken }] : [],
    HookFailing: Array.flatMap(hooks, ({ failingSince, id, name }) =>
      failingSince === null ? [] : [{ _tag: "HookFailing", id, name, since: failingSince }],
    ),
    KeyEnding: Array.map(keys, (key) => ({ _tag: "KeyEnding", ...key })),
    SecretEnding: Array.map(yield* Connections.ending, (secret) => ({ _tag: "SecretEnding", ...secret })),
    ProxyUnknown: footing.isProxyKnown === null ? null : footing.isProxyKnown ? [] : [{ _tag: "ProxyUnknown" }],
    ClocksApart: lead < mostApart ? [] : [{ _tag: "ClocksApart", seconds: lead }],
    TestMode: Array.map(tests, (module) => ({ _tag: "TestMode", module })),
    BackupLate:
      backups === null
        ? null
        : backups.isLate
          ? [{ _tag: "BackupLate", madeAt: backups.madeAt }]
          : backups.madeAt === null
            ? null
            : [],
    OneStepOnly: admins > 0 ? [{ _tag: "OneStepOnly", admins }] : [],
  };
  return found;
});

/** What the database says of itself, in one row. */
const told = <A>(schema: Schema.Codec<A, unknown>, question: SQL) =>
  Database.use(({ stream }) =>
    stream(question).pipe(
      Stream.runHead,
      Effect.flatMap(Effect.fromOption),
      Effect.flatMap(Schema.decodeUnknownEffect(schema)),
      Effect.orDie,
    ),
  );

/** What runs. A database without tables can tell this as well. */
export const program: Effect.Effect<Program, never, Database | Footing> = Effect.gen(function* () {
  const { commit } = yield* Footing;
  const { database } = yield* told(
    Schema.Struct({ database: Schema.String }),
    sql`select current_setting('server_version') as database`,
  );
  return { version: packageJson.version, commit, engine: globalThis.navigator.userAgent, database };
}).pipe(Effect.withSpan("Health.program"));

/** What the staff should look at, and what wsctl runs on. */
export const state = Effect.gen(function* () {
  // Neither the queue, nor the size of the database, nor what wsctl stands on is among what `Changes` knows of.
  yield* beyond;
  const { read } = yield* Database;
  const footing = yield* Footing;
  const { jobs } = yield* Jobs.use(({ backlog }) => backlog);
  const { databaseBytes } = yield* told(
    Schema.Struct({ databaseBytes: Schema.Int }),
    sql`select pg_database_size(current_database())::float8 as "databaseBytes"`,
  );
  const files = yield* known(
    first(read.select({ files: count(), bytes: sum(attachments.size).mapWith(globalThis.Number) }).from(attachments)),
  );
  const backups = yield* Backups.state;
  const daily = yield* DailyHistory.state;
  const kinds = yield* looked;
  return {
    program: yield* program,
    findings: Array.flatMap(checks, (check): ReadonlyArray<Finding> => kinds[check] ?? []),
    fine: Array.filter(checks, (check) => kinds[check]?.length === 0),
    vitals: {
      databaseBytes,
      disk: yield* footing.disk,
      attachments: files.files,
      attachmentBytes: files.bytes ?? 0,
      jobs,
      dailyWork: daily.endedAt,
      backups: backups === null ? null : { madeAt: backups.madeAt },
      lastUpdate: yield* lastUpdate,
    },
  } satisfies Health;
}).pipe(Effect.withSpan("Health.state"));

/** How far the operator has come. Each step is done once there is what it is about. */
export const firstSteps = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { currencies, gateways, registrars, admins } = yield* Effect.all({
    currencies: read.$count(tables.currencies),
    admins: read.$count(tables.admins),
    gateways: Modules.gatewayList,
    registrars: Modules.registrarList,
  });
  const way = yield* MailSending.way;
  const any = (table: Parameters<typeof read.$count>[0]) => Effect.map(read.$count(table), (rows) => rows > 0);
  const isDone = {
    company: settings.companyEmail !== null && settings.companyAddress !== null,
    security: (yield* oneStepOnly) === 0,
    // An account that waits for a consent sends nothing yet.
    mail: way._tag === "Server" || (way._tag === "Account" && way.isOpen),
    taxes: settings.taxes && (yield* any(taxRules)),
    currencies: currencies > 1,
    payment: Array.some(gateways, ({ enabled }) => enabled),
    server: yield* any(servers),
    product: (yield* read.$count(products, ne(products.status, "draft"))) > 0,
    registrar: Array.some(registrars, ({ enabled }) => enabled),
    extensions: yield* any(tlds),
    colleagues: admins > 1,
    order: yield* any(orders),
  } satisfies Record<Step, boolean>;
  return Array.map(Step.literals, (step): StepState => ({ step, isDone: isDone[step] }));
}).pipe(Effect.withSpan("Health.firstSteps"));
