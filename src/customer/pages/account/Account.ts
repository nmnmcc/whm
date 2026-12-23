/**
 * What the account says of its customer, where its mails go, and to whom it belongs. Each of it is one line, and is
 * changed in front of the page.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Predicate, Schema, String } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import { peppolIdText, ReceivingFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { languages, ZoneField } from "#components/Profile";
import { Settings } from "#components/Settings";
import { Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import { type AccountView, contactName, Handover, MailChoice, Profile, ProfileChange } from "#domain/Accounts";
import { EmailChange } from "#domain/Credentials";
import { questionsOf } from "#domain/CustomFields";
import { Receiving } from "#domain/Electronic";
import { endonyms } from "#domain/Language";
import { reachable } from "#domain/Phone";
import { withAnswers, withQuestions } from "#domain/Questions";
import { AccountMailKind, type LockableField } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { beginningAddress, demands, OwnAddress } from "../../Opening.ts";
import { type AccountPart, CustomerRoute } from "../../routes.ts";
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

const Message = UiSchema.TaggedEnum({ Saved: {}, HandedOver: {} });

const ProfileForm = Form.make("ProfileForm", {
  input: reachable(withQuestions(ProfileChange.to.fields)),
  command: EditAccount,
  args: (values) => ({ payload: withAnswers(values) }),
});
/** For one of the other parts of the same record. What is not shown goes back as it was. */
const PartForm = Form.make("PartForm", {
  input: Profile,
  command: EditAccount,
  args: (payload) => ({ payload }),
});

const filled = Form.filled(Profile);

const { Account: address } = Router.navigable(CustomerRoute);
const back = CustomerRoute.Account.href();
const linkTo = (edit: AccountPart) => CustomerRoute.Account.href({ search: { edit } });

/** What is known of something, in one line. */
const line = (...parts: ReadonlyArray<string | null>) =>
  Array.join(Array.filter(Array.filter(parts, Predicate.isNotNull), String.isNonEmpty), " · ");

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
    update: {
      Saved: ($) => $.run(address.push().pipe(Command.asNoop)),
      // Whoever handed the account over is a contact from then on, which the whole page has to know.
      HandedOver: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { address: addressTexts, email: emailTexts, entryLinks, mailKinds, owner: own, profile } = texts.account;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { edit } = h.props.route.search;
      const isOwner = visit.session?.as._tag === "Owner";
      const onEmit = { Sent: () => Message.Saved() };

      const lockedFacts = (account: typeof AccountView.Type, fields: ReadonlyArray<LockableField>) => {
        const locked = Array.filter(fields, (field) => Array.contains(account.locked, field));
        const values: Readonly<Record<LockableField, string | null>> = {
          name: account.name,
          company: account.company,
          address: Array.join(account.postal, ", "),
          phone: account.phone === null ? null : format.phone(account.phone),
          taxId: account.taxId,
        };
        return (
          Array.isReadonlyArrayNonEmpty(locked) &&
          h.div.class("stack").children(
            h.p(profile.locked),
            Facts(
              h,
              Array.map(locked, (field) => [vocabulary.profileField[field], values[field]] as const),
            ),
          )
        );
      };

      const changeProfile = (account: typeof AccountView.Type) => {
        const open = <C>(field: LockableField, input: C) => !Array.contains(account.locked, field) && input;
        return h.div.class("stack").children(
          lockedFacts(account, ["name", "company", "phone", "taxId"]),
          ProfileForm(h, {
            props: { subject: null, initial: { ...filled(account), questions: questionsOf(account.fields) } },
            onEmit,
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
                fields.finish(common.save, back),
              );
            },
          }),
        );
      };

      type PartFields = Fields.Fields<typeof Message.Type, typeof Profile.Encoded>;
      const changePart = <C extends View.Content<typeof Message.Type, any>>(
        initial: typeof Profile.Encoded,
        inputs: (fields: PartFields) => C,
      ) =>
        PartForm(h, {
          props: { subject: null, initial },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(inputs(fields), fields.finish(common.save, back));
          },
        });

      const changeReceiving = (receiving: Receiving) =>
        ReceivingForm(h, {
          props: { subject: null, initial: receivingOf(receiving) },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              ReceivingFields(h, words, fields, form.whole, visit.site.einvoices),
              fields.finish(common.save, back),
            );
          },
        });

      const changeEmail = (email: string) =>
        h.div.class("stack").children(
          h.p(email),
          AddressForm(h, {
            props: { success: addressTexts.done, subject: null, initial: { email: "" } },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), {
                  label: emailTexts.next,
                  hint: addressTexts.hint,
                  type: "email",
                  autocomplete: "email",
                }),
                fields.finish(addressTexts.save, back),
              );
            },
          }),
        );

      const changeMails = (kinds: ReadonlyArray<AccountMailKind>) =>
        h.div.class("stack").children(
          h.p(mailKinds.intro),
          MailsForm(h, {
            props: { subject: null, initial: { kinds } },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.checks(fields.cell("kinds"), {
                  label: mailKinds.kinds,
                  options: Array.map(AccountMailKind.literals, (value) => ({
                    value,
                    label: vocabulary.mailKind[value],
                  })),
                }),
                fields.finish(common.save, back),
              );
            },
          }),
        );

      const changeEntryLinks = (allowed: boolean) =>
        h.div.class("stack").children(
          h.p(entryLinks.intro(visit.site.companyName)),
          EntryLinksForm(h, {
            props: { subject: null, initial: { allowed } },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.checkbox(fields.cell("allowed"), { label: entryLinks.allow }),
                fields.finish(common.save, back),
              );
            },
          }),
        );

      const handover = Loaded(h, words, h.queries.heirs, (contacts) => {
        const members = Array.filter(contacts, ({ state }) => state === "member");
        return Array.isReadonlyArrayEmpty(members)
          ? h.div
              .class("stack")
              .children(
                h.p(own.nobody),
                Finish(
                  h,
                  words,
                  back,
                  LinkButton(h, { label: texts.titles.Contacts, href: CustomerRoute.Contacts.href() }),
                ),
              )
          : h.div.class("stack").children(
              h.p(own.intro),
              HandoverForm(h, {
                props: { subject: null, initial: { contactId: "" } },
                onEmit: { Sent: () => Message.HandedOver() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.select(fields.cell("contactId"), {
                      label: own.next,
                      options: Array.map(members, (contact) => ({
                        value: contact.id,
                        label: `${contactName(contact)} · ${contact.email}`,
                      })),
                    }),
                    fields.finish(own.save, back),
                  );
                },
              }),
            );
      });

      return Page(h, {
        props: { title: texts.titles.Account },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.account, (account) => {
              const { locked, receiving } = account;
              const known = filled(account);
              const isLocked = (field: LockableField) => Array.contains(locked, field);
              const { einvoiceFormat, mailKind } = vocabulary;
              const usual = einvoiceFormat[visit.site.einvoices.usual];
              const hasQuestions = Array.isReadonlyArrayNonEmpty(account.fields);
              const parts = {
                profile: { title: profile.title, form: changeProfile(account) },
                address: isLocked("address")
                  ? null
                  : {
                      title: common.address,
                      form: changePart({ ...known, address: beginningAddress(visit, known.address) }, (fields) =>
                        OwnAddress(h, words, texts, visit, fields, fields.cell("address")),
                      ),
                    },
                reading: {
                  title: profile.reading,
                  form: changePart(known, (fields) =>
                    h.div.class("stack").children(
                      fields.select(fields.cell("language"), {
                        label: profile.language,
                        hint: profile.languageHint,
                        options: languages,
                      }),
                      ZoneField(h, words, fields, fields.cell("timeZone"), {
                        label: profile.timeZone,
                        none: profile.timeZoneNone,
                      }),
                    ),
                  ),
                },
                news: {
                  title: profile.news,
                  form: changePart(known, (fields) =>
                    fields.checkbox(fields.cell("marketing"), { label: profile.marketing }),
                  ),
                },
                receiving: { title: common.einvoice.title, form: changeReceiving(receiving) },
                email: isOwner ? { title: addressTexts.title, form: changeEmail(account.email) } : null,
                mails:
                  isOwner && account.mailKinds !== null
                    ? { title: mailKinds.title, form: changeMails(account.mailKinds) }
                    : null,
                entryLinks:
                  isOwner && account.entryLinks !== null
                    ? { title: entryLinks.title, form: changeEntryLinks(account.entryLinks) }
                    : null,
                handover: isOwner ? { title: own.title, form: handover } : null,
              };
              const open = edit === undefined ? null : parts[edit];
              return h.div.class("stack").children(
                account.taxIdState === "unknown" && h.p.class("notice notice-bad").children(profile.taxIdState.unknown),
                Settings(h, words, { title: profile.group }, [
                  {
                    name: profile.title,
                    icon: "badge",
                    state: line(
                      account.name,
                      account.company,
                      account.phone === null ? null : format.phone(account.phone),
                      account.taxId,
                    ),
                    href:
                      Array.every(["name", "company", "phone", "taxId"], isLocked) && !hasQuestions
                        ? null
                        : linkTo("profile"),
                  },
                  {
                    name: common.address,
                    icon: "home_pin",
                    state: account.address === null ? common.none : Array.join(account.postal, ", "),
                    href: parts.address === null ? null : linkTo("address"),
                  },
                  {
                    name: profile.reading,
                    icon: "translate",
                    state: line(endonyms[account.language], account.timeZone ?? profile.timeZoneNone),
                    href: linkTo("reading"),
                  },
                  {
                    name: common.einvoice.title,
                    icon: "receipt_long",
                    state: line(
                      receiving.format === null ? common.einvoice.usual(usual) : einvoiceFormat[receiving.format],
                      receiving.peppolId === null ? null : peppolIdText(receiving.peppolId),
                    ),
                    href: linkTo("receiving"),
                  },
                  {
                    name: profile.news,
                    icon: "campaign",
                    state: account.marketing ? profile.getsNews : profile.getsNoNews,
                    href: linkTo("news"),
                  },
                ]),
                isOwner &&
                  Settings(h, words, { title: own.group }, [
                    {
                      name: addressTexts.title,
                      icon: "alternate_email",
                      state: account.email,
                      href: linkTo("email"),
                    },
                    account.mailKinds !== null && {
                      name: mailKinds.title,
                      icon: "mark_email_read",
                      state: Array.isReadonlyArrayNonEmpty(account.mailKinds)
                        ? format.list(Array.map(account.mailKinds, (kind) => mailKind[kind]))
                        : mailKinds.none,
                      href: linkTo("mails"),
                    },
                    account.entryLinks !== null && {
                      name: entryLinks.title,
                      icon: "key",
                      state: account.entryLinks ? entryLinks.isAllowed : entryLinks.isForbidden,
                      href: linkTo("entryLinks"),
                    },
                    {
                      name: own.title,
                      icon: "swap_horiz",
                      state: own.isYours,
                      href: linkTo("handover"),
                    },
                  ]),
                Front(h, {
                  props: { title: open?.title ?? null, name: "edit" },
                  slots: { form: h.div.key(edit ?? "none").children(open?.form) },
                }),
              );
            }),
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
