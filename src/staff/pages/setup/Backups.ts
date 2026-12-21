/** Where the backups of everything go each day, for how long they stay, and the backups that are there. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Match, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { BackupPlan, type BackupView, type Target } from "#domain/Backups";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "backups";

class GetBackups extends UiHttpApi.QueryService<GetBackups>()("staff/GetBackups", {
  ...queries,
  group,
  endpoint: "backups",
}) {}
class ListCopies extends UiHttpApi.QueryService<ListCopies>()("staff/ListCopies", {
  ...queries,
  group,
  endpoint: "copies",
}) {}
class ListStores extends UiHttpApi.QueryService<ListStores>()("staff/ListStores", {
  ...queries,
  group: "stores",
  endpoint: "files",
}) {}
class PlanBackups extends UiHttpApi.CommandService<PlanBackups>()("staff/PlanBackups", {
  ...commands,
  group,
  endpoint: "planBackups",
}) {}
class MakeBackupKey extends UiHttpApi.CommandService<MakeBackupKey>()("staff/MakeBackupKey", {
  ...commands,
  group,
  endpoint: "makeBackupKey",
}) {}
class MakeCopy extends UiHttpApi.CommandService<MakeCopy>()("staff/MakeCopy", {
  ...commands,
  group,
  endpoint: "makeCopy",
}) {}

const PlanForm = Form.make("PlanForm", { input: BackupPlan, command: PlanBackups, args: (payload) => ({ payload }) });
const KeyButton = Action.make("KeyButton", Schema.Null, { command: MakeBackupKey, args: () => ({}) });
const CopyButton = Action.make("CopyButton", Schema.Null, { command: MakeCopy, args: () => ({}) });

type Values = typeof BackupPlan.Encoded;
type Kind = Target["_tag"] | "None";

const planOf = Form.filled(BackupPlan);

/** What each kind of place starts with when somebody chooses it. */
const blank = (kind: Kind, storeId: string): Values["target"] =>
  Match.value(kind).pipe(
    Match.when("None", () => null),
    Match.when("Sftp", () => ({ _tag: "Sftp" as const, host: "", port: 22, user: "", directory: "", hostKey: "" })),
    Match.when("Bucket", () => ({ _tag: "Bucket" as const, storeId })),
    Match.exhaustive,
  );

export const Backups = Html.component({
  name: "Backups",
  props: Schema.Struct({ route: StaffRoute.subset(["Backups"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    plan: { query: GetBackups, args: () => ({}) },
    copies: { query: ListCopies, args: () => ({}) },
    files: { query: ListStores, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.backups;
      const { format, messages } = words;

      const keyPart = ({ publicKey }: BackupView) =>
        h.div.class("stack").children(
          publicKey === null
            ? h.p.class("faint").children(own.noKey)
            : [h.p.class("faint").children(own.keyHint), Copyable(h, { props: { text: publicKey } })],
          KeyButton(h, {
            props: {
              subject: null,
              label: publicKey === null ? own.makeKey : own.newKey,
              look: "usual",
              ...(publicKey === null
                ? {}
                : { doubt: { question: own.newKeyQuestion, consequence: own.newKeyConsequence } }),
            },
          }),
        );

      return Page(h, {
        props: { title: titles.Backups },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: setup.hub.about.Backups }),
            Loaded(h, words, h.queries.plan, (plan) =>
              Loaded(h, words, h.queries.files, ({ stores }) =>
                Part(
                  h,
                  { title: own.where },
                  PlanForm(h, {
                    props: { subject: null, initial: planOf(plan) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const target = fields.cell("target");
                      const first = Array.head(stores);
                      return fields.form(
                        fields.select(
                          {
                            path: "target._tag",
                            value: target.value === null ? "None" : target.value._tag,
                            set: (kind: Kind) => target.set(blank(kind, first._tag === "Some" ? first.value.id : "")),
                          },
                          {
                            label: own.kind,
                            options: [
                              { value: "None", label: own.nowhere },
                              { value: "Sftp", label: own.sftp },
                              { value: "Bucket", label: own.inBucket },
                            ],
                          },
                        ),
                        target.value !== null &&
                          Match.valueTags(target.value, {
                            Sftp: (sftp) => {
                              const at = <K extends keyof typeof sftp>(key: K) =>
                                Form.at({ ...target, value: sftp }, key);
                              return h.div
                                .class("stack")
                                .children(
                                  fields.text(at("host"), { label: own.host }),
                                  fields.integer(at("port"), { label: own.port }),
                                  fields.text(at("user"), { label: own.user, autocomplete: "off" }),
                                  fields.text(at("directory"), { label: own.directory, hint: own.directoryHint }),
                                  fields.text(at("hostKey"), { label: own.hostKey, hint: own.hostKeyHint }),
                                  keyPart(plan),
                                );
                            },
                            Bucket: (bucket) =>
                              fields.select(Form.at({ ...target, value: bucket }, "storeId"), {
                                label: own.bucket,
                                hint: own.bucketHint,
                                options: Array.map(stores, ({ id, name }) => ({ value: id, label: name })),
                              }),
                          }),
                        fields.integer(fields.cell("keepDays"), { label: own.keepDays, hint: own.keepDaysHint }),
                        h.p.class("faint").children(own.trial),
                        fields.submit(messages.common.save),
                      );
                    },
                  }),
                ),
              ),
            ),
            Loaded(h, words, h.queries.plan, ({ target }) =>
              h.div.class("stack stack-l").children(
                target !== null &&
                  Part(
                    h,
                    {
                      title: own.backups,
                      more: CopyButton(h, {
                        props: { subject: null, label: own.makeBackup, look: "usual", success: own.ordered },
                      }),
                    },
                    h.p.class("faint").children(own.holds),
                    Loaded(h, words, h.queries.copies, (copies) =>
                      copies.length === 0
                        ? Empty(h, { icon: "backup", text: own.noBackups })
                        : Table(h, words, {
                            rows: copies,
                            key: ({ name }) => name,
                            columns: [
                              { name: own.made, cell: ({ madeAt }) => Moment(h, words, madeAt) },
                              { name: own.size, isNumber: true, cell: ({ size }) => format.fileSize(size) },
                              {
                                name: null,
                                cell: ({ name }) =>
                                  LinkButton(h, {
                                    label: own.download,
                                    icon: "download",
                                    color: "text",
                                    href: addressIn(visit.site, addresses.backups.copy({ params: { name } })),
                                  })
                                    .attr("rel", "external")
                                    .attr("aria-description", name),
                              },
                            ],
                          }),
                    ),
                  ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetBackups.layer,
      ListCopies.layer,
      ListStores.layer,
      PlanBackups.layer,
      MakeBackupKey.layer,
      MakeCopy.layer,
    ]),
  );
