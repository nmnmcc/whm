/** What goes out by itself: reports and exports as a mail, when, and to whom. */
import { Array, DateTime, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { Breaking, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { DispatchView, Rhythm, type Timing } from "#domain/Dispatches";
import { DispatchId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { type Reads, writtenIn } from "./ReportTable.ts";

const of = { ...commands, group: "reports" } as const;

export class ListDispatches extends UiHttpApi.QueryService<ListDispatches>()("staff/ListDispatches", {
  ...queries,
  group: "reports",
  endpoint: "dispatches",
}) {}
class SwitchDispatch extends UiHttpApi.CommandService<SwitchDispatch>()("staff/SwitchDispatch", {
  ...of,
  endpoint: "switchDispatch",
}) {}
class SendDispatch extends UiHttpApi.CommandService<SendDispatch>()("staff/SendDispatch", {
  ...of,
  endpoint: "sendDispatch",
}) {}
class RemoveDispatch extends UiHttpApi.CommandService<RemoveDispatch>()("staff/RemoveDispatch", {
  ...of,
  endpoint: "removeDispatch",
}) {}

export const needs = "settings.change";

/** When it goes out, in one line. The hour is that of the operator. */
export const scheduleOf = (reads: Pick<Reads, "texts" | "words">, { hour, rhythm }: Timing): string => {
  const { sending: own } = reads.texts.reports;
  const { format } = reads.words;
  const at = format.hour(hour);
  return Rhythm.match(rhythm, {
    Daily: () => own.daily(at),
    Weekly: ({ weekday }) => own.weekly(writtenIn(reads)({ _tag: "Weekday", value: weekday }), at),
    Monthly: ({ day }) => own.monthly(format.number(day), at),
    Quarterly: () => own.quarterly(at),
  });
};

const Menu = More.make("Menu", DispatchId, {
  send: More.doing({ command: SendDispatch, args: (id: DispatchId) => ({ params: { id } }), needs }),
  pause: More.doing({
    command: SwitchDispatch,
    args: (id: DispatchId) => ({ params: { id }, payload: { enabled: false } }),
    needs,
  }),
  resume: More.doing({
    command: SwitchDispatch,
    args: (id: DispatchId) => ({ params: { id }, payload: { enabled: true } }),
    needs,
  }),
  remove: More.doing({
    command: RemoveDispatch,
    args: (id: DispatchId) => ({ params: { id } }),
    needs: "settings.delete",
  }),
});

export const Dispatches = Html.component({
  name: "Dispatches",
  props: Schema.Struct({ dispatches: Schema.Array(DispatchView) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { report, reports } = texts;
      const { sending: own } = reports;

      const zone = visit.site.timeZone;
      const isElsewhere = DateTime.zoneToString(format.here(words.openedAt).zone) !== DateTime.zoneToString(zone);

      const contents = ({ exports, reports: names }: DispatchView) => [
        ...Array.map(names, (name) => ({
          title: report.report[name].title,
          href: StaffRoute.Report.href({ params: { name } }),
        })),
        ...Array.map(exports, ({ id, name }) => ({ title: name, href: StaffRoute.Export.href({ params: { id } }) })),
      ];

      return Rights(h, {
        props: { granted: visit.session?.permissions ?? [], usual: needs },
        view: () =>
          Part(
            h,
            { title: own.title },
            Table(h, words, {
              rows: h.props.dispatches,
              key: ({ id }) => id,
              empty: { add: null },
              columns: [
                {
                  name: own.what,
                  cell: (dispatch) =>
                    h.ul
                      .class("stack stack-s")
                      .children(
                        ...Array.map(contents(dispatch), ({ href, title }) =>
                          h.li.key(href).children(h.a.attr("href", href).children(title)),
                        ),
                      ),
                },
                {
                  name: own.when,
                  cell: (dispatch) =>
                    h.div.children(
                      scheduleOf(h.reads, dispatch),
                      h.div
                        .class("faint small")
                        .children({ ...messages.common.spans.names, ...own.periods }[dispatch.period]),
                      // The other columns tell the time of whoever reads.
                      isElsewhere && h.div.class("faint small").children(DateTime.zoneToString(zone)),
                    ),
                },
                {
                  name: own.recipients,
                  cell: ({ addresses, colleagues }) =>
                    h.ul
                      .class("stack stack-s")
                      .children(
                        ...Array.map(colleagues, ({ id, isReached, name }) =>
                          h.li.key(id).children(name, !isReached && h.div.class("late small").children(own.unreached)),
                        ),
                        ...Array.map(addresses, (address) => h.li.key(address).children(Breaking(h, address))),
                      ),
                },
                {
                  name: own.next,
                  isShort: true,
                  cell: ({ nextAt }) => (nextAt === null ? Status(h, "quiet", own.paused) : Moment(h, words, nextAt)),
                },
                {
                  name: own.last,
                  isShort: true,
                  cell: ({ sentAt }) => (sentAt === null ? own.never : Moment(h, words, sentAt)),
                },
                {
                  name: null,
                  isBeside: true,
                  cell: (dispatch) => {
                    const what = format.list(Array.map(contents(dispatch), ({ title }) => title));
                    return Menu(h, {
                      key: dispatch.id,
                      props: {
                        subject: dispatch.id,
                        label: what,
                        entries: [
                          visit.may(needs) && {
                            label: messages.common.edit,
                            icon: "edit",
                            href: StaffRoute.Reports.href({ search: { form: dispatch.id } }),
                          },
                          { name: "send", label: own.send, icon: "send", success: own.sent },
                          dispatch.enabled
                            ? { name: "pause", label: own.pause, icon: "pause" }
                            : { name: "resume", label: own.resume, icon: "play" },
                          {
                            name: "remove",
                            label: messages.common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: own.question(what), consequence: own.consequence },
                          },
                        ],
                      },
                    });
                  },
                },
              ],
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([SwitchDispatch.layer, SendDispatch.layer, RemoveDispatch.layer]));
