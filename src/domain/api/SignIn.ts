/** How whoever is signed in does that. It is the same on both sides. */
import { HttpApiEndpoint } from "effect/http-api";

import { Confirmation, PasswordChange, SignInView, TotpActivation, TotpProposal } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { PasskeyId } from "../Ids.ts";
import { NewPasskey, PasskeyOffer } from "../Passkeys.ts";
import { RecoveryCodes } from "../Password.ts";

const error = [Refused, NotFound];

export const signInEndpoints = [
  HttpApiEndpoint.get("signIn", "/sign-in", { success: SignInView, error }),
  HttpApiEndpoint.put("changePassword", "/sign-in/password", { payload: PasswordChange, error }),
  HttpApiEndpoint.post("proposeTotp", "/sign-in/authenticator/proposal", { success: TotpProposal, error }),
  /** Answers with recovery codes if this is the first second step. */
  HttpApiEndpoint.put("enableTotp", "/sign-in/authenticator", {
    payload: TotpActivation,
    success: RecoveryCodes,
    error,
  }),
  HttpApiEndpoint.post("disableTotp", "/sign-in/authenticator/removal", { payload: Confirmation, error }),
  /** Answers with what a browser needs to have a device make a passkey. */
  HttpApiEndpoint.post("proposePasskey", "/sign-in/passkeys/proposal", {
    payload: Confirmation,
    success: PasskeyOffer,
    error,
  }),
  /** Answers with recovery codes if this is the first second step. */
  HttpApiEndpoint.post("addPasskey", "/sign-in/passkeys", { payload: NewPasskey, success: RecoveryCodes, error }),
  HttpApiEndpoint.post("removePasskey", "/sign-in/passkeys/:id/removal", {
    params: { id: PasskeyId },
    payload: Confirmation,
    error,
  }),
  /** Those from before do not work any more. */
  HttpApiEndpoint.post("renewCodes", "/sign-in/recovery-codes", {
    payload: Confirmation,
    success: RecoveryCodes,
    error,
  }),
] as const;
