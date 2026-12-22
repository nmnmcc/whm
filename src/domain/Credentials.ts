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

/** What someone who is signed in shows again. What is asked for is said by the answer to one that shows nothing. */
export const Confirmation = Schema.Struct({
  password: Schema.optionalKey(Password),
  code: Schema.optionalKey(SecondCode),
  passkey: Schema.optionalKey(PasskeyProof),
});
export type Confirmation = typeof Confirmation.Type;

/** Whether someone has shown again that it is them, or what they can show: the most that they have. */
export const ConfirmationAnswer = Schema.TaggedUnion({
  Confirmed: {},
  Password: {},
  SecondStep: SignInAnswer.cases.SecondStep.fields,
  /** Who came in another way has nothing to show here, and signs in again. */
  Nothing: {},
});
export type ConfirmationAnswer = typeof ConfirmationAnswer.Type;

/** What someone can change of how they sign in. */
export const SignInPart = Schema.Literals(["password", "totp", "passkeys", "codes"]);
export type SignInPart = typeof SignInPart.Type;

/** How someone signs in. */
export const SignInView = Schema.Struct({
  email: Email,
  /** Someone who came in another way may have none yet. */
  hasPassword: Schema.Boolean,
  /** Since when they are asked for the codes of an authenticator, if they are. */
  totpSince: Schema.NullOr(Schema.DateTimeUtc),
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

export const PasswordChange = Schema.Struct({ password: NewPassword });

export const EmailChange = Schema.Struct({ email: Email });

/** The secret that an authenticator keeps, in Base32. */
export const TotpSecret = Schema.Redacted(Schema.String).check(
  secretly((text) => /^[A-Z2-7]{32}$/.test(text), expects("totp_secret")),
);

/** A new secret to scan or to type into an authenticator. */
export const TotpProposal = Schema.Struct({ secret: TotpSecret, uri: Schema.Redacted(Schema.String) });

export const TotpActivation = Schema.Struct({ secret: TotpSecret, code: TotpCode });
export type TotpActivation = typeof TotpActivation.Type;
