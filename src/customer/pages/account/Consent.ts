/** Where someone allows another program of the operator to learn who they are, once, and goes back to it. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Failure } from "#components/Failure";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { SignOut } from "#components/SignOut";
import { failed, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { Onward } from "#domain/Applications";
import { endonyms } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "consents";

class GetQuestion extends UiHttpApi.QueryService<GetQuestion>()("customer/GetQuestion", {
  ...queries,
  group,
  endpoint: "question",
}) {}
class Allow extends UiHttpApi.CommandService<Allow>()("customer/Allow", { ...commands, group, endpoint: "allow" }) {}
class Deny extends UiHttpApi.CommandService<Deny>()("customer/Deny", { ...commands, group, endpoint: "deny" }) {}

const AllowButton = Action.make("AllowButton", Schema.String, {
  command: Allow,
  args: (request) => ({ payload: { request } }),
});
const DenyButton = Action.make("DenyButton", Schema.String, {
  command: Deny,
  args: (request) => ({ payload: { request } }),
});

const Message = UiSchema.TaggedEnum({ Onward: Onward.fields, Failed: { failure: Failure } });
const Answered = UiSchema.TaggedEnum({
  Onward: Onward.fields,
  /** Somebody else is to sign in, who is asked instead. */
  Left: {},
});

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
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    question: { query: GetQuestion, args: ({ props }) => ({ query: { request: props.route.search.request } }) },
  },
})
  .make({
    init: () => null,
    update: {
      Onward: ($, { url }) => $.run(away(url)),
      Left: ($) =>
        $.run(away(CustomerRoute.SignIn.href({ search: { next: CustomerRoute.Consent.href($.props.route) } }))),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { consent: own, profile } = texts.account;
      const { change, signedIn } = texts.entrance.invitation;
      const { messages } = words;
      const { request } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Consent },
        view: (page) =>
          h.section.class("stack").children(
            Loaded(h, words, h.queries.question, ({ address, claims, isAllowed, name }) =>
              isAllowed
                ? h.div.class("stack").children(page.title(h.h1), Going(h, { props: { request } }))
                : h.div.class("stack").children(
                    h.hgroup.children(page.title(h.h1), h.p(Array.join([name, address.host], " · "))),
                    Part(
                      h,
                      { title: own.sent },
                      Facts(h, [
                        [own.id, h.code(claims.sub)],
                        [profile.name, claims.name ?? null],
                        [profile.language, claims.locale === undefined ? null : endonyms[claims.locale]],
                        [messages.entrance.signIn.email, claims.email ?? null],
                      ]),
                    ),
                    visit.person !== null &&
                      Facts(h, [
                        [
                          signedIn,
                          h.span.class("row").children(
                            h.span(visit.person.name),
                            SignOut(h, {
                              props: { subject: "customer", label: change, look: "text" },
                              onEmit: { Done: () => Answered.Left() },
                            }),
                          ),
                        ],
                      ]),
                    AllowButton(h, {
                      props: { subject: request, label: own.allow, look: "main" },
                      onEmit: { Done: ({ result }) => Answered.Onward(result) },
                    }),
                    DenyButton(h, {
                      props: { subject: request, label: own.deny },
                      onEmit: { Done: ({ result }) => Answered.Onward(result) },
                    }),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetQuestion.layer, Allow.layer, Deny.layer]));
