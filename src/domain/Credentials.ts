/** What people type to sign in and to change how they do. */
import { Schema } from "effect";

import { NewPassword, Password, TotpCode } from "./Password.ts";
import { expects, secretly } from "./Problem.ts";
import { Email } from "./Text.ts";

export const SignIn = Schema.Struct({
  email: Email,
  password: Password,
  /** Asked for once the password was right, if the account wants one. */
  code: Schema.NullOr(TotpCode),
});
export type SignIn = typeof SignIn.Type;

/** How someone signs in. */
export const SignInView = Schema.Struct({ email: Email, hasTotp: Schema.Boolean });

/** The secret of a link that was sent by mail. */
export const LinkToken = Schema.Redacted(Schema.String.check(Schema.isMaxLength(100)));

export const ResetRequest = Schema.Struct({ email: Email });

export const PasswordReset = Schema.Struct({ token: LinkToken, password: NewPassword });
export type PasswordReset = typeof PasswordReset.Type;

/** Whoever changes how they sign in shows that they know the password. */
export const PasswordChange = Schema.Struct({ current: Password, next: NewPassword });
export type PasswordChange = typeof PasswordChange.Type;

export const EmailChange = Schema.Struct({ email: Email, password: Password });
export type EmailChange = typeof EmailChange.Type;

/** The secret that an authenticator keeps, in Base32. */
export const TotpSecret = Schema.Redacted(Schema.String).check(
  secretly((text) => /^[A-Z2-7]{32}$/.test(text), expects("totp_secret")),
);

/** A new secret to scan or to type into an authenticator. */
export const TotpProposal = Schema.Struct({ secret: TotpSecret, uri: Schema.Redacted(Schema.String) });

export const TotpActivation = Schema.Struct({ secret: TotpSecret, code: TotpCode, password: Password });
export type TotpActivation = typeof TotpActivation.Type;

export const Confirmation = Schema.Struct({ password: Password });
