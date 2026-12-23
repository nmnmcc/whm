/** The domains of e-mail addresses with which nobody makes an account, and how often somebody has tried. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { MailDomainInput } from "#domain/MailDomains";
import { HostName } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "setup";

class ListMailDomains extends UiHttpApi.QueryService<ListMailDomains>()("staff/ListMailDomains", {
  ...queries,
  group,
  endpoint: "mailDomains",
}) {}
class AddMailDomain extends UiHttpApi.CommandService<AddMailDomain>()("staff/AddMailDomain", {
  ...commands,
  group,
  endpoint: "addMailDomain",
}) {}
class RemoveMailDomain extends UiHttpApi.CommandService<RemoveMailDomain>()("staff/RemoveMailDomain", {
  ...commands,
  group,
  endpoint: "removeMailDomain",
}) {}

const AddForm = Form.make("AddForm", {
  input: MailDomainInput,
  command: AddMailDomain,
  args: (payload) => ({ payload }),
});

const RemoveButton = Action.make("RemoveButton", HostName, {
  command: RemoveMailDomain,
  needs: "settings.delete",
  args: (domain) => ({ params: { domain } }),
});

export const MailDomains = Html.component({
  name: "MailDomains",
  props: Schema.Struct({ route: StaffRoute.subset(["MailDomains"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { domains: { query: ListMailDomains, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.mailDomains;
      return Page(h, {
        props: { title: texts.titles.MailDomains },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p.class("faint").children(own.intro),
            AddForm(h, {
              props: { subject: null, initial: { domain: "" } },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.text(fields.cell("domain"), { label: own.domain, hint: own.hint }),
                  fields.submit(own.add),
                );
              },
            }),
            Loaded(h, words, h.queries.domains, (domains) =>
              Table(h, words, {
                rows: domains,
                key: ({ domain }) => domain,
                empty: { add: null },
                columns: [
                  { name: own.domain, cell: ({ domain }) => words.format.host(domain) },
                  { name: own.attempts, isNumber: true, cell: ({ attempts }) => words.format.number(attempts) },
                  {
                    name: own.last,
                    needsName: true,
                    cell: ({ lastAttemptAt }) => lastAttemptAt !== null && Moment(h, words, lastAttemptAt),
                  },
                  {
                    name: null,
                    cell: ({ domain }) =>
                      RemoveButton(h, { key: domain, props: { subject: domain, label: own.remove, look: "plain" } }),
                  },
                ],
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMailDomains.layer, AddMailDomain.layer, RemoveMailDomain.layer]));
