/** The administrators: their own account, and what those manage who may. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { StaffSession } from "../Access.ts";
import { AccessFilter, AccessInput, AccessView } from "../AccessRequests.ts";
import { CalendarAddress, CalendarSharing } from "../Calendar.ts";
import { AnsweredRequest } from "../ContactRights.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { AdminId, ApiKeyId, DepartmentId, LetInId, PortraitId, RoleId, SessionId } from "../Ids.ts";
import { ColleagueLetIn, LetInAnswer, LetInVerdict } from "../LettingIn.ts";
import { Replacement } from "../Secrets.ts";
import { SessionView } from "../Sessions.ts";
import { Surroundings } from "../Site.ts";
import {
  AdminDetail,
  AdminInput,
  AdminView,
  ApiKeyInput,
  ApiKeySecret,
  ApiKeyView,
  Invitations,
  Leaving,
  OwnProfile,
  RoleInput,
  RoleLook,
  RoleView,
} from "../Staff.ts";
import {
  AreaOfStaff,
  Confirmed,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
  StaffInPerson,
  WhileLooking,
} from "./Access.ts";
import { Download, FilesFor, OnlyFiles, UploadLimit } from "./Files.ts";
import { signInEndpoints } from "./SignIn.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];

/** The administrator who asks: who they are and how they read. */
export class StaffSelfApi extends HttpApiGroup.make("staffSelf")
  .add(
    /** The administrator who asks, and what they may do. A program learns with it whether its key works. */
    HttpApiEndpoint.get("get", "/", { success: StaffSession, error }),
    /** Changes who the administrator is and how they read. */
    HttpApiEndpoint.put("edit", "/", { payload: OwnProfile, error }).annotate(NeedsOfStaff, "any"),
    /** What every page of the staff shows besides its own. */
    HttpApiEndpoint.get("surroundings", "/surroundings", { success: Surroundings, error }),
    /** A form with the field `files` and one picture in it, which takes the place of the one before. */
    HttpApiEndpoint.put("savePicture", "/picture", { payload: OnlyFiles, error })
      .annotate(NeedsOfStaff, "any")
      .annotate(FilesFor, "pictures")
      .middleware(UploadLimit),
    /** Takes the picture of the administrator away. */
    HttpApiEndpoint.delete("removePicture", "/picture", { error }).annotate(NeedsOfStaff, "any"),
    /** The picture of a colleague. */
    HttpApiEndpoint.get("picture", "/pictures/:id", { params: { id: PortraitId }, success: Download, error }),
  )
  .annotate(AreaOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

/** How the administrator who asks signs in, and the keys with which their programs do. */
export class StaffSignInApi extends HttpApiGroup.make("staffSignIn")
  .add(...signInEndpoints)
  .annotateEndpoints(NeedsOfStaff, "self")
  .add(
    /** Whether the administrator has made an address for calendar programs. */
    HttpApiEndpoint.get("calendarSharing", "/calendar-address", { success: CalendarSharing, error }),
    /**
     * The address at which calendar programs get the calendar of the administrator: its events, the planned work and what
     * is due. If there is none, it is made. Programs need nothing but the address to read it, so it is to be kept secret.
     */
    HttpApiEndpoint.post("shareCalendar", "/calendar-address", { success: CalendarAddress, error })
      .annotate(NeedsOfStaff, "any")
      .middleware(Confirmed),
    /** Ends the address for calendar programs. The next one is another. */
    HttpApiEndpoint.delete("unshareCalendar", "/calendar-address", { error }).annotate(NeedsOfStaff, "any"),
    /** Which role the administrator has, and which colleagues could let them do something that needs these permissions. */
    HttpApiEndpoint.get("access", "/access", { query: AccessFilter, success: AccessView, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * Asks for permissions that the role of the administrator lacks. It waits in the queue of those who may see
     * administrators until the role has them or somebody declines. What was asked for before is still asked for.
     */
    HttpApiEndpoint.post("requestAccess", "/access", { payload: AccessInput, error }).annotate(NeedsOfStaff, "any"),
    /** The keys of the administrator, without the secret part. */
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }).annotate(NeedsOfStaff, "any"),
    /** Makes a key for a program. This answer is the only one that has it. */
    HttpApiEndpoint.post("addKey", "/keys", { payload: ApiKeyInput, success: ApiKeySecret, error })
      .annotate(NeedsOfStaff, "any")
      .middleware(Confirmed),
    /**
     * Makes a key that takes the place of another. It has the same rights and lasts as long. The one before works on for
     * some days. This answer is the only one that has the new key.
     */
    HttpApiEndpoint.post("replaceKey", "/keys/:id/replacement", {
      params: { id: ApiKeyId },
      payload: Replacement,
      success: ApiKeySecret,
      error,
    })
      .annotate(NeedsOfStaff, "any")
      .middleware(Confirmed),
    /** Removes a key. The program that has it gets no further. */
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }).annotate(NeedsOfStaff, "any"),
    /**
     * Has the administrator who asks see everything as a role does: what the role may not see is not there for them, and
     * nothing can be changed. That holds wherever this session is used, until it is ended.
     */
    HttpApiEndpoint.put("lookAs", "/look", { payload: RoleLook, error }).annotate(NeedsOfStaff, "admins"),
    /** Has them see what they may see themselves again. */
    HttpApiEndpoint.delete("lookNormally", "/look", { error })
      .annotate(NeedsOfStaff, "any")
      .annotate(WhileLooking, true),
  )
  .annotate(AreaOfStaff, "self")
  .middleware(StaffInPerson)
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff/self") {}

const admin = { id: AdminId };
const role = { id: RoleId };

/** The administrators, their roles and their keys, for those who manage them. */
export class AdminsApi extends HttpApiGroup.make("admins")
  .add(
    /** The administrators. */
    HttpApiEndpoint.get("list", "/admins", { success: Schema.Array(AdminView), error }),
    /** One of them, with the work and the keys that hang on them. */
    HttpApiEndpoint.get("get", "/admins/:id", { params: admin, success: AdminDetail, error }),
    /**
     * Makes accounts for some colleagues. Each gets a mail with a link to say what they are called and how they sign in.
     * Until then they are called by their address.
     */
    HttpApiEndpoint.post("invite", "/admins", {
      payload: Invitations,
      success: Schema.Array(AdminId),
      error: limited,
    })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /**
     * Shuts an administrator out, now or at a time, and gives their work to others. What they have written keeps their
     * name.
     */
    HttpApiEndpoint.post("leave", "/admins/:id/departure", { params: admin, payload: Leaving, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Has an administrator stay whose departure was planned. */
    HttpApiEndpoint.delete("stay", "/admins/:id/departure", { params: admin, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Lets an administrator in again who was shut out. The work that others have by now stays with them. */
    HttpApiEndpoint.post("return", "/admins/:id/return", { params: admin, error: limited })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Changes an administrator and what they may do. */
    HttpApiEndpoint.put("edit", "/admins/:id", { params: admin, payload: AdminInput, error: limited })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /**
     * Has an administrator belong to a department or not. They see the tickets of their departments. Whoever belongs to
     * none sees all tickets.
     */
    HttpApiEndpoint.put("belong", "/admins/:id/departments/:department", {
      params: { ...admin, department: DepartmentId },
      payload: Schema.Struct({ belongs: Schema.Boolean }),
      error,
    })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Declines what an administrator asked for at the given moment. They may ask again. */
    HttpApiEndpoint.delete("declineAccess", "/admins/:id/access", {
      params: admin,
      query: AnsweredRequest,
      error,
    }).annotate(NeedsOfStaff, "admins.change"),
    /** Sends an administrator a link to choose a new password. */
    HttpApiEndpoint.post("sendReset", "/admins/:id/password", { params: admin, error: limited })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Takes the authenticator and the passkeys of an administrator away who has lost them, and signs them out everywhere. */
    HttpApiEndpoint.post("removeSecondSteps", "/admins/:id/second-steps/removal", { params: admin, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** The browsers that wait to be let in as an administrator who has lost their second step. */
    HttpApiEndpoint.get("letIns", "/admins/:id/sign-in-requests", {
      params: admin,
      success: Schema.Array(ColleagueLetIn),
      error,
    }).annotate(NeedsOfStaff, "admins.change"),
    /**
     * Lets such a browser in with the number that it shows, which the administrator says on the phone, or refuses it.
     * Once they go on, their authenticator and passkeys are taken away, and they are signed out everywhere else.
     */
    HttpApiEndpoint.post("letIn", "/admins/:id/sign-in-requests/:request", {
      params: { ...admin, request: LetInId },
      payload: LetInAnswer,
      success: LetInVerdict,
      error,
    })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Everywhere that an administrator is signed in, the place used last first. */
    HttpApiEndpoint.get("sessions", "/admins/:id/sessions", {
      params: admin,
      success: Schema.Array(SessionView),
      error,
    }).annotate(NeedsOfStaff, "admins.change"),
    /** Signs an administrator out everywhere. Whoever does that to themselves stays where they are. */
    HttpApiEndpoint.delete("endSessions", "/admins/:id/sessions", { params: admin, error }).annotate(
      NeedsOfStaff,
      "admins.change",
    ),
    /** Signs an administrator out in one place. */
    HttpApiEndpoint.delete("endSession", "/admins/:id/sessions/:sessionId", {
      params: { ...admin, sessionId: SessionId },
      error,
    }).annotate(NeedsOfStaff, "admins.change"),
    /** The roles, and what each may do. */
    HttpApiEndpoint.get("roles", "/roles", { success: Schema.Array(RoleView), error }),
    /** One of the roles. */
    HttpApiEndpoint.get("role", "/roles/:id", { params: role, success: RoleView, error }),
    /** Adds a role. */
    HttpApiEndpoint.post("addRole", "/roles", { payload: RoleInput, success: RoleId, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Changes a role, and with it what everyone who has it may do. */
    HttpApiEndpoint.put("editRole", "/roles/:id", { params: role, payload: RoleInput, error })
      .annotate(NeedsOfStaff, "admins.change")
      .middleware(Confirmed),
    /** Deletes a role that nobody has. */
    HttpApiEndpoint.delete("removeRole", "/roles/:id", { params: role, error })
      .annotate(NeedsOfStaff, "admins.delete")
      .middleware(Confirmed),
    /** The keys of all administrators, without the secret part. */
    HttpApiEndpoint.get("keys", "/keys", { success: Schema.Array(ApiKeyView), error }),
    /** Removes a key of any administrator. The program that has it gets no further. */
    HttpApiEndpoint.delete("removeKey", "/keys/:id", { params: { id: ApiKeyId }, error }).annotate(
      NeedsOfStaff,
      "admins.delete",
    ),
  )
  .annotate(AreaOfStaff, "admins")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
