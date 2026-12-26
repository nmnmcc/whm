/** Where the link leads that was sent to somebody who wants to wait for a product that is sold out, without having an account. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Page } from "#components/Page";
import { Facts, Status } from "#components/Show";
import { Words } from "#components/Words";
import { WaitPlace } from "#domain/StockWaits";

import { commands } from "../../Client.ts";
import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ConfirmPlace extends UiHttpApi.CommandService<ConfirmPlace>()("customer/ConfirmPlace", {
  ...commands,
  group: "store",
  endpoint: "confirmWait",
}) {}

/** Programs that look at every link in a mail must not change anything, so a button does it. */
const ConfirmButton = Action.make("ConfirmPlaceButton", Schema.String, {
  command: ConfirmPlace,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Confirmed: { waiting: Schema.toType(WaitPlace) } });

export const ConfirmWait = Html.component({
  name: "ConfirmWait",
  props: Schema.Struct({ route: CustomerRoute.subset(["ConfirmWait"]) }),
  model: Schema.Struct({ waiting: Schema.NullOr(Schema.toType(WaitPlace)) }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ waiting: null }),
    update: { Confirmed: (_, { waiting }) => ({ waiting }) },
    view: (h, { waiting }) => {
      const { texts, words } = h.reads;
      const { store, titles } = texts;
      const { wait } = store;
      return Page(h, {
        props: { title: titles.ConfirmWait, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            waiting === null
              ? ConfirmButton(h, {
                  props: { subject: h.props.route.params.token, label: wait.join, look: "main" },
                  onEmit: { Done: ({ result }) => Message.Confirmed({ waiting: result }) },
                })
              : h.div
                  .class("stack")
                  .attr("role", "status")
                  .children(
                    Status(h, "good", wait.joined),
                    waiting.place > 0 && Facts(h, [[wait.place, words.format.number(waiting.place)]]),
                    h.p(
                      LinkButton(h, {
                        label: Navigation.nameOf(texts, null, "Store"),
                        href: CustomerRoute.Product.href({
                          params: { group: waiting.group, product: waiting.product },
                        }),
                      }),
                    ),
                  ),
          ),
      });
    },
  })
  .pipe(Component.provide(ConfirmPlace.layer));
