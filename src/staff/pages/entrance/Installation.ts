/** Where the link leads that the server writes to its output for as long as nobody has set it up. */
import { Redacted, Schema, String } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { blankAddress, languages, OwnZoneField } from "#components/Profile";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { InstallationByLink } from "#domain/Installation";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class IsInstallable extends UiHttpApi.QueryService<IsInstallable>()("staff/IsInstallable", {
  ...shared,
  group: "entrance",
  endpoint: "isInstallable",
  // The link does not work again once it was used, and the page goes away then.
  staleTime: "Infinity",
}) {}
class Install extends UiHttpApi.CommandService<Install>()("staff/Install", {
  ...shared,
  group: "entrance",
  endpoint: "install",
}) {}

const InstallationForm = Form.make("InstallationForm", {
  input: InstallationByLink,
  command: Install,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Installed: {} });

export const Installation = Html.component({
  name: "Installation",
  props: Schema.Struct({ route: StaffRoute.subset(["Installation"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    isOpen: {
      query: IsInstallable,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    // Whoever has just signed in gets every page anew, beginning with what there is to do next.
    update: { Installed: ($) => $.run(Leave.make({ to: StaffRoute.FirstSteps.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { entrance, profile, settings, setup, titles } = texts;
      const own = entrance.installation;
      const { signIn } = words.messages.entrance;
      const { language, region, timeZone } = visit.reading;
      return Page(h, {
        props: { title: titles.Installation, isPrivate: true },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.isOpen, (isOpen) =>
              isOpen
                ? h.div.class("stack").children(
                    h.p(own.intro),
                    InstallationForm(h, {
                      props: {
                        subject: null,
                        initial: {
                          token: Redacted.make(h.props.route.params.token),
                          companyName: "",
                          companyAddress: blankAddress(region),
                          language,
                          timeZone,
                          currency: "",
                          admin: { name: "", email: "", password: Redacted.make("") },
                        },
                      },
                      onEmit: { Sent: () => Message.Installed() },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        const { cell } = fields;
                        const { setting } = settings;
                        const currency = cell("currency");
                        const admin = cell("admin");
                        return fields.form(
                          fields.group(
                            "company",
                            { label: own.company },
                            fields.text(cell("companyName"), {
                              label: setting.companyName.label,
                              autocomplete: "organization",
                            }),
                            fields.switched(
                              cell("companyAddress"),
                              { label: setting.companyAddress.label, start: blankAddress(region) },
                              (address) => AddressFields(h, words, fields, address),
                            ),
                            fields.select(cell("language"), {
                              label: setting.language.label,
                              hint: setting.language.help,
                              options: languages,
                            }),
                            OwnZoneField(h, words, fields, cell("timeZone"), {
                              label: setting.timeZone.label,
                              hint: setting.timeZone.help,
                            }),
                            fields.text(
                              { ...currency, set: (typed) => currency.set(String.toUpperCase(typed)) },
                              { label: setup.currencies.currency, hint: setup.currencies.codeHint },
                            ),
                          ),
                          fields.group(
                            "administrator",
                            { label: own.administrator, hint: own.administratorHint },
                            fields.text(Form.at(admin, "name"), { label: profile.own.name, autocomplete: "name" }),
                            fields.text(Form.at(admin, "email"), {
                              label: signIn.email,
                              type: "email",
                              autocomplete: "username",
                            }),
                            fields.newPassword(Form.at(admin, "password"), signIn.password),
                          ),
                          fields.submit(own.setUp),
                        );
                      },
                    }),
                  )
                : h.div
                    .class("stack")
                    .children(
                      h.p.class("notice notice-bad").children(own.over),
                      h.p(h.a.attr("href", StaffRoute.SignIn.href()).children(titles.SignIn)),
                    ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([IsInstallable.layer, Install.layer]));
