/** The backups of everything: how each was made, those that can be taken, and where they go. */
import { Array, DateTime, Duration, Match, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Download } from "#components/Download";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day, type Mood, Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import {
  BackupPlan,
  type BackupRun,
  type BackupState,
  BackupStep,
  type BackupView,
  type CopyView,
  stateOf,
  Target,
  tookOf,
  troubleIn,
} from "#domain/Backups";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { often } from "../logs/Daily.ts";
import { TroubleText } from "../logs/TroubleText.ts";

const group = "backups";

// Whoever has ordered one sees it begin, and then each step.
class GetBackups extends UiHttpApi.QueryService<GetBackups>()("staff/GetBackups", {
  ...queries,
  group,
  endpoint: "backups",
  refetchInterval: often,
}) {}
class ListBackupRuns extends UiHttpApi.QueryService<ListBackupRuns>()("staff/ListBackupRuns", {
  ...queries,
  group,
  endpoint: "backupRuns",
  refetchInterval: often,
}) {}
/** What lies in the place. That is asked again once another copy is there, and not all the time. */
class ListCopies extends UiHttpApi.QueryService<ListCopies>()("staff/ListCopies", {
  ...queries,
  group,
  endpoint: "copies",
  args: { newest: Schema.NullOr(Schema.String) },
  request: () => ({}),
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
class TryBackupPlace extends UiHttpApi.CommandService<TryBackupPlace>()("staff/TryBackupPlace", {
  ...commands,
  group,
  endpoint: "tryBackupPlace",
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
const TryButton = Action.make("TryButton", Target, { command: TryBackupPlace, args: (payload) => ({ payload }) });
const KeyButton = Action.make("KeyButton", Schema.Null, { command: MakeBackupKey, args: () => ({}) });
const CopyButton = Action.make("CopyButton", Schema.Null, { command: MakeCopy, args: () => ({}) });

type Values = typeof BackupPlan.Encoded;
type Kind = Target["_tag"] | "None";

const planOf = Form.filled(BackupPlan);
/** Where they would go, once enough is filled in. */
const targetIn = Schema.decodeOption(Target);

/** What each kind of place starts with when somebody chooses it. */
const blank = (kind: Kind, storeId: string): Values["target"] =>
  Match.value(kind).pipe(
    Match.when("None", () => null),
    Match.when("Sftp", () => ({ _tag: "Sftp" as const, host: "", port: 22, user: "", directory: "", hostKey: "" })),
    Match.when("Bucket", () => ({ _tag: "Bucket" as const, storeId })),
    Match.exhaustive,
  );

const moods = { verified: "good", failed: "bad", going_on: "info", broken_off: "bad" } as const satisfies Readonly<
  Record<BackupState, Mood>
>;

/** The line by which an SFTP server knows wsctl. */
const ServerKey = Html.component({
  name: "ServerKey",
  props: Schema.Struct({ publicKey: Schema.NullOr(Schema.String) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const own = h.reads.texts.setup.backups;
      const { publicKey } = h.props;
      return h.section.class("stack").children(
        h.div.class("row-apart").children(
          h.h3(own.publicKey),
          KeyButton(h, {
            props: {
              subject: null,
              label: publicKey === null ? own.makeKey : own.newKey,
              look: "text",
              ...(publicKey === null ? {} : { doubt: { question: own.newKey, consequence: own.newKeyConsequence } }),
            },
          }),
        ),
        h.p.class("faint small").children(publicKey === null ? own.noKey : own.keyHint),
        publicKey !== null && Copyable(h, { props: { text: publicKey } }),
      );
    },
  })
  .pipe(Component.provide([MakeBackupKey.layer]));

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** Where the backups go and for how long they stay. The place can be tried before it is saved. */
const PlanInFront = Html.component({
  name: "PlanInFront",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    plan: { query: GetBackups, args: () => ({}) },
    files: { query: ListStores, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "do" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.backups;

      const trialPart = (subject: Target) =>
        h.section
          .class("stack")
          .children(
            h.div
              .class("row-apart")
              .children(
                h.h3(own.trial),
                TryButton(h, { props: { subject, label: own.tryPlace, look: "text", success: own.works } }),
              ),
            h.p.class("faint small").children(own.trialOf),
          );

      return Loaded(h, words, h.queries.plan, (plan) =>
        Loaded(h, words, h.queries.files, ({ stores }) =>
          PlanForm(h, {
            props: { subject: null, initial: planOf(plan) },
            onEmit: { Sent: () => Message.Saved() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const paired = (...short: ReadonlyArray<Form.Drawn<typeof Message.Type>>) =>
                h.div.class("form-pairs").children(h.div.class("stack").children(short));
              const target = fields.cell("target");
              const chosen = Option.getOrNull(Option.flatMap(Option.fromNullOr(target.value), targetIn));
              return fields.form(
                fields.radios(
                  {
                    path: "target._tag",
                    value: target.value === null ? "None" : target.value._tag,
                    set: (kind: Kind) =>
                      target.set(
                        blank(
                          kind,
                          Option.getOrElse(
                            Option.map(Array.head(stores), ({ id }) => id),
                            () => "",
                          ),
                        ),
                      ),
                  },
                  {
                    label: own.place,
                    options: [
                      { value: "None", label: own.nowhere },
                      { value: "Sftp", label: own.sftp },
                      { value: "Bucket", label: own.inBucket },
                    ],
                  },
                ),
                ...(target.value === null
                  ? []
                  : Match.valueTags(target.value, {
                      Sftp: (sftp) => {
                        const at = <K extends keyof typeof sftp>(key: K) => Form.at({ ...target, value: sftp }, key);
                        return [
                          paired(
                            fields.text(at("host"), { label: own.host }),
                            fields.integer(at("port"), { label: own.port }),
                            fields.text(at("user"), { label: own.user, autocomplete: "off" }),
                            fields.text(at("directory"), { label: own.directory, hint: own.directoryHint }),
                          ),
                          fields.text(at("hostKey"), { label: own.hostKey, hint: own.hostKeyHint }),
                        ];
                      },
                      Bucket: (bucket) => [
                        fields.select(Form.at({ ...target, value: bucket }, "storeId"), {
                          label: own.bucket,
                          hint: own.bucketHint,
                          options: Array.map(stores, ({ id, name }) => ({ value: id, label: name })),
                        }),
                      ],
                    })),
                paired(
                  fields.integer(fields.cell("keepDays"), { label: own.keepDays }),
                  fields.optionalDay(fields.cell("restoredOn"), { label: own.restoredOn }),
                ),
                target.value?._tag === "Sftp" && ServerKey(h, { props: { publicKey: plan.publicKey } }),
                chosen !== null && trialPart(chosen),
                h.p.class("faint small").children(own.holds),
                fields.finish(words.messages.common.save, StaffRoute.Backups.href()),
              );
            },
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([GetBackups.layer, ListStores.layer, PlanBackups.layer, TryBackupPlace.layer, Close.layer]));

/** One line of the list: how it was made, or a file from before that was kept, and the file if it is there. */
interface Line {
  readonly name: string;
  readonly madeAt: BackupRun["startedAt"];
  readonly run: BackupRun | null;
  readonly copy: CopyView | null;
}

const linesOf = (
  { entries, isLast }: { readonly entries: ReadonlyArray<BackupRun>; readonly isLast: boolean },
  copies: ReadonlyArray<CopyView>,
): ReadonlyArray<Line> => [
  ...Array.map(entries, (run) => ({
    name: run.name,
    madeAt: run.startedAt,
    run,
    copy: Option.getOrNull(Array.findFirst(copies, ({ name }) => name === run.name)),
  })),
  // Another installation, or this one before it was set up anew, has made them.
  ...(isLast
    ? Array.flatMap(copies, (copy) =>
        Array.some(entries, ({ name }) => name === copy.name)
          ? []
          : [{ name: copy.name, madeAt: copy.madeAt, run: null, copy }],
      )
    : []),
];

export const Backups = Html.component({
  name: "Backups",
  props: Schema.Struct({ route: StaffRoute.subset(["Backups"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    plan: { query: GetBackups, args: () => ({}) },
    runs: { query: ListBackupRuns, args: ({ props: { route } }) => ({ query: Struct.pick(route.search, ["before"]) }) },
    copies: {
      query: ListCopies,
      args: ({ queries: { runs } }) =>
        AsyncResult.isSuccess(runs)
          ? {
              newest: Option.getOrNull(
                Option.map(
                  Array.findFirst(runs.value.entries, (run) => stateOf(run) === "verified"),
                  ({ name }) => name,
                ),
              ),
            }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.backups;
      const { format } = words;
      const { before, do: front } = h.props.route.search;
      const settings = StaffRoute.Backups.href({ search: { do: "settings" } });

      const lasted = (took: number) => format.duration(Duration.millis(took));
      const sized = (bytes: number | null | undefined) =>
        bytes === null || bytes === undefined ? null : format.fileSize(bytes);
      const keptUntil = ({ keepDays }: BackupView, { madeAt }: Line) =>
        Day(h, words, format.dayOf(DateTime.add(madeAt, { days: keepDays })));

      /** The steps of one that failed, up to the one that did, and what was answered then. */
      const broken = (run: BackupRun) => {
        const { attachmentBytes, databaseBytes, steps, writtenBytes } = run;
        const trouble = troubleIn(steps);
        const amounts: Readonly<Record<BackupStep, string | null>> = {
          dump: sized(databaseBytes),
          connect: null,
          write:
            writtenBytes === null || databaseBytes === null || attachmentBytes === null
              ? null
              : own.written(format.fileSize(writtenBytes), format.fileSize(databaseBytes + attachmentBytes)),
          verify: null,
        };
        return Beside(
          h,
          [
            trouble !== null &&
              Part(h, { title: own.answer }, h.div.class("card").children(TroubleText(h, { texts, words }, trouble))),
          ],
          Part(
            h,
            { title: own.tried },
            Table(h, words, {
              rows: BackupStep.literals,
              key: (step) => step,
              columns: [
                { name: own.stepName, cell: (step) => own.step[step] },
                {
                  name: own.result,
                  cell: (step) =>
                    Option.match(
                      Array.findFirst(steps, (taken) => taken.step === step),
                      {
                        onNone: () => Status(h, "quiet", own.skipped),
                        onSome: (taken) =>
                          taken.trouble === null ? Status(h, "good", own.done) : Status(h, "bad", own.state.failed),
                      },
                    ),
                },
                { name: own.size, isNumber: true, cell: (step) => amounts[step] },
                {
                  name: own.took,
                  isNumber: true,
                  cell: (step) =>
                    Option.getOrNull(
                      Option.map(
                        Array.findFirst(steps, (taken) => taken.step === step),
                        ({ took }) => lasted(took),
                      ),
                    ),
                },
              ],
            }),
          ),
        );
      };

      return Page(h, {
        props: { title: titles.Backups },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Loaded(h, words, h.queries.plan, (plan) =>
              Loaded(h, words, h.queries.runs, (runs) => {
                const copies = Option.getOrElse(AsyncResult.value(h.queries.copies), (): ReadonlyArray<CopyView> => []);
                const lines = linesOf(runs, copies);
                const latest = before === undefined ? Option.getOrNull(Array.head(runs.entries)) : null;
                const state = latest === null ? null : stateOf(latest);
                const failed = latest !== null && state === "failed" ? latest : null;
                return h.div.class("stack stack-l").children(
                  Head(h, {
                    title: page.title(h.h1),
                    state: state === null ? null : Status(h, moods[state], own.state[state]),
                    actions: [
                      plan.target !== null &&
                        CopyButton(h, {
                          props: {
                            subject: null,
                            label: failed === null ? own.makeBackup : words.messages.common.retry,
                            look: "main",
                            success: own.ordered,
                          },
                        }),
                      LinkButton(h, {
                        label: titles.Settings,
                        icon: "settings",
                        look: plan.target === null ? "main" : "side",
                        href: settings,
                      }),
                    ],
                  }),
                  plan.target !== null &&
                    Figures(h, [
                      [own.last, plan.madeAt === null ? null : Moment(h, words, plan.madeAt)],
                      failed === null
                        ? [own.next, plan.nextAt === null ? null : Moment(h, words, plan.nextAt)]
                        : [own.tried, Moment(h, words, failed.startedAt)],
                      [
                        own.attempts,
                        plan.failures === 0 ? null : h.span.class("late").children(format.number(plan.failures)),
                      ],
                      [own.place, plan.place],
                      [own.keeps, format.days(plan.keepDays)],
                      [
                        own.held,
                        Array.isReadonlyArrayNonEmpty(copies)
                          ? format.fileSize(Array.reduce(copies, 0, (sum, { size }) => sum + size))
                          : null,
                      ],
                      [own.restoredOn, plan.restoredOn === null ? null : Day(h, words, plan.restoredOn)],
                    ]),
                  failed !== null && broken(failed),
                  // The place itself may not answer, while what is known of the copies is here.
                  AsyncResult.isFailure(h.queries.copies) && Loaded(h, words, h.queries.copies, () => h.span()),
                  Table(h, words, {
                    rows: lines,
                    key: ({ name }) => name,
                    empty: {
                      text: own.noBackups,
                      add: plan.target === null ? { label: own.settings, href: settings } : null,
                    },
                    columns: [
                      { name: own.made, cell: ({ madeAt }) => Moment(h, words, madeAt) },
                      {
                        name: texts.logs.calls.result,
                        isShort: true,
                        cell: ({ run }) => {
                          if (run === null) return null;
                          const became = stateOf(run);
                          return Status(h, moods[became], own.state[became]);
                        },
                      },
                      { name: own.version, cell: ({ run }) => run?.version ?? null },
                      { name: own.database, isNumber: true, cell: ({ run }) => sized(run?.databaseBytes) },
                      { name: own.attachments, isNumber: true, cell: ({ run }) => sized(run?.attachmentBytes) },
                      { name: own.size, isNumber: true, cell: ({ copy }) => sized(copy?.size) },
                      {
                        name: own.took,
                        isNumber: true,
                        cell: ({ run }) => (run === null || run.isGoingOn ? null : lasted(tookOf(run.steps))),
                      },
                      { name: own.keptUntil, cell: (line) => (line.copy === null ? null : keptUntil(plan, line)) },
                      {
                        name: null,
                        cell: ({ copy }) =>
                          copy === null
                            ? null
                            : Download(h, {
                                key: copy.name,
                                props: {
                                  label: own.download,
                                  href: addressIn(visit.site, addresses.backups.copy({ params: { name: copy.name } })),
                                  isPlain: true,
                                  description: copy.name,
                                },
                              }),
                      },
                    ],
                  }),
                  Pager(h, words, before, nextOf(runs), (search) => StaffRoute.Backups.href({ search })),
                );
              }),
            ),
            Front(h, {
              props: { title: front === undefined ? null : own.settings, name: "do" },
              slots: { form: front === undefined ? null : PlanInFront(h, { props: {} }) },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetBackups.layer, ListBackupRuns.layer, ListCopies.layer, MakeCopy.layer]));
