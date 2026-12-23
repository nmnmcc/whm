import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { MailAccountId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { AddForm, AddMailAccount, blank, MailAccountInputs } from "./MailAccountForm.ts";

const { MailAccount: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: MailAccountId } });

export const NewMailAccount = Html.component({
  name: "NewMailAccount",
  props: Schema.Struct({ route: StaffRoute.subset(["NewMailAccount"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { departments: { query: ListDepartments, args: () => ({}) } },
})
  .make({
    init: () => null,
    // There somebody gives the consent, if the provider wants one.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return LoadedPage(h, words, h.queries.departments, (departments) =>
        Page(h, {
          props: { title: texts.titles.NewMailAccount },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.MailAccounts }),
              AddForm(h, {
                props: { subject: null, initial: blank },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) =>
                  MailAccountInputs(h, words, texts, form, {
                    departments,
                    site: visit.site,
                    back: StaffRoute.MailAccounts.href(),
                  }),
              }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([ListDepartments.layer, AddMailAccount.layer]));
