/** A password someone chooses. Length beats rules about characters (NIST SP 800-63B). */
import { Schema } from "effect";

export const minimumLength = 10;
export const maximumLength = 256;

/** A password as someone types it to sign in. Its length bounds the work that a guess can cause. */
export const Password = Schema.Redacted(Schema.String.check(Schema.isMaxLength(maximumLength)));

export const NewPassword = Schema.Redacted(
  Schema.String.check(Schema.isMinLength(minimumLength), Schema.isMaxLength(maximumLength)),
);

/** The code of six digits that an authenticator shows. */
export const TotpCode = Schema.Redacted(
  Schema.Trim.check(Schema.isPattern(/^\d{6}$/, { expected: "a code of six digits" })),
);
