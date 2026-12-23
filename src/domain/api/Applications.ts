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
import { NotFound, Refused } from "../Errors.ts";
import { ApplicationId } from "../Ids.ts";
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
    /** What a program asks for. Whether it is allowed already says that nobody has to be asked. */
    HttpApiEndpoint.get("question", "/consent", {
      query: Question,
      success: Schema.Struct({ ...ConsentView.fields, isAllowed: Schema.Boolean }),
      error,
    }),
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
    /** Changes an application. Its secret stays. */
    HttpApiEndpoint.put("edit", "/applications/:id", { params, payload: ApplicationInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** The secret from before does not work any more. */
    HttpApiEndpoint.post("renew", "/applications/:id/secret", { params, success: ApplicationSecret, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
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
