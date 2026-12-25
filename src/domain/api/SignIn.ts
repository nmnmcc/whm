/** How whoever is signed in does that. It is the same on both sides. */
import { Schema } from "effect";
import { HttpApiEndpoint } from "effect/http-api";

import {
  CodesProposal,
  CodesRenewal,
  NoticeChoice,
  PasswordChange,
  SignInView,
  TotpActivation,
  TotpProposal,
} from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { PasskeyId, SessionId } from "../Ids.ts";
import { NewPasskey, PasskeyOffer } from "../Passkeys.ts";
import { RecoveryCodes } from "../Password.ts";
import { SessionView, SignInEvent } from "../Sessions.ts";
import { SignInNotice } from "../Vocabulary.ts";
import { Confirmed } from "./Access.ts";

const error = [Refused, NotFound];

export const signInEndpoints = [
  /** How somebody signs in: with an authenticator or passkeys, and how many recovery codes are left. */
  HttpApiEndpoint.get("signIn", "/sign-in", { success: SignInView, error }),
  /** Everywhere that somebody is signed in, the place used last first. */
  HttpApiEndpoint.get("sessions", "/sign-in/sessions", { success: Schema.Array(SessionView), error }),
  /** The last times that somebody signed in or tried to, the newest first. */
  HttpApiEndpoint.get("signInLog", "/sign-in/log", { success: Schema.Array(SignInEvent), error }),
  /** Says whether somebody has mails about something that concerns how they sign in. Fewer than before is told by a mail. */
  HttpApiEndpoint.put("chooseSignInNotice", "/sign-in/notices/:notice", {
    params: { notice: SignInNotice },
    payload: NoticeChoice,
    error,
  }).middleware(Confirmed),
  /** Signs somebody out everywhere except here. */
  HttpApiEndpoint.delete("endOtherSessions", "/sign-in/sessions", { error }),
  /** Signs somebody out in one place. */
  HttpApiEndpoint.delete("endSession", "/sign-in/sessions/:id", { params: { id: SessionId }, error }),
  /** Changes the password of whoever is signed in, and ends their other sessions. */
  HttpApiEndpoint.put("changePassword", "/sign-in/password", { payload: PasswordChange, error }).middleware(Confirmed),
  /** Does without a password, for whoever gets in with something else, and ends their other sessions. */
  HttpApiEndpoint.delete("removePassword", "/sign-in/password", { error }).middleware(Confirmed),
  /** Proposes a secret for an authenticator, which counts once a code of it was entered. */
  HttpApiEndpoint.post("proposeTotp", "/sign-in/authenticator/proposal", { success: TotpProposal, error }).middleware(
    Confirmed,
  ),
  /** Answers with recovery codes if this is the first second step. */
  HttpApiEndpoint.put("enableTotp", "/sign-in/authenticator", {
    payload: TotpActivation,
    success: RecoveryCodes,
    error,
  }).middleware(Confirmed),
  /** Takes the authenticator away. */
  HttpApiEndpoint.delete("disableTotp", "/sign-in/authenticator", { error }).middleware(Confirmed),
  /** Answers with what a browser needs to have a device make a passkey. */
  HttpApiEndpoint.post("proposePasskey", "/sign-in/passkeys/proposal", { success: PasskeyOffer, error }).middleware(
    Confirmed,
  ),
  /** Answers with recovery codes if this is the first second step. */
  HttpApiEndpoint.post("addPasskey", "/sign-in/passkeys", {
    payload: NewPasskey,
    success: RecoveryCodes,
    error,
  }).middleware(Confirmed),
  /** Takes a passkey away. */
  HttpApiEndpoint.delete("removePasskey", "/sign-in/passkeys/:id", { params: { id: PasskeyId }, error }).middleware(
    Confirmed,
  ),
  /** Proposes other recovery codes, which count once they are kept. Those of now work until then. */
  HttpApiEndpoint.post("proposeCodes", "/sign-in/recovery-codes/proposal", {
    success: CodesProposal,
    error,
  }).middleware(Confirmed),
  /** Keeps the recovery codes of a proposal, which is good once and for an hour. Those from before do not work any more. */
  HttpApiEndpoint.put("renewCodes", "/sign-in/recovery-codes", { payload: CodesRenewal, error }).middleware(Confirmed),
] as const;
