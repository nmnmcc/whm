import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { AdminId } from "#domain/Ids";

import { inquiry, operation } from "../Operation.ts";
import * as Staff from "../Staff.ts";
import * as Surroundings from "../Surroundings.ts";
import { signIn } from "./SignIn.ts";

const own = <A, E, R>(run: (id: AdminId) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(CurrentStaff, ({ session }) => run(session.id));

export const StaffSelfLive = HttpApiBuilder.group(Api, "staffSelf", (handlers) =>
  handlers.handleAll({
    get: () => Effect.map(CurrentStaff, ({ session }) => session),
    edit: ({ payload }) => own((id) => operation(Staff.changeProfile(id, payload))),
    surroundings: () => Effect.flatMap(CurrentStaff, ({ session }) => inquiry(Surroundings.forStaff(session))),
  }),
);

export const StaffSignInLive = HttpApiBuilder.group(Api, "staffSignIn", (handlers) =>
  handlers.handleAll({
    ...signIn,
    keys: () => own((id) => inquiry(Staff.keyList(id))),
    addKey: ({ payload }) => own((id) => operation(Staff.addKey(id, payload))),
    removeKey: ({ params }) => own((id) => operation(Staff.removeKey(params.id, id))),
  }),
);

export const AdminsLive = HttpApiBuilder.group(Api, "admins", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Staff.list),
    add: ({ payload }) => operation(Staff.add(payload)),
    edit: ({ params, payload }) => operation(Staff.edit(params.id, payload)),
    sendReset: ({ params }) => operation(Staff.sendReset(params.id)),
    removeSecondSteps: ({ params }) => operation(Staff.removeSecondSteps(params.id)),
    roles: () => inquiry(Staff.roleList),
    addRole: ({ payload }) => operation(Staff.addRole(payload)),
    editRole: ({ params, payload }) => operation(Staff.editRole(params.id, payload)),
    removeRole: ({ params }) => operation(Staff.removeRole(params.id)),
    keys: () => inquiry(Staff.keyList()),
    removeKey: ({ params }) => operation(Staff.removeKey(params.id)),
  }),
);
