import { Effect, type Redacted } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentPerson, CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { AdminId } from "#domain/Ids";

import * as AccessRequests from "../AccessRequests.ts";
import { withFiles } from "../Attachments.ts";
import { beyond } from "../database/Changes.ts";
import * as Departures from "../Departures.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OwnCalendar from "../OwnCalendar.ts";
import * as Portraits from "../Portraits.ts";
import * as Sessions from "../Sessions.ts";
import * as Staff from "../Staff.ts";
import * as Surroundings from "../Surroundings.ts";
import { portrait, uploadsOf } from "./Files.ts";
import { signIn } from "./SignIn.ts";

const own = <A, E, R>(run: (id: AdminId) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentStaff, ({ session }) => run(session.id));

/** Does something with the session of the browser that asks. */
const inBrowser = <A, E, R>(run: (here: Redacted.Redacted) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentPerson, ({ token }) => run(token));

export const StaffSelfLive = HttpApiBuilder.group(Api, "staffSelf", (handlers) =>
  handlers.handleAll({
    get: () => Effect.map(CurrentStaff, ({ session }) => session),
    edit: ({ payload }) => own((id) => operation(Staff.changeProfile(id, payload))),
    surroundings: () => Effect.flatMap(CurrentStaff, ({ session }) => inquiry(Surroundings.forStaff(session))),
    savePicture: ({ payload }) =>
      own((id) =>
        Effect.flatMap(uploadsOf(payload), (uploads) =>
          withFiles(uploads, (files) => operation(Portraits.save(id, files)), "portraits"),
        ),
      ),
    removePicture: () => own((id) => operation(Portraits.remove(id))),
    picture: ({ params }) => Effect.map(inquiry(Portraits.sending(params.id)), portrait),
  }),
);

export const StaffSignInLive = HttpApiBuilder.group(Api, "staffSignIn", (handlers) =>
  handlers.handleAll({
    ...signIn,
    calendarSharing: () => inquiry(OwnCalendar.isShared),
    shareCalendar: () => operation(OwnCalendar.share),
    unshareCalendar: () => operation(OwnCalendar.unshare),
    access: ({ query }) => inquiry(AccessRequests.own(query.needs)),
    requestAccess: ({ payload }) => operation(AccessRequests.ask(payload.needs)),
    keys: () => own((id) => inquiry(Staff.keyList(id))),
    addKey: ({ payload }) => own((id) => operation(Staff.addKey(id, payload))),
    replaceKey: ({ params, payload }) => own((id) => operation(Staff.replaceKey(id, params.id, payload))),
    removeKey: ({ params }) => own((id) => operation(Staff.removeKey(params.id, id))),
    lookAs: ({ payload }) => inBrowser((here) => operation(Staff.lookAs(payload.roleId, here))),
    lookNormally: () => inBrowser((here) => operation(Sessions.lookAs(here, null))),
  }),
);

export const AdminsLive = HttpApiBuilder.group(Api, "admins", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Staff.adminViews()),
    get: ({ params }) => inquiry(Departures.view(params.id)),
    invite: ({ payload }) => operation(Staff.invite(payload)),
    leave: ({ params, payload }) => operation(Departures.leave(params.id, payload)),
    stay: ({ params }) => operation(Departures.stay(params.id)),
    return: ({ params }) => operation(Staff.comeBack(params.id)),
    edit: ({ params, payload }) => operation(Staff.edit(params.id, payload)),
    belong: ({ params, payload }) => operation(Staff.belong(params.id, params.department, payload.belongs)),
    declineAccess: ({ params, query }) => operation(AccessRequests.decline(params.id, query)),
    sendReset: ({ params }) => operation(Staff.sendReset(params.id)),
    sessions: ({ params }) => Effect.flatMap(CurrentStaff, ({ token }) => inquiry(Staff.sessions(params.id, token))),
    endSessions: ({ params }) =>
      Effect.flatMap(CurrentStaff, ({ token }) => operation(Staff.endSessions(params.id, token))),
    endSession: ({ params }) => operation(Staff.endSession(params.id, params.sessionId)),
    removeSecondSteps: ({ params }) => operation(Staff.removeSecondSteps(params.id)),
    letIns: ({ params }) => Effect.andThen(beyond, inquiry(Staff.letIns(params.id))),
    letIn: ({ params, payload }) =>
      Effect.map(operation(Staff.letIn(params.id, params.request, payload.number)), (isLetIn) => ({ isLetIn })),
    roles: () => inquiry(Staff.roleList),
    role: ({ params }) => inquiry(Staff.roleBy(params.id)),
    addRole: ({ payload }) => operation(Staff.addRole(payload)),
    editRole: ({ params, payload }) => operation(Staff.editRole(params.id, payload)),
    removeRole: ({ params }) => operation(Staff.removeRole(params.id)),
    keys: () => inquiry(Staff.keyList()),
    removeKey: ({ params }) => operation(Staff.removeKey(params.id)),
  }),
);
