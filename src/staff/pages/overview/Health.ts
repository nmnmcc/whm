/** What is not well with this installation, and what it runs on. */
import { Array, Schema, Struct } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { checks, type Finding } from "#domain/Health";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { findingsIn, GetHealth } from "./Findings.ts";
import { NewRelease } from "./NewRelease.ts";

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
      const { titles } = texts;
      const { health: own } = texts.health;

      const said = findingsIn(texts, words);

      return Page(h, {
        props: { title: titles.Health },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            NewRelease(h, { props: {} }),
            Loaded(h, words, h.queries.health, ({ findings, vitals }) => {
              const { backups } = vitals;
              const found = Array.map(findings, Struct.get("_tag"));
              // What nobody does, or has done yet, cannot go wrong, but it is not fine either.
              const undone: ReadonlyArray<Finding["_tag"]> = [
                ...(Array.contains(found, "MailsOnlyLogged") ? ["MailsNotSent" as const] : []),
                ...((backups?.madeAt ?? null) === null ? ["BackupLate" as const] : []),
              ];
              const fine = Array.difference(checks, [...found, ...undone]);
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
                    ["wsctl", vitals.version],
                    [own.engine, vitals.engine],
                    ["PostgreSQL", vitals.database],
                    [own.database, format.fileSize(vitals.databaseBytes)],
                    [
                      own.attachments,
                      own.files(format.count(vitals.attachments), format.fileSize(vitals.attachmentBytes)),
                    ],
                    [own.jobs, format.number(vitals.jobs)],
                    [
                      own.lastBackup,
                      backups === null
                        ? null
                        : backups.madeAt === null
                          ? own.noBackup
                          : Moment(h, words, backups.madeAt),
                    ],
                  ]),
                  backups === null
                    ? h.p(
                        own.backups.unplanned,
                        " ",
                        visit.sees("Backups") && h.a.attr("href", StaffRoute.Backups.href()).children(own.backups.plan),
                      )
                    : h.p(own.backups.planned),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetHealth.layer]));
