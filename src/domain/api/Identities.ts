/** Signing in with an account at another service, connecting one, and the services that staff set up for it. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import {
  Departure,
  Destination,
  IdentityView,
  Newcomer,
  NewcomerRegistration,
  ProvenStep,
  ProviderEdit,
  ProviderInput,
  ProviderView,
  Return,
  ReturnAnswer,
} from "../Identities.ts";
import { IdentityProviderId } from "../Ids.ts";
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
} from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const service = { slug: Slug };

/** The way there and back. The browser keeps a sealed note meanwhile, and nobody else can come back with it. */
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
    HttpApiEndpoint.post("prove", "/elsewhere/second-step", {
      payload: ProvenStep,
      success: ReturnAnswer,
      error: limited,
    }),
    /** What the service has told of someone who is new here. */
    HttpApiEndpoint.get("newcomer", "/elsewhere/newcomer", { success: Newcomer, error }),
    HttpApiEndpoint.post("register", "/elsewhere/newcomer", {
      payload: NewcomerRegistration,
      success: Schema.Struct({ next: Schema.String }),
      error: limited,
    })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "registration"),
  )
  .middleware(VisitorAccess) {}

/** The accounts elsewhere of whoever is signed in. */
export class OwnIdentitiesApi extends HttpApiGroup.make("identities")
  .add(
    HttpApiEndpoint.get("list", "/self/identities", { success: Schema.Array(IdentityView), error }),
    /** Answers where the browser goes to connect an account there. */
    HttpApiEndpoint.post("connect", "/self/identities/:slug", {
      params: service,
      success: Destination,
      error: limited,
    }).middleware(Confirmed),
    HttpApiEndpoint.delete("disconnect", "/self/identities/:slug", { params: service, error }),
  )
  .annotate(NeedsOfCustomer, "self")
  .middleware(UserAccess) {}

const params = { id: IdentityProviderId };

export class IdentityProvidersApi extends HttpApiGroup.make("identityProviders")
  .add(
    HttpApiEndpoint.get("list", "/identity-providers", { success: Schema.Array(ProviderView), error }),
    /** Makes sure first that the service is where it is said to be. */
    HttpApiEndpoint.post("add", "/identity-providers", {
      payload: ProviderInput,
      success: IdentityProviderId,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    HttpApiEndpoint.put("edit", "/identity-providers/:id", { params, payload: ProviderEdit, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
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
