/** A service with which customers sign in: what it has to know of wsctl, how many use it, and how it is set up. */
import { Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Words } from "#components/Words";
import { ProviderEdit, type ProviderView } from "#domain/Identities";
import { IdentityProviderId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ConnectionTest } from "./ConnectionTest.ts";
import { IdentityProviderInputs, type Values } from "./IdentityProviderForm.ts";

const group = "identityProviders";

class GetProvider extends UiHttpApi.QueryService<GetProvider>()("staff/GetProvider", {
  ...queries,
  group,
  endpoint: "get",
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

const EditForm = Form.about("EditForm", IdentityProviderId, {
  input: ProviderEdit,
  command: EditProvider,
  args: (payload, id) => ({ params: { id }, payload }),
  forget: (values) => Struct.omit(values, ["secret"]),
});
const encoded = Form.filled(ProviderEdit);
const filled = (provider: ProviderView): Values => encoded(Struct.omit(provider, ["id", "returnUrl", "people"]));

const RemoveButton = Action.make("RemoveButton", IdentityProviderId, {
  command: RemoveProvider,
  needs: "settings.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Removed: {} });

const { Connections: list } = Router.navigable(StaffRoute);

export const IdentityProvider = Html.component({
  name: "IdentityProvider",
  props: Schema.Struct({ route: StaffRoute.subset(["IdentityProvider"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { provider: { query: GetProvider, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push({ search: { kind: "signIn" } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const own = texts.setup.identityProviders;
      return LoadedPage(h, words, h.queries.provider, (provider) => {
        const { enabled, id, kind, name, people, returnUrl } = provider;
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section
              .key(id)
              .class("stack stack-l")
              .children(
                Head(h, {
                  title: page.title(h.h1),
                  state: enabled ? Status(h, "good", own.on) : Status(h, "quiet", own.off),
                  about: vocabulary.providerKind[kind],
                  actions: [
                    ConnectionTest(h, { props: { connection: { _tag: "SignIn", id }, name, look: "side" } }),
                    RemoveButton(h, {
                      props: {
                        subject: id,
                        label: common.remove,
                        look: "bad",
                        doubt: { question: own.question(name), consequence: own.consequence },
                      },
                      onEmit: { Done: () => Message.Removed() },
                    }),
                  ],
                }),
                h.div.class("card").children(
                  Facts(h, [
                    [own.returnUrl, Copyable(h, { key: "address", props: { text: returnUrl } })],
                    [own.people, words.format.number(people)],
                  ]),
                ),
                EditForm(h, {
                  props: { subject: id, initial: filled(provider) },
                  view: (form) =>
                    IdentityProviderInputs(h, words, texts, form, {
                      back: StaffRoute.Connections.href({ search: { kind: "signIn" } }),
                      isStored: true,
                    }),
                }),
              ),
        });
      });
    },
  })
  .pipe(Component.provide([GetProvider.layer, EditProvider.layer, RemoveProvider.layer]));
