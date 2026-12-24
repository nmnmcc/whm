/** Tells of an outage or of planned work, at once or as a draft. At a server that does not answer, what is known of that is filled in. */
import { Array, DateTime, Option, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { NetworkIssueId } from "#domain/Ids";
import { NetworkIssueEdit, NetworkIssueInput } from "#domain/NetworkIssues";
import type { ServerView } from "#domain/Servers";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { silentAt } from "../setup/ServerForm.ts";
import {
  Audience,
  issueFields,
  ListAffectedServers,
  mailField,
  partsField,
  standingFields,
  wordsField,
} from "./IssueForms.ts";
import { ListPictures, newestOf } from "./PictureForm.ts";

class AddNetworkIssue extends UiHttpApi.CommandService<AddNetworkIssue>()("staff/AddNetworkIssue", {
  ...commands,
  group: "staffContent",
  endpoint: "addNetworkIssue",
}) {}

const { NetworkIssue: address } = Router.navigable(StaffRoute);

/** An issue, and what is told of it at once. */
const Input = Schema.Struct({ issue: NetworkIssueEdit, update: NetworkIssueInput.fields.update });

const AddForm = Form.make("AddNetworkIssueForm", {
  input: Input,
  command: AddNetworkIssue,
  args: ({ issue, update: first }) => ({ payload: { ...issue, update: first } }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: NetworkIssueId } });

export const NewNetworkIssue = Html.component({
  name: "NewNetworkIssue",
  props: Schema.Struct({ route: StaffRoute.subset(["NewNetworkIssue"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    servers: { query: ListAffectedServers, args: ({ reads: { visit } }) => (visit.may("settings") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { networkIssues: own } = texts.content;
      const { server: serverId = null } = h.props.route.search;
      const pictures = newestOf(h.queries.pictures);
      const blank = {
        status: "investigating",
        body: {},
        endsAt: null,
        nextAt: null,
        isMailed: true,
      } as const;

      const form = (servers: ReadonlyArray<ServerView>) => {
        const silent = pipe(
          Array.findFirst(servers, ({ id }) => id === serverId),
          Option.match({ onNone: () => [], onSome: silentAt }),
        );
        return AddForm(h, {
          props: {
            subject: null,
            initial: {
              issue: {
                title: {},
                kind: "outage",
                serverId,
                parts: Array.map(silent, ({ check }) => check),
                priority: "medium",
                startsAt: Array.reduce(silent, words.openedAt, (first, { since }) => DateTime.min(first, since)),
              },
              update: blank,
            },
          },
          onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
          view: (drawn) => {
            const fields = Fields.of(h, words, drawn);
            const { set, value } = drawn.whole;
            const issue = fields.cell("issue");
            const told = Option.map(Option.fromNullOr(value.update), (first) => ({
              path: "update",
              value: first,
              set: (next: typeof first) => set({ ...value, update: next }),
            }));
            const asked = {
              kind: value.issue.kind,
              ...Option.match(
                Array.findFirst(servers, ({ id }) => id === value.issue.serverId),
                { onNone: () => ({}), onSome: ({ id }) => ({ serverId: id }) },
              ),
            };
            return fields.beside(
              h.div
                .class("stack stack-l form-pairs")
                .children(
                  h.div
                    .class("stack")
                    .children(
                      ...issueFields(h.reads, fields, issue, servers),
                      ...(Option.isSome(told) ? standingFields(h.reads, fields, told.value) : []),
                    ),
                  h.div
                    .class("stack")
                    .children(
                      fields.translated(Form.at(issue, "title"), { label: texts.content.announcements.title }),
                      Option.isSome(told) && wordsField(h.reads, fields, told.value, pictures),
                    ),
                ),
              h.div.class("stack stack-l").children(
                partsField(h.reads, fields, issue),
                Option.isSome(told) &&
                  told.value.value.isMailed &&
                  Audience(h, {
                    key: `${asked.kind} ${asked.serverId ?? "all"}`,
                    props: { asked, isBrief: false },
                  }),
                h.div.class("stack").children(
                  Option.isSome(told) && mailField(h.reads, fields, told.value),
                  fields.checkbox(
                    {
                      path: "update",
                      value: Option.isNone(told),
                      set: (isDraft) => set({ ...value, update: isDraft ? null : blank }),
                    },
                    { label: own.asDraft },
                  ),
                  fields.finish(
                    Option.isSome(told) ? own.publish : words.messages.common.save,
                    StaffRoute.NetworkIssues.href(),
                  ),
                ),
              ),
            );
          },
        });
      };

      return Page(h, {
        props: { title: texts.titles.NewNetworkIssue },
        view: (page) =>
          h.section
            .class("stack stack-l")
            .children(
              Head(h, { title: page.title(h.h1) }),
              visit.may("settings") ? Loaded(h, words, h.queries.servers, form) : form([]),
            ),
      });
    },
  })
  .pipe(Component.provide([ListPictures.layer, ListAffectedServers.layer, AddNetworkIssue.layer]));
