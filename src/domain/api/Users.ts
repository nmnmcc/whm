/**
 * The people who sign in on the side of customers: what each of them does for
 * themselves, and what staff do for them.
 */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { EmailChange, LinkToken } from "../Credentials.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { CustomerId, UserId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  AccountOpening,
  HeardPin,
  InvitationAnswer,
  InvitationView,
  Membership,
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

export class SelfApi extends HttpApiGroup.make("self")
  .add(
    ...signInEndpoints,
    HttpApiEndpoint.get("get", "/self", { success: UserProfile, error }),
    HttpApiEndpoint.put("edit", "/self", { payload: UserProfile, error }),
    HttpApiEndpoint.put("changeEmail", "/self/email", { payload: EmailChange, error: limited }).middleware(Confirmed),
    HttpApiEndpoint.post("requestVerification", "/self/verification", { error: limited }),
    /** Shows with the link from the mail that the address is theirs. */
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

    HttpApiEndpoint.get("accounts", "/accounts", { success: Schema.Array(Membership), error }),
    HttpApiEndpoint.post("openAccount", "/accounts", { payload: AccountOpening, error: limited }),
    /** Goes on in that account. */
    HttpApiEndpoint.post("choose", "/accounts/:id/choice", { params: account, error }),
    HttpApiEndpoint.delete("leave", "/accounts/:id/membership", { params: account, error }),
    HttpApiEndpoint.post("accept", "/accounts/memberships", { payload: Schema.Struct({ token: LinkToken }), error }),
  )
  .annotate(NeedsOfCustomer, "self")
  .middleware(UserAccess) {}

/** For those who have the link of an invitation, and have not signed in here before. */
export class InvitationsApi extends HttpApiGroup.make("invitations")
  .add(
    /** Answers with nothing if the link does not work any more. */
    HttpApiEndpoint.get("get", "/invitations", {
      query: { token: LinkToken },
      success: Schema.NullOr(InvitationView),
      error,
    }),
    HttpApiEndpoint.post("answer", "/invitations", { payload: InvitationAnswer, error: limited }),
  )
  .middleware(VisitorAccess) {}

const params = { id: UserId };

export class UsersApi extends HttpApiGroup.make("users")
  .add(
    HttpApiEndpoint.get("list", "/users", { query: UserFilter, success: Page(UserEntry), error }),
    HttpApiEndpoint.get("get", "/users/:id", { params, success: UserView, error }),
    HttpApiEndpoint.put("edit", "/users/:id", { params, payload: UserEdit, error: limited })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    HttpApiEndpoint.delete("remove", "/users/:id", { params, error })
      .annotate(NeedsOfStaff, "customers.delete")
      .middleware(Confirmed),
    HttpApiEndpoint.post("sendReset", "/users/:id/password", { params, error })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
    /** Says whether somebody on the phone has said the right PIN. */
    HttpApiEndpoint.post("comparePhonePin", "/users/:id/phone-pin", {
      params,
      payload: HeardPin,
      success: PinVerdict,
      error: limited,
    }).annotate(NeedsOfStaff, "customers.access"),
    HttpApiEndpoint.post("removeSecondSteps", "/users/:id/second-steps/removal", { params, error })
      .annotate(NeedsOfStaff, "customers.access")
      .middleware(Confirmed),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
