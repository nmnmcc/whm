/** What is open to everyone: to sign in, and to make an account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Realm } from "../Access.ts";
import { Registration } from "../Accounts.ts";
import { LinkToken, PasswordReset, ResetRequest, SignIn, SignInAnswer } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { PasskeyProof, PasskeyRequest } from "../Passkeys.ts";
import { VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const params = { realm: Realm };

export class EntranceApi extends HttpApiGroup.make("entrance")
  .add(
    HttpApiEndpoint.post("register", "/registration", { payload: Registration, error }),
    /** Says what is still to be shown, if the password alone does not do. The same call then has that too. */
    HttpApiEndpoint.post("signIn", "/sessions/:realm", { params, payload: SignIn, success: SignInAnswer, error }),
    /** Answers with what a browser needs to ask for a passkey. */
    HttpApiEndpoint.post("requestPasskey", "/sessions/:realm/passkey/request", {
      params,
      success: PasskeyRequest,
      error,
    }),
    HttpApiEndpoint.post("signInWithPasskey", "/sessions/:realm/passkey", { params, payload: PasskeyProof, error }),
    HttpApiEndpoint.delete("signOut", "/sessions/:realm", { params, error }),
    HttpApiEndpoint.post("requestReset", "/sessions/:realm/password", { params, payload: ResetRequest, error }),
    HttpApiEndpoint.post("resetPassword", "/password", {
      payload: PasswordReset,
      success: Schema.Struct({ realm: Realm }),
      error,
    }),
    /** Signs in whoever got such a link from a program of the operator. */
    HttpApiEndpoint.post("enter", "/entry", { payload: Schema.Struct({ token: LinkToken }), error }),
    HttpApiEndpoint.post("verifyEmail", "/verification", { payload: Schema.Struct({ token: LinkToken }), error }),
  )
  .middleware(VisitorAccess) {}
