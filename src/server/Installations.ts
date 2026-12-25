/**
 * Makes an empty database an installation that someone can sign in to.
 *
 * Whoever runs the server does so with `wsctl install`, or in a browser. The
 * server writes a link for that to its own output, where no stranger reads it.
 */
import { eq } from "drizzle-orm";
import {
  Array,
  Console,
  DateTime,
  Duration,
  Effect,
  Function,
  Option,
  Redacted,
  Result,
  Schedule,
  String,
} from "effect";
import { Base64Url } from "effect/encoding";

import type { Installation, InstallationByLink } from "#domain/Installation";
import { usualDecimals } from "#domain/Money";
import type { Settings } from "#domain/Settings";
import { StaffNotice } from "#domain/Vocabulary";
import { catalogs, inEachLanguage } from "#localization/Catalogs";

import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { first, known, Office, operation, settingsKey } from "./Operation.ts";
import { verifyArea } from "./Places.ts";
import { Vault } from "./security/Vault.ts";
import * as Sessions from "./Sessions.ts";
import { keep } from "./Settings.ts";
import { installationPage } from "./Site.ts";

/**
 * Furnishes a new installation: the first administrator, the currency,
 * departments that customers can write to, and more statuses for tickets.
 * Answers who the administrator is. Nothing changes if somebody has set it up
 * already.
 */
export const install = Effect.fn("Installations.install")(function* ({
  admin: { password, ...admin },
  companyAddress,
  currency,
  ...given
}: Installation) {
  const rules = { ...given, companyAddress: yield* verifyArea(companyAddress) };
  const passwordHash = yield* NewPasswords.hash(password, Option.none());
  const { language } = rules;
  const { full, support } = catalogs[language].installation;
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now: passwordSince } = yield* Office;
      const value: Partial<typeof Settings.Encoded> = rules;
      // Of two at the same time, only one writes the first rules.
      const written = yield* writer
        .insert(tables.settings)
        .values({ key: settingsKey, value })
        .onConflictDoNothing()
        .returning({ key: tables.settings.key });
      if (Array.isReadonlyArrayEmpty(written)) return Option.none();
      yield* writer
        .insert(tables.currencies)
        .values({ code: currency, decimals: usualDecimals(currency), isDefault: true })
        .onConflictDoNothing();
      const { id: roleId } = yield* known(
        first(
          writer
            .insert(tables.roles)
            .values({ name: full, permissions: ["all"] })
            .returning(),
        ),
      );
      yield* writer.insert(tables.roles).values({
        name: support,
        permissions: ["customers.change", "services.change", "services.commands", "support.change"],
      });
      const { id } = yield* known(
        first(
          writer
            .insert(tables.admins)
            .values({ ...admin, roleId, passwordHash, passwordSince, language, notices: StaffNotice.literals })
            .returning(),
        ),
      );
      yield* writer.insert(tables.departments).values([
        { name: inEachLanguage(({ installation }) => installation.support), customersOnly: false },
        { name: inEachLanguage(({ installation }) => installation.billing), position: 1 },
      ]);
      yield* writer.insert(tables.ticketStatuses).values([
        { name: inEachLanguage(({ installation }) => installation.onHold), meaning: "held", position: 3 },
        { name: inEachLanguage(({ installation }) => installation.inProgress), meaning: "held", position: 4 },
      ]);
      yield* keep(value, { author: id });
      return Option.some(id);
    }),
  );
});

/** Whether somebody has set wsctl up, on a page or with the command for it. */
export const isSetUp = Database.use(({ read }) =>
  read.select({ key: tables.settings.key }).from(tables.settings).where(eq(tables.settings.key, settingsKey)),
).pipe(Effect.orDie, Effect.map(Array.isReadonlyArrayNonEmpty));

/** For how long a link leads to the page with which a new installation is set up. */
const validFor = Duration.hours(1);

/** Whether somebody can set up the installation with this link, which has the end of its time and a mark. */
export const isOpenTo = Effect.fn("Installations.isOpenTo")(function* (token: Redacted.Redacted) {
  // The time alone ends it.
  yield* beyond;
  const vault = yield* Vault;
  const now = yield* DateTime.now;
  const [until, mark = ""] = String.split(".")(Redacted.value(token));
  const isInTime = Option.exists(DateTime.make(Number(until)), DateTime.isGreaterThan(now));
  const shown = Result.getSuccess(Base64Url.decode(mark));
  return (
    isInTime && Option.isSome(shown) && (yield* vault.isMark("installation", until, shown.value)) && !(yield* isSetUp)
  );
});

/** Sets up the installation for whoever has the link. Answers the token of the session of the first administrator. */
export const follow = Effect.fn("Installations.follow")(function* ({ token, ...installation }: InstallationByLink) {
  // Strangers do not make wsctl hash passwords without a link.
  if (!(yield* isOpenTo(token))) return yield* refuse("link_expired");
  const id = yield* install(installation);
  if (Option.isNone(id)) return yield* refuse("link_expired");
  return yield* operation(Sessions.begin({ _tag: "Admin", id: id.value }, ["password"]));
});

/** Tells whoever runs the server where it is set up. Answers whether that is done. */
const announce = Effect.gen(function* () {
  if (yield* isSetUp) return true;
  const vault = yield* Vault;
  const until = globalThis.String(DateTime.toEpochMillis(DateTime.addDuration(yield* DateTime.now, validFor)));
  const mark = Base64Url.encode(yield* vault.mark("installation", until));
  const { href } = yield* installationPage(Redacted.make(`${until}.${mark}`));
  yield* Console.log(`wsctl is not set up yet. Do that within an hour at ${href}`);
  return false;
});

/** Gives out a link after the other until the installation is set up. */
export const invite = announce.pipe(
  Effect.repeat({ schedule: Schedule.spaced(validFor), until: Function.identity<boolean> }),
);
