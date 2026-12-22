/** The people besides the owner who may use an account. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { OptionalAddressFields } from "#components/Address";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { dialled } from "#components/Phone";
import { blankAddress, languages } from "#components/Profile";
import { Moment } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactInput } from "#domain/Accounts";
import { ContactId, CustomerId } from "#domain/Ids";
import { ContactMailKind, ContactPermission } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

class ListContacts extends UiHttpApi.QueryService<ListContacts>()("staff/ListContacts", {
  ...queries,
  group: "customers",
  endpoint: "contacts",
}) {}
class AddContact extends UiHttpApi.CommandService<AddContact>()("staff/AddContact", {
  ...commands,
  group: "customers",
  endpoint: "addContact",
}) {}
class EditContact extends UiHttpApi.CommandService<EditContact>()("staff/EditContact", {
  ...commands,
  group: "customers",
  endpoint: "editContact",
}) {}
class RemoveContact extends UiHttpApi.CommandService<RemoveContact>()("staff/RemoveContact", {
  ...commands,
  group: "customers",
  endpoint: "removeContact",
}) {}
class InviteAgain extends UiHttpApi.CommandService<InviteAgain>()("staff/InviteAgain", {
  ...commands,
  group: "customers",
  endpoint: "inviteContact",
}) {}
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOver", {
  ...commands,
  group: "customers",
  endpoint: "handOver",
}) {}

/** A contact is known only within the account. */
const Place = Schema.Struct({ id: CustomerId, contactId: ContactId });

const AddForm = Form.about("AddForm", CustomerId, {
  input: ContactInput,
  command: AddContact,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditForm", Place, {
  input: ContactInput,
  command: EditContact,
  needs: "customers.access",
  args: (payload, params) => ({ params, payload }),
});
const filled = Form.filled(ContactInput);

const RemoveButton = Action.make("RemoveButton", Place, {
  command: RemoveContact,
  needs: "customers.access",
  args: (params) => ({ params }),
});
const InviteButton = Action.make("InviteButton", Place, {
  command: InviteAgain,
  needs: "customers.access",
  args: (params) => ({ params }),
});
const HandOverButton = Action.make("HandOverButton", Place, {
  command: HandOver,
  needs: "customers.access",
  args: ({ contactId, id }) => ({ params: { id }, payload: { contactId } }),
});

class ChoosePayer extends UiHttpApi.CommandService<ChoosePayer>()("staff/ChoosePayer", {
  ...commands,
  group: "customers",
  endpoint: "choosePayer",
}) {}
const PayerButton = Action.make("PayerButton", Schema.Struct({ id: CustomerId, contactId: Schema.NullOr(ContactId) }), {
  command: ChoosePayer,
  args: ({ contactId, id }) => ({ params: { id }, payload: { contactId } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerContacts: address } = Router.navigable(StaffRoute);

export const CustomerContacts = Html.component({
  name: "CustomerContacts",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerContacts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    contacts: { query: ListContacts, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance, vocabulary } = words.messages;
      const { contacts: own, fields: labels } = texts.customers;
      const { params, search } = h.props.route;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof ContactInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("name"), { label: labels.name }),
          fields.text(fields.cell("company"), { label: labels.company }),
          fields.text(fields.cell("email"), { label: entrance.signIn.email, type: "email" }),
          fields.optionalText(fields.cell("phone"), {
            label: labels.phone,
            ...dialled(words, fields.cell("phone").value, fields.cell("address").value),
          }),
          OptionalAddressFields(h, words, fields, fields.cell("address"), {
            blank: blankAddress(visit.reading.region),
            label: labels.hasAddress,
          }),
          fields.text(fields.cell("taxId"), { label: labels.taxId }),
          fields.select(fields.cell("language"), { label: labels.language, options: languages }),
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
          fields.finish(common.save, StaffRoute.CustomerContacts.href({ params })),
        );

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerContacts", (customer) =>
        h.div.class("stack").children(
          h.div.class("row-apart").children(
            h.p(own.intro),
            Opening(h, {
              props: {
                label: own.add,
                href: StaffRoute.CustomerContacts.href({ params, search: { edit: "new" } }),
                look: "primary",
                needs: "customers.access",
              },
            }),
          ),
          Loaded(h, words, h.queries.contacts, (contacts) =>
            h.div.class("stack").children(
              Editing(h, search.edit, contacts, {
                adding: {
                  title: own.add,
                  form: () =>
                    AddForm(h, {
                      props: {
                        subject: customer.id,
                        initial: {
                          name: "",
                          company: "",
                          email: "",
                          phone: null,
                          address: null,
                          taxId: "",
                          language: customer.language,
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
                      props: { subject: { id: customer.id, contactId: contact.id }, initial: filled(contact) },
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
                    name: labels.name,
                    cell: ({ email, id, isPayer, name }) =>
                      h.div(
                        h.a
                          .attr("href", StaffRoute.CustomerContacts.href({ params, search: { edit: id } }))
                          .children(name),
                        h.div.class("small faint").children(email),
                        isPayer && h.div.class("small").children(own.isPayer),
                      ),
                  },
                  {
                    name: own.permissions,
                    cell: ({ canSignIn, permissions }) =>
                      canSignIn && Array.isReadonlyArrayNonEmpty(permissions)
                        ? words.format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]))
                        : common.none,
                  },
                  {
                    name: own.state,
                    cell: ({ state }) => ContactBadge(h, words, state),
                  },
                  {
                    name: labels.lastLogin,
                    cell: ({ lastLoginAt }) => (lastLoginAt === null ? labels.never : Moment(h, words, lastLoginAt)),
                  },
                  {
                    name: null,
                    cell: ({ address: place, id, isPayer, name, state, userId }) =>
                      h.div.class("row").children(
                        (isPayer || place !== null) &&
                          PayerButton(h, {
                            key: `payer ${id}`,
                            props: {
                              subject: { id: customer.id, contactId: isPayer ? null : id },
                              label: isPayer ? own.endPayer : own.makePayer,
                              look: "plain",
                            },
                          }),
                        userId !== null &&
                          LinkButton(h, {
                            label: own.person,
                            ...Action.looks.plain,
                            href: StaffRoute.User.href({ params: { id: userId } }),
                          }),
                        userId !== null &&
                          HandOverButton(h, {
                            key: `owner ${id}`,
                            props: {
                              subject: { id: customer.id, contactId: id },
                              label: own.handOver,
                              look: "plain",
                              doubt: { question: own.handOverQuestion(name), consequence: own.handOverConsequence },
                            },
                          }),
                        (state === "invited" || state === "missed") &&
                          InviteButton(h, {
                            key: `invite ${id}`,
                            props: {
                              subject: { id: customer.id, contactId: id },
                              label: own.inviteAgain,
                              look: "plain",
                            },
                          }),
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: { id: customer.id, contactId: id },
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
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListContacts.layer,
      AddContact.layer,
      EditContact.layer,
      RemoveContact.layer,
      InviteAgain.layer,
      HandOver.layer,
      ChoosePayer.layer,
    ]),
  );
