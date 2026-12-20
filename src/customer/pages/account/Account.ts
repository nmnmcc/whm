/** What the account says of its customer, where its mails go, and to whom it belongs. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { blankAddress, languages, ZoneField } from "#components/Profile";
import { Words } from "#components/Words";
import { Handover, Profile } from "#domain/Accounts";
import { EmailChange } from "#domain/Credentials";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetAccount extends UiHttpApi.QueryService<GetAccount>()("customer/GetAccount", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
class EditAccount extends UiHttpApi.CommandService<EditAccount>()("customer/EditAccount", {
  ...commands,
  group: "account",
  endpoint: "edit",
}) {}

class ListHeirs extends UiHttpApi.QueryService<ListHeirs>()("customer/ListHeirs", {
  ...queries,
  group: "account",
  endpoint: "contacts",
}) {}
class ChangeAddress extends UiHttpApi.CommandService<ChangeAddress>()("customer/ChangeAddress", {
  ...commands,
  group: "ownership",
  endpoint: "changeEmail",
}) {}
class HandOver extends UiHttpApi.CommandService<HandOver>()("customer/HandOver", {
  ...commands,
  group: "ownership",
  endpoint: "handOver",
}) {}

const AddressForm = Form.make("AddressForm", {
  input: EmailChange,
  command: ChangeAddress,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});
const HandoverForm = Form.make("HandoverForm", {
  input: Handover,
  command: HandOver,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ HandedOver: {} });

const ProfileForm = Form.make("ProfileForm", {
  input: Profile,
  command: EditAccount,
  args: (payload) => ({ payload }),
});

const filled = Form.filled(Profile);

export const Account = Html.component({
  name: "Account",
  props: Schema.Struct({ route: CustomerRoute.subset(["Account"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    account: { query: GetAccount, args: () => ({}) },
    heirs: {
      query: ListHeirs,
      args: ({ reads: { visit } }) => (visit.session?.as._tag === "Owner" ? {} : undefined),
    },
  },
})
  .make({
    init: () => null,
    // Whoever handed the account over is a contact from then on, which the whole page has to know.
    update: { HandedOver: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { address: addressTexts, email: emailTexts, owner: own, profile } = texts.account;
      const isOwner = visit.session?.as._tag === "Owner";

      const addressSection = (email: string) =>
        h.section.class("stack").children(
          h.h2(addressTexts.title),
          h.p(email),
          AddressForm(h, {
            props: { subject: null, initial: { email: "", password: Redacted.make("") } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), {
                  label: emailTexts.next,
                  hint: addressTexts.hint,
                  type: "email",
                  autocomplete: "email",
                }),
                fields.password(fields.cell("password"), {
                  label: emailTexts.password,
                  autocomplete: "current-password",
                }),
                fields.submit(addressTexts.save, addressTexts.done),
              );
            },
          }),
        );

      const handover = h.section.class("stack").children(
        h.h2(own.title),
        Loaded(h, words, h.queries.heirs, (contacts) => {
          const members = Array.filter(contacts, ({ state }) => state === "member");
          return Array.isReadonlyArrayEmpty(members)
            ? h.p(own.nobody)
            : h.div.class("stack").children(
                h.p(own.intro),
                HandoverForm(h, {
                  props: { subject: null, initial: { contactId: "", password: Redacted.make("") } },
                  onEmit: { Sent: () => Message.HandedOver() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.select(fields.cell("contactId"), {
                        label: own.next,
                        options: Array.map(members, ({ email, id, name }) => ({
                          value: id,
                          label: `${name} · ${email}`,
                        })),
                      }),
                      fields.password(fields.cell("password"), {
                        label: emailTexts.password,
                        autocomplete: "current-password",
                      }),
                      fields.submit(own.save),
                    );
                  },
                }),
              );
        }),
      );
      return Page(h, {
        props: { title: texts.titles.Account },
        view: (page) =>
          h.section.class("narrow stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.account, (account) =>
              h.div.class("stack-l stack").children(
                ProfileForm(h, {
                  props: { subject: null, initial: filled(account) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const address = fields.cell("address");
                    return fields.form(
                      fields.text(fields.cell("name"), {
                        label: profile.name,
                        hint: profile.nameHint,
                        autocomplete: "name",
                      }),
                      fields.text(fields.cell("company"), { label: profile.company, autocomplete: "organization" }),
                      AddressFields(h, words, fields, {
                        ...address,
                        value: address.value ?? blankAddress(visit.reading.region),
                      }),
                      fields.optionalText(fields.cell("phone"), {
                        label: profile.phone,
                        hint: profile.phoneHint,
                        type: "tel",
                        autocomplete: "tel",
                      }),
                      fields.text(fields.cell("taxId"), { label: profile.taxId, hint: profile.taxIdHint }),
                      fields.select(fields.cell("language"), {
                        label: profile.language,
                        hint: profile.languageHint,
                        options: languages,
                      }),
                      ZoneField(h, words, fields, fields.cell("timeZone"), {
                        label: profile.timeZone,
                        none: profile.timeZoneNone,
                      }),
                      fields.checkbox(fields.cell("marketing"), { label: profile.marketing }),
                      fields.submit(words.messages.common.save),
                    );
                  },
                }),
                isOwner && addressSection(account.email),
              ),
            ),
            isOwner && handover,
          ),
      });
    },
  })
  .pipe(Component.provide([GetAccount.layer, EditAccount.layer, ListHeirs.layer, ChangeAddress.layer, HandOver.layer]));
