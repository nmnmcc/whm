/** A password someone chooses. Length beats rules about characters (NIST SP 800-63B). */
import { Array, pipe, Result, Schema, String } from "effect";

import { expects, secretly } from "./Problem.ts";
import { Code } from "./Text.ts";

/** What every installation demands. The operator can demand more. */
export const minimumLength = 12;
export const maximumLength = 256;

const short = secretly((text) => text.length <= maximumLength, {
  expected: `at most ${maximumLength} characters`,
  problem: { _tag: "TooLong", most: maximumLength },
});

/** A password as someone types it to sign in. Its length bounds the work that a guess can cause. */
export const Password = Schema.Redacted(Schema.String).check(
  secretly((text) => text !== "", { expected: "a password", problem: { _tag: "Missing" } }),
  short,
);

export const NewPassword = Password.check(
  secretly((text) => text.length >= minimumLength, {
    expected: `at least ${minimumLength} characters`,
    problem: { _tag: "TooShort", least: minimumLength },
  }),
);

/** A password that is stored, for someone who asked to see it. */
export const ShownPassword = Schema.Struct({ password: Schema.Redacted(Schema.String) });

const digits = /^\d{6}$/;
const recovery = /^(?:[A-Za-z0-9]{4}[\s-]?){3}[A-Za-z0-9]{4}$/;

/** The code of six digits that an authenticator shows. */
export const TotpCode = Schema.Redacted(Code).check(secretly((text) => digits.test(text), expects("totp_code")));

/** One of the codes for the day on which somebody has lost everything else. */
export const RecoveryCode = Schema.Redacted(Code).check(
  secretly((text) => recovery.test(text), expects("recovery_code")),
);

/** What someone types who has shown the password: the code of an authenticator, or one of their recovery codes. */
export const SecondCode = Schema.Redacted(Code).check(
  secretly((text) => digits.test(text) || recovery.test(text), expects("second_code")),
);

/** How many recovery codes somebody gets. */
export const codesEach = 10;

/** Codes for the day on which somebody has lost everything else. Each works once, and they are told only once. */
export const RecoveryCodes = Schema.Array(Schema.Redacted(Schema.String));

/** How hard a password is to guess. */
export const Strength = Schema.Literals(["weak", "fair", "good", "strong"]);
export type Strength = typeof Strength.Type;

/** How many characters there are of each kind that someone who guesses has to try. */
const kinds = [
  { of: /[a-z]/, size: 26 },
  { of: /[A-Z]/, size: 26 },
  { of: /[0-9]/, size: 10 },
  { of: /[^A-Za-z0-9]/, size: 33 },
];

/**
 * Judges a password from afar, by the bits that a guess has to get right. A
 * character that goes on from the one before, as in "aaa", "abc" or "321",
 * adds next to nothing, and letters in a word a good deal less than letters at
 * random.
 */
export const strengthOf = (password: string): Strength => {
  const codes = Array.filterMap(Array.fromIterable(password), (character) =>
    Result.fromOption(String.codePointAt(0)(character), () => undefined),
  );
  const steps = Array.zipWith(Array.drop(codes, 1), codes, (next, before) => next - before);
  const goesOn = Array.filter(steps, (step, index) => Math.abs(step) <= 1 && step === steps[index - 1]).length;
  const isWord = /^[\p{L}\s]*$/u.test(password);
  const size = pipe(
    kinds,
    Array.filter(({ of }) => of.test(password)),
    Array.reduce(0, (sum, kind) => sum + kind.size),
  );
  const bits = (codes.length - goesOn) * (isWord ? 2.6 : Math.log2(Math.max(size, 2)) * 0.8);
  return bits < 35 ? "weak" : bits < 50 ? "fair" : bits < 65 ? "good" : "strong";
};
