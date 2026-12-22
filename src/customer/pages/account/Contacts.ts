/** The people who may use the account besides its owner, or get copies of its mails. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { OptionalAddressFields } from "#components/Address";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { blankAddress, languages } from "#components/Profile";
import { Moment } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactInput } from "#domain/Accounts";
import { ContactId } from "#domain/Ids";
import { ContactMailKind, ContactPermission } from "#domain/Vocabulary";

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

const AddForm = Form.make("AddForm", {
  input: ContactInput,
  command: AddContact,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ContactId, {
  input: ContactInput,
  command: EditContact,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ContactInput);

const RemoveButton = Action.make("RemoveButton", ContactId, {
  command: RemoveContact,
  args: (id) => ({ params: { id } }),
});

const InviteButton = Action.make("InviteButton", ContactId, {
  command: InviteAgain,
  args: (id) => ({ params: { id } }),
});

class ChoosePayer extends UiHttpApi.CommandService<ChoosePayer>()("customer/ChoosePayer", {
  ...commands,
  group: "account",
  endpoint: "choosePayer",
}) {}
const PayerButton = Action.make("PayerButton", Schema.NullOr(ContactId), {
  command: ChoosePayer,
  args: (contactId) => ({ payload: { contactId } }),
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

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof ContactInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("name"), { label: profile.name }),
          fields.text(fields.cell("company"), { label: profile.company }),
          fields.text(fields.cell("email"), { label: words.messages.entrance.signIn.email, type: "email" }),
          fields.optionalText(fields.cell("phone"), {
            label: profile.phone,
            ...dialled(words, fields.cell("phone").value, fields.cell("address").value),
          }),
          OptionalAddressFields(h, words, fields, fields.cell("address"), {
            blank: blankAddress(visit.reading.region),
            label: profile.hasAddress,
          }),
          fields.text(fields.cell("taxId"), { label: profile.taxId }),
          fields.select(fields.cell("language"), { label: profile.language, options: languages }),
          fields.checkbox(fields.cell("canSignIn"), { label: own.canSignIn, hint: own.canSignInHint }),
          fields.checks(fields.cell("permissions"), {
            label: own.permissions,
            options: Array.map(ContactPermission.literals, (value) => ({
              value,
              label: vocabulary.contactPermission[value],
            })),
          }),
          fields.checks(fields.cell("copies"), {
            label: own.copies,
            options: Array.map(ContactMailKind.literals, (value) => ({ value, label: vocabulary.mailKind[value] })),
          }),
          fields.finish(common.save, CustomerRoute.Contacts.href()),
        );

      return Page(h, {
        props: { title: texts.titles.Contacts },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: CustomerRoute.Contacts.href({ search: { edit: "new" } }),
            }),
            h.p(own.intro),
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
                            canSignIn: false,
                            permissions: [],
                            copies: [],
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (contact) =>
                      EditForm(h, {
                        props: { subject: contact.id, initial: filled(contact) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form)),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: contacts,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: profile.name,
                      cell: ({ email, isPayer, name }) =>
                        h.div(
                          name,
                          h.div.class("small faint").children(email),
                          isPayer && h.div.class("small").children(own.isPayer),
                        ),
                    },
                    {
                      name: own.permissions,
                      cell: ({ canSignIn, permissions }) =>
                        canSignIn
                          ? words.format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]))
                          : common.none,
                    },
                    {
                      name: own.state,
                      cell: ({ state }) => ContactBadge(h, words, state),
                    },
                    {
                      name: own.lastLogin,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? own.never : Moment(h, words, lastLoginAt)),
                    },
                    {
                      name: null,
                      cell: ({ address: place, id, isPayer, name, state }) =>
                        h.div.class("row").children(
                          (isPayer || place !== null) &&
                            PayerButton(h, {
                              key: `payer ${id}`,
                              props: {
                                subject: isPayer ? null : id,
                                label: isPayer ? own.endPayer : own.makePayer,
                                look: "plain",
                              },
                            }),
                          (state === "invited" || state === "missed") &&
                            InviteButton(h, {
                              key: `invite ${id}`,
                              props: { subject: id, label: own.inviteAgain, look: "plain" },
                            }),
                          h.a
                            .class("button button-plain")
                            .attr("href", CustomerRoute.Contacts.href({ search: { edit: id } }))
                            .children(common.edit),
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(name), consequence: own.consequence },
                            },
                          }),
                        ),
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
