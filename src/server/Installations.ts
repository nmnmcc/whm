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
  Record,
  Redacted,
  Result,
  Schedule,
  Schema,
  String,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

import type { FirstKey } from "#domain/Credentials";
import { AdminId } from "#domain/Ids";
import type {
  Administrator,
  AdministratorByLink,
  FirstPasskeyByLink,
  Installation,
  InstallationByLink,
  InstallationLink,
} from "#domain/Installation";
import { usualDecimals } from "#domain/Money";
import type { Person } from "#domain/Person";
import type { Settings } from "#domain/Settings";
import { NoticeWays } from "#domain/Vocabulary";
import { catalogs, inEachLanguage } from "#localization/Catalogs";

import { Actor, asThemselves, columns } from "./Actor.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { first, inquiry, known, Office, operation, settingsKey } from "./Operation.ts";
import { verifyArea } from "./Places.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { Vault } from "./security/Vault.ts";
import * as Sessions from "./Sessions.ts";
import { keep } from "./Settings.ts";
import { installationPage } from "./Site.ts";
import * as TaxRules from "./TaxRules.ts";

const newId = Effect.flatMap(SecureRandom.SecureRandom, (random) =>
  Effect.map(random.uuidV7(), (id) => AdminId.make(id)),
);

type Given = Omit<Installation, "administrator"> & Pick<Settings, "companyAddress" | "taxes">;

/** The first administrator as they are kept. Who has no password signs in with the passkey that is kept next. */
type First = Omit<Administrator, "password"> & { readonly id: AdminId; readonly passwordHash: string | null };

/**
 * Furnishes a new installation: the first administrator, the currency,
 * departments that customers can write to, and more statuses for tickets.
 * Answers with what follows, which is done together with it. Nothing changes if
 * somebody has set it up already.
 */
const furnish = Effect.fn("Installations.furnish")(function* <A, E, R>(
  { currency, ...rules }: Given,
  administrator: First,
  next: (person: Extract<Person, { readonly _tag: "Admin" }>) => Effect.Effect<A, E, R>,
) {
  const { full, support } = catalogs[rules.language].installation;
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
      const { id } = administrator;
      yield* writer.insert(tables.admins).values({
        ...administrator,
        roleId,
        passwordSince: administrator.passwordHash === null ? null : passwordSince,
        notices: Record.map(NoticeWays.fields, () => "now" as const),
      });
      yield* writer.insert(tables.departments).values([
        { name: inEachLanguage(({ installation }) => installation.support), customersOnly: false },
        { name: inEachLanguage(({ installation }) => installation.billing), position: 1 },
      ]);
      yield* writer.insert(tables.ticketStatuses).values([
        { name: inEachLanguage(({ installation }) => installation.onHold), meaning: "held", position: 3 },
        { name: inEachLanguage(({ installation }) => installation.inProgress), meaning: "held", position: 4 },
      ]);
      yield* keep(value, { author: id });
      return Option.some(yield* next({ _tag: "Admin", id }));
    }),
  );
});

/** Sets up the installation from the command line. Answers who the administrator is, unless somebody has done it already. */
export const install = Effect.fn("Installations.install")(function* ({
  administrator: { password, ...administrator },
  ...company
}: Installation) {
  const passwordHash = yield* NewPasswords.hash(password, Option.none());
  const id = yield* newId;
  return yield* furnish(
    { ...company, companyAddress: null, taxes: false },
    { ...administrator, id, passwordHash },
    ({ id: made }) => Effect.succeed(made),
  );
});

/** Whether somebody has set wsctl up, on a page or with the command for it. */
export const isSetUp = Database.use(({ read }) =>
  read.select({ key: tables.settings.key }).from(tables.settings).where(eq(tables.settings.key, settingsKey)),
).pipe(Effect.orDie, Effect.map(Array.isReadonlyArrayNonEmpty));

/** For how long a link leads to the page with which a new installation is set up. */
const validFor = Duration.hours(1);

/** What somebody can still do with a link, which has the end of its time and a mark. */
export const linkOf = Effect.fn("Installations.linkOf")(function* (token: Redacted.Redacted) {
  // The time alone ends it.
  yield* beyond;
  const vault = yield* Vault;
  const now = yield* DateTime.now;
  const [text, mark = ""] = String.split(".")(Redacted.value(token));
  const shown = Result.getSuccess(Base64Url.decode(mark));
  const isOurs = Option.isSome(shown) && (yield* vault.isMark("installation", text, shown.value));
  const until = Option.filter(DateTime.make(Number(text)), () => isOurs);
  const link: InstallationLink = (yield* isSetUp)
    ? { _tag: "Done" }
    : Option.isSome(until) && DateTime.isGreaterThan(until.value, now)
      ? { _tag: "Open", until: until.value }
      : { _tag: "Over", since: Option.getOrNull(until) };
  return link;
});

/** Strangers do not make wsctl hash passwords, or ask for passkeys, without a link. */
const requireOpen = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { _tag } = yield* linkOf(token);
  return _tag === "Open" ? undefined : yield* refuse("link_expired");
});

/** Looks at what the first administrator chose, so that they hear of a bad password before they enter the company. */
export const examine = Effect.fn("Installations.examine")(function* ({ administrator, token }: AdministratorByLink) {
  yield* requireOpen(token);
  if (administrator.password !== null) yield* NewPasswords.judge(administrator.password);
});

/** What a browser needs to have a device make the passkey of the first administrator. */
export const proposePasskey = Effect.fn("Installations.proposePasskey")(function* ({
  token,
  ...person
}: FirstPasskeyByLink) {
  yield* requireOpen(token);
  return yield* inquiry(SecondSteps.offerTo({ _tag: "Admin", id: yield* newId }, { ...person, passkeys: [] }));
});

/** With what somebody signs in who sets up the installation, and who they are. */
const keyOf = Effect.fnUntraced(function* (key: FirstKey) {
  if ("password" in key) {
    return { id: yield* newId, passwordHash: yield* NewPasswords.hash(key.password, Option.none()), created: null };
  }
  const id = Schema.decodeOption(AdminId)(yield* SecondSteps.proposedTo(key.passkey));
  return Option.isNone(id)
    ? yield* refuse("passkey_refused")
    : { id: id.value, passwordHash: null, created: key.passkey };
});

/**
 * Sets up the installation for whoever has the link, and signs them in as its
 * first administrator. Answers the token of their session, and recovery codes
 * for a passkey.
 */
export const follow = Effect.fn("Installations.follow")(function* ({
  administrator: { key, ...administrator },
  company: { companyAddress, vatRate, ...company },
  token,
}: InstallationByLink) {
  yield* requireOpen(token);
  const { ip } = columns(yield* Actor);
  const place = yield* verifyArea(companyAddress);
  const { created, ...holder } = yield* keyOf(key);
  const done = yield* furnish(
    { ...company, companyAddress: place, taxes: vatRate !== null },
    { ...administrator, ...holder },
    (person) =>
      Effect.gen(function* () {
        if (vatRate !== null) yield* TaxRules.addOwn(place.country, vatRate);
        const codes =
          created === null ? [] : yield* SecondSteps.keepFirstPasskey(person, administrator.language, created);
        return { codes, token: yield* Sessions.begin(person, [created === null ? "password" : "passkey"]) };
      }).pipe(asThemselves(person, ip)),
  );
  return Option.isNone(done) ? yield* refuse("link_expired") : done.value;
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
