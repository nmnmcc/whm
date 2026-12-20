/** The other programs of the operator in which customers sign in with their sign-in here, and what they need to know of whm. */
import { Array, Redacted, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ApplicationInput, ApplicationSecret, type ApplicationView } from "#domain/Applications";
import { ApplicationId } from "#domain/Ids";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "applications";

class ListApplications extends UiHttpApi.QueryService<ListApplications>()("staff/ListApplications", {
  ...queries,
  group,
  endpoint: "list",
}) {}
class AddApplication extends UiHttpApi.CommandService<AddApplication>()("staff/AddApplication", {
  ...commands,
  group,
  endpoint: "add",
}) {}
class EditApplication extends UiHttpApi.CommandService<EditApplication>()("staff/EditApplication", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class RenewSecret extends UiHttpApi.CommandService<RenewSecret>()("staff/RenewApplicationSecret", {
  ...commands,
  group,
  endpoint: "renew",
}) {}
class RemoveApplication extends UiHttpApi.CommandService<RemoveApplication>()("staff/RemoveApplication", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

type Values = typeof ApplicationInput.Encoded;

const AddForm = Form.make("AddForm", {
  input: ApplicationInput,
  command: AddApplication,
  args: (payload) => ({ payload }),
  isOnceOnly: true,
});
const EditForm = Form.about("EditForm", ApplicationId, {
  input: ApplicationInput,
  command: EditApplication,
  args: (payload, id) => ({ params: { id }, payload }),
});
const encoded = Form.filled(ApplicationInput);
const filled = ({ address, name, returnAddresses }: ApplicationView): Values =>
  encoded({ address, name, returnAddresses });

const blank: Values = { name: "", address: "", returnAddresses: [] };

const RenewButton = Action.make("RenewButton", ApplicationId, {
  command: RenewSecret,
  args: (id) => ({ params: { id } }),
});
const RemoveButton = Action.make("RemoveButton", ApplicationId, {
  command: RemoveApplication,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {}, Told: { secret: ApplicationSecret }, Kept: {} });

const { Applications: address } = Router.navigable(StaffRoute);

export const Applications = Html.component({
  name: "Applications",
  props: Schema.Struct({ route: StaffRoute.subset(["Applications"]) }),
  /** The new secret, which keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(ApplicationSecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { applications: { query: ListApplications, args: () => ({}) } },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Saved: ($) => $.run(address.push().pipe(Command.asNoop)),
      Told: ($, { secret }) => $.set({ fresh: secret }).run(address.push().pipe(Command.asNoop)),
      Kept: () => ({ fresh: null }),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const own = texts.setup.applications;
      const { edit } = h.props.route.search;

      const inputs = (form: Fields.Parts<Values>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
          fields.text(fields.cell("address"), { label: own.address, hint: own.addressHint, type: "url" }),
          fields.lines(fields.cell("returnAddresses"), {
            label: own.returnAddresses,
            hint: own.returnAddressesHint,
            rows: 3,
          }),
          fields.finish(common.save, StaffRoute.Applications.href()),
        );
      };

      const told = ({ clientId, secret }: ApplicationSecret) =>
        h.section
          .class("notice notice-good stack")
          .children(
            h.h2(own.fresh),
            h.p(own.freshHint),
            h.dl.children(
              h.dt(own.clientId),
              h.dd(h.code(Copyable(h, { props: { text: clientId } }))),
              h.dt(own.fresh),
              h.dd(h.code(Copyable(h, { props: { text: Redacted.value(secret) } }))),
            ),
            h.button.class("button").attr("type", "button").on("click", Message.Kept()).children(own.kept),
          );

      return Page(h, {
        props: { title: texts.titles.Applications },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.Applications.href({ search: { edit: "new" } }),
            }),
            h.p.class("faint").children(own.intro),
            h.p(
              `${own.discovery}: `,
              h.code(Copyable(h, { props: { text: addressIn(visit.site, "/.well-known/openid-configuration") } })),
            ),
            h.div
              .class("outcome")
              .attr("role", "status")
              .children(fresh !== null && told(fresh)),
            Loaded(h, words, h.queries.applications, (applications) =>
              h.div.class("stack").children(
                Editing(h, edit, applications, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: blank },
                        onEmit: { Sent: ({ result }) => Message.Told({ secret: result }) },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (application) =>
                      EditForm(h, {
                        props: { subject: application.id, initial: filled(application) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: applications,
                  key: ({ id }) => id,
                  empty: own.none,
                  columns: [
                    {
                      name: own.name,
                      cell: ({ address: home, id, name }) =>
                        h.div(
                          h.a.attr("href", StaffRoute.Applications.href({ search: { edit: id } })).children(name),
                          h.div.class("small faint").children(home.host),
                        ),
                    },
                    { name: own.clientId, cell: ({ id }) => h.code(id) },
                    {
                      name: own.returnAddresses,
                      cell: ({ returnAddresses }) =>
                        h.ul.class("plain").children(...Array.map(returnAddresses, (each) => h.li(h.code(each)))),
                    },
                    { name: own.people, isNumber: true, cell: ({ people }) => words.format.number(people) },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        h.div.class("row").children(
                          RenewButton(h, {
                            key: `renew-${id}`,
                            props: {
                              subject: id,
                              label: own.renew,
                              look: "plain",
                              doubt: { question: own.renewQuestion(name), consequence: own.renewConsequence },
                            },
                            onEmit: { Done: ({ result }) => Message.Told({ secret: result }) },
                          }),
                          RemoveButton(h, {
                            key: `remove-${id}`,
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
      ListApplications.layer,
      AddApplication.layer,
      EditApplication.layer,
      RenewSecret.layer,
      RemoveApplication.layer,
    ]),
  );
