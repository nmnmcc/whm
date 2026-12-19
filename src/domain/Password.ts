/** A password someone chooses. Length beats rules about characters (NIST SP 800-63B). */
import { Schema } from "effect";

import { expects, secretly } from "./Problem.ts";
import { Code } from "./Text.ts";

export const minimumLength = 10;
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

/** The code of six digits that an authenticator shows. */
export const TotpCode = Schema.Redacted(Code).check(secretly((text) => /^\d{6}$/.test(text), expects("totp_code")));
