/** What somebody says who is asked whether mail of a customer may be forwarded to them. */
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as ForwardConsents from "../ForwardConsents.ts";
import { inquiry, operation } from "../Operation.ts";

export const ForwardConsentsLive = HttpApiBuilder.group(Api, "forwardConsents", (handlers) =>
  handlers.handleAll({
    view: ({ params }) => inquiry(ForwardConsents.view(params.token)),
    answer: ({ params, payload }) => operation(ForwardConsents.answer(params.token, payload)),
  }),
);
