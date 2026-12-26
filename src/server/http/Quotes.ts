import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as QuoteMessages from "../QuoteMessages.ts";
import * as Quotes from "../Quotes.ts";
import * as Store from "../Store.ts";
import { admitted } from "./Access.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { download, keeping } from "./Files.ts";

export const QuotesLive = HttpApiBuilder.group(Api, "quotes", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Quotes.list(query)),
    make: ({ payload }) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentCustomer;
        // Whoever may not order asks the owner, and sends nothing of the account to anybody else.
        if (payload.recipient !== null) {
          yield* admitted(session, "orders");
          yield* admitted(session, "quotes");
        }
        yield* Store.confirm(payload.cart);
        return yield* Quotes.quoteOrder(session.id, payload);
      }),
    summary: () => readOwn(Quotes.summary),
    get: ({ params }) => readOwn(Quotes.view(params.id)),
    accept: ({ params, payload }) =>
      Effect.gen(function* () {
        const { session } = yield* CurrentCustomer;
        const { order } = yield* readOwn(Quotes.view(params.id));
        // Since the quote was made somebody else may have got a name, or its registry may want more for it.
        const registers = Array.map(order?.registers ?? [], (name) => ({ kind: "register" as const, name }));
        yield* Store.confirm({ domains: registers });
        return yield* changeOwn(Quotes.accept(params.id, payload, admitted(session, "orders")));
      }),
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
