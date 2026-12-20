/** What the customer says about themselves. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { AddressFields } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { blankAddress, languages, ZoneField } from "#components/Profile";
import { Words } from "#components/Words";
import { Profile } from "#domain/Accounts";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetAccount extends UiHttpApi.QueryService<GetAccount>()("customer/GetAccount", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
class EditAccount extends UiHttpApi.CommandService<EditAccount>()("customer/EditAccount", {
  ...commands,
  group: "account",
  endpoint: "edit",
}) {}

const ProfileForm = Form.make("ProfileForm", {
  input: Profile,
  command: EditAccount,
  args: (payload) => ({ payload }),
});

const filled = Form.filled(Profile);

export const Account = Html.component({
  name: "Account",
  props: Schema.Struct({ route: CustomerRoute.subset(["Account"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { account: { query: GetAccount, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { profile } = texts.account;
      return Page(h, {
        props: { title: texts.titles.Account },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.account, (account) =>
              ProfileForm(h, {
                props: { subject: null, initial: filled(account) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const address = fields.cell("address");
                  return fields.form(
                    fields.text(fields.cell("name"), {
                      label: profile.name,
                      hint: profile.nameHint,
                      autocomplete: "name",
                    }),
                    fields.text(fields.cell("company"), { label: profile.company, autocomplete: "organization" }),
                    AddressFields(h, words, fields, {
                      ...address,
                      value: address.value ?? blankAddress(visit.reading.region),
                    }),
                    fields.optionalText(fields.cell("phone"), {
                      label: profile.phone,
                      hint: profile.phoneHint,
                      type: "tel",
                      autocomplete: "tel",
                    }),
                    fields.text(fields.cell("taxId"), { label: profile.taxId, hint: profile.taxIdHint }),
                    account.taxIdState !== null &&
                      h.p
                        .class(account.taxIdState === "unknown" ? "notice notice-bad" : "notice")
                        .children(profile.taxIdState[account.taxIdState]),
                    fields.select(fields.cell("language"), {
                      label: profile.language,
                      hint: profile.languageHint,
                      options: languages,
                    }),
                    ZoneField(h, words, fields, fields.cell("timeZone"), {
                      label: profile.timeZone,
                      none: profile.timeZoneNone,
                    }),
                    fields.checkbox(fields.cell("marketing"), { label: profile.marketing }),
                    fields.submit(words.messages.common.save),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetAccount.layer, EditAccount.layer]));
