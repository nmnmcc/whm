import { Effect, Redacted } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Incoming from "../Incoming.ts";
import * as Mails from "../Mails.ts";
import { inquiry, operation } from "../Operation.ts";
import { unsubscribePage } from "../Site.ts";
import * as Templates from "../Templates.ts";
import { readOwn } from "./Account.ts";
import { explained } from "./Elsewhere.ts";

export const MailTemplatesLive = HttpApiBuilder.group(Api, "mailTemplates", (handlers) =>
  handlers.handleAll({
    list: () => inquiry(Templates.list),
    get: ({ params }) => inquiry(Templates.view(params.message)),
    mark: ({ params, payload }) => operation(Templates.mark(params.message, payload.disabled)),
    save: ({ params, payload }) => operation(Templates.save(params.message, params.language, payload)),
    reset: ({ params }) => operation(Templates.reset(params.message, params.language)),
    preview: ({ params, payload }) => inquiry(Templates.preview(params.message, payload)),
    sendTest: ({ params, payload }) => explained(inquiry(Templates.sendTest(params.message, payload))),
    welcomes: () => inquiry(Templates.welcomes),
    addWelcome: ({ payload }) => operation(Templates.addWelcome(payload)),
    editWelcome: ({ params, payload }) => operation(Templates.editWelcome(params.id, payload)),
    removeWelcome: ({ params }) => operation(Templates.removeWelcome(params.id)),
  }),
);

export const MailingsLive = HttpApiBuilder.group(Api, "mailings", (handlers) =>
  handlers.handleAll({
    send: ({ payload }) => operation(Mails.send(payload)),
    count: ({ payload }) => inquiry(Mails.count(payload)),
    preview: ({ payload }) => inquiry(Templates.preview("Custom", payload)),
    sendTest: ({ payload }) => explained(inquiry(Templates.sendTest("Custom", payload))),
  }),
);

export const MailLogLive = HttpApiBuilder.group(Api, "mailLog", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Mails.log(undefined, query.before)),
    get: ({ params }) => inquiry(Mails.mail(params.id)),
    ofCustomer: ({ params, query }) => inquiry(Mails.log(params.customerId, query.before)),
    getOfCustomer: ({ params }) => inquiry(Mails.mail(params.id, params.customerId)),
    incoming: ({ query }) => inquiry(Incoming.list(query)),
    getIncoming: ({ params }) => inquiry(Incoming.view(params.id)),
  }),
);

export const OwnMailsLive = HttpApiBuilder.group(Api, "ownMails", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Mails.ownLog(query.before)),
    get: ({ params }) => readOwn(Mails.ownMail(params.id)),
  }),
);

export const NewsLive = HttpApiBuilder.group(Api, "news", (handlers) =>
  handlers
    .handleRaw("showUnsubscribe", ({ params }) =>
      Effect.map(unsubscribePage(Redacted.value(params.token)), (page) => HttpServerResponse.redirect(page)),
    )
    .handle("unsubscribe", ({ params }) => Mails.unsubscribe(Redacted.value(params.token))),
);
