/** What is open to everyone: to sign in, and to make an account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Realm } from "../Access.ts";
import { Registration } from "../Accounts.ts";
import { LinkToken, PasswordReset, ResetRequest, SignIn } from "../Credentials.ts";
import { NotFound, Refused } from "../Errors.ts";
import { VisitorAccess } from "./Access.ts";

const error = [Refused, NotFound];
const params = { realm: Realm };

export class EntranceApi extends HttpApiGroup.make("entrance")
  .add(
    HttpApiEndpoint.post("register", "/registration", { payload: Registration, error }),
    HttpApiEndpoint.post("signIn", "/sessions/:realm", { params, payload: SignIn, error }),
    HttpApiEndpoint.delete("signOut", "/sessions/:realm", { params, error }),
    HttpApiEndpoint.post("requestReset", "/sessions/:realm/password", { params, payload: ResetRequest, error }),
    HttpApiEndpoint.post("resetPassword", "/password", {
      payload: PasswordReset,
      success: Schema.Struct({ realm: Realm }),
      error,
    }),
    HttpApiEndpoint.post("verifyEmail", "/verification", { payload: Schema.Struct({ token: LinkToken }), error }),
  )
  .middleware(VisitorAccess) {}
