/** A program in which people sign in with their sign-in here: how that goes, what the program is told, and its secrets. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ApplicationInput, ApplicationSecret, type ApplicationView } from "#domain/Applications";
import { daysShown } from "#domain/Connections";
import { ApplicationId, SecretId } from "#domain/Ids";
import { Replacement } from "#domain/Secrets";

import { commands, queries } from "../../Client.ts";
import { UserLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ApplicationInputs, discoveryIn, type Values } from "./ApplicationParts.ts";
import { LastDays, LastTest, State } from "./ConnectionParts.ts";
import { ConnectionTest } from "./ConnectionTest.ts";
import { FreshSecret, ReplacementInputs, SecretList } from "./SecretParts.ts";

const group = "applications";

class GetApplication extends UiHttpApi.QueryService<GetApplication>()("staff/GetApplication", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class EditApplication extends UiHttpApi.CommandService<EditApplication>()("staff/EditApplication", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class RemoveApplication extends UiHttpApi.CommandService<RemoveApplication>()("staff/RemoveApplication", {
  ...commands,
  group,
  endpoint: "remove",
}) {}
class ReplaceSecret extends UiHttpApi.CommandService<ReplaceSecret>()("staff/ReplaceApplicationSecret", {
  ...commands,
  group,
  endpoint: "replaceSecret",
}) {}
class EndSecret extends UiHttpApi.CommandService<EndSecret>()("staff/EndApplicationSecret", {
  ...commands,
  group,
  endpoint: "endSecret",
}) {}

const EditForm = Form.about("EditForm", ApplicationId, {
  input: ApplicationInput,
  command: EditApplication,
  args: (payload, id) => ({ params: { id }, payload }),
});
const encoded = Form.filled(ApplicationInput);
const filled = ({ address, name, returnAddresses }: ApplicationView): Values =>
  encoded({ address, name, returnAddresses });

const ReplaceForm = Form.about("ReplaceForm", ApplicationId, {
  input: Replacement,
  command: ReplaceSecret,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const EndButton = Action.make("EndButton", Schema.Struct({ id: ApplicationId, secret: SecretId }), {
  command: EndSecret,
  needs: "settings.delete",
  args: (params) => ({ params }),
});
const Menu = More.make("Menu", ApplicationId, {
  remove: More.doing({
    command: RemoveApplication,
    needs: "settings.delete",
    args: (id: ApplicationId) => ({ params: { id } }),
    backTo: () => StaffRoute.Connections.href({ search: { kind: "signIn" } }),
  }),
});

const Message = UiSchema.TaggedEnum({ Saved: {}, Replaced: { made: ApplicationSecret }, Kept: {} });

const { Application: address } = Router.navigable(StaffRoute);

export const Application = Html.component({
  name: "Application",
  props: Schema.Struct({ route: StaffRoute.subset(["Application"]) }),
  /** The new secret, which keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(ApplicationSecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { application: { query: GetApplication, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Replaced: (_, { made }) => ({ fresh: made }),
      Kept: ($) => $.set({ fresh: null }).run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { connections, profile, setup } = texts;
      const own = setup.applications;
      const { params, search } = h.props.route;
      const { id } = params;
      const here = StaffRoute.Application.href({ params });

      return LoadedPage(h, words, h.queries.application, ({ application, signIns, standing }) => {
        const { failures, lately, secrets, today } = signIns;
        const { name } = application;

        const secret =
          fresh === null
            ? ReplaceForm(h, {
                props: { subject: id, initial: { days: 7 }, success: null },
                onEmit: { Sent: ({ result }) => Message.Replaced({ made: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return ReplacementInputs(words, texts, fields, fields.cell("days"), here);
                },
              })
            : FreshSecret(h, texts, {
                name: connections.shared.client,
                secret: fresh.secret,
                next: h.div(Button(h, { label: connections.shared.kept, onPress: Message.Kept() })),
              });

        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section
              .key(id)
              .class("stack stack-l")
              .children(
                Head(h, {
                  title: page.title(h.h1),
                  state: State(h, words, texts, standing),
                  about: h.a
                    .attrs({ href: application.address.href, rel: "external" })
                    .children(application.address.host),
                  actions: [
                    ConnectionTest(h, { props: { connection: { _tag: "Application", id }, name, look: "main" } }),
                    Opening(h, {
                      key: "edit",
                      props: {
                        label: messages.common.edit,
                        href: StaffRoute.Application.href({ params, search: { do: "edit" } }),
                      },
                    }),
                    Menu(h, {
                      props: {
                        subject: id,
                        entries: [
                          {
                            name: "remove",
                            label: messages.common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: own.question(name), consequence: own.consequence },
                          },
                        ],
                      },
                    }),
                  ],
                }),
                Figures(h, [
                  [own.lastSignIn, standing.succeededAt === null ? "–" : Moment(h, words, standing.succeededAt)],
                  [own.people, format.number(application.people)],
                  [own.today, format.number(today.done)],
                  [own.failedToday, format.number(today.failed)],
                ]),
                LastDays(h, words, texts, standing.days),
                h.div.class("columns columns-l").children(
                  LastTest(h, words, texts, standing.test),
                  h.section.class("card stack").children(
                    h.h2(connections.configuration),
                    Facts(h, [
                      [own.discovery, Copyable(h, { key: "discovery", props: { text: discoveryIn(visit.site) } })],
                      [own.clientId, Copyable(h, { key: "client", props: { text: id } })],
                      [
                        own.returnAddresses,
                        h.ul.children(
                          ...Array.map(application.returnAddresses, (each) => h.li.key(each).children(each)),
                        ),
                      ],
                    ]),
                  ),
                ),
                SecretList(h, words, texts, {
                  secrets,
                  name: connections.shared.client,
                  replacing: StaffRoute.Application.href({ params, search: { do: "secret" } }),
                  ending: (former) =>
                    EndButton(h, {
                      key: former.id,
                      props: {
                        subject: { id, secret: former.id },
                        label: connections.shared.end,
                        look: "text",
                        doubt: { question: connections.shared.ending, consequence: profile.keys.consequence },
                      },
                    }),
                }),
                Array.isReadonlyArrayNonEmpty(failures) &&
                  Part(
                    h,
                    { title: own.failures },
                    Table(h, words, {
                      rows: failures,
                      key: ({ why }) => why,
                      empty: { add: null },
                      columns: [
                        { name: own.reason, cell: ({ why }) => own.why[why] },
                        {
                          name: connections.lastDays(format.count(daysShown.onPage)),
                          isNumber: true,
                          cell: ({ count }) => format.number(count),
                        },
                        { name: own.last, cell: ({ lastAt }) => Moment(h, words, lastAt) },
                      ],
                    }),
                  ),
                lately !== null &&
                  Array.isReadonlyArrayNonEmpty(lately) &&
                  Part(
                    h,
                    { title: own.lately },
                    Table(h, words, {
                      rows: lately,
                      key: (person) => person.id,
                      empty: { add: null },
                      columns: [
                        { name: setup.name, cell: (person) => UserLink(h, visit, person) },
                        { name: own.lastSignIn, cell: ({ at }) => Moment(h, words, at) },
                      ],
                    }),
                  ),
                Front(h, {
                  props: {
                    title: search.do === undefined ? null : search.do === "edit" ? name : connections.shared.replacing,
                    name: "do",
                  },
                  slots: {
                    form:
                      search.do === undefined
                        ? null
                        : search.do === "secret"
                          ? secret
                          : EditForm(h, {
                              props: { subject: id, initial: filled(application) },
                              onEmit: { Sent: () => Message.Saved() },
                              view: (form) => ApplicationInputs(h, words, texts, form, here),
                            }),
                  },
                }),
              ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetApplication.layer,
      EditApplication.layer,
      RemoveApplication.layer,
      ReplaceSecret.layer,
      EndSecret.layer,
    ]),
  );
