/**
 * Showing that a person is there, before wsctl does what programs would do by
 * the thousand: make accounts, try passwords, order with stolen cards, look up
 * domains. The first way needs nobody else: the browser searches for a number
 * that makes a digest begin with enough zeros, which costs it about a second
 * and wsctl one digest to check. hCaptcha and Turnstile can take its place.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Secret } from "./Modules.ts";
import { OptionalLine } from "./Text.ts";

/** How people show it: by a puzzle of wsctl's own, by a service, or not at all. */
export const CaptchaKind = Schema.Literals(["work", "hcaptcha", "turnstile", "none"]);
export type CaptchaKind = typeof CaptchaKind.Type;

/** The services that can stand in for the puzzle of wsctl. */
export const CaptchaService = CaptchaKind.pick(["hcaptcha", "turnstile"]);
export type CaptchaService = typeof CaptchaService.Type;
export const isService = Schema.is(CaptchaService);

/** Where people are asked. */
export const CaptchaPlace = Schema.Literals([
  "checkout",
  "domainSearch",
  "registration",
  "contact",
  "ticket",
  "signIn",
]);
export type CaptchaPlace = typeof CaptchaPlace.Type;

/** Only whoever is not signed in, or everybody. */
export const CaptchaWho = Schema.Literals(["visitors", "everybody"]);
export type CaptchaWho = typeof CaptchaWho.Type;

const captcha = {
  kind: CaptchaKind,
  places: Schema.Array(CaptchaPlace),
  who: CaptchaWho,
  /** What the service gives for the pages. Anybody may see it. */
  siteKey: OptionalLine,
};

/** As staff see it. The secret of the service never leaves wsctl. */
export const CaptchaView = Schema.Struct({ ...captcha, hasSecret: Schema.Boolean });
export type CaptchaView = typeof CaptchaView.Type;

/** As staff change it. Without a secret, the one there is stays. */
export const CaptchaInput = Schema.Struct({ ...captcha, secret: Schema.optionalKey(Secret) }).check(
  Schema.makeFilter(
    ({ kind, siteKey }) => !isService(kind) || siteKey !== "" || { path: ["siteKey"], issue: "a site key" },
    { expected: "a site key for the service", problem: { _tag: "Missing" } },
  ),
);
export type CaptchaInput = typeof CaptchaInput.Type;

const checks = {
  /** How often somebody was asked. */
  asked: Schema.Int,
  /** How often they showed it. Whoever did not was turned away, or went. */
  passed: Schema.Int,
};

/** For how many days it is told how often people were asked. */
export const figuredDays = 7;

export const CaptchaFigures = Schema.Struct({
  /** One for each day, the oldest first. */
  days: Schema.Array(Schema.Struct({ day: CalendarDate, ...checks })),
  /** Those where nobody was asked are not there. */
  places: Schema.Array(Schema.Struct({ place: CaptchaPlace, ...checks })),
});
export type CaptchaFigures = typeof CaptchaFigures.Type;

/** What the browser has to solve. */
export const Puzzle = Schema.TaggedUnion({
  /** A number that makes the digest of `challenge.number` begin with `bits` zero bits. */
  Work: { challenge: Schema.String, bits: Schema.Int },
  Widget: { service: CaptchaService, siteKey: Schema.String },
});
export type Puzzle = typeof Puzzle.Type;

/** The header in which a request carries what was solved. */
export const proofHeader = "wsctl-captcha";

/** What is sent for the puzzle of wsctl: the challenge, a dot, and the number. */
export const workOf = (challenge: string, number: number): string => `${challenge}.${number}`;

/** Whether a digest begins with at least that many zero bits. */
export const isSolved = (digest: Uint8Array, bits: number): boolean => {
  const whole = Math.floor(bits / 8);
  const rest = bits % 8;
  const zeros = digest.subarray(0, whole).every((byte) => byte === 0);
  const next = digest[whole] ?? 0;
  return zeros && (rest === 0 || next >> (8 - rest) === 0);
};
