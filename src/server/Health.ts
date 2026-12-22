/** Whether wsctl is well, and whether customers can come. */
import { and, count, gt, isNotNull, type SQL, sql, sum } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Predicate, Schema, Stream, String } from "effect";

import { type CheckName, checks, type Finding, type Health, type Program, Step, type StepState } from "#domain/Health";
import { grants } from "#domain/Permission";
import type { Email } from "#domain/Text";

import packageJson from "../../package.json" with { type: "json" };
import * as Backups from "./Backups.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Footing } from "./Footing.ts";
import { Jobs } from "./Jobs.ts";
import { Mailer } from "./mail/Mailer.ts";
import * as Modules from "./Modules.ts";
import { first, known, Office } from "./Operation.ts";
import { lastUpdate } from "./VersionHistory.ts";

const { attachments, emailLogs, failures, moduleLogs, orders, products, servers, taxRules, tlds } = tables;

/** Who may do everything, but whoever learns their password may, too. */
const oneStepOnly = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false, passwordHash: { isNotNull: true }, totpSecret: { isNull: true } },
    columns: {},
    with: { role: { columns: { permissions: true } } },
  });
  return Array.countBy(found, ({ role }) => grants(role.permissions, "all"));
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

/** The mail account that sends, if there is one. */
const sendingAccount = Database.use(({ read }) =>
  read.query.mailAccounts.findFirst({ where: { sends: true }, columns: { address: true } }),
);

/** Whether mails leave: through the server that the environment names, or through a mail account. */
const sendsMails = Effect.gen(function* () {
  const { isReal } = yield* Mailer;
  return isReal || Predicate.isNotUndefined(yield* sendingAccount);
});

const domainOf = (address: Email): string => Array.lastNonEmpty(String.split(address, "@"));

/** The mail server of the environment, if mails go there, and what the domains lack that mails come from. */
const post = Effect.gen(function* () {
  const { read } = yield* Database;
  const { lacking, mailServer } = yield* Footing;
  const account = yield* sendingAccount;
  // An account goes before the server that the environment names.
  const server = account === undefined ? yield* mailServer : null;
  const from = account?.address ?? server?.from;
  if (from === undefined) return { server, senders: [] };
  const templates = yield* read.query.mailTemplates.findMany({
    where: { disabled: false },
    columns: { delivery: true },
  });
  const own = Array.flatMap(templates, ({ delivery }) => Array.fromNullishOr(delivery.senderAddress));
  const senders = yield* Effect.forEach(
    Array.dedupe(Array.map([from, ...own], domainOf)),
    (domain) =>
      Effect.map(
        lacking(domain),
        Option.map((lacks) => ({ domain, lacks })),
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

/** Looks at everything, the worst first. */
const looked = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const sends = yield* sendsMails;
  const { late } = yield* Jobs.use(({ backlog }) => backlog);
  const daily = yield* DailyHistory.state;
  const lost = and(isNotNull(emailLogs.error), gt(emailLogs.createdAt, DateTime.subtract(now, { days: 7 })));
  const mails = yield* read.$count(emailLogs, lost);
  const work = yield* read.$count(failures);
  const hooks = yield* read.query.hooks.findMany({
    where: { enabled: true, failingSince: { isNotNull: true } },
    columns: { id: true, name: true, failingSince: true },
    orderBy: { name: "asc" },
  });
  const tests = yield* Modules.inTestMode;
  const admins = yield* oneStepOnly;
  const backups = yield* Backups.state;
  const footing = yield* Footing;
  const disk = yield* footing.disk;
  const lead = Math.round(Math.abs(yield* footing.clockLead));
  const { senders, server } = yield* post;
  const found: Looked = {
    DailyWorkLate: daily.isLate ? [{ _tag: "DailyWorkLate", endedAt: daily.endedAt }] : [],
    JobsWaiting: late === null ? [] : [{ _tag: "JobsWaiting", ...late }],
    DiskFull: disk === null ? null : disk.free < disk.size * leastFree ? [{ _tag: "DiskFull", ...disk }] : [],
    MailsOnlyLogged: sends ? [] : [{ _tag: "MailsOnlyLogged" }],
    MailServerClosed:
      server === null
        ? null
        : server.trouble === null
          ? []
          : [{ _tag: "MailServerClosed", address: server.address, detail: server.trouble }],
    MailsNotSent: mails > 0 ? [{ _tag: "MailsNotSent", mails }] : sends ? [] : null,
    SenderUnproven: Array.isReadonlyArrayEmpty(senders)
      ? null
      : Array.map(
          Array.filter(senders, ({ lacks }) => Array.isReadonlyArrayNonEmpty(lacks)),
          (sender) => ({ _tag: "SenderUnproven", ...sender }),
        ),
    WorkFailed: work > 0 ? [{ _tag: "WorkFailed", jobs: work }] : [],
    SystemSilent: Array.map(yield* silent, ({ calls, module }) => ({ _tag: "SystemSilent", module, calls })),
    HookFailing: Array.flatMap(hooks, ({ failingSince, id, name }) =>
      failingSince === null ? [] : [{ _tag: "HookFailing", id, name, since: failingSince }],
    ),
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
  const any = (table: Parameters<typeof read.$count>[0]) => Effect.map(read.$count(table), (rows) => rows > 0);
  const isDone = {
    company: settings.companyEmail !== null && settings.companyAddress !== null,
    security: (yield* oneStepOnly) === 0,
    mail: yield* sendsMails,
    taxes: settings.taxes && (yield* any(taxRules)),
    currencies: currencies > 1,
    payment: Array.some(gateways, ({ enabled }) => enabled),
    server: yield* any(servers),
    product: yield* any(products),
    registrar: Array.some(registrars, ({ enabled }) => enabled),
    extensions: yield* any(tlds),
    colleagues: admins > 1,
    order: yield* any(orders),
  } satisfies Record<Step, boolean>;
  return Array.map(Step.literals, (step): StepState => ({ step, isDone: isDone[step] }));
}).pipe(Effect.withSpan("Health.firstSteps"));
