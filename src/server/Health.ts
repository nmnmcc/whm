/** Whether wsctl is well, and whether customers can come. */
import { and, count, eq, gt, isNotNull, sql, sum } from "drizzle-orm";
import { Array, DateTime, Effect, Schema, Stream } from "effect";

import { type Finding, type Health, Step, type StepState } from "#domain/Health";
import { grants } from "#domain/Permission";

import packageJson from "../../package.json" with { type: "json" };
import * as Backups from "./Backups.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { beyond } from "./database/Changes.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Jobs } from "./Jobs.ts";
import { Mailer } from "./mail/Mailer.ts";
import * as Modules from "./Modules.ts";
import { first, known, Office } from "./Operation.ts";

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

const when = (is: boolean, finding: Finding): ReadonlyArray<Finding> => (is ? [finding] : []);

/** Whether mails leave: through the server that the environment names, or through a mail account. */
const sendsMails = Effect.gen(function* () {
  const { read } = yield* Database;
  const { isReal } = yield* Mailer;
  return isReal || (yield* read.$count(tables.mailAccounts, eq(tables.mailAccounts.sends, true))) > 0;
});

const findings = Effect.gen(function* () {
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
  return [
    ...when(daily.isLate, { _tag: "DailyWorkLate", endedAt: daily.endedAt }),
    ...(late === null ? [] : [{ _tag: "JobsWaiting", ...late } as const]),
    ...when(!sends, { _tag: "MailsOnlyLogged" }),
    ...when(mails > 0, { _tag: "MailsNotSent", mails }),
    ...when(work > 0, { _tag: "WorkFailed", jobs: work }),
    ...Array.map(yield* silent, ({ calls, module }): Finding => ({ _tag: "SystemSilent", module, calls })),
    ...Array.flatMap(hooks, ({ failingSince, id, name }): ReadonlyArray<Finding> =>
      failingSince === null ? [] : [{ _tag: "HookFailing", id, name, since: failingSince }],
    ),
    ...Array.map(tests, (module): Finding => ({ _tag: "TestMode", module })),
    ...(backups?.isLate === true ? [{ _tag: "BackupLate", madeAt: backups.madeAt } as const] : []),
    ...when(admins > 0, { _tag: "OneStepOnly", admins }),
  ];
});

const Engine = Schema.Struct({ database: Schema.String, databaseBytes: Schema.Int });

const vitals = Effect.gen(function* () {
  const { read, stream } = yield* Database;
  const { jobs } = yield* Jobs.use(({ backlog }) => backlog);
  const engine = yield* stream(
    sql`select current_setting('server_version') as database,
      pg_database_size(current_database())::float8 as "databaseBytes"`,
  ).pipe(
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.flatMap(Schema.decodeUnknownEffect(Engine)),
    Effect.orDie,
  );
  const files = yield* known(
    first(read.select({ files: count(), bytes: sum(attachments.size).mapWith(globalThis.Number) }).from(attachments)),
  );
  const backups = yield* Backups.state;
  return {
    ...engine,
    version: packageJson.version,
    engine: globalThis.navigator.userAgent,
    attachments: files.files,
    attachmentBytes: files.bytes ?? 0,
    jobs,
    backups: backups === null ? null : { madeAt: backups.madeAt },
  };
});

/** What the staff should look at, the worst first, and what wsctl runs on. */
export const state = Effect.gen(function* () {
  // Neither the queue nor the size of the database is among what `Changes` knows of.
  yield* beyond;
  return { findings: yield* findings, vitals: yield* vitals } satisfies Health;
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
