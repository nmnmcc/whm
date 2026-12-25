/** What people type to sign in and to change how they do. */
import { Array, Schema } from "effect";

import { Language } from "./Language.ts";
import { PasskeyCreated, PasskeyProof, PasskeyRequest, PasskeyView } from "./Passkeys.ts";
import { NewPassword, Password, RecoveryCodes, SecondCode, TotpCode } from "./Password.ts";
import { expects, secretly } from "./Problem.ts";
import { Email, Line } from "./Text.ts";
import { CodePurpose, SignInNotice, SignInWay } from "./Vocabulary.ts";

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
  /** Whether they are asked for a second step afterwards. If not, a passkey can take the place of the password. */
  hasSecondStep: Schema.Boolean,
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
export const SignInPart = Schema.Literals(["password", "authenticator", "passkey", "codes"]);
export type SignInPart = typeof SignInPart.Type;

/** When somebody used something to sign in for the last time, as far as the log goes back. */
const LastUse = Schema.NullOr(Schema.DateTimeUtc);

/** How someone signs in. */
export const SignInView = Schema.Struct({
  email: Email,
  /** Since when they have the password of now. Someone who came in another way may have none. */
  passwordSince: Schema.NullOr(Schema.DateTimeUtc),
  /** Since when they are asked for the codes of an authenticator, if they are. */
  totpSince: Schema.NullOr(Schema.DateTimeUtc),
  passkeys: Schema.Array(PasskeyView),
  /** How many of the recovery codes were not used yet. */
  codesLeft: Schema.Int,
  /** Whether the operator demands a second step. */
  isDemanded: Schema.Boolean,
  /** Whether they get in with a code from a mail. Nobody of the staff does. */
  mailCodes: Schema.NullOr(Schema.Boolean),
  /** With what alone they get in, if that is only one thing. It cannot be taken away. */
  onlyWay: Schema.NullOr(SignInWay),
  lastUses: Schema.Struct({ password: LastUse, totp: LastUse, recovery_code: LastUse, mail: LastUse }),
  /** What they have mails about. */
  notices: Schema.Array(SignInNotice),
});
export type SignInView = typeof SignInView.Type;

/** Whether somebody has something to show besides the first thing. */
export const hasSecondStep = ({ passkeys, totpSince }: SignInView): boolean =>
  totpSince !== null || Array.isReadonlyArrayNonEmpty(passkeys);

/** The secret of a link that was sent by mail. */
export const LinkToken = Schema.Redacted(Schema.String.check(Schema.isMaxLength(100)));

export const ResetRequest = Schema.Struct({ email: Email });

export const PasswordReset = Schema.Struct({
  /** That of the link from a mail. Without one, the browser has just shown a code. */
  token: Schema.NullOr(LinkToken),
  /** The new password, or a passkey that takes its place. */
  key: FirstKey,
  /** Whether they are signed out wherever else they are signed in. */
  endsOthers: Schema.Boolean,
});
export type PasswordReset = typeof PasswordReset.Type;

/** How far somebody has come who has chosen a new password or a passkey instead. */
export const PasswordChosen = Schema.Struct({
  answer: SignInAnswer,
  /** With a passkey, for the day on which they have lost it. */
  codes: RecoveryCodes,
});
export type PasswordChosen = typeof PasswordChosen.Type;

/** What the link from a mail does for one of the staff. */
export const StaffLink = Schema.TaggedUnion({
  /** It lets somebody new accept the account that was made for them. */
  Invitation: {
    email: Email,
    name: Schema.String,
    role: Schema.String,
    /** Who has made the account, if they are still there. */
    madeBy: Schema.NullOr(Schema.String),
    /** Whether they have to set up a second step besides a password. */
    needsSecondStep: Schema.Boolean,
    expiresAt: Schema.DateTimeUtc,
  },
  /** It lets somebody choose a new password. */
  NewPassword: PasswordChoice.fields,
});
export type StaffLink = typeof StaffLink.Type;

/** How somebody new among the staff accepts their account. */
export const Joining = Schema.Struct({ token: LinkToken, name: Line, key: FirstKey });
export type Joining = typeof Joining.Type;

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

/** The secret by which a proposal of recovery codes is known. Only the server can read what is in it. */
const Proposal = Schema.Redacted(Schema.String.check(Schema.isMaxLength(2000)));

/** Recovery codes that count once they are kept. Until then those from before do. */
export const CodesProposal = Schema.Struct({ codes: RecoveryCodes, proposal: Proposal });

export const CodesRenewal = Schema.Struct({ proposal: Proposal });
export type CodesRenewal = typeof CodesRenewal.Type;

/** Whether somebody has mails about something. */
export const NoticeChoice = Schema.Struct({ isWanted: Schema.Boolean });

/** Whether somebody gets in with a code from a mail. */
export const MailCodesChoice = Schema.Struct({ allowed: Schema.Boolean });
