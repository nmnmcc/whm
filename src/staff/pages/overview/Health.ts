/** What is not well with this installation, and what it runs on. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { Health as State } from "#domain/Health";
import { addressIn } from "#domain/Site";

import { addresses } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { findingsIn, GetHealth } from "./Findings.ts";
import { NewRelease } from "./NewRelease.ts";

/** The same as the file has, for whoever asks somebody else what is wrong. */
const written = Schema.encodeOption(Schema.fromJsonString(Schema.toCodecJson(State), { space: 2 }));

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
            Loaded(h, words, h.queries.health, (health) => {
              const { findings, fine, program, vitals } = health;
              const { backups, dailyWork, disk, lastUpdate } = vitals;
              return h.div.class("stack-l stack").children(
                h.div.class("row").children(
                  Option.match(written(health), {
                    onNone: () => null,
                    onSome: (text) => Copyable(h, { props: { text, label: own.copy } }),
                  }),
                  LinkButton(h, {
                    label: own.download,
                    icon: "download",
                    color: "outlined",
                    href: addressIn(visit.site, addresses.overview.health()),
                  }).attrs({ rel: "external", download: "health.json" }),
                ),
                Array.isReadonlyArrayEmpty(findings)
                  ? h.p.class("notice").children(own.well)
                  : h.ul.class("stack").children(
                      ...Array.map(findings, (finding, index) => {
                        const { place, text } = said(finding);
                        return h.li
                          .key(`${index}`)
                          .class("notice notice-bad")
                          .children(
                            text,
                            place !== null &&
                              visit.sees(place.tag) && [" ", h.a.attr("href", place.href).children(titles[place.tag])],
                          );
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
                    ["wsctl", program.version],
                    [own.commit, program.commit === null ? null : h.code(program.commit)],
                    [own.engine, program.engine],
                    ["PostgreSQL", program.database],
                    [own.dailyWork, dailyWork === null ? own.noDailyWork : Moment(h, words, dailyWork)],
                    [own.database, format.fileSize(vitals.databaseBytes)],
                    [
                      own.attachments,
                      own.files(format.count(vitals.attachments), format.fileSize(vitals.attachmentBytes)),
                    ],
                    [
                      own.disk,
                      disk === null ? null : own.ofDisk(format.fileSize(disk.free), format.fileSize(disk.size)),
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
                    [
                      own.lastUpdate,
                      lastUpdate === null
                        ? null
                        : h.span(Moment(h, words, lastUpdate.at), " ", own.fromTo(lastUpdate.from, lastUpdate.to)),
                    ],
                    [own.backupBefore, lastUpdate === null ? null : h.code(lastUpdate.backup)],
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
