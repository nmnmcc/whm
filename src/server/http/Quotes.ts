import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as Quotes from "../Quotes.ts";
import { changeOwn, readOwn } from "./Account.ts";

export const QuotesLive = HttpApiBuilder.group(Api, "quotes", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Quotes.list(query)),
    get: ({ params }) => readOwn(Quotes.view(params.id)),
    accept: ({ params }) => changeOwn(Quotes.accept(params.id)),
    decline: ({ params }) => changeOwn(Quotes.decline(params.id)),
  }),
);

export const StaffQuotesLive = HttpApiBuilder.group(Api, "staffQuotes", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Quotes.staffList(query)),
    add: ({ payload }) => operation(Quotes.create(payload)),
    get: ({ params }) => inquiry(Quotes.staffView(params.id)),
    edit: ({ params, payload }) => operation(Quotes.edit(params.id, payload)),
    remove: ({ params }) => operation(Quotes.remove(params.id)),
    duplicate: ({ params }) => operation(Quotes.duplicate(params.id)),
    send: ({ params }) => operation(Quotes.send(params.id)),
    accept: ({ params }) => operation(Quotes.acceptFor(params.id)),
    giveUp: ({ params }) => operation(Quotes.giveUp(params.id)),
  }),
);
