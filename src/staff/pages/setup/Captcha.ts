/** How people show that they are people, where, which of them, and how that went of late. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Columns } from "#components/Chart";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Part } from "#components/Record";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { type CaptchaFigures, CaptchaInput, CaptchaKind, CaptchaPlace, CaptchaWho, isService } from "#domain/Captcha";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetCaptcha extends UiHttpApi.QueryService<GetCaptcha>()("staff/GetCaptcha", {
  ...queries,
  group: "setup",
  endpoint: "captcha",
}) {}
class GetCaptchaFigures extends UiHttpApi.QueryService<GetCaptchaFigures>()("staff/GetCaptchaFigures", {
  ...queries,
  group: "setup",
  endpoint: "captchaFigures",
}) {}
class SaveCaptcha extends UiHttpApi.CommandService<SaveCaptcha>()("staff/SaveCaptcha", {
  ...commands,
  group: "setup",
  endpoint: "saveCaptcha",
}) {}

const CaptchaForm = Form.make("CaptchaForm", {
  input: CaptchaInput,
  command: SaveCaptcha,
  args: (payload) => ({ payload }),
  forget: (values) => Struct.omit(values, ["secret"]),
});
const filled = Form.filled(CaptchaInput);

type Checks = Pick<CaptchaFigures["days"][number], "asked" | "passed">;

/** Those who did not show it: they failed, or went. */
const stoppedIn = ({ asked, passed }: Checks): number => Math.max(0, asked - passed);

export const Captcha = Html.component({
  name: "Captcha",
  props: Schema.Struct({ route: StaffRoute.subset(["Captcha"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    captcha: { query: GetCaptcha, args: () => ({}) },
    figures: { query: GetCaptchaFigures, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const own = texts.setup.captcha;
      const places = Option.match(AsyncResult.value(h.queries.figures), {
        onNone: () => [],
        onSome: ({ places: known }) => known,
      });
      const countIn = (place: CaptchaPlace, of: (checks: Checks) => number) =>
        Option.match(
          Array.findFirst(places, (one) => one.place === place),
          { onNone: () => "–", onSome: (one) => format.number(of(one)) },
        );
      return Page(h, {
        props: { title: texts.titles.Captcha },
        view: (page) =>
          h.section.class("stack stack-l").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.captcha, ({ hasSecret, ...captcha }) =>
              CaptchaForm(h, {
                props: { subject: null, initial: filled(captcha) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { kind } = form.whole.value;
                  return fields.form(
                    fields.select(fields.cell("kind"), {
                      label: own.kind,
                      options: Array.map(CaptchaKind.literals, (value) => ({
                        value,
                        label: vocabulary.captchaKind[value],
                      })),
                    }),
                    isService(kind) && fields.text(fields.cell("siteKey"), { label: own.siteKey }),
                    isService(kind) &&
                      fields.secret(fields.cell("secret"), {
                        label: own.secret,
                        isDemanded: true,
                        // The secret of one service is of no use with another.
                        isStored: hasSecret && kind === captcha.kind,
                      }),
                    kind !== "none" &&
                      fields.select(fields.cell("who"), {
                        label: own.who,
                        options: Array.map(CaptchaWho.literals, (value) => ({ value, label: own[value] })),
                      }),
                    kind !== "none" &&
                      Rows(h, words, {
                        rows: CaptchaPlace.literals,
                        key: (place) => place,
                        columns: [
                          {
                            name: own.place,
                            cell: (place) =>
                              fields.member(fields.cell("places"), place, { label: vocabulary.captchaPlace[place] }),
                          },
                          { name: own.asked, isNumber: true, cell: (place) => countIn(place, ({ asked }) => asked) },
                          { name: own.passed, isNumber: true, cell: (place) => countIn(place, ({ passed }) => passed) },
                          { name: own.stopped, isNumber: true, cell: (place) => countIn(place, stoppedIn) },
                        ],
                      }),
                    fields.save(),
                  );
                },
              }),
            ),
            Loaded(h, words, h.queries.figures, ({ days }) => {
              const sum = (of: (checks: Checks) => number) => format.number(Number.sumAll(Array.map(days, of)));
              return Part(
                h,
                { title: own.lately },
                Figures(h, [
                  [own.asked, sum(({ asked }) => asked)],
                  [own.passed, sum(({ passed }) => passed)],
                  [own.stopped, sum(stoppedIn)],
                ]),
                Columns(
                  h,
                  own.stopped,
                  Array.map(days, ({ day, ...checks }) => ({
                    label: format.day(day),
                    value: stoppedIn(checks),
                    written: format.number(stoppedIn(checks)),
                  })),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetCaptcha.layer, GetCaptchaFigures.layer, SaveCaptcha.layer]));
