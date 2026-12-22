/** What is open to everyone: to sign in, and to make an account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Realm } from "../Access.ts";
import { Registration } from "../Accounts.ts";
import {
  Confirmation,
  ConfirmationAnswer,
  LinkToken,
  PasswordReset,
  ResetRequest,
  SignIn,
  SignInAnswer,
} from "../Credentials.ts";
import { NotFound, Refused, Unauthorized, TooMany } from "../Errors.ts";
import { PasskeyProof, PasskeyRequest } from "../Passkeys.ts";
import { HumanCheck, ProvenHuman, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { realm: Realm };

export class EntranceApi extends HttpApiGroup.make("entrance")
  .add(
    HttpApiEndpoint.post("register", "/registration", { payload: Registration, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "registration"),
    /** Says what is still to be shown, if the password alone does not do. The same call then has that too. */
    HttpApiEndpoint.post("signIn", "/sessions/:realm", {
      params,
      payload: SignIn,
      success: SignInAnswer,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "signIn"),
    /** Answers with what a browser needs to ask for a passkey. */
    HttpApiEndpoint.post("requestPasskey", "/sessions/:realm/passkey/request", {
      params,
      success: PasskeyRequest,
      error: limited,
    }),
    HttpApiEndpoint.post("signInWithPasskey", "/sessions/:realm/passkey", {
      params,
      payload: PasskeyProof,
      error: limited,
    }),
    /** Has whoever is signed in show again that it is them, or says what they can show for that. */
    HttpApiEndpoint.post("confirm", "/sessions/:realm/confirmation", {
      params,
      payload: Confirmation,
      success: ConfirmationAnswer,
      error: [...limited, Unauthorized],
    }),
    HttpApiEndpoint.delete("signOut", "/sessions/:realm", { params, error }),
    HttpApiEndpoint.post("requestReset", "/sessions/:realm/password", { params, payload: ResetRequest, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "signIn"),
    HttpApiEndpoint.post("resetPassword", "/password", {
      payload: PasswordReset,
      success: Schema.Struct({ realm: Realm }),
      error,
    }),
    /** Signs in whoever got such a link from a program of the operator. */
    HttpApiEndpoint.post("enter", "/entry", { payload: Schema.Struct({ token: LinkToken }), error }),
  )
  .middleware(VisitorAccess) {}
