/** When customers find the pages closed: what is planned, what they read then, and when it was so before. */
import { Array, DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { SiteClosed } from "#components/SiteClosed";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { SiteClosingInput, type SiteClosingView } from "#domain/SiteClosings";
import { find } from "#domain/Translated";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { GetSettings } from "./Parts.ts";

const group = "setup";

class GetSiteClosings extends UiHttpApi.QueryService<GetSiteClosings>()("staff/GetSiteClosings", {
  ...queries,
  group,
  endpoint: "siteClosings",
}) {}
class SaveSiteClosing extends UiHttpApi.CommandService<SaveSiteClosing>()("staff/SaveSiteClosing", {
  ...commands,
  group,
  endpoint: "saveSiteClosing",
}) {}
class OpenSite extends UiHttpApi.CommandService<OpenSite>()("staff/OpenSite", {
  ...commands,
  group,
  endpoint: "openSite",
}) {}

const OpenButton = Action.make("OpenButton", Schema.Null, { command: OpenSite, args: () => ({}) });
const CloseButton = Action.make("CloseButton", SiteClosingInput, {
  command: SaveSiteClosing,
  args: (payload) => ({ payload }),
});
const SiteClosingForm = Form.make("SiteClosingForm", {
  input: SiteClosingInput,
  command: SaveSiteClosing,
  args: (payload) => ({ payload }),
});

const filled = Form.filled(SiteClosingInput);
const read = Schema.decodeOption(SiteClosingInput);

/** What a new one begins with: customers know a day before. */
const blank: SiteClosingInput = { startsAt: null, endsAt: null, announcedFor: 24, text: {}, url: null };

export const SiteClosing = Html.component({
  name: "SiteClosing",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    closings: { query: GetSiteClosings, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { setup, titles } = texts;
      const own = setup.siteClosing;
      const { format, language, messages } = words;
      const { siteClosing: times } = messages;
      const lasting = ({ endsAt, startsAt }: Pick<SiteClosingView, "endsAt" | "startsAt">) =>
        endsAt === null ? own.untilOpened : format.duration(DateTime.distance(startsAt, endsAt));

      const known = Option.getOrNull(AsyncResult.value(h.queries.closings));

      return Page(h, {
        props: { title: titles.SiteClosing },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              state:
                known === null ? null : known.isClosed ? Status(h, "bad", own.closed) : Status(h, "good", own.open),
              actions: [
                known !== null &&
                  known.next !== null &&
                  OpenButton(h, {
                    props: { subject: null, label: known.isClosed ? own.openNow : own.drop, look: "side" },
                  }),
              ],
            }),
            Loaded(
              h,
              words,
              AsyncResult.all({ closings: h.queries.closings, settings: h.queries.settings }),
              ({ closings: { isClosed, next, past }, settings: { companyEmail, language: usual } }) =>
                h.div.class("stack stack-l").children(
                  next !== null &&
                    Figures(h, [
                      [times.start, Moment(h, words, next.startsAt)],
                      [times.end, next.endsAt === null ? null : Moment(h, words, next.endsAt)],
                      [own.duration, lasting(next)],
                    ]),
                  SiteClosingForm(h, {
                    key: next?.id ?? "new",
                    props: { subject: null, initial: filled(next ?? blank) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form, "pairs");
                      const { cell } = fields;
                      const { endsAt, startsAt, text, url } = form.whole.value;
                      const written = read({ ...form.whole.value, startsAt: null, endsAt: null });
                      return h.div.class("beside").children(
                        fields.sheet(
                          fields.group(
                            "closing",
                            { label: own.title },
                            !isClosed &&
                              fields.optionalMoment(cell("startsAt"), { label: times.start, hint: own.startHint }),
                            fields.optionalMoment(cell("endsAt"), { label: times.end, hint: own.endHint }),
                            fields.integer(cell("announcedFor"), {
                              label: own.announcedFor,
                              hint: "0–720",
                              unit: own.hoursBefore,
                            }),
                            fields.optionalText(cell("url"), { label: own.url, type: "url" }),
                            fields.translated(cell("text"), { label: own.text, rows: 4 }),
                          ),
                          fields.save(),
                        ),
                        h.aside.class("card stack stays").children(
                          h.h2(setup.preview.title),
                          url === null
                            ? SiteClosed(h, words, h.h3(times.title), {
                                startsAt,
                                endsAt,
                                text: find(text, [language, usual]) ?? null,
                                email: companyEmail,
                              })
                            : h.p(url),
                          // It closes them with what is written here, whether that was saved or not.
                          !isClosed &&
                            CloseButton(h, {
                              props: {
                                subject: Option.getOrElse(written, () => blank),
                                label: own.closeNow,
                                look: "bad",
                                isOff: Option.isNone(written),
                                doubt: { question: own.closeQuestion, consequence: own.closeConsequence },
                              },
                            }),
                        ),
                      );
                    },
                  }),
                  Array.isReadonlyArrayNonEmpty(past) &&
                    Part(
                      h,
                      { title: own.log },
                      Rows(h, words, {
                        rows: past,
                        key: ({ id }) => id,
                        columns: [
                          { name: times.start, cell: ({ startsAt }) => Moment(h, words, startsAt) },
                          { name: own.duration, cell: lasting },
                          { name: own.by, cell: ({ by }) => by ?? "" },
                        ],
                      }),
                    ),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSiteClosings.layer, SaveSiteClosing.layer, OpenSite.layer, GetSettings.layer]));
