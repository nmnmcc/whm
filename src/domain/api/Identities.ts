/** Signing in with an account at another service, connecting one, and the services that staff set up for it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { RegistrationElsewhere } from "../Accounts.ts";
import { SignInConnection } from "../Connections.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import {
  Departure,
  Destination,
  IdentityView,
  Newcomer,
  ProviderEdit,
  ProviderEnding,
  ProviderInput,
  ProviderPeopleFilter,
  ProviderPerson,
  ProviderView,
  Return,
  ReturnAnswer,
} from "../Identities.ts";
import { IdentityProviderId } from "../Ids.ts";
import { FirstOrder, Placed } from "../Orders.ts";
import { Page } from "../Page.ts";
import { Slug } from "../Text.ts";
import {
  AreaOfStaff,
  Confirmed,
  HumanCheck,
  NeedsOfCustomer,
  NeedsOfStaff,
  ProvenHuman,
  StaffAccess,
  StaffIdentity,
  UserAccess,
  VisitorAccess,
  WhileLooking,
} from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const service = { slug: Slug };

/**
 * Signing in with an account at another service: the way there and back. The browser keeps a sealed note meanwhile,
 * and nobody else can come back with it.
 */
export class ElsewhereApi extends HttpApiGroup.make("elsewhere")
  .add(
    /** Answers where the browser goes to sign in there, or to make an account with it. */
    HttpApiEndpoint.post("setOut", "/elsewhere/:slug", {
      params: service,
      payload: Departure,
      success: Destination,
      error: limited,
    }),
    /** Takes what the browser came back with. It connects the account there, if that is what it went for. */
    HttpApiEndpoint.post("arrive", "/elsewhere/:slug/return", {
      params: service,
      payload: Return,
      success: ReturnAnswer,
      error: limited,
    }),
    /** What the service has told of someone who is new here. */
    HttpApiEndpoint.get("newcomer", "/elsewhere/newcomer", { success: Newcomer, error }),
    /**
     * Makes an account for somebody new who has signed in at another service. The address has to be known to be theirs:
     * the service has made sure of it, or they have entered a code that `entrance.requestAccountCode` has sent.
     */
    HttpApiEndpoint.post("register", "/elsewhere/newcomer", {
      payload: RegistrationElsewhere,
      success: Schema.Struct({ next: Schema.String }),
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration"]),
    /** Places the first order of somebody new who has signed in at another service, and makes the account for it. */
    HttpApiEndpoint.post("order", "/elsewhere/newcomer/order", {
      payload: FirstOrder,
      success: Placed,
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["registration", "checkout"]),
  )
  .annotate(WhileLooking, true)
  .middleware(VisitorAccess) {}

/** The accounts at other services with which somebody signs in here. */
export class OwnIdentitiesApi extends HttpApiGroup.make("identities")
  .add(
    /** The accounts at other services with which somebody can sign in here. */
    HttpApiEndpoint.get("list", "/self/identities", { success: Schema.Array(IdentityView), error }),
    /** Answers where the browser goes to connect an account there. */
    HttpApiEndpoint.post("connect", "/self/identities/:slug", {
      params: service,
      success: Destination,
      error: limited,
    }).middleware(Confirmed),
    /**
     * Connects the account of the service from which the browser has just come back, once somebody has shown who they
     * are here. Answers where they wanted to go.
     */
    HttpApiEndpoint.post("join", "/self/identities", {
      success: Schema.Struct({ next: Schema.String }),
      error,
    }).middleware(Confirmed),
    /** Does not let somebody sign in with that service any more. */
    HttpApiEndpoint.delete("disconnect", "/self/identities/:slug", { params: service, error }),
  )
  .annotate(NeedsOfCustomer, "self")
  .middleware(UserAccess) {}

const params = { id: IdentityProviderId };

/** The services with whose accounts people can sign in here, as staff set them up. */
export class IdentityProvidersApi extends HttpApiGroup.make("identityProviders")
  .add(
    /** The services with which people can sign in. */
    HttpApiEndpoint.get("list", "/identity-providers", { success: Schema.Array(ProviderView), error }),
    /** One of them, with the address that it has to be told, how it does, and how many depend on it. */
    HttpApiEndpoint.get("get", "/identity-providers/:id", { params, success: SignInConnection, error }),
    /** The people who have connected an account there, and with what else they get in. The newest come first. */
    HttpApiEndpoint.get("people", "/identity-providers/:id/people", {
      params,
      query: ProviderPeopleFilter,
      success: Page(ProviderPerson),
      error,
    }).annotate(NeedsOfStaff, "customers"),
    /** Makes sure first that the service is where it is said to be. */
    HttpApiEndpoint.post("add", "/identity-providers", {
      payload: ProviderInput,
      success: IdentityProviderId,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Changes a service with which people can sign in. */
    HttpApiEndpoint.put("edit", "/identity-providers/:id", { params, payload: ProviderEdit, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Offers it to people again, with the accounts that they had connected. */
    HttpApiEndpoint.post("offer", "/identity-providers/:id/offer", { params, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Does not offer it any more. What people have connected stays, for the case that it is offered again. */
    HttpApiEndpoint.post("withdraw", "/identity-providers/:id/withdraw", {
      params,
      payload: ProviderEnding,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Whoever signed in with it signs in otherwise from then on. */
    HttpApiEndpoint.delete("remove", "/identity-providers/:id", { params, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
