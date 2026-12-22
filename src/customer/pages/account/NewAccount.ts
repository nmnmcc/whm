/** How someone who is signed in gets an account of their own, or one more. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { withAnswers, withQuestions } from "#domain/CustomFields";
import { reachable } from "#domain/Phone";
import { AccountOpening } from "#domain/Users";

import { commands } from "../../Client.ts";
import { AccountFields, beginningOf } from "../../Opening.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class OpenAccount extends UiHttpApi.CommandService<OpenAccount>()("customer/OpenAccount", {
  ...commands,
  group: "self",
  endpoint: "openAccount",
}) {}

const OpeningForm = Form.make("OpeningForm", {
  input: reachable(withQuestions(AccountOpening.to.fields)),
  command: OpenAccount,
  args: (values) => ({ payload: withAnswers(values) }),
});

const Message = UiSchema.TaggedEnum({ Opened: {} });

export const NewAccount = Html.component({
  name: "NewAccount",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Opened: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { accounts, profile } = texts.account;
      const { person, site } = visit;
      return Page(h, {
        props: { title: texts.titles.NewAccount, isPrivate: true },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(site.registration === "closed" ? texts.entrance.register.closed : accounts.newIntro),
            site.registration !== "closed" &&
              OpeningForm(h, {
                props: {
                  subject: null,
                  initial: {
                    name: person?.name ?? "",
                    ...beginningOf(visit, []),
                  },
                },
                onEmit: { Sent: () => Message.Opened() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("name"), {
                      label: profile.name,
                      hint: profile.nameHint,
                      autocomplete: "name",
                    }),
                    AccountFields(h, words, texts, visit, fields, {
                      address: fields.cell("address"),
                      company: fields.cell("company"),
                      phone: fields.cell("phone"),
                      taxId: fields.cell("taxId"),
                      currency: fields.cell("currency"),
                      marketing: fields.cell("marketing"),
                      questions: fields.cell("questions"),
                    }),
                    fields.submit(accounts.open),
                  );
                },
              }),
          ),
      });
    },
  })
  .pipe(Component.provide(OpenAccount.layer));
