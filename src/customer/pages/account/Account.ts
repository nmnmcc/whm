/**
 * What the account says of its customer, as one form with what follows from it beside: how an invoice begins, and what
 * another country does to the taxes. Its owner hands it over or closes it in front of the page.
 */
import { Array, Equal, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { WhereFields } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import { ReceivingFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { SettingLines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { languages, ZoneField } from "#components/Profile";
import { Beside, Figures, Part } from "#components/Record";
import { Settled } from "#components/Settled";
import { Day } from "#components/Show";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { type AccountView, ProfileChange } from "#domain/Accounts";
import { addressIn } from "#domain/Address";
import { questionsOf } from "#domain/CustomFields";
import { reachable } from "#domain/Phone";
import { withAnswers, withQuestions } from "#domain/Questions";
import type { LockableField } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { History } from "../../History.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { demands } from "../entrance/Opening.ts";
import { CloseAccount } from "./Closing.ts";
import { Letterhead } from "./Letterhead.ts";
import { GetHandover, heirOf, NewOwner } from "./NewOwner.ts";
import { residenceOf, TaxChange, TaxField } from "./Taxing.ts";

const group = "account";

class GetAccount extends UiHttpApi.QueryService<GetAccount>()("customer/GetAccount", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class CountProducts extends UiHttpApi.QueryService<CountProducts>()("customer/CountProducts", {
  ...queries,
  group,
  endpoint: "productSummary",
}) {}
class EditAccount extends UiHttpApi.CommandService<EditAccount>()("customer/EditAccount", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
class AllowEntryLinks extends UiHttpApi.CommandService<AllowEntryLinks>()("customer/AllowEntryLinks", {
  ...commands,
  group: "ownership",
  endpoint: "allowEntryLinks",
}) {}

const Message = UiSchema.TaggedEnum({ Saved: {} });

const Input = reachable(withQuestions(ProfileChange.to.fields));
const ProfileForm = Form.make("ProfileForm", {
  input: Input,
  command: EditAccount,
  args: (values) => ({ payload: withAnswers(values) }),
});
const filled = Form.filled(Input);

/** Whether programs of the operator may have links that sign in here. */
const EntryLinksSwitch = Toggle.make("EntryLinksSwitch", Schema.Null, (_, allowed) =>
  AllowEntryLinks.make({ payload: { allowed } }),
);

const { Account: address } = Router.navigable(CustomerRoute);

export const Account = Html.component({
  name: "Account",
  props: Schema.Struct({ route: CustomerRoute.subset(["Account"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    account: { query: GetAccount, args: () => ({}) },
    products: { query: CountProducts, args: () => ({}) },
    handover: {
      query: GetHandover,
      args: ({ reads: { visit } }) => (visit.session?.as._tag === "Owner" ? {} : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { closing, entryLinks, owner: own, profile } = texts.account;
      const { format, messages } = words;
      const { common, rights, vocabulary } = messages;
      const { edit } = h.props.route.search;
      const { session } = visit;
      const isOwner = session?.as._tag === "Owner";
      const parts = Option.getOrUndefined(AsyncResult.value(h.queries.products))?.parts;
      const counted = (needed: "domains" | "services", count: number | undefined) =>
        count === undefined || session === null || !mayAccess(session, needed) ? null : format.number(count);

      const inputs = (
        account: typeof AccountView.Type,
        form: Fields.Parts<typeof Input.Encoded>,
        fields: Fields.Fields<typeof Message.Type, typeof Input.Encoded>,
      ) => {
        const { value } = form.whole;
        const known: Readonly<Record<LockableField, string>> = {
          name: account.name,
          company: account.company,
          address: Array.join(account.postal, ", "),
          phone: account.phone === null ? "" : format.phone(account.phone),
          taxId: account.taxId,
        };
        const open = <C>(field: LockableField, input: C) =>
          Array.contains(account.locked, field)
            ? Settled(h, words, {
                name: field,
                label: vocabulary.profileField[field],
                value: known[field],
                unit: profile.locked,
              })
            : input;
        const residence = residenceOf(value.address, value.taxId);
        const isChecked = account.taxIdState !== null && value.taxId === account.taxId;
        const news = fields.cell("marketing");
        return h.div.class("form-pairs stack stack-l").children(
          Part(
            h,
            { title: profile.billing },
            h.div.class("stack").children(
              open("name", fields.text(fields.cell("name"), { label: profile.name, autocomplete: "name" })),
              open(
                "company",
                fields.text(fields.cell("company"), {
                  label: profile.company,
                  autocomplete: "organization",
                  isDemanded: demands(visit.site, "company"),
                }),
              ),
              open(
                "address",
                WhereFields(h, words, fields, fields.cell("address"), {
                  // Once it is known, nobody is asked whether.
                  isDemanded: demands(visit.site, "address") || addressIn(account.address) !== null,
                  label: profile.hasAddress,
                }),
              ),
              open(
                "taxId",
                fields.text(fields.cell("taxId"), {
                  label: profile.taxId,
                  hint:
                    isChecked && account.taxIdState !== null
                      ? profile.taxIdState[account.taxIdState]
                      : profile.taxIdHint,
                  isDemanded: demands(visit.site, "taxId"),
                }),
              ),
              Settled(h, words, {
                name: "currency",
                label: vocabulary.profileField.currency,
                value: account.currency,
                unit: profile.locked,
              }),
              Option.match(residence, { onNone: () => null, onSome: (props) => TaxField(h, { props }) }),
              ReceivingFields(h, words, fields, fields.cell("receiving"), visit.site.einvoices, value.address?.country),
              ...QuestionFields(h, words, fields, fields.cell("questions"), account.fields),
            ),
          ),
          Part(
            h,
            { title: profile.reading },
            h.div.class("stack").children(
              fields.select(fields.cell("language"), {
                label: profile.language,
                hint: profile.languageHint,
                options: languages,
              }),
              ZoneField(h, words, fields, fields.cell("timeZone"), {
                label: profile.timeZone,
                none: profile.timeZoneNone,
              }),
              open(
                "phone",
                fields.optionalText(fields.cell("phone"), {
                  label: profile.phone,
                  ...dialled(words, value.phone, value.address),
                  autocomplete: "tel",
                  isDemanded: demands(visit.site, "phone"),
                }),
              ),
              fields.select(
                { path: news.path, value: news.value ? "on" : "off", set: (chosen) => news.set(chosen === "on") },
                {
                  label: profile.news,
                  hint: words.translate(visit.site.consent.text) || undefined,
                  options: [
                    { value: "on", label: profile.getsNews },
                    { value: "off", label: profile.getsNoNews },
                  ],
                },
              ),
            ),
          ),
        );
      };

      const ownership = (account: typeof AccountView.Type) =>
        Part(
          h,
          { title: own.group },
          SettingLines(h, [
            {
              key: "owner",
              name: rights.owner,
              about: Option.match(Option.flatMap(AsyncResult.value(h.queries.handover), heirOf), {
                onNone: () => account.owner,
                onSome: ({ name, until }) => own.offered(name, format.day(until)),
              }),
              end: h.a
                .attrs({ href: CustomerRoute.Account.href({ search: { edit: "owner" } }), "aria-label": own.title })
                .children(own.handOver),
            },
            account.entryLinks !== null && {
              key: "entryLinks",
              name: entryLinks.title,
              about: entryLinks.intro(visit.site.companyName),
              end: EntryLinksSwitch(h, {
                props: {
                  subject: null,
                  id: "entry-links",
                  isOn: account.entryLinks,
                  label: entryLinks.title,
                  isBare: true,
                  told: { on: entryLinks.isAllowed, off: entryLinks.isForbidden },
                },
              }),
            },
            {
              key: "account",
              name: own.group,
              end: h.a
                .attrs({
                  href: CustomerRoute.Account.href({ search: { edit: "closing" } }),
                  "aria-label": closing.title,
                })
                .children(closing.close),
            },
          ]),
        );

      const beside = (
        account: typeof AccountView.Type,
        { address: written, company, name, taxId }: typeof Input.Encoded,
      ) => {
        const [before, after] = [residenceOf(account.address, account.taxId), residenceOf(written, taxId)];
        return [
          // Whoever pays for the account decides about its taxes.
          account.payer === null && Option.isSome(after) && !Equal.equals(before, after)
            ? TaxChange(h, { props: after.value })
            : null,
          Letterhead(h, words, texts, {
            seller: visit.site.companyName,
            payer: account.payer,
            written: { address: written, company, name, taxId },
          }),
          isOwner && ownership(account),
          History(h, { props: {} }),
        ] as const;
      };

      return LoadedPage(h, words, h.queries.account, (account) => {
        const fronts = {
          owner: { title: own.title, form: () => NewOwner(h, { onEmit: { Saved: () => Message.Saved() } }) },
          closing: { title: closing.title, form: () => CloseAccount(h, { props: { email: account.email } }) },
        };
        const front = isOwner && edit !== undefined ? fronts[edit] : null;
        return Page(h, {
          props: { title: texts.titles.Account },
          view: (page) =>
            h.section.class("stack stack-l").children(
              page.title(h.h1),
              account.taxIdState === "unknown" && h.p.class("notice notice-bad").children(profile.taxIdState.unknown),
              Figures(h, [
                [rights.owner, account.owner],
                [profile.since, Day(h, words, format.dayOf(account.createdAt))],
                [texts.titles.Services, counted("services", parts && parts.website + parts.service)],
                [texts.titles.Domains, counted("domains", parts?.domain)],
                [texts.titles.Members, format.number(account.members)],
              ]),
              ProfileForm(h, {
                props: {
                  subject: null,
                  initial: filled({ ...account, questions: questionsOf(account.fields) }),
                  success: common.saved,
                },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.sections(
                    Beside(h, beside(account, form.whole.value), inputs(account, form, fields)),
                    fields.save(),
                  );
                },
              }),
              Front(h, {
                props: { title: front?.title ?? null, name: "edit" },
                slots: { form: h.div.key(edit ?? "none").children(front?.form()) },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetAccount.layer,
      CountProducts.layer,
      EditAccount.layer,
      GetHandover.layer,
      AllowEntryLinks.layer,
    ]),
  );
