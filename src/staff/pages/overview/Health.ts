/** How wsctl is: the work that has failed, the systems that it depends on, and what it runs on. */
import { Array, Option, Schema, String, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkIconButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { checks, type CheckName, type Finding, Health as State } from "#domain/Health";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { FailedWork } from "../logs/FailedWork.ts";
import { findingsIn, GetHealth } from "./Findings.ts";
import { NewRelease } from "./NewRelease.ts";
import { Systems } from "./Systems.ts";

class CheckSystems extends UiHttpApi.CommandService<CheckSystems>()("staff/CheckSystems", {
  ...commands,
  group: "overview",
  endpoint: "checkSystems",
}) {}

const CheckButton = Action.make("CheckButton", Schema.Null, {
  command: CheckSystems,
  needs: "settings.change",
  args: () => ({}),
});

/** The same as the file has, for whoever asks somebody else what is wrong. */
const written = Schema.encodeOption(Schema.fromJsonString(Schema.toCodecJson(State), { space: 2 }));

/** What the tables above say already. */
const isAbove = (check: CheckName) =>
  Array.contains(["ServerSilent", "SystemSilent", "HookFailing", "WorkFailed"], check);

/** As much of a commit as people tell it by. */
const shortCommit = String.takeLeft(9);

/** A line about something of this installation: what was found there, or that it is well, with a number to it. */
interface Line {
  readonly key: string;
  readonly name: string;
  /** Nothing, if there is nothing that could be wrong with it. */
  readonly state: "bad" | "good" | null;
  readonly text: string | null;
  /** Where one sees more, or does something about it. */
  readonly place: { readonly href: string; readonly label: string } | null;
  readonly at: NonNullable<typeof State.Type.vitals.dailyWork> | null;
}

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
      const { search } = h.props.route;
      const said = findingsIn(texts, words);

      const linesOf = ({ findings, fine, program, vitals }: State): ReadonlyArray<Line> => {
        const { backups, dailyWork, disk, lastUpdate } = vitals;
        const values: Partial<Record<CheckName, string | null>> = {
          DiskFull: disk === null ? null : own.ofDisk(format.fileSize(disk.free), format.fileSize(disk.size)),
          JobsWaiting: own.waiting(format.count(vitals.jobs)),
        };
        const moments: Partial<Record<CheckName, Line["at"]>> = {
          DailyWorkLate: dailyWork,
          BackupLate: backups?.madeAt ?? null,
        };
        const foundAt = (finding: Finding): Pick<Line, "place" | "text"> => {
          const { place, text } = said(finding);
          return {
            text,
            place: place === null || !visit.sees(place.tag) ? null : { href: place.href, label: titles[place.tag] },
          };
        };
        const looked = Array.flatMap(checks, (check): ReadonlyArray<Line> => {
          if (isAbove(check)) return [];
          const line = { name: own.check[check], at: moments[check] ?? null };
          const found = Array.filter(findings, ({ _tag }) => _tag === check);
          if (Array.isReadonlyArrayNonEmpty(found)) {
            return Array.map(found, (finding, index) => ({
              ...line,
              ...foundAt(finding),
              key: `${check}:${index}`,
              state: "bad",
            }));
          }
          return Array.contains(fine, check)
            ? [{ ...line, key: check, state: "good", text: values[check] ?? null, place: null }]
            : [];
        });
        const told = (name: string, text: string | null, more: Partial<Pick<Line, "at" | "place">> = {}): Line => ({
          key: name,
          name,
          state: null,
          text,
          place: null,
          at: null,
          ...more,
        });
        const toBackups = { href: StaffRoute.Backups.href(), label: own.planBackups };
        return [
          ...Array.filter(looked, ({ state }) => state === "bad"),
          ...Array.filter(looked, ({ state }) => state === "good"),
          ...(backups === null
            ? [told(own.check.BackupLate, own.noBackup, { place: visit.sees("Backups") ? toBackups : null })]
            : []),
          told("PostgreSQL", own.sized(program.database, format.fileSize(vitals.databaseBytes))),
          told(own.attachments, own.files(format.count(vitals.attachments), format.fileSize(vitals.attachmentBytes))),
          told(
            "wsctl",
            program.commit === null ? program.version : own.sized(program.version, shortCommit(program.commit)),
          ),
          told(own.engine, program.engine),
          ...(lastUpdate === null
            ? []
            : [
                told(own.lastUpdate, own.fromTo(lastUpdate.from, lastUpdate.to), { at: lastUpdate.at }),
                told(own.backupBefore, lastUpdate.backup),
              ]),
        ];
      };

      const valueOf = ({ place, text }: Line) =>
        place === null ? text : h.div.children(text, " ", h.a.attr("href", place.href).children(place.label));

      return Page(h, {
        props: { title: titles.Health },
        view: (page) =>
          h.section.class("stack-l stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                CheckButton(h, { props: { subject: null, label: own.checkAgain, success: own.checked } }),
                LinkIconButton(h, {
                  label: own.download,
                  icon: "download",
                  href: addressIn(visit.site, addresses.overview.health()),
                }).attrs({ rel: "external", download: "health.json" }),
              ],
            }),
            NewRelease(h, { props: {} }),
            FailedWork(h, { props: Struct.pick(search, ["before"]) }),
            Systems(h, { props: {} }),
            Loaded(h, words, h.queries.health, (health) =>
              Part(
                h,
                {
                  title: own.vitals,
                  more: Option.match(written(health), {
                    onNone: () => null,
                    onSome: (text) => Copyable(h, { props: { text, label: own.copy } }),
                  }),
                },
                Table(h, words, {
                  rows: linesOf(health),
                  key: ({ key }) => key,
                  empty: { add: null },
                  columns: [
                    { name: own.part, cell: ({ name }) => name },
                    {
                      name: texts.setup.state,
                      cell: ({ state }) =>
                        state === null ? null : Status(h, state, state === "good" ? own.fine : own.wrong),
                    },
                    { name: own.value, cell: valueOf },
                    { name: own.lastTime, cell: ({ at }) => at && Moment(h, words, at) },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetHealth.layer, CheckSystems.layer]));
