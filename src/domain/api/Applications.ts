/** The programs in which people sign in with their sign-in here, what they allow them, and what staff set up. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  AllowedApplication,
  ApplicationInput,
  ApplicationSecret,
  ApplicationView,
  ConsentView,
  Onward,
  Question,
} from "../Applications.ts";
import { ApplicationConnection } from "../Connections.ts";
import { NotFound, Refused } from "../Errors.ts";
import { ApplicationId, SecretId } from "../Ids.ts";
import { Replacement } from "../Secrets.ts";
import {
  AreaOfStaff,
  Confirmed,
  NeedsOfCustomer,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
  UserAccess,
} from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: ApplicationId };

/** What somebody has allowed other programs to know of them, and what a program asks of them now. */
export class ConsentsApi extends HttpApiGroup.make("consents")
  .add(
    /** The applications that somebody has allowed to learn who they are. */
    HttpApiEndpoint.get("list", "/self/applications", { success: Schema.Array(AllowedApplication), error }),
    /** Its tokens do not work any more. Next time it asks again. */
    HttpApiEndpoint.delete("withdraw", "/self/applications/:id", { params, error }),
    /** What an application asks for, and what exactly is sent to it once that is allowed. */
    HttpApiEndpoint.get("question", "/consent", { query: Question, success: ConsentView, error }),
    /** Allows it, and answers where the browser goes back to the program, with a code. */
    HttpApiEndpoint.post("allow", "/consent", { payload: Question, success: Onward, error }),
    /** Does not let an application know who somebody is, and answers where the browser goes with that. */
    HttpApiEndpoint.post("deny", "/consent/denial", { payload: Question, success: Onward, error }),
  )
  .annotate(NeedsOfCustomer, "self")
  .middleware(UserAccess) {}

/** The programs in which people sign in with their account here, as staff set them up. */
export class ApplicationsApi extends HttpApiGroup.make("applications")
  .add(
    /** The applications at which people sign in with their account here. */
    HttpApiEndpoint.get("list", "/applications", { success: Schema.Array(ApplicationView), error }),
    /** Answers the secret of the program, which is not seen again. */
    HttpApiEndpoint.post("add", "/applications", {
      payload: ApplicationInput,
      success: ApplicationSecret,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** An application: whether it can be reached, how sign-ins there went, and which secrets it can show. */
    HttpApiEndpoint.get("get", "/applications/:id", { params, success: ApplicationConnection, error }),
    /** Changes an application. Its secret stays. */
    HttpApiEndpoint.put("edit", "/applications/:id", { params, payload: ApplicationInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Makes a new secret, which is not seen again. The one before works on for as many days as you say. */
    HttpApiEndpoint.post("replaceSecret", "/applications/:id/secrets", {
      params,
      payload: Replacement,
      success: ApplicationSecret,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Ends a secret at once that another one has replaced. The present one cannot be ended. */
    HttpApiEndpoint.delete("endSecret", "/applications/:id/secrets/:secret", {
      params: { ...params, secret: SecretId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    /**
     * Puts a new key into the place of all with which wsctl signs who somebody is, for when somebody else may have them.
     * Who is signing in at an application right now may have to begin again. Without it, wsctl changes the key every 90 days.
     */
    HttpApiEndpoint.post("replaceKey", "/applications/signing-key", { error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Whoever signed in there with wsctl has to sign in otherwise. */
    HttpApiEndpoint.delete("remove", "/applications/:id", { params, error }).annotate(NeedsOfStaff, "settings.delete"),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
