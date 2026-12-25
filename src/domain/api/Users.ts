/**
 * The people who sign in on the side of customers: what each of them does for
 * themselves, and what staff do for them.
 */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountOpening } from "../Accounts.ts";
import { AddressProof, EmailChange, LinkToken, MailCodesChoice } from "../Credentials.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { ContactId, CustomerId, LetInId, SessionId, UserId } from "../Ids.ts";
import { LetIn, LetInAnswer, LetInVerdict, SecondStepsRemoval } from "../LettingIn.ts";
import { Page } from "../Page.ts";
import { RecoveryCodes } from "../Password.ts";
import { SessionView, SignInEvent } from "../Sessions.ts";
import {
  HeardPin,
  InvitationAnswer,
  InvitationLink,
  InvitationView,
  Leaving,
  OwnInvitation,
  OwnMembership,
  PhonePin,
  PinVerdict,
  UserEdit,
  UserEntry,
  UserFilter,
  UserProfile,
  UserView,
} from "../Users.ts";
import {
  AreaOfStaff,
  Confirmed,
  NeedsOfCustomer,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
  UserAccess,
  VisitorAccess,
} from "./Access.ts";
import { signInEndpoints } from "./SignIn.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const account = { id: CustomerId };
const invitation = { id: ContactId };

/** Somebody who is signed in on the side of customers, whatever accounts they get into. */
export class SelfApi extends HttpApiGroup.make("self")
  .add(
    ...signInEndpoints,
    /**
     * The browsers that wait to be let in without the second step. Whoever came in that way themselves sees none, and
     * neither does who came in by a link.
     */
    HttpApiEndpoint.get("letIns", "/sign-in/requests", { success: Schema.Array(LetIn), error }),
    /** Lets such a browser in with the number that it shows, or refuses it. */
    HttpApiEndpoint.post("letIn", "/sign-in/requests/:id", {
      params: { id: LetInId },
      payload: LetInAnswer,
      success: LetInVerdict,
      error,
    }),
    /** Says whether somebody gets in with a code from a mail. Who has nothing else does in any case. */
    HttpApiEndpoint.put("allowMailCodes", "/sign-in/mail-codes", { payload: MailCodesChoice, error }).middleware(
      Confirmed,
    ),
    /** Keeps the second step, which staff were asked to take away. */
    HttpApiEndpoint.delete("keepSecondStep", "/sign-in/second-step/removal", { error }),
    /** Who somebody is that is signed in, whatever accounts they get into. */
    HttpApiEndpoint.get("get", "/self", { success: UserProfile, error }),
    /** Changes who somebody is and how they read. */
    HttpApiEndpoint.put("edit", "/self", { payload: UserProfile, error }),
    /**
     * Asks for another address to sign in with. It gets a link, and the one of now stays until somebody has followed
     * that.
     */
    HttpApiEndpoint.put("changeEmail", "/self/email", { payload: EmailChange, error: limited }).middleware(Confirmed),
    /** Sends the mail again in which somebody confirms the address with which they sign in. */
    HttpApiEndpoint.post("requestVerification", "/self/verification", { error: limited }),
    /** What the link does that was sent to an address. `null` if it does not work any more, or is not theirs. */
    HttpApiEndpoint.get("verificationLink", "/self/verification", {
      query: { token: LinkToken },
      success: Schema.NullOr(AddressProof),
      error,
    }),
    /**
     * Shows with the link that the address is theirs, and has them sign in with it from now on. The one before gets a
     * link with which that is taken back within seven days.
     */
    HttpApiEndpoint.put("verifyEmail", "/self/verification", {
      payload: Schema.Struct({ token: LinkToken }),
      error,
    }),
    /** Whether they have a PIN for the phone. */
    HttpApiEndpoint.get("phonePin", "/self/phone-pin", {
      success: Schema.Struct({ isMade: Schema.Boolean }),
      error,
    }),
    /** Answers with the PIN, with which staff on the phone take somebody for this person. */
    HttpApiEndpoint.post("showPhonePin", "/self/phone-pin", { success: PhonePin, error }).middleware(Confirmed),
    /** Makes another PIN. The one before is wrong from then on. */
    HttpApiEndpoint.post("renewPhonePin", "/self/new-phone-pin", { error }),
    /** Forgets the person, if no account needs them any more. */
    HttpApiEndpoint.delete("remove", "/self", { error }).middleware(Confirmed),

    /** The accounts that somebody gets into, as their owner or as a member, with what waits in each of them. */
    HttpApiEndpoint.get("accounts", "/accounts", { success: Schema.Array(OwnMembership), error }),
    /** Opens another account, whose owner is whoever asks, and goes on in it. */
    HttpApiEndpoint.post("openAccount", "/accounts", { payload: AccountOpening, success: CustomerId, error: limited }),
    /**
     * Goes on in that account. The session stays in those that were chosen before: a call says with the header
     * `wsctl-account` which of them it is about, and is about the one that was chosen last if it does not.
     */
    HttpApiEndpoint.post("choose", "/accounts/:id/choice", { params: account, error }),
    /** What becomes of the mails of an account when whoever asks leaves it. Nobody can leave their own. */
    HttpApiEndpoint.get("leaving", "/accounts/:id/membership", { params: account, success: Leaving, error }),
    /** Gets out of an account in which somebody is a member. */
    HttpApiEndpoint.delete("leave", "/accounts/:id/membership", { params: account, error }),
    /** Accepts an invitation to an account with the link from the mail, and says which account it is. */
    HttpApiEndpoint.post("accept", "/accounts/memberships", {
      payload: InvitationLink,
      success: CustomerId,
      error: limited,
    }),
    /** The invitations to accounts that whoever asks can still accept, and the accounts whose owner they are to be. */
    HttpApiEndpoint.get("invitations", "/accounts/invitations", { success: Schema.Array(OwnInvitation), error }),
    /** Accepts one of these invitations, and says which account it is. */
    HttpApiEndpoint.post("acceptOwn", "/accounts/invitations/:id/acceptance", {
      params: invitation,
      success: CustomerId,
      error,
    }),
    /**
     * Takes one of these accounts that whoever asks is to own, and says which one it is. It is theirs from then on, and
     * its owner until then is one of its members.
     */
    HttpApiEndpoint.post("takeOver", "/accounts/invitations/:id/ownership", {
      params: invitation,
      success: CustomerId,
      error,
    }).middleware(Confirmed),
    /** Declines one of these. Whoever has made the offer is told. */
    HttpApiEndpoint.delete("declineOwn", "/accounts/invitations/:id", { params: invitation, error }),
  )
  .annotate(NeedsOfCustomer, "self")
  .middleware(UserAccess) {}

/** Invitations to an account, for those who have the link of one. */
export class InvitationsApi extends HttpApiGroup.make("invitations")
  .add(
    /** To what somebody is invited, or nothing if the invitation was accepted, declined or taken back. */
    HttpApiEndpoint.get("get", "/invitations", {
      query: InvitationLink.fields,
      success: Schema.NullOr(InvitationView),
      error: limited,
    }),
    /**
     * Notes in the browser that the address to which an invitation went is that of whoever has the link, as a code from a
     * mail does for any other. It comes before `answer`, for somebody who has not signed in here before.
     */
    HttpApiEndpoint.post("begin", "/invitations/beginning", { payload: InvitationLink, error: limited }),
    /**
     * Accepts an invitation as somebody new, who signs in from then on with the address that their browser has shown to
     * be theirs. They are signed in. Answers with recovery codes if they chose a passkey, for the day on which they have
     * lost it.
     */
    HttpApiEndpoint.post("answer", "/invitations", {
      payload: InvitationAnswer,
      success: RecoveryCodes,
      error: limited,
    }),
    /** Declines an invitation. Whoever sent it is told, and the link does not work again. */
    HttpApiEndpoint.post("decline", "/invitations/refusal", { payload: InvitationLink, error: limited }),
    /** Asks for a new link when the time of one is over. Whoever sent the invitation is told, once for each link. */
    HttpApiEndpoint.post("askAnew", "/invitations/request", { payload: InvitationLink, error: limited }),
  )
  .middleware(VisitorAccess) {}

const params = { id: UserId };

/** The people who sign in on the side of customers, for staff. */
export class UsersApi extends HttpApiGroup.make("users")
  .add(
    /** Everyone who can sign in on the side of customers, the newest first. */
    HttpApiEndpoint.get("list", "/users", { query: UserFilter, success: Page(UserEntry), error }),
    /** Somebody who signs in on the side of customers, and the accounts they get into. */
    HttpApiEndpoint.get("get", "/users/:id", { params, success: UserView, error }),
    /** Changes the name, the language and the address of somebody who signs in on the side of customers. */
    HttpApiEndpoint.put("edit", "/users/:id", { params, payload: UserEdit, error: limited })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    /** Deletes somebody who is in no account, neither as its owner nor as a contact. */
    HttpApiEndpoint.delete("remove", "/users/:id", { params, error })
      .annotate(NeedsOfStaff, "customers.delete")
      .middleware(Confirmed),
    /** Sends somebody a link to choose a new password. */
    HttpApiEndpoint.post("sendReset", "/users/:id/password", { params, error })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    /** Everywhere that somebody is signed in, the place used last first. */
    HttpApiEndpoint.get("sessions", "/users/:id/sessions", { params, success: Schema.Array(SessionView), error }),
    /** Signs somebody out everywhere. */
    HttpApiEndpoint.delete("endSessions", "/users/:id/sessions", { params, error }).annotate(
      NeedsOfStaff,
      "customers.access",
    ),
    /** Signs somebody out in one place. */
    HttpApiEndpoint.delete("endSession", "/users/:id/sessions/:sessionId", {
      params: { ...params, sessionId: SessionId },
      error,
    }).annotate(NeedsOfStaff, "customers.access"),
    /** The last times that somebody signed in or tried to, the newest first. */
    HttpApiEndpoint.get("signInLog", "/users/:id/sign-in/log", {
      params,
      success: Schema.Array(SignInEvent),
      error,
    }),
    /**
     * Sends somebody a code by mail, which they say on the phone in place of the PIN. It is good once and for ten
     * minutes, and the one before is not any more.
     */
    HttpApiEndpoint.post("sendPhoneCode", "/users/:id/phone-code", { params, error: limited }).annotate(
      NeedsOfStaff,
      "customers.access",
    ),
    /** Says whether somebody on the phone has said the right PIN, or the code that was sent to them last. */
    HttpApiEndpoint.post("comparePhonePin", "/users/:id/phone-pin", {
      params,
      payload: HeardPin,
      success: PinVerdict,
      error: limited,
    }).annotate(NeedsOfStaff, "customers.access"),
    /**
     * Takes the authenticator and the passkeys of somebody away who has lost them, and signs them out everywhere. With
     * the right PIN for the phone, that is done at once. Without one it is done 24 hours later, and until then a mail
     * tells them how to keep them.
     */
    HttpApiEndpoint.post("removeSecondSteps", "/users/:id/second-steps/removal", {
      params,
      payload: SecondStepsRemoval,
      error: limited,
    })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
