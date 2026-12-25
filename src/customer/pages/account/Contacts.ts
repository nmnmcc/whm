/** Who gets copies of the mails of an account, and to whom its invoices are written. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DetailFields } from "#components/Contact";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Cut, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactDetails, contactName } from "#domain/Accounts";
import { ContactId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListContacts } from "./ListContacts.ts";
import { RemoveContact } from "./MemberData.ts";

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

class ChoosePayer extends UiHttpApi.CommandService<ChoosePayer>()("customer/ChoosePayer", {
  ...commands,
  group: "account",
  endpoint: "choosePayer",
}) {}

const AddForm = Form.make("AddForm", {
  input: ContactDetails,
  command: AddContact,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ContactId, {
  input: ContactDetails,
  command: EditContact,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ContactDetails);

const about = (id: ContactId) => ({ params: { id } });
const Menu = More.make("Menu", ContactId, {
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
      const { common, vocabulary } = words.messages;
      const { contacts: own, profile } = texts.account;
      const { edit } = h.props.route.search;
      const back = CustomerRoute.Contacts.href();

      const inputs = (form: Fields.Parts<typeof ContactDetails.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const { set, value } = form.whole;
        return fields.form(
          fields.text(fields.cell("name"), { label: profile.name }),
          ...DetailFields(
            h,
            words,
            fields,
            { path: "", value, set: (details) => set({ ...value, ...details }) },
            { labels: { ...profile, copies: own.copies }, region: visit.reading.region },
          ),
          fields.finish(common.save, back),
        );
      };

      return Page(h, {
        props: { title: texts.titles.Contacts },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: CustomerRoute.Contacts.href({ search: { edit: "new" } }),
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
                            name: "",
                            company: "",
                            email: "",
                            phone: null,
                            address: null,
                            taxId: "",
                            language: words.language,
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
                        props: { subject: contact.id, initial: filled({ ...contact, name: contact.name ?? "" }) },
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
                      name: own.copies,
                      cell: ({ copies }) =>
                        Cut(h, words.format.list(Array.map(copies, (kind) => vocabulary.mailKind[kind]))),
                    },
                    {
                      name: own.kind,
                      cell: ({ isPayer, state }) =>
                        h.div
                          .class("row")
                          .children(
                            state === "copies" ? own.contact : own.member,
                            isPayer && Status(h, "quiet", own.isPayer),
                          ),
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
                              isPayer && { name: "endBill", label: own.endPayer, icon: "invoice" },
                              !isPayer && place !== null && { name: "bill", label: own.makePayer, icon: "invoice" },
                              // Whoever gets into the account is let out of it where that is said.
                              state === "copies" && {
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
      ChoosePayer.layer,
    ]),
  );
