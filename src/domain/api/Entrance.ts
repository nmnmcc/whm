/** What is open to everyone: to sign in, and to make an account, by itself or with a first order. */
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
import { InstallationByLink } from "../Installation.ts";
import { FirstOrder, Placed } from "../Orders.ts";
import { PasskeyProof, PasskeyRequest } from "../Passkeys.ts";
import { HumanCheck, ProvenHuman, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { realm: Realm };

export class EntranceApi extends HttpApiGroup.make("entrance")
  .add(
    /** Makes an account for somebody new, and signs them in. */
    HttpApiEndpoint.post("register", "/registration", { payload: Registration, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration"]),
    /**
     * Places the first order of somebody new, makes the account for it and signs them in. There is neither if anything is
     * refused.
     */
    HttpApiEndpoint.post("order", "/registration/order", { payload: FirstOrder, success: Placed, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration", "checkout"]),
    /** Says what is still to be shown, if the password alone does not do. The same call then has that too. */
    HttpApiEndpoint.post("signIn", "/sessions/:realm", {
      params,
      payload: SignIn,
      success: SignInAnswer,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["signIn"]),
    /** Answers with what a browser needs to ask for a passkey. */
    HttpApiEndpoint.post("requestPasskey", "/sessions/:realm/passkey/request", {
      params,
      success: PasskeyRequest,
      error: limited,
    }),
    /** Signs in with a passkey, which needs no password. */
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
    /** Ends the session. */
    HttpApiEndpoint.delete("signOut", "/sessions/:realm", { params, error }),
    /** Sends a link to choose a new password, if somebody has that address. The answer does not tell whether. */
    HttpApiEndpoint.post("requestReset", "/sessions/:realm/password", { params, payload: ResetRequest, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["signIn"]),
    /** Chooses a new password with the link from a mail, and ends all sessions of that person. */
    HttpApiEndpoint.post("resetPassword", "/password", {
      payload: PasswordReset,
      success: Schema.Struct({ realm: Realm }),
      error,
    }),
    /** Signs in whoever got such a link from a program of the operator. */
    HttpApiEndpoint.post("enter", "/entry", { payload: Schema.Struct({ token: LinkToken }), error }),
    /** Whether a new installation can be set up with this link, which the server writes to its output. */
    HttpApiEndpoint.get("isInstallable", "/installation", {
      query: { token: LinkToken },
      success: Schema.Boolean,
      error,
    }),
    /** Sets up a new installation, and signs in its first administrator. */
    HttpApiEndpoint.post("install", "/installation", { payload: InstallationByLink, error }),
  )
  .middleware(VisitorAccess) {}
