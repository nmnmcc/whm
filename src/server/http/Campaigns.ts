import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Campaigns from "../Campaigns.ts";
import { choices } from "../Conditions.ts";
import * as FollowUps from "../FollowUps.ts";
import { inquiry, operation } from "../Operation.ts";

export const CampaignsLive = HttpApiBuilder.group(Api, "campaigns", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Campaigns.list(query)),
    get: ({ params }) => inquiry(Campaigns.find(params.id)),
    receipts: ({ params, query }) => inquiry(Campaigns.receipts(params.id, query)),
    readership: ({ params }) => inquiry(Campaigns.readership(params.id)),
    readers: ({ params, query }) => inquiry(Campaigns.readers(params.id, query)),
    exclude: ({ params }) => operation(Campaigns.exclude(params.id, params.customer, true)),
    include: ({ params }) => operation(Campaigns.exclude(params.id, params.customer, false)),
    add: ({ payload }) => operation(Campaigns.add(payload)),
    edit: ({ params, payload }) => operation(Campaigns.edit(params.id, payload)),
    copy: ({ params }) => operation(Campaigns.copy(params.id)),
    start: ({ params, payload }) => operation(Campaigns.start(params.id, payload.at)),
    resume: ({ params, payload }) => operation(Campaigns.resume(params.id, payload)),
    step: ({ params, payload }) => operation(Campaigns.step(params.id, payload.step)),
    remove: ({ params }) => operation(Campaigns.remove(params.id)),
    reach: ({ payload }) => inquiry(Campaigns.reach(payload)),
    choices: () => inquiry(choices),
  }),
);

export const FollowUpsLive = HttpApiBuilder.group(Api, "followUps", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(FollowUps.list),
    get: ({ params }) => inquiry(FollowUps.find(params.id)),
    plan: ({ params }) => inquiry(FollowUps.plan(params.id)),
    mails: ({ params, query }) => inquiry(FollowUps.history(params.id, query)),
    outlook: ({ payload }) => inquiry(FollowUps.outlook(payload)),
    add: ({ payload }) => operation(FollowUps.add(payload)),
    edit: ({ params, payload }) => operation(FollowUps.edit(params.id, payload)),
    turn: ({ params, payload }) => operation(FollowUps.turn(params.id, payload.enabled)),
    skip: ({ params, payload }) => operation(FollowUps.skip(params.id, payload.event)),
    restore: ({ params }) => operation(FollowUps.restore(params.id, params.mail)),
    remove: ({ params }) => operation(FollowUps.remove(params.id)),
  }),
);
