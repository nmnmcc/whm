/** Where somebody is signed in, and with what. */
import { Array, Option, Schema, String } from "effect";

import { ActivityId, CustomerId, SessionId } from "./Ids.ts";
import { Guessed, SignInWay } from "./Vocabulary.ts";

/** Browsers and systems by the names that their makers gave them, which are the same in every language. */
export const Browser = Schema.Literals(["Chrome", "Edge", "Firefox", "Opera", "Safari", "Samsung Internet"]);
export type Browser = typeof Browser.Type;

export const System = Schema.Literals(["Android", "ChromeOS", "iOS", "Linux", "macOS", "Windows"]);
export type System = typeof System.Type;

/** Whether the keyboard has the key ⌘ for commands, as those for the systems of Apple do. All others have Ctrl. */
export const hasCommandKey = (system: System | null): boolean => system === "macOS" || system === "iOS";

/** With what somebody comes, as far as their browser says so and wsctl knows it. A browser could say anything. */
export const Device = Schema.Struct({ browser: Schema.NullOr(Browser), system: Schema.NullOr(System) });
export type Device = typeof Device.Type;

/** Many browsers name others as well, so that they are served like them. The one that they are comes first here. */
const browsers: ReadonlyArray<readonly [Browser, RegExp]> = [
  ["Edge", /\bEdg(e|A|iOS)?\//],
  ["Opera", /\b(OPR|OPiOS|Opera)\b/],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /\b(Chrome|Chromium|CriOS)\//],
  ["Safari", /\bSafari\//],
];

const systems: ReadonlyArray<readonly [System, RegExp]> = [
  ["iOS", /\b(iPhone|iPad|iPod)\b/],
  ["Android", /\bAndroid\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["Windows", /\bWindows\b/],
  ["macOS", /\b(Macintosh|Mac OS X)\b/],
  ["Linux", /\b(Linux|X11)\b/],
];

const named = <A>(names: ReadonlyArray<readonly [A, RegExp]>, text: string): A | null =>
  Option.getOrNull(
    Option.map(
      Array.findFirst(names, ([, sign]) => sign.test(text)),
      ([name]) => name,
    ),
  );

/** Reads the header `User-Agent`. */
export const deviceOf = (userAgent: string): Device => {
  // Whoever sends it chooses how long it is. What matters stands at the beginning.
  const text = String.takeLeft(500)(userAgent);
  return { browser: named(browsers, text), system: named(systems, text) };
};

/** That somebody signed in, or tried to. Tries that failed one after the other from the same place are one of them. */
export const SignInEvent = Schema.Struct({
  id: ActivityId,
  /** The moment of the last of them, if there were several. */
  at: Schema.DateTimeUtc,
  device: Device,
  /** The address that they came from. */
  ip: Schema.String,
  outcome: Schema.TaggedUnion({
    /** They are in, with what they have shown, the first thing first. */
    Entered: { ways: Schema.Array(SignInWay) },
    Refused: { guessed: Guessed, times: Schema.Int },
  }),
});
export type SignInEvent = typeof SignInEvent.Type;

/** One place where somebody is signed in. */
export const SessionView = Schema.Struct({
  id: SessionId,
  device: Device,
  /** The address from which they signed in. */
  ip: Schema.String,
  createdAt: Schema.DateTimeUtc,
  /** When it was last used, to a few minutes. */
  seenAt: Schema.DateTimeUtc,
  /** When it ends by itself if it is not used again. */
  expiresAt: Schema.DateTimeUtc,
  /** The account that they have chosen there. An administrator acts for that customer there. */
  account: Schema.NullOr(Schema.Struct({ id: CustomerId, name: Schema.String })),
  /** Whether it is the one with which this was asked. */
  isHere: Schema.Boolean,
});
export type SessionView = typeof SessionView.Type;

/** The device with which this was asked. */
export const hereAmong = (sessions: ReadonlyArray<SessionView>): Device | null =>
  Option.getOrNull(
    Option.map(
      Array.findFirst(sessions, ({ isHere }) => isHere),
      ({ device }) => device,
    ),
  );
