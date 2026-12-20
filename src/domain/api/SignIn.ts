/** How whoever is signed in does that. It is the same on both sides. */
import { HttpApiEndpoint } from "effect/http-api";

import { Confirmation, PasswordChange, SignInView, TotpActivation, TotpProposal } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";

const error = [Refused, NotFound];

export const signInEndpoints = [
  HttpApiEndpoint.get("signIn", "/sign-in", { success: SignInView, error }),
  HttpApiEndpoint.put("changePassword", "/sign-in/password", { payload: PasswordChange, error }),
  HttpApiEndpoint.post("proposeTotp", "/sign-in/authenticator/proposal", { success: TotpProposal, error }),
  HttpApiEndpoint.put("enableTotp", "/sign-in/authenticator", { payload: TotpActivation, error }),
  HttpApiEndpoint.post("disableTotp", "/sign-in/authenticator/removal", { payload: Confirmation, error }),
] as const;
