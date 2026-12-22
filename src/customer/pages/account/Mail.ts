import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetMail extends UiHttpApi.QueryService<GetMail>()("customer/GetMail", {
  ...queries,
  group: "ownMails",
  endpoint: "get",
}) {}

export const Mail = Html.component({
  name: "Mail",
  props: Schema.Struct({ route: CustomerRoute.subset(["Mail"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mail: { query: GetMail, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { mails: own } = texts.account;
      return LoadedPage(h, words, h.queries.mail, ({ body, createdAt, language, recipients, subject }) =>
        Page(h, {
          props: { title: subject },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              Facts(h, [
                [own.to, words.format.list(recipients)],
                [own.date, Moment(h, words, createdAt)],
              ]),
              h.div.class("card written").attr("lang", language).children(body),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetMail.layer));
