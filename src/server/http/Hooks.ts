import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Connections from "../Connections.ts";
import * as Hooks from "../hooks/Hooks.ts";
import * as Notifications from "../hooks/Notifications.ts";
import * as Preview from "../hooks/Preview.ts";
import { inquiry, operation } from "../Operation.ts";

export const HooksLive = HttpApiBuilder.group(Api, "hooks", (handlers) =>
  handlers.handleAll({
    notifications: () => inquiry(Notifications.view),
    changeNotifications: ({ payload }) => operation(Notifications.change(payload)),
    list: () => inquiry(Hooks.list),
    add: ({ payload }) => operation(Hooks.add(payload)),
    choices: () => inquiry(Hooks.choices),
    preview: ({ params, query }) => inquiry(Preview.of(params.event, query.language)),
    get: ({ params }) => inquiry(Connections.hook(params.id)),
    edit: ({ params, payload }) => operation(Hooks.edit(params.id, payload)),
    remove: ({ params }) => operation(Hooks.remove(params.id)),
    redirect: ({ params, payload }) => operation(Hooks.redirect(params.id, payload)),
    copy: ({ params }) => operation(Hooks.copy(params.id)),
    test: ({ params }) => operation(Hooks.test(params.id)),
    replaceSecret: ({ params, payload }) => operation(Hooks.replaceSecret(params.id, payload)),
    endSecret: ({ params }) => operation(Hooks.endSecret(params.id, params.secret)),
    deliveries: ({ params, query }) => inquiry(Hooks.deliveryList(params.id, query)),
    sendUndelivered: ({ params }) => operation(Hooks.sendUndelivered(params.id)),
    delivery: ({ params }) => inquiry(Hooks.deliveryView(params.id)),
    sendAgain: ({ params }) => operation(Hooks.sendAgain(params.id)),
  }),
);
