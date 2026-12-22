/**
 * Whether a person has to show that they are one, and whether they have. The
 * puzzle of wsctl needs nobody else: its challenge is sealed, so that wsctl keeps
 * nothing until it comes back, and each is taken once. hCaptcha and Turnstile
 * are asked over the network whether the token of their widget is good.
 */
import { eq } from "drizzle-orm";
import { Array, Context, DateTime, Duration, Effect, Option, Redacted, Result, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { ActorKind } from "#domain/Actor";
import {
  type CaptchaInput,
  CaptchaKind,
  CaptchaPlace,
  CaptchaWho,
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
import { exchange, Http, isSuccess, json } from "./modules/Http.ts";
import { audit, officeWording } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const { settings } = tables;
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

/** Long enough for a form to be filled in after the puzzle was solved. */
const lifeOfPuzzle = Duration.minutes(10);

const Challenge = Schema.fromJsonString(Schema.Struct({ until: Schema.Int }));

const puzzleOf = Effect.fnUntraced(function* ({ kind: chosen, siteKey }: Stored) {
  if (isService(chosen)) return { _tag: "Widget", service: chosen, siteKey } satisfies Puzzle;
  const until = DateTime.addDuration(yield* DateTime.now, lifeOfPuzzle).epochMilliseconds;
  const text = yield* Effect.orDie(Schema.encodeEffect(Challenge)({ until }));
  const sealed = yield* Vault.use((vault) => vault.seal("puzzle", Redacted.make(text)));
  return { _tag: "Work", challenge: Base64Url.encode(sealed), bits: yield* Effort } satisfies Puzzle;
});

/** Whether the puzzle of wsctl was solved, in time, and for the first time. */
const isWorked = Effect.fnUntraced(function* (shown: string) {
  const [challenge, number = "", ...rest] = String.split(".")(shown);
  if (!/^\d{1,16}$/.test(number) || Array.isReadonlyArrayNonEmpty(rest)) return false;
  const sealed = Result.getOrUndefined(Base64Url.decode(challenge));
  const opened = sealed === undefined ? Option.none() : yield* Vault.use((vault) => vault.tryOpen("puzzle", sealed));
  const told = Option.flatMap(opened, (text) => Schema.decodeOption(Challenge)(Redacted.value(text)));
  const now = yield* DateTime.now;
  if (!Option.exists(told, ({ until }) => until > now.epochMilliseconds)) return false;
  const digest = yield* Digest.Digest;
  const hashed = yield* Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(shown)));
  return isSolved(hashed, yield* Effort) && (yield* Limits.isFirst(["captcha", challenge], lifeOfPuzzle));
});

const verifiers = {
  hcaptcha: "https://api.hcaptcha.com/siteverify",
  turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
} as const;

const Verdict = Schema.Struct({ success: Schema.Boolean });

/** Whether the service says that the token of its widget is good. If it cannot be asked, nobody gets through. */
const isAttested = Effect.fnUntraced(function* ({ kind: chosen, sealed, siteKey }: Stored, shown: string, ip: string) {
  if (!isService(chosen) || sealed === null) return false;
  const secret = Redacted.value(yield* Vault.use((vault) => vault.open("captcha", sealed)));
  const { verifying } = yield* Http;
  const request = HttpClientRequest.post(verifiers[chosen], { acceptJson: true }).pipe(
    HttpClientRequest.bodyUrlParams({
      secret,
      response: shown,
      ...(ip === "" ? {} : { remoteip: ip }),
      ...(chosen === "hcaptcha" ? { sitekey: siteKey } : {}),
    }),
  );
  return yield* exchange(verifying, request).pipe(
    Effect.flatMap((answer) => (isSuccess(answer) ? json(Verdict)(answer) : Effect.succeed({ success: false }))),
    Effect.map(({ success }) => success),
    Effect.catchTag("ModuleError", ({ detail }) =>
      Effect.as(Effect.logWarning(`${chosen} could not be asked about a token: ${detail}`), false),
    ),
  );
});

/**
 * Lets through who has shown that they are a person, where that is asked
 * for, and else answers with the puzzle that they have to solve first.
 */
export const check = Effect.fn("Captcha.check")(function* (
  places: ReadonlyArray<CaptchaPlace>,
  actor: ActorKind,
  shown: string | undefined,
) {
  const chosen = yield* stored;
  // Staff, and the programs that act for them, have shown who they are already.
  const isAsked =
    chosen.kind !== "none" &&
    Array.isReadonlyArrayNonEmpty(Array.intersection(chosen.places, places)) &&
    (actor._tag === "Guest" || (chosen.who === "everybody" && actor._tag === "User"));
  const isProven =
    !isAsked ||
    (shown !== undefined &&
      shown.length <= 4000 &&
      (chosen.kind === "work" ? yield* isWorked(shown) : yield* isAttested(chosen, shown, columns(actor).ip)));
  return isProven ? undefined : yield* new Unproven({ puzzle: yield* puzzleOf(chosen) });
});
