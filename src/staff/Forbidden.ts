/** What stands in the place of a page that is not for whoever asks: what it needs, who can grant that, and how to ask. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { lacking, Need } from "#domain/Permission";

import { commands, queries } from "./Client.ts";
import { neededNames } from "./Permissions.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const group = "staffSignIn";

class GetAccess extends UiHttpApi.QueryService<GetAccess>()("staff/GetAccess", {
  ...queries,
  group,
  endpoint: "access",
}) {}
class RequestAccess extends UiHttpApi.CommandService<RequestAccess>()("staff/RequestAccess", {
  ...commands,
  group,
  endpoint: "requestAccess",
}) {}

const Needs = Schema.Array(Need);

const AskButton = Action.make("AskForAccess", Needs, {
  command: RequestAccess,
  args: (needs) => ({ payload: { needs } }),
});

export const Forbidden = Html.component({
  name: "Forbidden",
  props: Schema.Struct({
    needs: Needs,
    /** The address of the page. */
    path: Schema.String,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    access: {
      query: GetAccess,
      args: ({ props: { needs } }) => (Array.isReadonlyArrayEmpty(needs) ? undefined : { query: { needs } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { needs, path } = h.props;
      const { format, messages } = words;
      const { forbidden: own } = texts.frame;
      const access = Option.getOrNull(AsyncResult.value(h.queries.access));
      const missing = lacking(visit.session?.permissions ?? [], needs);
      const isAsked = access !== null && Array.isReadonlyArrayEmpty(Array.difference(missing, access.asked));
      // Whoever looks as a role has the permissions of that role and changes nothing.
      const mayAsk = access !== null && Array.isReadonlyArrayNonEmpty(missing) && visit.session?.looksAs === null;
      return Page(h, {
        props: { title: messages.common.forbiddenPage },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state: mayAsk && isAsked && Status(h, "info", own.asked),
              actions: [
                mayAsk && !isAsked && AskButton(h, { props: { subject: missing, label: own.ask, look: "main" } }),
              ],
            }),
            Figures(h, [
              [own.needed, neededNames(texts, words, needs)],
              [own.role, access?.role ?? null],
              [own.granters, access === null ? null : format.list(Array.map(access.granters, Struct.get("name")))],
              [own.address, path],
            ]),
          ),
      });
    },
  })
  .pipe(Component.provide([GetAccess.layer, RequestAccess.layer]));
