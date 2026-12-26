/** Where somebody says whether mail of a customer may be forwarded to them. Until they agree, nothing comes. */
import { Array, Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetForwardRequest extends UiHttpApi.QueryService<GetForwardRequest>()("customer/GetForwardRequest", {
  ...queries,
  group: "forwardConsents",
  endpoint: "view",
}) {}
class AnswerForwardRequest extends UiHttpApi.CommandService<AnswerForwardRequest>()("customer/AnswerForwardRequest", {
  ...commands,
  group: "forwardConsents",
  endpoint: "answer",
  // The link does not work again, and what was said is still to be read.
  invalidates: () => [],
}) {}

const AnswerButton = Action.make(
  "AnswerForwardRequest",
  Schema.Struct({ token: Schema.String, agrees: Schema.Boolean }),
  {
    command: AnswerForwardRequest,
    args: ({ agrees, token }) => ({ params: { token: Redacted.make(token) }, payload: { agrees } }),
  },
);

const Message = UiSchema.TaggedEnum({ Answered: { agrees: Schema.Boolean } });

export const ForwardConsent = Html.component({
  name: "ForwardConsent",
  props: Schema.Struct({ route: CustomerRoute.subset(["ForwardConsent"]) }),
  model: Schema.Struct({
    /** What they have said just now. */
    agreed: Schema.NullOr(Schema.Boolean),
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    request: {
      query: GetForwardRequest,
      args: ({ props: { route } }) => ({ params: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => ({ agreed: null }),
    update: { Answered: (_, { agrees }) => ({ agreed: agrees }) },
    view: (h, { agreed }) => {
      const { texts, words } = h.reads;
      const own = texts.entrance.forwardConsent;
      const { token } = h.props.route.params;
      const answer = (agrees: boolean) =>
        AnswerButton(h, {
          key: `${agrees}`,
          props: {
            subject: { token, agrees },
            label: agrees ? own.agree : own.decline,
            look: agrees ? "main" : "side",
          },
          onEmit: { Done: () => Message.Answered({ agrees }) },
        });
      return Page(h, {
        props: { title: texts.titles.ForwardConsent, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.request, (request) => {
              if (agreed !== null) {
                return h.p
                  .class("notice notice-good")
                  .attr("role", "status")
                  .children(agreed ? own.agreed : own.declined);
              }
              if (request === null) {
                return h.p.class("notice notice-bad").children(words.messages.rule.link_expired);
              }
              const { addresses, customer, reader, until } = request;
              return h.div.class("stack").children(
                Facts(h, [
                  [texts.billing.share.customer, customer],
                  [
                    own.from,
                    h.div.children(...Array.map(addresses, (address) => h.div.key(address).children(address))),
                  ],
                  [own.to, reader],
                  [own.by, Moment(h, words, until)],
                ]),
                h.div.class("actions").children(answer(true), answer(false)),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetForwardRequest.layer, AnswerForwardRequest.layer]));
