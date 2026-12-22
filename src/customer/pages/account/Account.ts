/** What the account says of its customer, where its mails go, and to whom it belongs. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import { ReceivingFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { languages, ZoneField } from "#components/Profile";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { type AccountView, Handover, MailChoice, Profile, ProfileChange } from "#domain/Accounts";
import { EmailChange } from "#domain/Credentials";
import { questionsOf, withAnswers, withQuestions } from "#domain/CustomFields";
import { Receiving } from "#domain/Electronic";
import { reachable } from "#domain/Phone";
import { AccountMailKind, type LockableField } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { beginningAddress, demands, OwnAddress } from "../../Opening.ts";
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

class ChooseReceiving extends UiHttpApi.CommandService<ChooseReceiving>()("customer/ChooseReceiving", {
  ...commands,
  group: "account",
  endpoint: "chooseReceiving",
}) {}
const ReceivingForm = Form.make("ReceivingForm", {
  input: Receiving,
  command: ChooseReceiving,
  args: (payload) => ({ payload }),
});
const receivingOf = Form.filled(Receiving);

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

class ChooseMails extends UiHttpApi.CommandService<ChooseMails>()("customer/ChooseMails", {
  ...commands,
  group: "ownership",
  endpoint: "chooseMails",
}) {}
const MailsForm = Form.make("MailsForm", {
  input: MailChoice,
  command: ChooseMails,
  args: (payload) => ({ payload }),
});

class AllowEntryLinks extends UiHttpApi.CommandService<AllowEntryLinks>()("customer/AllowEntryLinks", {
  ...commands,
  group: "ownership",
  endpoint: "allowEntryLinks",
}) {}

const EntryLinksForm = Form.make("EntryLinksForm", {
  input: Schema.Struct({ allowed: Schema.Boolean }),
  command: AllowEntryLinks,
  args: (payload) => ({ payload }),
});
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
  input: reachable(withQuestions(ProfileChange.to.fields)),
  command: EditAccount,
  args: (values) => ({ payload: withAnswers(values) }),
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

      const names = words.messages.vocabulary.profileField;

      const beginning = (account: typeof AccountView.Type) => {
        const known = filled(account);
        return { ...known, address: beginningAddress(visit, known.address) };
      };

      const profileSection = (account: typeof AccountView.Type) => {
        const { locked } = account;
        const shown = (field: LockableField, value: string | null) =>
          [names[field], Array.contains(locked, field) ? value : null] as const;
        const open = <C>(field: LockableField, input: C) => !Array.contains(locked, field) && input;
        return h.div.class("stack").children(
          Array.isReadonlyArrayNonEmpty(locked) &&
            h.div
              .class("stack")
              .children(
                h.p(profile.locked),
                Facts(h, [
                  shown("name", account.name),
                  shown("company", account.company),
                  shown("address", Array.join(account.postal, ", ")),
                  shown("phone", account.phone === null ? null : words.format.phone(account.phone)),
                  shown("taxId", account.taxId),
                ]),
              ),
          ProfileForm(h, {
            props: { subject: null, initial: { ...beginning(account), questions: questionsOf(account.fields) } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                open(
                  "name",
                  fields.text(fields.cell("name"), {
                    label: profile.name,
                    hint: profile.nameHint,
                    autocomplete: "name",
                  }),
                ),
                open(
                  "company",
                  fields.text(fields.cell("company"), {
                    label: profile.company,
                    autocomplete: "organization",
                    isDemanded: demands(visit.site, "company"),
                  }),
                ),
                open("address", OwnAddress(h, words, texts, visit, fields, fields.cell("address"))),
                open(
                  "phone",
                  fields.optionalText(fields.cell("phone"), {
                    label: profile.phone,
                    ...dialled(words, form.whole.value.phone, form.whole.value.address),
                    autocomplete: "tel",
                    isDemanded: demands(visit.site, "phone"),
                  }),
                ),
                open(
                  "taxId",
                  fields.text(fields.cell("taxId"), {
                    label: profile.taxId,
                    hint: profile.taxIdHint,
                    isDemanded: demands(visit.site, "taxId"),
                  }),
                ),
                account.taxIdState !== null &&
                  h.p
                    .class(account.taxIdState === "unknown" ? "notice notice-bad" : "notice")
                    .children(profile.taxIdState[account.taxIdState]),
                ...QuestionFields(h, words, fields, fields.cell("questions"), account.fields),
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
        );
      };

      const receivingSection = (receiving: Receiving) =>
        h.section.class("stack").children(
          h.h2(words.messages.common.einvoice.title),
          ReceivingForm(h, {
            props: { subject: null, initial: receivingOf(receiving) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                ReceivingFields(h, words, fields, form.whole, visit.site.einvoices),
                fields.submit(words.messages.common.save),
              );
            },
          }),
        );

      const addressSection = (email: string) =>
        h.section.class("stack").children(
          h.h2(addressTexts.title),
          h.p(email),
          AddressForm(h, {
            props: { success: addressTexts.done, subject: null, initial: { email: "", password: Redacted.make("") } },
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
                fields.submit(addressTexts.save),
              );
            },
          }),
        );

      const mails = (kinds: ReadonlyArray<AccountMailKind>) =>
        h.section.class("stack").children(
          h.h2(texts.account.mailKinds.title),
          h.p(texts.account.mailKinds.intro),
          MailsForm(h, {
            props: { subject: null, initial: { kinds } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { mailKind } = words.messages.vocabulary;
              return fields.form(
                fields.checks(fields.cell("kinds"), {
                  label: texts.account.mailKinds.kinds,
                  options: Array.map(AccountMailKind.literals, (value) => ({ value, label: mailKind[value] })),
                }),
                fields.submit(words.messages.common.save),
              );
            },
          }),
        );

      const entryLinks = (allowed: boolean) =>
        h.section.class("stack").children(
          h.h2(texts.account.entryLinks.title),
          h.p(texts.account.entryLinks.intro(visit.site.companyName)),
          EntryLinksForm(h, {
            props: { subject: null, initial: { allowed } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.checkbox(fields.cell("allowed"), { label: texts.account.entryLinks.allow }),
                fields.submit(words.messages.common.save),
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
              h.div
                .class("stack-l stack")
                .children(
                  profileSection(account),
                  receivingSection(account.receiving),
                  isOwner && addressSection(account.email),
                  isOwner && account.mailKinds !== null && mails(account.mailKinds),
                  isOwner && account.entryLinks !== null && entryLinks(account.entryLinks),
                ),
            ),
            isOwner && handover,
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetAccount.layer,
      EditAccount.layer,
      ChooseReceiving.layer,
      ListHeirs.layer,
      ChangeAddress.layer,
      ChooseMails.layer,
      AllowEntryLinks.layer,
      HandOver.layer,
    ]),
  );
