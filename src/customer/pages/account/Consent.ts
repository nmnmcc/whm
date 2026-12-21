/** Where someone allows another program of the operator to learn who they are, once, and goes back to it. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Failure } from "#components/Failure";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { failed, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Onward } from "#domain/Applications";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "consents";
// Each of them leaves the page.
const nothing = { ...commands, invalidates: () => [] };

class GetQuestion extends UiHttpApi.QueryService<GetQuestion>()("customer/GetQuestion", {
  ...queries,
  group,
  endpoint: "question",
}) {}
class Allow extends UiHttpApi.CommandService<Allow>()("customer/Allow", { ...nothing, group, endpoint: "allow" }) {}
class Deny extends UiHttpApi.CommandService<Deny>()("customer/Deny", { ...nothing, group, endpoint: "deny" }) {}

const AllowButton = Action.make("AllowButton", Schema.String, {
  command: Allow,
  args: (request) => ({ payload: { request } }),
});
const DenyButton = Action.make("DenyButton", Schema.String, {
  command: Deny,
  args: (request) => ({ payload: { request } }),
});

const Message = UiSchema.TaggedEnum({ Onward: Onward.fields, Failed: { failure: Failure } });
const Answered = UiSchema.TaggedEnum({ Onward: Onward.fields });

const away = (url: string) => Leave.make({ to: url }).pipe(Command.asNoop);

/** Goes back at once for whoever has allowed it before, and was asked to sign in first. */
const Going = Html.component({
  name: "Going",
  props: Schema.Struct({ request: Schema.String }),
  model: Submission,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: ($) =>
      $.set(pending).run(
        Allow.make({ payload: { request: $.props.request } }).pipe(
          Command.match({
            onSuccess: ({ url }) => Message.Onward({ url }),
            onFailure: (failure) => Message.Failed({ failure }),
          }),
        ),
      ),
    update: {
      Onward: ($, { url }) => $.run(away(url)),
      Failed: (_, { failure }) => failed(failure),
    },
    view: (h, progress) =>
      h.div
        .class("stack")
        .children(
          progress._tag === "Pending" && h.p(h.reads.texts.account.consent.going),
          Outcome(h, h.reads.words, progress),
        ),
  })
  .pipe(Component.provide([Allow.layer]));

export const Consent = Html.component({
  name: "Consent",
  props: Schema.Struct({ route: CustomerRoute.subset(["Consent"]) }),
  model: Schema.Null,
  message: Answered,
  reads: { words: Words, texts: Texts },
  queries: {
    question: { query: GetQuestion, args: ({ props }) => ({ query: { request: props.route.search.request } }) },
  },
})
  .make({
    init: () => null,
    update: { Onward: ($, { url }) => $.run(away(url)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.account.consent;
      const { vocabulary } = words.messages;
      const { request } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Consent },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.question, ({ address, isAllowed, name, scopes }) =>
              isAllowed
                ? Going(h, { props: { request } })
                : h.div.class("stack").children(
                    h.p(own.asks(name)),
                    h.ul.children(...Array.map(scopes, (scope) => h.li(vocabulary.scope[scope]))),
                    h.p
                      .class("faint")
                      .children(h.a.attrs({ href: address.href, rel: "external noreferrer" }).children(address.host)),
                    h.p(own.hint),
                    h.div.class("row").children(
                      AllowButton(h, {
                        props: { subject: request, label: own.allow },
                        onEmit: { Done: ({ result }) => Answered.Onward(result) },
                      }),
                      DenyButton(h, {
                        props: { subject: request, label: own.deny, look: "plain" },
                        onEmit: { Done: ({ result }) => Answered.Onward(result) },
                      }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetQuestion.layer, Allow.layer, Deny.layer]));
