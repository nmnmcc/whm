/** The people who may use the account besides its owner, or get copies of its mails. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ContactFields, PermissionFields, permissionsIn, undecided } from "#components/Contact";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge, Cut, Moment } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactForm, contactName, InviteForm } from "#domain/Accounts";
import { ContactId } from "#domain/Ids";
import { Language } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListContacts extends UiHttpApi.QueryService<ListContacts>()("customer/ListContacts", {
  ...queries,
  group: "account",
  endpoint: "contacts",
}) {}
class AddContact extends UiHttpApi.CommandService<AddContact>()("customer/AddContact", {
  ...commands,
  group: "account",
  endpoint: "addContact",
}) {}
class EditContact extends UiHttpApi.CommandService<EditContact>()("customer/EditContact", {
  ...commands,
  group: "account",
  endpoint: "editContact",
}) {}
class RemoveContact extends UiHttpApi.CommandService<RemoveContact>()("customer/RemoveContact", {
  ...commands,
  group: "account",
  endpoint: "removeContact",
}) {}

class InviteAgain extends UiHttpApi.CommandService<InviteAgain>()("customer/InviteAgain", {
  ...commands,
  group: "account",
  endpoint: "inviteContact",
}) {}

class ChoosePayer extends UiHttpApi.CommandService<ChoosePayer>()("customer/ChoosePayer", {
  ...commands,
  group: "account",
  endpoint: "choosePayer",
}) {}

/** Whoever is invited says the rest of themselves. Until then their mails are in the language of whoever invites them. */
const Invite = Form.about("Invite", Language, {
  input: InviteForm,
  command: AddContact,
  args: (invited, language) => ({
    payload: { ...invited, language, name: null, company: "", phone: null, address: null, taxId: "", copies: [] },
  }),
});
const AddForm = Form.make("AddForm", {
  input: ContactForm,
  command: AddContact,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ContactId, {
  input: ContactForm,
  command: EditContact,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ContactForm);

const about = (id: ContactId) => ({ params: { id } });
const Menu = More.make("Menu", ContactId, {
  invite: More.doing({ command: InviteAgain, args: about }),
  bill: More.doing({ command: ChoosePayer, args: (contactId) => ({ payload: { contactId } }) }),
  endBill: More.doing({ command: ChoosePayer, args: () => ({ payload: { contactId: null } }) }),
  remove: More.doing({ command: RemoveContact, args: about }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Contacts: address } = Router.navigable(CustomerRoute);

export const Contacts = Html.component({
  name: "Contacts",
  props: Schema.Struct({ route: CustomerRoute.subset(["Contacts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { contacts: { query: ListContacts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance } = words.messages;
      const { contacts: own, profile } = texts.account;
      const { edit } = h.props.route.search;
      const back = CustomerRoute.Contacts.href();

      const inputs = (form: Fields.Parts<typeof ContactForm.Encoded>) =>
        ContactFields(h, words, Fields.of(h, words, form), {
          back,
          labels: profile,
          region: visit.reading.region,
          texts: own,
        });

      return Page(h, {
        props: { title: texts.titles.Contacts },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              about: own.intro,
              actions: [
                Opening(h, {
                  key: "new",
                  props: { label: own.add, href: CustomerRoute.Contacts.href({ search: { edit: "new" } }) },
                }),
                Opening(h, {
                  key: "invite",
                  props: {
                    label: own.invite,
                    href: CustomerRoute.Contacts.href({ search: { edit: "invite" } }),
                    look: "primary",
                    icon: "person_add",
                  },
                }),
              ],
            }),
            Front(h, {
              key: "invite",
              props: { title: edit === "invite" ? own.invite : null, name: "edit" },
              slots: {
                form:
                  edit === "invite"
                    ? Invite(h, {
                        props: {
                          subject: words.language,
                          initial: { email: "", permissions: undecided },
                          success: own.invited,
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            h.p(own.inviteHint),
                            fields.text(fields.cell("email"), { label: entrance.signIn.email, type: "email" }),
                            PermissionFields(h, words, fields, fields.cell("permissions"), own),
                            fields.finish(own.sendInvitation, back),
                          );
                        },
                      })
                    : null,
              },
            }),
            Loaded(h, words, h.queries.contacts, (contacts) =>
              h.div.class("stack").children(
                Editing(h, edit, contacts, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            name: null,
                            company: "",
                            email: "",
                            phone: null,
                            address: null,
                            taxId: "",
                            language: words.language,
                            permissions: null,
                            copies: [],
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (contact) =>
                      EditForm(h, {
                        props: { subject: contact.id, initial: filled(contact) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: contacts,
                  key: ({ id }) => id,
                  empty: { text: own.none, add: null },
                  columns: [
                    {
                      name: profile.name,
                      cell: (contact) =>
                        h.div(
                          h.a
                            .class("cut")
                            .attrs({
                              href: CustomerRoute.Contacts.href({ search: { edit: contact.id } }),
                              title: contactName(contact),
                            })
                            .children(contactName(contact)),
                          contact.name !== null && h.div.class("small faint").children(Cut(h, contact.email)),
                        ),
                    },
                    {
                      name: own.permissions,
                      cell: ({ permissions }) => permissions !== null && Cut(h, permissionsIn(words, permissions)),
                    },
                    {
                      name: own.state,
                      cell: ({ isPayer, isTwoStep, state }) =>
                        h.div
                          .class("row")
                          .children(
                            ContactBadge(h, words, state),
                            isTwoStep && Badge(h, "good", own.twoStep),
                            isPayer && Badge(h, "quiet", own.isPayer),
                          ),
                    },
                    {
                      name: own.lastLogin,
                      needsName: true,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? own.never : Moment(h, words, lastLoginAt)),
                    },
                    {
                      name: null,
                      cell: (contact) => {
                        const { address: place, id, isPayer, state } = contact;
                        const name = contactName(contact);
                        return Menu(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: name,
                            entries: [
                              ...(state === "invited" || state === "missed"
                                ? [
                                    {
                                      name: "invite",
                                      label: own.inviteAgain,
                                      icon: "forward_to_inbox",
                                      success: own.invited,
                                    },
                                  ]
                                : []),
                              ...(isPayer
                                ? [{ name: "endBill", label: own.endPayer, icon: "receipt_long" }]
                                : place === null
                                  ? []
                                  : [{ name: "bill", label: own.makePayer, icon: "receipt_long" }]),
                              {
                                name: "remove",
                                label: common.remove,
                                icon: "delete",
                                isBad: true,
                                doubt: { question: own.question(name), consequence: own.consequence },
                              },
                            ],
                          },
                        });
                      },
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListContacts.layer,
      AddContact.layer,
      EditContact.layer,
      RemoveContact.layer,
      InviteAgain.layer,
      ChoosePayer.layer,
    ]),
  );
