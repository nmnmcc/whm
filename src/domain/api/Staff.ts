/** The administrators: their own account, and what those manage who may. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { StaffSession } from "../Access.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { AdminId, ApiKeyId, PortraitId, RoleId } from "../Ids.ts";
import { Surroundings } from "../Site.ts";
import {
  AdminInput,
  AdminView,
  ApiKeyInput,
  ApiKeySecret,
  ApiKeyView,
  OwnProfile,
  RoleInput,
  RoleView,
} from "../Staff.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity, StaffInPerson } from "./Access.ts";
import { Download, FilesFor, OnlyFiles, UploadLimit } from "./Files.ts";
import { signInEndpoints } from "./SignIn.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];

export class StaffSelfApi extends HttpApiGroup.make("staffSelf")
  .add(
    HttpApiEndpoint.get("get", "/", { success: StaffSession, error }),
    HttpApiEndpoint.put("edit", "/", { payload: OwnProfile, error }).annotate(NeedsOfStaff, "any"),
    HttpApiEndpoint.get("surroundings", "/surroundings", { success: Surroundings, error }),
    /** A form with the field `files` and one picture in it, which takes the place of the one before. */
    HttpApiEndpoint.put("savePicture", "/picture", { payload: OnlyFiles, error })
      .annotate(NeedsOfStaff, "any")
      .annotate(FilesFor, "pictures")
      .middleware(UploadLimit),
    HttpApiEndpoint.delete("removePicture", "/picture", { error }).annotate(NeedsOfStaff, "any"),
    /** The picture of a colleague. */
    HttpApiEndpoint.get("picture", "/pictures/:id", { params: { id: PortraitId }, success: Download, error }),
  )
  .annotate(AreaOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

export class StaffSignInApi extends HttpApiGroup.make("staffSignIn")
  .add(...signInEndpoints)
  .annotateEndpoints(NeedsOfStaff, "self")
  .add(
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }).annotate(NeedsOfStaff, "any"),
    HttpApiEndpoint.post("addKey", "/keys", { payload: ApiKeyInput, success: ApiKeySecret, error })
      .annotate(NeedsOfStaff, "any")
      .middleware(Confirmed),
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }).annotate(NeedsOfStaff, "any"),
  )
  .annotate(AreaOfStaff, "self")
  .middleware(StaffInPerson)
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

const admin = { id: AdminId };
const role = { id: RoleId };

export class AdminsApi extends HttpApiGroup.make("admins")
  .add(
    HttpApiEndpoint.get("list", "/admins", { success: Schema.Array(AdminView), error }),
    HttpApiEndpoint.post("add", "/admins", { payload: AdminInput, success: AdminId, error: limited })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.put("edit", "/admins/:id", { params: admin, payload: AdminInput, error: limited })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.post("sendReset", "/admins/:id/password", { params: admin, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.post("removeSecondSteps", "/admins/:id/second-steps/removal", { params: admin, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.get("roles", "/roles", { success: Schema.Array(RoleView), error }),
    HttpApiEndpoint.post("addRole", "/roles", { payload: RoleInput, success: RoleId, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.put("editRole", "/roles/:id", { params: role, payload: RoleInput, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    HttpApiEndpoint.delete("removeRole", "/roles/:id", { params: role, error })
      .annotate(NeedsOfStaff, "admins.delete")
      .middleware(Confirmed),
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }),
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }).annotate(
      NeedsOfStaff,
      "admins.delete",
    ),
  )
  .annotate(AreaOfStaff, "admins")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
