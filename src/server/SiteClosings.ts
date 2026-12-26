/**
 * Closes the pages for customers while something is changed. What is planned is one closing that has not ended, which
 * is changed as long as it lasts. Those that are over stay as the record of when the pages were closed.
 */
import { desc, eq, getTableColumns } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { Language } from "#domain/Language";
import type { Settings } from "#domain/Settings";
import type {
  SiteClosedNotice,
  SiteClosingInput,
  SiteClosingNotice,
  SiteClosings,
  SiteClosingView,
} from "#domain/SiteClosings";
import { find, type Translated } from "#domain/Translated";
import { inEachLanguage } from "#localization/Catalogs";

import { actingAdmin } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { audit, Office, settingsKey } from "./Operation.ts";

const { admins, siteClosings, settings } = tables;

/** How many of those that are over are listed. */
const listed = 20;

type Stored = typeof siteClosings.$inferSelect;

/** A closing as the pages go by it. */
interface Closing extends Pick<Stored, "endsAt" | "url"> {
  readonly startsAt: DateTime.Utc | null;
  readonly text: Translated;
}

/** Until somebody has set it up, visitors only read what is to be done. */
const beforeInstallation: Closing = {
  startsAt: null,
  endsAt: null,
  text: inEachLanguage(({ installation }) => installation.notSetUp),
  url: null,
};

const isOver = ({ endsAt }: Pick<Stored, "endsAt">, now: DateTime.Utc) =>
  endsAt !== null && DateTime.isLessThanOrEqualTo(endsAt, now);

/** The last one, which alone can lie ahead, as siteClosings do not overlap. */
const last = remembering<{ readonly isSetUp: boolean; readonly closing: Stored | null }>()(
  "last",
  Database.use(({ read }) =>
    Effect.map(
      Effect.all([
        read.select({ key: settings.key }).from(settings).where(eq(settings.key, settingsKey)),
        read.select().from(siteClosings).orderBy(desc(siteClosings.startsAt)).limit(1),
      ]),
      ([rules, found]) => ({
        isSetUp: Array.isReadonlyArrayNonEmpty(rules),
        closing: Option.getOrNull(Array.head(found)),
      }),
    ),
  ).pipe(Effect.orDie),
);

/** Whether the pages are closed now, or else the closing that they announce. */
export interface Standing {
  readonly closed: Closing | null;
  readonly announced: Stored | null;
}

const open: Standing = { closed: null, announced: null };

/** Reads the clock itself, as a page is made when somebody asks for it. */
export const standing = Effect.gen(function* () {
  const { closing, isSetUp } = yield* last;
  const now = yield* DateTime.now;
  if (!isSetUp) return { ...open, closed: beforeInstallation };
  if (closing === null || isOver(closing, now)) return open;
  if (DateTime.isLessThanOrEqualTo(closing.startsAt, now)) return { ...open, closed: closing };
  const from = DateTime.subtractDuration(closing.startsAt, Duration.hours(closing.announcedFor));
  return { ...open, announced: DateTime.isLessThan(from, now) ? closing : null };
}).pipe(Effect.withSpan("SiteClosings.standing"));

/** What a reader learns of them. */
export const noticesOf = (
  { announced, closed }: Standing,
  { companyEmail, language }: Settings,
  reader: Language,
): { readonly closed: SiteClosedNotice | null; readonly closingSoon: SiteClosingNotice | null } => {
  const said = ({ text }: Pick<Closing, "text">) => find(text, [reader, language]) ?? null;
  return {
    closed:
      closed === null
        ? null
        : { ...Struct.pick(closed, ["endsAt", "startsAt"]), text: said(closed), email: companyEmail },
    closingSoon:
      announced === null ? null : { ...Struct.pick(announced, ["endsAt", "startsAt"]), text: said(announced) },
  };
};

/** For how many seconds a closing lasts from now on. If nobody knows, programs ask again in an hour. */
export const secondsLeft = ({ endsAt }: Closing) =>
  Effect.map(DateTime.now, (now) =>
    endsAt === null ? 3600 : Math.max(1, Math.ceil(Duration.toSeconds(DateTime.distance(now, endsAt)))),
  );

const viewed = (closing: Stored & { readonly by: string | null }): SiteClosingView =>
  Struct.omit(closing, ["adminId", "createdAt"]);

export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* read
    .select({ ...getTableColumns(siteClosings), by: admins.name })
    .from(siteClosings)
    .leftJoin(admins, eq(admins.id, siteClosings.adminId))
    .orderBy(desc(siteClosings.startsAt))
    .limit(listed + 1);
  const next = Option.filter(Array.head(found), (closing) => !isOver(closing, now));
  return {
    isClosed: Option.exists(next, ({ startsAt }) => DateTime.isLessThanOrEqualTo(startsAt, now)),
    next: Option.getOrNull(Option.map(next, viewed)),
    past: Array.map(Option.isSome(next) ? Array.drop(found, 1) : Array.take(found, listed), viewed),
  } satisfies SiteClosings;
}).pipe(Effect.withSpan("SiteClosings.view"));

/** The one that has not ended. Nobody else plans one meanwhile. */
const locked = Effect.gen(function* () {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* writer.select({ key: settings.key }).from(settings).where(eq(settings.key, settingsKey)).for("update");
  const [closing] = yield* writer.select().from(siteClosings).orderBy(desc(siteClosings.startsAt)).limit(1);
  return closing === undefined || isOver(closing, now) ? null : closing;
});

/** Closes the pages, now or by plan, or changes the closing that has not ended. When one began stays as it is. */
export const save = Effect.fn("SiteClosings.save")(function* ({ startsAt: wanted, ...input }: SiteClosingInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const before = yield* locked;
  const startsAt =
    before !== null && DateTime.isLessThanOrEqualTo(before.startsAt, now)
      ? before.startsAt
      : DateTime.max(wanted ?? now, now);
  if (isOver(input, startsAt)) return yield* refuse("end_before_begin");
  const closing = { ...input, startsAt, adminId: yield* actingAdmin };
  yield* before === null
    ? writer.insert(siteClosings).values(closing)
    : writer.update(siteClosings).set(closing).where(eq(siteClosings.id, before.id));
  return yield* audit({ _tag: "SiteClosingPlanned", startsAt, endsAt: input.endsAt });
});

/** Opens the pages again, or takes back what was planned. */
export const end = Effect.fn("SiteClosings.end")(function* () {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const closing = yield* locked;
  if (closing === null) return yield* new NotFound();
  const { startsAt } = closing;
  const isThis = eq(siteClosings.id, closing.id);
  if (DateTime.isLessThan(startsAt, now)) {
    yield* writer.update(siteClosings).set({ endsAt: now }).where(isThis);
    return yield* audit({ _tag: "SiteOpened" });
  }
  yield* writer.delete(siteClosings).where(isThis);
  return yield* audit({ _tag: "SiteClosingDropped", startsAt });
});
