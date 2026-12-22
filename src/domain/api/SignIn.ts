/** How whoever is signed in does that. It is the same on both sides. */
import { HttpApiEndpoint } from "effect/http-api";

import { PasswordChange, SignInView, TotpActivation, TotpProposal } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { PasskeyId } from "../Ids.ts";
import { NewPasskey, PasskeyOffer } from "../Passkeys.ts";
import { RecoveryCodes } from "../Password.ts";
import { Confirmed } from "./Access.ts";

const error = [Refused, NotFound];

export const signInEndpoints = [
  HttpApiEndpoint.get("signIn", "/sign-in", { success: SignInView, error }),
  HttpApiEndpoint.put("changePassword", "/sign-in/password", { payload: PasswordChange, error }).middleware(Confirmed),
  HttpApiEndpoint.post("proposeTotp", "/sign-in/authenticator/proposal", { success: TotpProposal, error }).middleware(
    Confirmed,
  ),
  /** Answers with recovery codes if this is the first second step. */
  HttpApiEndpoint.put("enableTotp", "/sign-in/authenticator", {
    payload: TotpActivation,
    success: RecoveryCodes,
    error,
  }).middleware(Confirmed),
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
  HttpApiEndpoint.delete("removePasskey", "/sign-in/passkeys/:id", { params: { id: PasskeyId }, error }).middleware(
    Confirmed,
  ),
  /** Those from before do not work any more. */
  HttpApiEndpoint.post("renewCodes", "/sign-in/recovery-codes", { success: RecoveryCodes, error }).middleware(
    Confirmed,
  ),
] as const;
