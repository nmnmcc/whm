/** Where the mail leads that invites someone into an account of somebody else. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Words } from "#components/Words";
import { minimumLength } from "#domain/Password";
import { InvitationAnswer } from "#domain/Users";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetInvitation extends UiHttpApi.QueryService<GetInvitation>()("customer/GetInvitation", {
  ...queries,
  group: "invitations",
  endpoint: "get",
}) {}
class AnswerInvitation extends UiHttpApi.CommandService<AnswerInvitation>()("customer/AnswerInvitation", {
  ...commands,
  group: "invitations",
  endpoint: "answer",
  // The link does not work again, and the page goes away.
  invalidates: () => [],
}) {}
class AcceptInvitation extends UiHttpApi.CommandService<AcceptInvitation>()("customer/AcceptInvitation", {
  ...commands,
  group: "self",
  endpoint: "accept",
  invalidates: () => [],
}) {}

const AnswerForm = Form.make("AnswerForm", {
  input: InvitationAnswer,
  command: AnswerInvitation,
  args: (payload) => ({ payload }),
});
const AcceptButton = Action.make("AcceptButton", Schema.String, {
  command: AcceptInvitation,
  args: (token) => ({ payload: { token: Redacted.make(token) } }),
});

const Message = UiSchema.TaggedEnum({ Joined: {} });

export const Invitation = Html.component({
  name: "Invitation",
  props: Schema.Struct({ route: CustomerRoute.subset(["Invitation"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invitation: {
      query: GetInvitation,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: { Joined: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { account, entrance, titles } = texts;
      const { person, site } = visit;
      const { token } = h.props.route.params;
      const own = entrance.invitation;
      const { choose, signIn } = words.messages.entrance;
      return Page(h, {
        props: { title: titles.Invitation, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.invitation, (invitation) => {
              if (invitation === null) {
                return h.p.class("notice notice-bad").children(words.messages.rule.link_expired);
              }
              const { account: name, company, ...invited } = invitation;
              return h.div.class("stack").children(
                h.p(own.intro(company === "" ? name : company, site.companyName)),
                person === null
                  ? h.div.class("stack").children(
                      h.p(
                        h.a
                          .attr(
                            "href",
                            CustomerRoute.SignIn.href({ search: { next: CustomerRoute.print(h.props.route) } }),
                          )
                          .children(own.known),
                      ),
                      h.p(own.isNew),
                      AnswerForm(h, {
                        props: {
                          subject: null,
                          initial: { ...invited, token: Redacted.make(token), password: Redacted.make("") },
                        },
                        onEmit: { Sent: () => Message.Joined() },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            fields.text(fields.cell("name"), {
                              label: account.profile.name,
                              hint: account.profile.nameHint,
                              autocomplete: "name",
                            }),
                            fields.text(fields.cell("email"), {
                              label: signIn.email,
                              hint: own.emailHint,
                              type: "email",
                              autocomplete: "username",
                            }),
                            fields.password(fields.cell("password"), {
                              label: signIn.password,
                              hint: choose.hint(words.format.number(minimumLength)),
                              autocomplete: "new-password",
                            }),
                            fields.select(fields.cell("language"), {
                              label: account.profile.language,
                              hint: account.person.languageHint,
                              options: languages,
                            }),
                            fields.submit(own.join),
                          );
                        },
                      }),
                    )
                  : h.div.class("stack").children(
                      h.p(own.asYou(person.name, person.email)),
                      AcceptButton(h, {
                        props: { subject: token, label: own.accept, look: "primary" },
                        onEmit: { Done: () => Message.Joined() },
                      }),
                    ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetInvitation.layer, AnswerInvitation.layer, AcceptInvitation.layer]));
