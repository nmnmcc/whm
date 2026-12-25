/** How someone who is signed in gets an account of their own, or one more. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountFields, beginningOf, ConsentField, OpeningInput, openingOf } from "../entrance/Opening.ts";

class OpenAccount extends UiHttpApi.CommandService<OpenAccount>()("customer/OpenAccount", {
  ...commands,
  group: "self",
  endpoint: "openAccount",
}) {}

const OpeningForm = Form.make("OpeningForm", {
  input: Schema.Struct({ account: OpeningInput }),
  command: OpenAccount,
  args: ({ account }) => ({ payload: openingOf(account) }),
});

const Message = UiSchema.TaggedEnum({ Opened: {} });

export const NewAccount = Html.component({
  name: "NewAccount",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { places: { query: ListPlaces, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Opened: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { accounts } = texts.account;
      const { person, site } = visit;
      return Page(h, {
        props: { title: texts.titles.NewAccount, isPrivate: true },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            site.registration === "closed" && h.p(texts.entrance.register.closed),
            site.registration !== "closed" &&
              Loaded(h, words, h.queries.places, ({ currencies: local }) =>
                OpeningForm(h, {
                  props: {
                    subject: null,
                    initial: { account: beginningOf(visit, person?.name ?? "", { local }) },
                  },
                  onEmit: { Sent: () => Message.Opened() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const account = fields.cell("account");
                    return fields.form(
                      AccountFields(h, words, texts, visit, fields, account),
                      ConsentField(texts, words, visit, fields, account),
                      fields.submit(accounts.open),
                    );
                  },
                }),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide(OpenAccount.layer));
