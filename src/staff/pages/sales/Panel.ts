/** What can be done with a service now: at its panel, or only with its state if it has none. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { ServiceAction } from "#domain/Activity";
import { ServiceId } from "#domain/Ids";
import { PanelWork, StaffServiceView } from "#domain/Services";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Machine } from "./Machine.ts";
import { Usage } from "./Usage.ts";

export class WorkAtPanel extends UiHttpApi.CommandService<WorkAtPanel>()("staff/WorkAtPanel", {
  ...commands,
  group: "staffServices",
  endpoint: "work",
}) {}
class GetAbilities extends UiHttpApi.QueryService<GetAbilities>()("staff/GetAbilities", {
  ...queries,
  group: "staffServices",
  endpoint: "abilities",
}) {}
class SignInToPanel extends UiHttpApi.CommandService<SignInToPanel>()("staff/SignInToPanel", {
  ...commands,
  group: "staffServices",
  endpoint: "signIn",
}) {}
class NewPassword extends UiHttpApi.CommandService<NewPassword>()("staff/NewServicePassword", {
  ...commands,
  group: "staffServices",
  endpoint: "newPassword",
}) {}

const WorkButton = Action.make("WorkButton", Schema.Struct({ id: ServiceId, work: PanelWork }), {
  command: WorkAtPanel,
  needs: "services.commands",
  args: ({ id, work }) => ({ params: { id }, payload: work }),
});
/** Has the panel choose a password, where it does that itself. */
const NewPasswordButton = Action.make("NewPasswordButton", ServiceId, {
  command: NewPassword,
  needs: "services.passwords",
  args: (id) => ({ params: { id } }),
});
const SignInButton = Action.make("SignInButton", ServiceId, {
  command: SignInToPanel,
  needs: "services.passwords",
  args: (id) => ({ params: { id }, query: {} }),
});

const Message = UiSchema.TaggedEnum({ SignedIn: { url: Schema.URLFromString } });

export const Panel = Html.component({
  name: "Panel",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where someone is asked once more. */
    name: Schema.String,
    actions: Schema.Array(ServiceAction),
    panel: StaffServiceView.fields.panel,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, rights: Rights },
  queries: {
    abilities: {
      query: GetAbilities,
      args: ({ props: { id, panel } }) => (panel === null ? undefined : { params: { id } }),
    },
  },
})
  .make({
    init: () => null,
    update: { SignedIn: ($, { url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)) },
    view: (h) => {
      const { rights, texts, words } = h.reads;
      const { actions: title, service: own } = texts.sales;
      const { actions, id, name, panel } = h.props;
      const may = new Set(actions);
      const mayWork = rights.may("services.commands");

      const opening = (form: "password" | "suspend", label: string) =>
        Opening(h, {
          key: form,
          props: {
            label,
            href: StaffRoute.Service.href({ params: { id }, search: { form } }),
            needs: form === "password" ? "services.passwords" : "services.commands",
          },
        });
      const unsuspending = () =>
        may.has("unsuspend") &&
        WorkButton(h, {
          key: "unsuspend",
          props: { subject: { id, work: { _tag: "Unsuspend" } }, label: own.unsuspend, look: "primary" },
        });
      // Whoever suspends a service once more gives another reason for it.
      const suspending = () =>
        may.has("suspend") && opening("suspend", may.has("unsuspend") ? own.otherReason : own.suspend);

      if (panel === null) {
        return h.section.class("card stack").children(
          h.h2(title),
          h.p(own.noPanel),
          h.div.class("row").children(
            may.has("create") &&
              WorkButton(h, {
                key: "create",
                props: { subject: { id, work: { _tag: "Create" } }, label: own.activate, look: "primary" },
              }),
            unsuspending(),
            suspending(),
            may.has("terminate") &&
              WorkButton(h, {
                key: "terminate",
                props: {
                  subject: { id, work: { _tag: "Terminate" } },
                  label: own.end,
                  look: "bad",
                  doubt: { question: own.endQuestion(name), consequence: own.endConsequence },
                },
              }),
          ),
        );
      }
      return h.section.class("card stack").children(
        h.h2(own.server),
        Loaded(h, words, h.queries.abilities, ({ actions: machine, login, password, usage }) =>
          h.div.class("stack").children(
            mayWork && may.has("create") && h.p(own.createHint),
            h.div.class("row").children(
              may.has("create") &&
                WorkButton(h, {
                  key: "create",
                  props: { subject: { id, work: { _tag: "Create" } }, label: own.create, look: "primary" },
                }),
              unsuspending(),
              may.has("login") &&
                login &&
                SignInButton(h, {
                  props: { subject: id, label: own.signIn },
                  onEmit: { Done: ({ result }) => Message.SignedIn({ url: result }) },
                }),
              may.has("password") && password === "reader" && opening("password", own.password),
              may.has("password") &&
                password === "panel" &&
                NewPasswordButton(h, {
                  key: "newPassword",
                  props: {
                    subject: id,
                    label: own.newPassword,
                    doubt: { question: own.newPasswordQuestion(name), consequence: own.newPasswordConsequence },
                    success: own.newPasswordDone,
                  },
                }),
              may.has("change") &&
                WorkButton(h, {
                  key: "change",
                  props: { subject: { id, work: { _tag: "Change" } }, label: own.change, success: own.changed },
                }),
              suspending(),
              may.has("terminate") &&
                WorkButton(h, {
                  key: "terminate",
                  props: {
                    subject: { id, work: { _tag: "Terminate" } },
                    label: own.terminate,
                    look: "bad",
                    doubt: { question: own.terminateQuestion(name), consequence: own.terminateConsequence },
                  },
                }),
            ),
            mayWork && may.has("change") && h.p.class("faint small").children(own.changeHint),
            mayWork &&
              Array.isReadonlyArrayNonEmpty(machine) &&
              Machine(h, { props: { id, title: name, actions: machine } }),
            // It can only be asked of an account that runs, and those are the ones one can sign in to.
            may.has("login") && usage && Usage(h, { props: { id } }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([WorkAtPanel.layer, GetAbilities.layer, SignInToPanel.layer, NewPassword.layer]));
