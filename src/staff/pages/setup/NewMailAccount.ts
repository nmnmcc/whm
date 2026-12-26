/** A new account at a mail server. Its address comes first, as the DNS mostly tells who keeps it. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { MailAccountId } from "#domain/Ids";
import { MailKeeper } from "#domain/MailAccounts";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListDepartments } from "../support/Desk.ts";
import { AddForm, AddMailAccount, blankFor, MailAccountInputs } from "./MailAccountForm.ts";

class FindKeeper extends UiHttpApi.CommandService<FindKeeper>()("staff/FindKeeper", {
  ...commands,
  group: "setup",
  endpoint: "mailKeeper",
  invalidates: () => [],
}) {}

const AddressForm = Form.make("AddressForm", {
  input: Schema.Struct({ address: Email }),
  command: FindKeeper,
  args: (query) => ({ query }),
});

const { MailAccount: address } = Router.navigable(StaffRoute);

/** The address, and who keeps it. */
const Known = Schema.Struct({ address: Schema.String, keeper: MailKeeper });

const Message = UiSchema.TaggedEnum({ Found: Known.fields, Added: { id: MailAccountId } });

export const NewMailAccount = Html.component({
  name: "NewMailAccount",
  props: Schema.Struct({ route: StaffRoute.subset(["NewMailAccount"]) }),
  model: Schema.NullOr(Known),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { departments: { query: ListDepartments, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      Found: ($, { address: found, keeper }) => $.set({ address: found, keeper }),
      // There somebody gives the consent, if the provider wants one.
      Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h, known) => {
      const { texts, visit, words } = h.reads;
      const back = StaffRoute.NewConnection.href();
      return LoadedPage(h, words, h.queries.departments, (departments) =>
        Page(h, {
          props: { title: texts.titles.NewMailAccount },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: page.title(h.h1) }),
              known === null
                ? AddressForm(h, {
                    key: "address",
                    props: { subject: null, initial: { address: "" }, success: null },
                    onEmit: {
                      Sent: ({ result, values }) => Message.Found({ address: values.address, keeper: result }),
                    },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.text(fields.cell("address"), {
                          label: texts.setup.mailAccounts.address,
                          type: "email",
                        }),
                        fields.finish(words.messages.entrance.code.goOn, back),
                      );
                    },
                  })
                : AddForm(h, {
                    key: "account",
                    props: { subject: null, initial: blankFor(known.address, known.keeper) },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    view: (form) => MailAccountInputs(h, words, texts, form, { departments, site: visit.site, back }),
                  }),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([ListDepartments.layer, FindKeeper.layer, AddMailAccount.layer]));
