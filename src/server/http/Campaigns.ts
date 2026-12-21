import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Campaigns from "../Campaigns.ts";
import { choices } from "../Conditions.ts";
import * as FollowUps from "../FollowUps.ts";
import { inquiry, operation } from "../Operation.ts";

export const CampaignsLive = HttpApiBuilder.group(Api, "campaigns", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Campaigns.list(query.before)),
    get: ({ params }) => inquiry(Campaigns.find(params.id)),
    receipts: ({ params, query }) => inquiry(Campaigns.receipts(params.id, query)),
    add: ({ payload }) => operation(Campaigns.add(payload)),
    edit: ({ params, payload }) => operation(Campaigns.edit(params.id, payload)),
    copy: ({ params }) => operation(Campaigns.copy(params.id)),
    start: ({ params, payload }) => operation(Campaigns.start(params.id, payload.at)),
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
    add: ({ payload }) => operation(FollowUps.add(payload)),
    edit: ({ params, payload }) => operation(FollowUps.edit(params.id, payload)),
    remove: ({ params }) => operation(FollowUps.remove(params.id)),
  }),
);
