/** What is not well with this installation, and what it runs on. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { checks, Finding } from "#domain/Health";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetHealth extends UiHttpApi.QueryService<GetHealth>()("staff/GetHealth", {
  ...queries,
  group: "overview",
  endpoint: "health",
}) {}

export const Health = Html.component({
  name: "Health",
  props: Schema.Struct({ route: StaffRoute.subset(["Health"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { health: { query: GetHealth, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { modules, titles } = texts;
      const { health: own } = texts.health;

      const said = Finding.match({
        DailyWorkLate: ({ endedAt }) => ({
          text: endedAt === null ? own.DailyWorkLate.never : own.DailyWorkLate.since(format.instant(endedAt)),
          tag: "DailyWork" as const,
          href: StaffRoute.DailyWork.href(),
        }),
        JobsWaiting: ({ jobs, since }) => ({
          text: own.JobsWaiting(format.count(jobs), format.instant(since)),
          tag: "Failures" as const,
          href: StaffRoute.Failures.href(),
        }),
        MailsOnlyLogged: () => ({
          text: own.MailsOnlyLogged,
          tag: "Mails" as const,
          href: StaffRoute.Mails.href(),
        }),
        MailsNotSent: ({ mails }) => ({
          text: own.MailsNotSent(format.count(mails)),
          tag: "Mails" as const,
          href: StaffRoute.Mails.href(),
        }),
        WorkFailed: ({ jobs }) => ({
          text: own.WorkFailed(format.count(jobs)),
          tag: "Failures" as const,
          href: StaffRoute.Failures.href(),
        }),
        SystemSilent: ({ calls, module }) => ({
          text: own.SystemSilent(moduleName(module, modules), format.count(calls)),
          tag: "ModuleCalls" as const,
          href: StaffRoute.ModuleCalls.href(),
        }),
        HookFailing: ({ id, name, since }) => ({
          text: own.HookFailing(name, format.instant(since)),
          tag: "Hook" as const,
          href: StaffRoute.Hook.href({ params: { id } }),
        }),
        TestMode: ({ module }) => ({
          text: own.TestMode(moduleName(module, modules)),
          tag: "Gateways" as const,
          href: StaffRoute.Gateways.href(),
        }),
        OneStepOnly: ({ admins }) => ({
          text: own.OneStepOnly(format.count(admins)),
          tag: "Admins" as const,
          href: StaffRoute.Admins.href(),
        }),
      });

      return Page(h, {
        props: { title: titles.Health },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.health, ({ findings, vitals }) => {
              const isFound = (check: Finding["_tag"]) => Array.some(findings, ({ _tag }) => _tag === check);
              // What nobody sends cannot get lost either.
              const fine = Array.filter(
                checks,
                (check) => !isFound(check) && (check !== "MailsNotSent" || !isFound("MailsOnlyLogged")),
              );
              return h.div.class("stack-l stack").children(
                Array.isReadonlyArrayEmpty(findings)
                  ? h.p.class("notice").children(own.well)
                  : h.ul.class("stack").children(
                      ...Array.map(findings, (finding, index) => {
                        const { href, tag, text } = said(finding);
                        return h.li
                          .key(`${index}`)
                          .class("notice notice-bad")
                          .children(text, " ", visit.sees(tag) && h.a.attr("href", href).children(titles[tag]));
                      }),
                    ),
                h.section
                  .class("stack")
                  .children(
                    h.h2(own.fine),
                    h.ul.children(...Array.map(fine, (check) => h.li.key(check).children(own.check[check]))),
                  ),
                h.section.class("stack").children(
                  h.h2(own.vitals),
                  Facts(h, [
                    ["whm", vitals.version],
                    [own.engine, vitals.engine],
                    ["PostgreSQL", vitals.database],
                    [own.database, format.fileSize(vitals.databaseBytes)],
                    [
                      own.attachments,
                      own.files(format.count(vitals.attachments), format.fileSize(vitals.attachmentBytes)),
                    ],
                    [own.jobs, format.number(vitals.jobs)],
                  ]),
                  h.p(own.backups),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetHealth.layer]));
