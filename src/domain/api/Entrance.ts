/** What is open to everyone: to sign in, and to make an account, by itself or with a first order. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Realm } from "../Access.ts";
import { Registration } from "../Accounts.ts";
import {
  AccountRequest,
  BegunSignIn,
  CodeEntry,
  CodeRequest,
  Confirmation,
  ConfirmationAnswer,
  AddressReturn,
  LinkToken,
  PasswordChoice,
  PasswordReset,
  ResetAnswer,
  ResetRequest,
  SecondStep,
  SignIn,
  SignInAnswer,
} from "../Credentials.ts";
import { NotFound, Refused, Unauthorized, TooMany } from "../Errors.ts";
import { InstallationByLink } from "../Installation.ts";
import { Recovery, SecondStepsEnd } from "../LettingIn.ts";
import { FirstOrder, Placed } from "../Orders.ts";
import { PasskeyOffer, PasskeyProof, PasskeyRequest } from "../Passkeys.ts";
import { RecoveryCodes } from "../Password.ts";
import { EntryLinkEnd } from "../Users.ts";
import { HumanCheck, ProvenHuman, VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { realm: Realm };
const customers = { realm: Schema.Literal("customer") };
const staff = { realm: Schema.Literal("staff") };

export class EntranceApi extends HttpApiGroup.make("entrance")
  .add(
    /**
     * Sends a code of six digits to an address with which somebody wants an account. It signs in whoever has one already.
     * The answer does not tell whether.
     */
    HttpApiEndpoint.post("requestAccountCode", "/registration/code", { payload: AccountRequest, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration"]),
    /** Answers with what a browser needs to have a device make the passkey with which somebody new signs in. */
    HttpApiEndpoint.post("proposeFirstPasskey", "/registration/passkey", { success: PasskeyOffer, error: limited }),
    /**
     * Makes an account for somebody new who has shown with a code that the address is theirs, and signs them in. Answers
     * with recovery codes if they chose a passkey, for the day on which they have lost it.
     */
    HttpApiEndpoint.post("register", "/registration", {
      payload: Registration,
      success: RecoveryCodes,
      error: limited,
    }),
    /**
     * Places the first order of somebody new, makes the account for it and signs them in. There is neither if anything is
     * refused.
     */
    HttpApiEndpoint.post("order", "/registration/order", { payload: FirstOrder, success: Placed, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration", "checkout"]),
    /**
     * Signs in with a password, or says what is to be shown besides. After ten wrong passwords within 15 minutes, none is
     * looked at for 15 minutes, while the other ways in stay open.
     */
    HttpApiEndpoint.post("signIn", "/sessions/:realm", {
      params,
      payload: SignIn,
      success: SignInAnswer,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["signIn"]),
    /** How far the browser has come that calls, for a page that was loaded again. */
    HttpApiEndpoint.get("begun", "/sessions/:realm/begun", { params, success: BegunSignIn, error }),
    /** Ends what the browser has begun, so that somebody can begin with another address. */
    HttpApiEndpoint.delete("forget", "/sessions/:realm/begun", { params, error }),
    /**
     * Sends a code of six digits to an address, if somebody signs in with it. The answer does not tell whether. The code
     * is good for ten minutes, for five tries, and only for the browser that has asked for it.
     */
    HttpApiEndpoint.post("requestCode", "/sessions/:realm/code", {
      params: customers,
      payload: CodeRequest,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["signIn"]),
    /** Goes on with the code from the mail. */
    HttpApiEndpoint.put("enterCode", "/sessions/:realm/code", {
      params: customers,
      payload: CodeEntry,
      success: SignInAnswer,
      error: limited,
    }),
    /** Signs in with the second step, after the first one has asked for it. */
    HttpApiEndpoint.post("showSecondStep", "/sessions/:realm/second-step", {
      params,
      payload: SecondStep,
      error: limited,
    }),
    /** Answers with what a browser needs to ask for a passkey as the second step. */
    HttpApiEndpoint.post("requestSecondPasskey", "/sessions/:realm/second-step/request", {
      params,
      success: PasskeyRequest,
      error: limited,
    }),
    /**
     * What somebody can do who has shown the first thing and has lost the second. `null` if the browser has not come that
     * far, or if it is over.
     */
    HttpApiEndpoint.get("recovery", "/sessions/:realm/recovery", {
      params,
      success: Schema.NullOr(Recovery),
      error,
    }),
    /**
     * Has the browser wait until it is let in without the second step: a customer by another device of theirs, an
     * administrator by a colleague. It shows a number, which has to be picked there.
     */
    HttpApiEndpoint.post("askToBeLetIn", "/sessions/:realm/recovery", { params, error: limited }),
    /** Signs in with a browser that was let in. */
    HttpApiEndpoint.post("enterLetIn", "/sessions/:realm/recovery/entry", { params, error: limited }),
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
    /**
     * Sends an administrator a link to choose a new password, if there is one with that address. The answer does not tell
     * whether. Customers get a code.
     */
    HttpApiEndpoint.post("requestReset", "/sessions/:realm/password", {
      params: staff,
      payload: ResetRequest,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["signIn"]),
    /** Whose password the link from a mail lets somebody choose. `null` if the link was used or is too old. */
    HttpApiEndpoint.get("passwordLink", "/password", {
      query: { token: LinkToken },
      success: Schema.NullOr(PasswordChoice),
      error,
    }),
    /** Chooses a new password with the link from a mail or right after a code, and signs in with it. */
    HttpApiEndpoint.post("resetPassword", "/password", {
      payload: PasswordReset,
      success: ResetAnswer,
      error: limited,
    }),
    /** Whose second step the link from a mail keeps, and when it ends if nobody does. `null` if there is nothing to keep. */
    HttpApiEndpoint.get("keepLink", "/second-step", {
      query: { token: LinkToken },
      success: Schema.NullOr(SecondStepsEnd),
      error,
    }),
    /** Keeps the second step of somebody, which staff were asked to take away. */
    HttpApiEndpoint.post("keepSecondStep", "/second-step", {
      payload: Schema.Struct({ token: LinkToken }),
      error,
    }),
    /**
     * What the link takes back that was sent to the address with which somebody signed in before. `null` if that is over.
     */
    HttpApiEndpoint.get("returnLink", "/email-return", {
      query: { token: LinkToken },
      success: Schema.NullOr(AddressReturn),
      error,
    }),
    /**
     * Takes the change of an address back, which works for seven days. Everybody is signed out, and what lets people in
     * is gone if it was added since. The browser goes on with a new password.
     */
    HttpApiEndpoint.post("restoreEmail", "/email-return", {
      payload: Schema.Struct({ token: LinkToken }),
      error: limited,
    }),
    /** Why such a link does not work any more. `null` if it still does, or if there is none like it. */
    HttpApiEndpoint.get("entryLinkEnd", "/entry", {
      query: { token: LinkToken },
      success: Schema.NullOr(EntryLinkEnd),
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
