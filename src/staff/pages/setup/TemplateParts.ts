/** What the pages of mail templates have in common. */
import { Array, Option, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Language } from "#domain/Language";
import { Topic } from "#domain/Message";
import type { Lately, TemplateVersion } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";

const group = "mailTemplates";

export class ListOwnTemplates extends UiHttpApi.QueryService<ListOwnTemplates>()("staff/ListOwnTemplates", {
  ...queries,
  group,
  endpoint: "own",
}) {}
export class ListVersions extends UiHttpApi.QueryService<ListVersions>()("staff/ListVersions", {
  ...queries,
  group,
  endpoint: "versions",
}) {}
export class ChangeTemplates extends UiHttpApi.CommandService<ChangeTemplates>()("staff/ChangeTemplates", {
  ...commands,
  group,
  endpoint: "change",
}) {}
export class SaveDraft extends UiHttpApi.CommandService<SaveDraft>()("staff/SaveDraft", {
  ...commands,
  group,
  endpoint: "save",
}) {}
export class EditTemplate extends UiHttpApi.CommandService<EditTemplate>()("staff/EditTemplate", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
export class ListBeginnings extends UiHttpApi.QueryService<ListBeginnings>()("staff/ListBeginnings", {
  ...queries,
  group: "mailings",
  endpoint: "beginnings",
}) {}

/** The messages of wsctl with whose words a mail about a topic can begin. */
export const Beginnings = Html.component({
  name: "Beginnings",
  props: Schema.Struct({ topic: Topic }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { found: { query: ListBeginnings, args: ({ props: { topic } }) => ({ query: { topic } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ found: p.queries.found }),
});

/** Who wrote something, and when. */
export const writtenBy = ({ format }: Wording, { admin, createdAt }: Pick<TemplateVersion, "admin" | "createdAt">) =>
  Array.join([...Array.fromNullishOr(admin), format.instant(createdAt)], " · ");

/** What was sent with a template lately, and who changed its words last, for its figures. */
export const usageOf = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  { lastAt, sent }: Lately,
  versions: ReadonlyArray<TemplateVersion>,
) =>
  [
    [setup.mails.sentLately, words.format.number(sent)],
    [setup.mails.lastSent, lastAt === null ? "–" : Moment(h, words, lastAt)],
    [
      setup.mails.lastChange,
      Option.match(Array.head(versions), { onNone: () => "–", onSome: (version) => writtenBy(words, version) }),
    ],
  ] as const;

/** What a template said in one language before, each to be compared with what it says now. */
export const Versions = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  language: Language,
  versions: ReadonlyArray<TemplateVersion>,
  compared: (version: TemplateVersion) => string,
) => {
  const own = setup.mails;
  const those = Array.filter(versions, (version) => version.language === language);
  const [current, ...former] = those;
  return current === undefined || former.length === 0
    ? null
    : h.section.class("stack").children(
        h.h2(own.versions),
        Table(h, words, {
          rows: former,
          key: Struct.get("id"),
          empty: { text: "", add: null },
          columns: [
            {
              name: own.changedAt,
              cell: (version) => h.a.attr("href", compared(version)).children(Moment(h, words, version.createdAt)),
            },
            { name: own.changedBy, cell: ({ admin }) => admin ?? "–" },
            { name: own.subject, cell: ({ draft }) => draft.subject },
          ],
        }),
      );
};
