import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as QuoteMessages from "../QuoteMessages.ts";
import * as Quotes from "../Quotes.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { download, keeping } from "./Files.ts";

export const QuotesLive = HttpApiBuilder.group(Api, "quotes", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Quotes.list(query)),
    summary: () => readOwn(Quotes.summary),
    get: ({ params }) => readOwn(Quotes.view(params.id)),
    accept: ({ params, payload }) => changeOwn(Quotes.accept(params.id, payload)),
    decline: ({ params }) => changeOwn(Quotes.decline(params.id)),
    write: ({ params, payload }) => changeOwn(QuoteMessages.post(params.id, payload)),
    askForChange: ({ params, payload }) =>
      keeping(payload, (input, files) => changeOwn(QuoteMessages.askForChange(params.id, input, files)), "attachments"),
    askAgain: ({ params }) => changeOwn(QuoteMessages.askAgain(params.id)),
    download: ({ params }) => Effect.map(readOwn(QuoteMessages.ownFile(params.id, params.fileId)), download),
  }),
);

export const StaffQuotesLive = HttpApiBuilder.group(Api, "staffQuotes", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Quotes.staffList(query)),
    add: ({ payload }) => operation(Quotes.create(payload)),
    offerChange: ({ payload }) => operation(Quotes.offerChange(payload)),
    get: ({ params }) => inquiry(Quotes.staffView(params.id)),
    edit: ({ params, payload }) => operation(Quotes.edit(params.id, payload)),
    remove: ({ params }) => operation(Quotes.remove(params.id)),
    duplicate: ({ params }) => operation(Quotes.duplicate(params.id)),
    send: ({ params }) => operation(Quotes.send(params.id)),
    accept: ({ params, payload }) => operation(Quotes.acceptFor(params.id, payload)),
    answer: ({ params, payload }) => operation(QuoteMessages.answer(params.id, payload)),
    download: ({ params }) => Effect.map(inquiry(QuoteMessages.download(params.id, params.fileId)), download),
    setBack: ({ params, payload }) => operation(Quotes.setBack(params.id, payload)),
  }),
);
