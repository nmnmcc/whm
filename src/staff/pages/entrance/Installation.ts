/**
 * Where the link leads that the server writes to its output for as long as nobody has set it up: who the first
 * administrator is, what the company is, and the recovery codes for the passkey.
 */
import { Array, Effect, Record, Redacted, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { blankAddress, CountryField, ListPlaces, PartFields } from "#components/Address";
import { Button, LinkButton } from "#components/Button";
import { Countdown } from "#components/Countdown";
import { Failure, isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { currencies, languages, OwnZoneField } from "#components/Profile";
import { shared, SharedClient } from "#components/SharedClient";
import { Facts, Status } from "#components/Show";
import { Stages } from "#components/Stages";
import { Words } from "#components/Words";
import { LinkToken } from "#domain/Credentials";
import { Administrator, AdministratorByLink, Company } from "#domain/Installation";
import { RecoveryCodes } from "#domain/Password";
import { FreshCodes } from "#entrance/FreshCodes";
import { makePasskey } from "#entrance/Passkeys";
import { Step } from "#entrance/Step";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetLink extends UiHttpApi.QueryService<GetLink>()("staff/InstallationLink", {
  ...shared,
  group: "entrance",
  endpoint: "installationLink",
  // Only the page itself uses the link, and goes away then.
  staleTime: "Infinity",
}) {}

/** Has the server look at the first step, and goes on with what was entered. */
class Examine extends Command.Service<Examine>()("staff/ExamineAdministrator", {
  args: { token: LinkToken, administrator: Schema.toType(Administrator) },
  success: Schema.toType(Administrator),
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return (payload) =>
        entrance.examineAdministrator({ payload }).pipe(Effect.as(payload.administrator), HttpApiClientError.wrap);
    }),
  );
}

/** Sets everything up. Who has chosen no password has their device make a passkey now. */
class Install extends Command.Service<Install>()("staff/Install", {
  args: {
    token: LinkToken,
    administrator: Schema.toType(Administrator),
    company: Schema.toType(Company),
  },
  success: RecoveryCodes,
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { entrance } = yield* SharedClient;
      return ({ administrator: { password, ...person }, company, token }) =>
        Effect.gen(function* () {
          const whose = { token, ...Struct.pick(person, ["email", "name"]) };
          const key =
            password === null
              ? { passkey: yield* makePasskey(yield* entrance.proposeAdministratorPasskey({ payload: whose })) }
              : { password };
          return yield* entrance.install({ payload: { token, company, administrator: { ...person, key } } });
        }).pipe(HttpApiClientError.wrap);
    }),
  );
}

const AdministratorForm = Form.make("AdministratorForm", {
  input: AdministratorByLink,
  command: Examine,
  args: (input) => input,
  blames: (failure, whole) => {
    const { path, set, value } = Form.at(Form.at(whole, "administrator"), "password");
    return value !== null && isRefusal(failure, "password_short", "password_leaked") ? { path, set, value } : null;
  },
});

const CompanyForm = Form.about(
  "CompanyForm",
  Schema.Struct({ token: LinkToken, administrator: Schema.toType(Administrator) }),
  { input: Company, command: Install, args: (company, known) => ({ ...known, company }) },
);

const written = Form.filled(Administrator);

const Message = UiSchema.TaggedEnum({
  Examined: { administrator: Schema.toType(Administrator) },
  WentBack: {},
  Installed: { codes: RecoveryCodes, email: Schema.String },
  Kept: {},
});

export const Installation = Html.component({
  name: "Installation",
  props: Schema.Struct({ route: StaffRoute.subset(["Installation"]) }),
  model: Schema.Struct({
    /** What was entered in the first step. */
    administrator: Schema.NullOr(Schema.toType(Administrator)),
    /** Whether they went back to it from the second step, which stays as it is meanwhile. */
    isBack: Schema.Boolean,
    /** The recovery codes of the administrator that was made, until they are kept. */
    fresh: Schema.NullOr(Schema.Struct({ codes: RecoveryCodes, email: Schema.String })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    link: {
      query: GetLink,
      args: ({ props: { route } }) => ({ query: { token: Redacted.make(route.params.token) } }),
    },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    init: () => ({ administrator: null, isBack: false, fresh: null }),
    update: ($, message) => {
      // Whoever has just signed in gets every page anew, beginning with what there is to do next.
      const leave = () => $.run(Leave.make({ to: StaffRoute.FirstSteps.href() }).pipe(Command.asNoop));
      return Message.match(message, {
        Examined: ({ administrator }) => ({ ...$.model, administrator, isBack: false }),
        WentBack: () => ({ ...$.model, isBack: true }),
        Installed: ({ codes, email }) =>
          Array.isReadonlyArrayNonEmpty(codes) ? { ...$.model, fresh: { codes, email } } : leave(),
        Kept: leave,
      });
    },
    view: (h, { administrator, fresh, isBack }) => {
      const { texts, visit, words } = h.reads;
      const { entrance, profile, settings, setup, titles } = texts;
      const { format, messages } = words;
      const { installation: own } = entrance;
      const { code, recover, security, signIn } = messages.entrance;
      const { setting } = settings;
      const { language, region, timeZone } = visit.reading;
      const token = Redacted.make(h.props.route.params.token);

      /** Only a passkey comes with recovery codes. */
      const stages = (at: "administrator" | "codes" | "company", hasCodes: boolean) =>
        Stages(
          h,
          [
            { key: "administrator", label: own.administrator },
            { key: "company", label: own.company },
            ...(hasCodes ? [{ key: "codes", label: security.codes.title } as const] : []),
          ],
          at,
        );

      const first = AdministratorForm(h, {
        key: "administrator",
        props: {
          success: null,
          subject: null,
          initial: {
            token,
            administrator:
              administrator === null ? { name: "", email: "", language, password: null } : written(administrator),
          },
        },
        onEmit: { Sent: ({ result }) => Message.Examined({ administrator: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form, "rows");
          const whole = fields.cell("administrator");
          const password = Form.at(whole, "password");
          return h.div.class("stack").children(
            stages("administrator", password.value === null),
            fields.form(
              fields.text(Form.at(whole, "name"), { label: profile.own.name, autocomplete: "name" }),
              fields.text(Form.at(whole, "email"), {
                label: signIn.email,
                type: "email",
                autocomplete: "username",
              }),
              fields.segments(
                {
                  path: "way",
                  value: password.value === null ? "passkey" : "password",
                  set: (way) => password.set(way === "passkey" ? null : Redacted.make("")),
                },
                {
                  label: security.ways.title,
                  options: [
                    { value: "passkey", label: signIn.passkey },
                    { value: "password", label: signIn.password },
                  ],
                },
              ),
              password.value !== null && fields.newPassword({ ...password, value: password.value }, signIn.password),
              fields.select(Form.at(whole, "language"), { label: own.pagesIn, options: languages }),
              fields.submit(code.goOn),
            ),
          );
        },
      });

      /** The second step. What the country tells is filled in, and can be changed. */
      const second = (known: Administrator) =>
        Loaded(h, words, h.queries.places, ({ currencies: local }) =>
          CompanyForm(h, {
            key: "company",
            props: {
              success: null,
              subject: { token, administrator: known },
              initial: {
                companyName: "",
                companyAddress: blankAddress(region),
                companyTaxId: "",
                currency: region === null ? "" : (local[region] ?? ""),
                vatRate: null,
                timeZone,
                language: known.language,
              },
            },
            onEmit: { Sent: ({ result }) => Message.Installed({ codes: result, email: known.email }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const address = fields.cell("companyAddress");
              const currency = fields.cell("currency");
              const codes = Array.map(Array.dedupe(Record.values(local)), (each) => ({ code: each }));
              return h.div.class("stack").children(
                stages("company", known.password === null),
                fields.form(
                  fields.text(fields.cell("companyName"), {
                    label: setting.companyName.label,
                    autocomplete: "organization",
                  }),
                  CountryField(h, words, fields, {
                    ...Form.at(address, "country"),
                    set: (country, paidWith) => ({
                      // The areas of another country have other codes.
                      ...address.set({ ...address.value, country, area: "" }),
                      currency: paidWith ?? currency.value,
                    }),
                  }),
                  PartFields(h, words, fields, address),
                  fields.text(fields.cell("companyTaxId"), { label: setting.companyTaxId.label }),
                  fields.select(currency, {
                    label: setup.currencies.currency,
                    options: Array.sortWith(currencies(words, codes), ({ label }) => label, format.order),
                  }),
                  fields.optionalRate(fields.cell("vatRate"), { label: own.vat, none: own.noVat }),
                  OwnZoneField(h, words, fields, fields.cell("timeZone"), { label: setting.timeZone.label }),
                  fields.select(fields.cell("language"), { label: setting.language.label, options: languages }),
                  fields.end(own.setUp, Button(h, { label: messages.common.back, onPress: Message.WentBack() })),
                ),
              );
            },
          }),
        );

      const signsIn = LinkButton(h, { label: titles.SignIn, href: StaffRoute.SignIn.href() });

      return Page(h, {
        props: { title: titles.Installation, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            fresh !== null
              ? h.div.class("stack").children(
                  stages("codes", true),
                  Step(h, {
                    key: "codes",
                    slots: {
                      step: FreshCodes(h, {
                        props: { ...fresh, company: visit.site.companyName, instead: null, isBusy: false },
                        onEmit: { Kept: () => Message.Kept() },
                      }),
                    },
                  }),
                )
              : Loaded(h, words, h.queries.link, (link) =>
                  link._tag === "Open"
                    ? h.div.class("stack").children(
                        (administrator === null || isBack) && Step(h, { key: "first", slots: { step: first } }),
                        administrator !== null &&
                          h.div
                            .key("second")
                            .attr("hidden", isBack ? "" : undefined)
                            .children(Step(h, { slots: { step: second(administrator) } })),
                        Countdown(h, {
                          props: { until: link.until },
                          view: ({ seconds }) =>
                            h.p
                              .class("faint")
                              .children(
                                seconds !== null &&
                                  (seconds === 0 ? own.expired : own.left(format.minutes(Math.ceil(seconds / 60)))),
                              ),
                        }),
                      )
                    : link._tag === "Done"
                      ? h.div.class("stack").children(h.p(Status(h, "good", own.isDone)), signsIn)
                      : h.div.class("stack").children(
                          h.p(Status(h, "bad", link.since === null ? own.unknown : own.expired)),
                          Facts(h, [
                            [own.since, link.since === null ? null : format.instant(link.since)],
                            [own.next, own.hourly],
                          ]),
                          h.h2(own.log),
                          h.pre.class("card").children("docker compose logs --tail 5 wsctl"),
                          h.h2(recover.command),
                          h.pre.class("card").children("node src/main.ts install"),
                          signsIn,
                        ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetLink.layer, Examine.layer, Install.layer]));
