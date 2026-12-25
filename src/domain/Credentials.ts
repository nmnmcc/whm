/** What people type to sign in and to change how they do. */
import { Schema } from "effect";

import { Realm } from "./Access.ts";
import { Language } from "./Language.ts";
import { PasskeyCreated, PasskeyProof, PasskeyRequest, PasskeyView } from "./Passkeys.ts";
import { NewPassword, Password, SecondCode, TotpCode } from "./Password.ts";
import { expects, secretly } from "./Problem.ts";
import { Email } from "./Text.ts";
import { CodePurpose } from "./Vocabulary.ts";

export const SignIn = Schema.Struct({ email: Email, password: Password });
export type SignIn = typeof SignIn.Type;

/** For whom a code is, and what they want with it. */
export const CodeRequest = Schema.Struct({ email: Email, purpose: CodePurpose.pick(["sign_in", "password"]) });
export type CodeRequest = typeof CodeRequest.Type;

/** Who wants an account. */
export const AccountRequest = Schema.Struct({
  email: Email,
  /** In which the mail with the code is written, unless somebody signs in with the address already. */
  language: Language,
});
export type AccountRequest = typeof AccountRequest.Type;

/** How often a code from a mail can be tried. */
export const codeTries = 5;

/** The six digits from a mail. */
export const CodeEntry = Schema.Struct({ code: TotpCode });

/** With what somebody new signs in from then on. */
export const FirstKey = Schema.Union([
  Schema.Struct({ password: NewPassword }),
  Schema.Struct({ passkey: PasskeyCreated }),
]);
export type FirstKey = typeof FirstKey.Type;

/** What somebody shows besides the first thing: a code of the authenticator or a recovery code, or a passkey. */
export const SecondStep = Schema.Union([Schema.Struct({ code: SecondCode }), Schema.Struct({ passkey: PasskeyProof })]);
export type SecondStep = typeof SecondStep.Type;

/** Who has shown the first thing, and what they have set up for the second step besides recovery codes. */
const asked = { email: Email, hasAuthenticator: Schema.Boolean, hasPasskeys: Schema.Boolean };

/** How far somebody has come who signs in. The browser keeps what it needs to go on. */
export const SignInAnswer = Schema.TaggedUnion({
  Entered: {},
  SecondStep: asked,
  /** They wanted to choose a new password, or have to, as nobody had shown before that the address is theirs. */
  NewPassword: { email: Email },
  /** They wanted an account, and nobody signs in with the address yet. */
  NewAccount: { email: Email },
});
export type SignInAnswer = typeof SignInAnswer.Type;

/** Whose password can be chosen, until when, and where they are signed in now. */
export const PasswordChoice = Schema.Struct({
  email: Email,
  expiresAt: Schema.DateTimeUtc,
  /** On how many devices. */
  devices: Schema.Int,
});
export type PasswordChoice = typeof PasswordChoice.Type;

/** What a browser has begun, so that it can go on with that after the page was loaded again. */
export const BegunSignIn = Schema.TaggedUnion({
  /** Nothing, or it is over. */
  Nothing: {},
  /** A code was sent, if the address belongs to somebody or is for a new account. */
  Code: {
    email: Email,
    purpose: CodePurpose,
    /** From where it comes, if wsctl sends mails. */
    sender: Schema.NullOr(Email),
    sentAt: Schema.DateTimeUtc,
    expiresAt: Schema.DateTimeUtc,
  },
  SecondStep: asked,
  NewPassword: PasswordChoice.fields,
  /** They have shown that the address is theirs, and say next who they are. */
  NewAccount: { email: Email, expiresAt: Schema.DateTimeUtc },
});
export type BegunSignIn = typeof BegunSignIn.Type;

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
  SecondStep: {
    hasAuthenticator: Schema.Boolean,
    /** With which a browser asks for one of their passkeys, if they have any. */
    passkey: Schema.NullOr(PasskeyRequest),
  },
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

export const PasswordReset = Schema.Struct({
  /** That of the link from a mail. Without one, the browser has just shown a code. */
  token: Schema.NullOr(LinkToken),
  password: NewPassword,
  /** Whether they are signed out wherever else they are signed in. */
  endsOthers: Schema.Boolean,
});
export type PasswordReset = typeof PasswordReset.Type;

/** Where somebody signs in who has chosen a password, and how far they are with that. */
export const ResetAnswer = Schema.Struct({ realm: Realm, answer: SignInAnswer });
export type ResetAnswer = typeof ResetAnswer.Type;

export const PasswordChange = Schema.Struct({ password: NewPassword });

export const EmailChange = Schema.Struct({ email: Email });

/** What the link does that was sent to an address, for whoever is signed in and has asked for it. */
export const AddressProof = Schema.Struct({
  /** With what they sign in now. It is the same if they only show that it is theirs. */
  from: Email,
  to: Email,
  /** Where the mails about their accounts go, which changes nothing of. */
  accounts: Schema.Array(Email),
  /** Until when whoever reads the mails at the address of now could take it back. Nobody can if it was never shown to be theirs. */
  returnableUntil: Schema.NullOr(Schema.DateTimeUtc),
});
export type AddressProof = typeof AddressProof.Type;

/** A change of an address that can still be taken back. */
export const AddressReturn = Schema.Struct({
  /** With what they signed in before, and do again. */
  email: Email,
  /** With what they sign in until then. */
  current: Email,
  until: Schema.DateTimeUtc,
});
export type AddressReturn = typeof AddressReturn.Type;

/** The secret that an authenticator keeps, in Base32. */
export const TotpSecret = Schema.Redacted(Schema.String).check(
  secretly((text) => /^[A-Z2-7]{32}$/.test(text), expects("totp_secret")),
);

/** A new secret to scan or to type into an authenticator. */
export const TotpProposal = Schema.Struct({ secret: TotpSecret, uri: Schema.Redacted(Schema.String) });

export const TotpActivation = Schema.Struct({ secret: TotpSecret, code: TotpCode });
export type TotpActivation = typeof TotpActivation.Type;
