import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { MailContent } from "./MailParts.ts";

class GetMail extends UiHttpApi.QueryService<GetMail>()("staff/GetMail", {
  ...queries,
  group: "mailLog",
  endpoint: "get",
}) {}

export const Mail = Html.component({
  name: "Mail",
  props: Schema.Struct({ route: StaffRoute.subset(["Mail"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { mail: { query: GetMail, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { visit, words } = h.reads;
      return LoadedPage(h, words, h.queries.mail, (mail) =>
        Page(h, {
          props: { title: mail.subject },
          view: (page) =>
            h.section
              .class("stack")
              .children(
                page.title(h.h1),
                MailContent(
                  h,
                  h.reads,
                  mail,
                  mail.customerId !== null && visit.sees("Customer")
                    ? StaffRoute.Customer.href({ params: { id: mail.customerId } })
                    : undefined,
                ),
              ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetMail.layer));
