/** What the steps without which no customer can come ask for, as it stands in front of the list of them. */
import { Array, Order, pipe, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { MailAccountId } from "#domain/Ids";
import { GatewayName, type GatewayView } from "#domain/Modules";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountForm } from "../setup/AccountForm.ts";
import { AddForm, AddMailAccount, blankSender, MailAccountInputs, wantsConsent } from "../setup/MailAccountForm.ts";
import { GetMailSending, MailSending } from "../setup/MailSending.ts";
import { GetSettings, ListGateways } from "../setup/Parts.ts";
import { filled, identityFields, SaveSettings, StepForm } from "../setup/SectionForm.ts";

/** The list of the steps without a form in front of it. */
const back = () => StaffRoute.FirstSteps.href();

const Did = UiSchema.TaggedEnum({ Did: {} });

/** Whose name stands on every invoice. Everything else about the company has a usual value. */
export const CompanyStep = Html.component({
  name: "CompanyStep",
  model: Schema.Null,
  message: Did,
  events: Did,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { settings: { query: GetSettings, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return Loaded(h, words, h.queries.settings, (now) =>
        StepForm(h, {
          props: { subject: { section: "company" }, initial: filled(now) },
          onEmit: { Sent: () => Did.Did() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const identity = identityFields(h, words, texts, fields, visit.reading.region);
            return fields.form(
              identity.name,
              identity.email,
              identity.address,
              identity.taxId,
              fields.finish(words.messages.common.save, back()),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetSettings.layer, SaveSettings.layer]));

const Told = UiSchema.TaggedEnum({
  Did: {},
  /** Somebody has to let wsctl in at the provider of the account first. */
  Waits: { id: MailAccountId },
});

/** The way that mails take, or the form for one as long as there is none. */
export const MailStep = Html.component({
  name: "MailStep",
  model: Schema.Null,
  message: Told,
  events: Told,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { sending: { query: GetMailSending, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return Loaded(h, words, h.queries.sending, ({ way }) =>
        way._tag === "Nowhere"
          ? h.div.class("stack").children(
              h.p(texts.health.health.MailsOnlyLogged),
              AddForm(h, {
                props: { subject: null, initial: blankSender },
                onEmit: {
                  Sent: ({ result, values }) =>
                    wantsConsent(values.service) ? Told.Waits({ id: result }) : Told.Did(),
                },
                view: (form) =>
                  MailAccountInputs(h, words, texts, form, { departments: null, site: visit.site, back: back() }),
              }),
            )
          : MailSending(h, {}),
      );
    },
  })
  .pipe(Component.provide([GetMailSending.layer, AddMailAccount.layer]));

/** Whether somebody needs an account elsewhere before customers can pay in this way. */
const needsSecret = ({ fields }: GatewayView): boolean => Array.some(fields, ({ input }) => input._tag === "Secret");

/** All ways to pay that wsctl knows, or the form for the one that the address names. */
export const PaymentStep = Html.component({
  name: "PaymentStep",
  props: Schema.Struct({ way: Schema.NullOr(GatewayName) }),
  model: Schema.Null,
  message: Did,
  events: Did,
  reads: { words: Words, texts: Texts },
  queries: { gateways: { query: ListGateways, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { health, setup } = texts;
      const { payment } = health.first.step;
      return Loaded(h, words, h.queries.gateways, (gateways) => {
        const chosen = Array.filter(gateways, ({ name }) => name === h.props.way);
        return h.div.class("stack").children(
          ...Array.map(chosen, (account) =>
            h.section
              .key(account.name)
              .class("stack")
              .children(
                h.h3(words.translate(account.label)),
                AccountForm(h, {
                  props: {
                    kind: "gateway",
                    account,
                    notifications: account.notifications,
                    back: StaffRoute.FirstSteps.href({ search: { step: "payment" } }),
                  },
                  onEmit: { Saved: () => Did.Did() },
                }),
              ),
          ),
          Array.isReadonlyArrayEmpty(chosen) &&
            Lines(
              h,
              payment,
              // What works at once comes first.
              pipe(
                gateways,
                Array.sortWith(needsSecret, Order.Boolean),
                Array.map(({ about, enabled, label, name }) => ({
                  key: name,
                  name: words.translate(label),
                  about: words.translate(about),
                  icon: "payment" as const,
                  href: StaffRoute.FirstSteps.href({ search: { way: name } }),
                  end: enabled && Status(h, "good", setup.modules.inUse),
                })),
              ),
            ),
        );
      });
    },
  })
  .pipe(Component.provide([ListGateways.layer]));
