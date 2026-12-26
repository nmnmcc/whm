/**
 * Whether a person has to show that they are one, and whether they have. The
 * puzzle of wsctl needs nobody else: its challenge is sealed, so that wsctl keeps
 * nothing until it comes back, and each is taken once. hCaptcha and Turnstile
 * are asked over the network whether the token of their widget is good.
 */
import { eq, gte } from "drizzle-orm";
import {
  Array,
  Context,
  DateTime,
  Duration,
  Effect,
  Number,
  Option,
  Redacted,
  Result,
  Schema,
  String,
  Struct,
} from "effect";
import { Digest } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { ActorKind } from "#domain/Actor";
import { addDays } from "#domain/CalendarDate";
import {
  type CaptchaFigures,
  type CaptchaInput,
  CaptchaKind,
  CaptchaPlace,
  type CaptchaService,
  CaptchaWho,
  figuredDays,
  isService,
  isSolved,
  type Puzzle,
} from "#domain/Captcha";
import { Unproven } from "#domain/Errors";
import { OptionalLine } from "#domain/Text";

import { columns } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import type { Admitted } from "./http/Policy.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { exchange, Http, json } from "./modules/Http.ts";
import { unreachable } from "./modules/ModuleError.ts";
import { audit, Office, officeWording } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";
import { Tallies } from "./Tallies.ts";

const { captchaDays, settings } = tables;
const key = "captcha";

const Stored = Schema.toCodecJson(
  Schema.Struct({
    kind: CaptchaKind,
    places: Schema.Array(CaptchaPlace),
    who: CaptchaWho,
    siteKey: OptionalLine,
    /** The secret of the service, sealed. */
    sealed: Schema.NullOr(Schema.Uint8ArrayFromBase64),
  }),
);
type Stored = typeof Stored.Type;

/** What there is from the start: the puzzle of wsctl, where programs do the most harm. */
const usual: Stored = {
  kind: "work",
  places: ["checkout", "registration", "contact", "signIn"],
  who: "visitors",
  siteKey: "",
  sealed: null,
};

const stored = Effect.gen(function* () {
  const { read } = yield* Database;
  const rows = yield* Effect.orDie(read.select({ value: settings.value }).from(settings).where(eq(settings.key, key)));
  return yield* Option.match(Array.head(rows), {
    onNone: () => Effect.succeed(usual),
    onSome: ({ value }) => Effect.orDie(Schema.decodeEffect(Stored)(value)),
  });
});

/** A service that shows people that wsctl asks whether they are one has its script, frames and requests. */
const hostsOf = {
  hcaptcha: ["https://hcaptcha.com", "https://*.hcaptcha.com"],
  turnstile: ["https://challenges.cloudflare.com"],
  work: [],
  none: [],
} satisfies Record<CaptchaKind, ReadonlyArray<string>>;

/** What the pages let in for the service that is chosen. */
export const admitted = Effect.map(stored, ({ kind }): Admitted => ({ hosts: hostsOf[kind], isStyled: false }));

export const view = Effect.map(stored, ({ sealed, ...shown }) => ({ ...shown, hasSecret: sealed !== null }));

export const save = Effect.fn("Captcha.save")(function* ({ secret, ...input }: CaptchaInput) {
  const writer = yield* Writer;
  const before = yield* stored;
  // The secret of one service is of no use with another.
  const kept = before.kind === input.kind ? before.sealed : null;
  const sealed = secret === undefined ? kept : yield* Vault.use((vault) => vault.seal("captcha", secret));
  const isComplete = !isService(input.kind) || sealed !== null;
  yield* isComplete ? Effect.void : refuse("captcha_incomplete");
  const value = yield* Effect.orDie(Schema.encodeEffect(Stored)({ ...input, sealed }));
  yield* writer.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  const { messages } = yield* officeWording;
  yield* audit({ _tag: "RecordSaved", record: "captcha", name: messages.vocabulary.captchaKind[input.kind] });
});

/**
 * With how many zero bits the digest of a solution has to begin. So many take a browser about a second, and cost whoever
 * sends thousands of requests as many seconds.
 */
export const Effort = Context.Reference<number>("wsctl/server/Captcha/Effort", { defaultValue: () => 16 });

/** How often people were asked in the last days, and how often they showed that they are there. */
export const figures = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const first = addDays(today, 1 - figuredDays);
  const found = yield* read.select().from(captchaDays).where(gte(captchaDays.day, first));
  const sums = (some: ReadonlyArray<typeof captchaDays.$inferSelect>) => ({
    asked: Number.sumAll(Array.map(some, Struct.get("asked"))),
    passed: Number.sumAll(Array.map(some, Struct.get("passed"))),
  });
  return {
    days: Array.makeBy(figuredDays, (index) => {
      const day = addDays(first, index);
      return { day, ...sums(Array.filter(found, (one) => one.day === day)) };
    }),
    places: Array.filterMap(CaptchaPlace.literals, (place) => {
      const there = Array.filter(found, (one) => one.place === place);
      return Array.isReadonlyArrayEmpty(there) ? Result.failVoid : Result.succeed({ place, ...sums(there) });
    }),
  } satisfies CaptchaFigures;
}).pipe(Effect.withSpan("Captcha.figures"));

/** Long enough for a form to be filled in after the puzzle was solved. */
const lifeOfPuzzle = Duration.minutes(10);

const Challenge = Schema.fromJsonString(
  Schema.Struct({
    until: Schema.Int,
    /** It stands in for a service that could not be asked. */
    isInstead: Schema.Boolean,
  }),
);

/** The puzzle of wsctl, on its own or instead of that of a service. */
const workFor = Effect.fnUntraced(function* (isInstead: boolean) {
  const until = DateTime.addDuration(yield* DateTime.now, lifeOfPuzzle).epochMilliseconds;
  const text = yield* Effect.orDie(Schema.encodeEffect(Challenge)({ until, isInstead }));
  const sealed = yield* Vault.use((vault) => vault.seal("puzzle", Redacted.make(text)));
  return { _tag: "Work", challenge: Base64Url.encode(sealed), bits: yield* Effort } satisfies Puzzle;
});

/** Whether the puzzle of wsctl was solved, in time, and for the first time. Where a service is chosen, only what stands in for it counts. */
const isWorked = Effect.fnUntraced(function* (shown: string, isInstead: boolean) {
  const [challenge, number = "", ...rest] = String.split(".")(shown);
  if (!/^\d{1,16}$/.test(number) || Array.isReadonlyArrayNonEmpty(rest)) return false;
  const sealed = Result.getOrUndefined(Base64Url.decode(challenge));
  const opened = sealed === undefined ? Option.none() : yield* Vault.use((vault) => vault.tryOpen("puzzle", sealed));
  const told = Option.flatMap(opened, (text) => Schema.decodeOption(Challenge)(Redacted.value(text)));
  const now = yield* DateTime.now;
  const isMeant = Option.exists(told, (one) => one.until > now.epochMilliseconds && (one.isInstead || !isInstead));
  if (!isMeant) return false;
  const digest = yield* Digest.Digest;
  const hashed = yield* Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(shown)));
  return isSolved(hashed, yield* Effort) && (yield* Limits.isFirst(["captcha", challenge], lifeOfPuzzle));
});

const verifiers = {
  hcaptcha: "https://api.hcaptcha.com/siteverify",
  turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
} as const;

const Verdict = Schema.Struct({ success: Schema.Boolean });

/** What a service says of the token of its widget, or that it cannot be asked. */
const said = Effect.fnUntraced(function* (
  service: CaptchaService,
  { sealed, siteKey }: Stored,
  shown: string,
  ip: string,
) {
  if (sealed === null) return "wrong";
  const secret = Redacted.value(yield* Vault.use((vault) => vault.open("captcha", sealed)));
  const { verifying } = yield* Http;
  const request = HttpClientRequest.post(verifiers[service], { acceptJson: true }).pipe(
    HttpClientRequest.bodyUrlParams({
      secret,
      response: shown,
      ...(ip === "" ? {} : { remoteip: ip }),
      ...(service === "hcaptcha" ? { sitekey: siteKey } : {}),
    }),
  );
  return yield* exchange(verifying, request).pipe(
    // Only what fails at the service itself says nothing of the token.
    Effect.flatMap((answer) =>
      answer.status >= 500
        ? unreachable(`${answer.status}`)
        : Effect.option(json(Verdict)(answer)).pipe(
            Effect.map((verdict) => (Option.exists(verdict, ({ success }) => success) ? "right" : "wrong")),
          ),
    ),
    Effect.catchTag("ModuleError", ({ detail }) =>
      Effect.as(Effect.logWarning(`${service} could not be asked about a token: ${detail}`), "unknown"),
    ),
  );
});

/**
 * Lets through who has shown that they are a person, where that is asked
 * for, and else answers with the puzzle that they have to solve first. While
 * a service cannot be asked, the puzzle of wsctl stands in for its own.
 */
export const check = Effect.fn("Captcha.check")(function* (
  places: ReadonlyArray<CaptchaPlace>,
  actor: ActorKind,
  shown = "",
) {
  const chosen = yield* stored;
  const { kind, siteKey } = chosen;
  const place = Array.findFirst(places, (one) => Array.contains(chosen.places, one));
  // Staff, and the programs that act for them, have shown who they are already.
  const isAsked = actor._tag === "Guest" || (chosen.who === "everybody" && actor._tag === "User");
  if (kind === "none" || !isAsked || Option.isNone(place)) return undefined;
  const tallies = yield* Tallies;
  const isTold = shown !== "" && shown.length <= 4000;
  if (isTold && (yield* isWorked(shown, isService(kind)))) return yield* tallies.check(place.value, "passed");
  const verdict = isTold && isService(kind) ? yield* said(kind, chosen, shown, columns(actor).ip) : "wrong";
  if (verdict === "right") return yield* tallies.check(place.value, "passed");
  yield* tallies.check(place.value, "asked");
  const puzzle =
    isService(kind) && verdict === "wrong"
      ? ({ _tag: "Widget", service: kind, siteKey } satisfies Puzzle)
      : yield* workFor(isService(kind));
  return yield* new Unproven({ puzzle });
});
