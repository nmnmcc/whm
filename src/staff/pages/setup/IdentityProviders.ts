/** The services with which customers sign in, and what each of them has to know of wsctl. */
import { Array, Schema, SchemaTransformation, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProviderEdit, ProviderInput, type ProviderView } from "#domain/Identities";
import { IdentityProviderId } from "#domain/Ids";
import { ProviderKind } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "identityProviders";

class ListProviders extends UiHttpApi.QueryService<ListProviders>()("staff/ListProviders", {
  ...queries,
  group,
  endpoint: "list",
}) {}
class AddProvider extends UiHttpApi.CommandService<AddProvider>()("staff/AddProvider", {
  ...commands,
  group,
  endpoint: "add",
}) {}
class EditProvider extends UiHttpApi.CommandService<EditProvider>()("staff/EditProvider", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class RemoveProvider extends UiHttpApi.CommandService<RemoveProvider>()("staff/RemoveProvider", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

type Values = typeof ProviderEdit.Encoded;

const AddForm = Form.make("AddForm", {
  input: ProviderEdit.pipe(
    Schema.decodeTo(Schema.toType(ProviderInput), SchemaTransformation.passthrough({ strict: false })),
  ),
  command: AddProvider,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", IdentityProviderId, {
  input: ProviderEdit,
  command: EditProvider,
  args: (payload, id) => ({ params: { id }, payload }),
  forget: (values) => Struct.omit(values, ["secret"]),
});
const encoded = Form.filled(ProviderEdit);
const filled = (provider: ProviderView): Values => encoded(Struct.omit(provider, ["id", "returnUrl", "people"]));

const blank: Values = { kind: "google", name: "Google", slug: "google", issuer: null, clientId: "", enabled: true };

const RemoveButton = Action.make("RemoveButton", IdentityProviderId, {
  command: RemoveProvider,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { IdentityProviders: address } = Router.navigable(StaffRoute);

export const IdentityProviders = Html.component({
  name: "IdentityProviders",
  props: Schema.Struct({ route: StaffRoute.subset(["IdentityProviders"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { providers: { query: ListProviders, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const own = texts.setup.identityProviders;
      const { edit } = h.props.route.search;

      const inputs = (form: Fields.Parts<Values>, isStored: boolean) => {
        const fields = Fields.of(h, words, form);
        const { kind, secret } = form.whole.value;
        return fields.form(
          fields.select(fields.cell("kind"), {
            label: own.kind,
            options: Array.map(ProviderKind.literals, (value) => ({ value, label: vocabulary.providerKind[value] })),
          }),
          fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
          fields.text(fields.cell("slug"), { label: own.slug, hint: own.slugHint }),
          kind !== "google" &&
            kind !== "github" &&
            fields.optionalText(fields.cell("issuer"), {
              label: own.issuer,
              hint: kind === "microsoft" ? own.directoryHint : own.issuerHint,
              type: "url",
            }),
          fields.text(fields.cell("clientId"), { label: own.clientId }),
          fields.secret(
            {
              path: "secret",
              value: secret,
              set: (typed) =>
                typed === undefined
                  ? Struct.omit(form.whole.value, ["secret"])
                  : { ...form.whole.value, secret: typed },
            },
            { label: own.secret, isStored },
          ),
          fields.checkbox(fields.cell("enabled"), { label: own.enabled, hint: own.enabledHint }),
          fields.finish(common.save, StaffRoute.IdentityProviders.href()),
        );
      };

      return Page(h, {
        props: { title: texts.titles.IdentityProviders },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.IdentityProviders.href({ search: { edit: "new" } }),
            }),
            h.p.class("faint").children(own.intro),
            Loaded(h, words, h.queries.providers, (providers) =>
              h.div.class("stack").children(
                Editing(h, edit, providers, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: { subject: null, initial: blank },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, false),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (provider) =>
                      EditForm(h, {
                        props: { subject: provider.id, initial: filled(provider) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(form, true),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: providers,
                  key: ({ id }) => id,
                  empty: own.none,
                  columns: [
                    {
                      name: own.name,
                      cell: ({ id, kind, name }) =>
                        h.div(
                          h.a.attr("href", StaffRoute.IdentityProviders.href({ search: { edit: id } })).children(name),
                          h.div.class("small faint").children(vocabulary.providerKind[kind]),
                        ),
                    },
                    { name: own.returnUrl, cell: ({ returnUrl }) => h.code(returnUrl) },
                    { name: own.people, isNumber: true, cell: ({ people }) => words.format.number(people) },
                    {
                      name: own.state,
                      cell: ({ enabled }) => (enabled ? Badge(h, "good", own.on) : Badge(h, "quiet", own.off)),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "plain",
                            doubt: { question: own.question(name), consequence: own.consequence },
                          },
                        }),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProviders.layer, AddProvider.layer, EditProvider.layer, RemoveProvider.layer]));
