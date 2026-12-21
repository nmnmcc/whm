/** What people type to sign in and to change how they do. */
import { Schema } from "effect";

import { PasskeyProof, PasskeyRequest, PasskeyView } from "./Passkeys.ts";
import { NewPassword, Password, SecondCode, TotpCode } from "./Password.ts";
import { expects, secretly } from "./Problem.ts";
import { Email } from "./Text.ts";

export const SignIn = Schema.Struct({
  email: Email,
  password: Password,
  /** One of these two is asked for once the password was right, if the person has set up a second step. */
  code: Schema.NullOr(SecondCode),
  passkey: Schema.optionalKey(PasskeyProof),
});
export type SignIn = typeof SignIn.Type;

/** Whether someone who knew the password is signed in, or what they still have to show. */
export const SignInAnswer = Schema.TaggedUnion({
  Entered: {},
  SecondStep: {
    hasAuthenticator: Schema.Boolean,
    /** With which a browser asks for one of their passkeys, if they have any. */
    passkey: Schema.NullOr(PasskeyRequest),
  },
});
export type SignInAnswer = typeof SignInAnswer.Type;

/** How someone signs in. */
export const SignInView = Schema.Struct({
  email: Email,
  /** Someone who came in another way may have none yet. */
  hasPassword: Schema.Boolean,
  hasTotp: Schema.Boolean,
  passkeys: Schema.Array(PasskeyView),
  /** How many of the recovery codes were not used yet. */
  codesLeft: Schema.Int,
  /** Whether the operator demands a second step. */
  isDemanded: Schema.Boolean,
});
export type SignInView = typeof SignInView.Type;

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
