/** The backups of a website at its panel: which there are, having one made, and going back to one. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { OwnServiceView } from "#domain/Services";
import type { SiteBackupRun } from "#domain/SiteBackups";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf } from "./Address.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { OpenPanel } from "./OpenPanel.ts";
import { GetBackups, SiteBackupsTag } from "./Queries.ts";
import { RestoreForm } from "./RestoreForm.ts";
import { rightsOf } from "./Rights.ts";
import { sizeOf } from "./Used.ts";

class MakeBackup extends UiHttpApi.CommandService<MakeBackup>()("customer/MakeBackup", {
  ...commands,
  group: "services",
  endpoint: "makeBackup",
  invalidates: () => [SiteBackupsTag],
}) {}

const MakeButton = Action.make("MakeBackup", ServiceId, { command: MakeBackup, args: (id) => ({ params: { id } }) });

/** What goes on there, or what has become of the last one. One that was only made is among the others. */
const Standing = <M>(
  h: Html.H<M>,
  { format }: Pick<Wording, "format">,
  { services: { backups: own } }: CustomerTexts,
  { restores, step }: SiteBackupRun,
) => {
  const moment = restores === null ? null : format.moment(restores.madeAt);
  if (step === "making") return Status(h, "warn", own.making);
  if (moment === null) return step === "failed" && Status(h, "bad", own.failed);
  if (step === "failed") return Status(h, "bad", own.restoreFailed(moment));
  return step === "done" ? Status(h, "good", own.restored(moment)) : Status(h, "warn", own.restoring(moment));
};

export const Backups = Html.component({
  name: "Backups",
  props: Schema.Struct({ service: OwnServiceView, chosen: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { backups: { query: GetBackups, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { backups: own, parts, title } = texts.services;
      const { chosen, service } = h.props;
      const { id } = service;
      const rights = rightsOf(visit, service);
      const name = titleOf(words, service);
      const found = Option.getOrNull(AsyncResult.value(h.queries.backups));
      const run = found?.run ?? null;
      const isGoingOn = run !== null && run.endedAt === null;
      const madeAt = (backup: Option.Option<{ readonly madeAt: Parameters<typeof format.moment>[0] }>) =>
        Option.match(backup, { onNone: () => null, onSome: (one) => format.moment(one.madeAt) });
      const restored = Array.findFirst(found?.backups ?? [], (one) => one.id === chosen);
      const making =
        found !== null &&
        found.makes &&
        MakeButton(h, {
          props: { subject: id, label: own.make, look: "main", isOff: isGoingOn, success: own.ordered },
        });
      const opening =
        Array.contains(rights.shortcuts, "backups") &&
        OpenPanel(h, { props: { entrance: { id }, to: "backups", label: own.panel, look: "side" } });

      return Page(h, {
        props: { title: parts.backups, headTitle: title(parts.backups, name), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state: run !== null && Standing(h, words, texts, run),
              actions: [making, opening],
            }),
            service.isWebsite && Tabs(h, words, texts, rights, service, "backups"),
            found !== null &&
              Array.isReadonlyArrayNonEmpty(found.backups) &&
              Figures(h, [
                [own.last, madeAt(Array.head(found.backups))],
                [own.earliest, madeAt(Array.last(found.backups))],
                [own.kept, found.most === null ? null : format.number(found.most)],
              ]),
            h.div
              .class("stack")
              .attr("aria-live", "polite")
              .children(
                AsyncResult.isFailure(h.queries.backups)
                  ? h.p.class("faint").children(own.unknown)
                  : Loaded(h, words, h.queries.backups, ({ backups }) =>
                      Table(h, words, {
                        rows: backups,
                        key: (backup) => backup.id,
                        empty: { text: own.none, add: null },
                        columns: [
                          { name: own.madeAt, cell: (backup) => format.moment(backup.madeAt) },
                          {
                            name: own.contents,
                            cell: (backup) => format.list(Array.map(backup.parts, (part) => own.part[part])),
                          },
                          {
                            name: own.size,
                            isNumber: true,
                            cell: ({ megabytes }) => (megabytes === null ? "–" : sizeOf(words, megabytes)),
                          },
                          {
                            name: null,
                            cell: (backup) =>
                              !isGoingOn &&
                              h.a
                                .attrs({
                                  href: hrefOf(service, "backups", { backup: backup.id }),
                                  "aria-label": messages.common.about(own.restore, format.moment(backup.madeAt)),
                                })
                                .children(own.restore),
                          },
                        ],
                      }),
                    ),
              ),
            Front(h, {
              props: {
                title: isGoingOn || Option.isNone(restored) ? null : own.title(format.moment(restored.value.madeAt)),
                name: "backup",
              },
              slots: {
                form:
                  found !== null &&
                  Option.isSome(restored) &&
                  RestoreForm(h, { key: restored.value.id, props: { service, shelf: found, backup: restored.value } }),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetBackups.layer, MakeBackup.layer]));
