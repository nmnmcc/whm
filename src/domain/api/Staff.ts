/** The administrators: their own account, and what those manage who may. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { StaffSession } from "../Access.ts";
import { NotFound, Refused } from "../Errors.ts";
import { AdminId, ApiKeyId, RoleId } from "../Ids.ts";
import { Surroundings } from "../Site.ts";
import {
  AdminInput,
  AdminView,
  ApiKeyInput,
  ApiKeySecret,
  ApiKeyView,
  RoleInput,
  RoleView,
  StaffProfile,
} from "../Staff.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity, StaffInPerson } from "./Access.ts";
import { signInEndpoints } from "./SignIn.ts";

const error = [Refused, NotFound];

export class StaffSelfApi extends HttpApiGroup.make("staffSelf")
  .add(
    HttpApiEndpoint.get("get", "/", { success: StaffSession, error }),
    HttpApiEndpoint.put("edit", "/", { payload: StaffProfile, error }),
    HttpApiEndpoint.get("surroundings", "/surroundings", { success: Surroundings, error }),
  )
  .annotate(NeedsOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

export class StaffSignInApi extends HttpApiGroup.make("staffSignIn")
  .add(
    ...signInEndpoints,
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }).annotate(NeedsOfStaff, "any"),
    HttpApiEndpoint.post("addKey", "/keys", { payload: ApiKeyInput, success: ApiKeySecret, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }).annotate(NeedsOfStaff, "any"),
  )
  .annotate(NeedsOfStaff, "self")
  .middleware(StaffInPerson)
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

const admin = { id: AdminId };
const role = { id: RoleId };

export class AdminsApi extends HttpApiGroup.make("admins")
  .add(
    HttpApiEndpoint.get("list", "/admins", { success: Schema.Array(AdminView), error }),
    HttpApiEndpoint.post("add", "/admins", { payload: AdminInput, success: AdminId, error }),
    HttpApiEndpoint.put("edit", "/admins/:id", { params: admin, payload: AdminInput, error }),
    HttpApiEndpoint.post("sendReset", "/admins/:id/password", { params: admin, error }),
    HttpApiEndpoint.post("removeSecondSteps", "/admins/:id/second-steps/removal", { params: admin, error }),
    HttpApiEndpoint.get("roles", "/roles", { success: Schema.Array(RoleView), error }),
    HttpApiEndpoint.post("addRole", "/roles", { payload: RoleInput, success: RoleId, error }),
    HttpApiEndpoint.put("editRole", "/roles/:id", { params: role, payload: RoleInput, error }),
    HttpApiEndpoint.delete("removeRole", "/roles/:id", { params: role, error }),
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }),
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }),
  )
  .annotate(NeedsOfStaff, "admins")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
