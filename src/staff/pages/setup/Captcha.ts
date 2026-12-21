/** How people show that they are people, where, and which of them. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { CaptchaInput, CaptchaKind, CaptchaPlace, CaptchaWho } from "#domain/Captcha";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetCaptcha extends UiHttpApi.QueryService<GetCaptcha>()("staff/GetCaptcha", {
  ...queries,
  group: "setup",
  endpoint: "captcha",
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

export const Captcha = Html.component({
  name: "Captcha",
  props: Schema.Struct({ route: StaffRoute.subset(["Captcha"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { captcha: { query: GetCaptcha, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const own = texts.setup.captcha;
      return Page(h, {
        props: { title: texts.titles.Captcha },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p.class("faint").children(own.intro),
            Loaded(h, words, h.queries.captcha, ({ hasSecret, ...captcha }) =>
              CaptchaForm(h, {
                props: { subject: null, initial: filled(captcha) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { kind, secret } = form.whole.value;
                  const isService = kind === "hcaptcha" || kind === "turnstile";
                  const said = { work: own.work, hcaptcha: own.service, turnstile: own.service, none: own.none };
                  return fields.form(
                    fields.select(fields.cell("kind"), {
                      label: own.kind,
                      hint: said[kind],
                      options: Array.map(CaptchaKind.literals, (value) => ({
                        value,
                        label: vocabulary.captchaKind[value],
                      })),
                    }),
                    isService && fields.text(fields.cell("siteKey"), { label: own.siteKey, isExpected: true }),
                    isService &&
                      fields.secret(
                        {
                          path: "secret",
                          value: secret,
                          set: (typed) =>
                            typed === undefined
                              ? Struct.omit(form.whole.value, ["secret"])
                              : { ...form.whole.value, secret: typed },
                        },
                        // The secret of one service is of no use with another.
                        { label: own.secret, hint: own.secretHint, isStored: hasSecret && kind === captcha.kind },
                      ),
                    kind !== "none" &&
                      fields.checks(fields.cell("places"), {
                        label: own.places,
                        options: Array.map(CaptchaPlace.literals, (value) => ({
                          value,
                          label: vocabulary.captchaPlace[value],
                        })),
                      }),
                    kind !== "none" &&
                      fields.select(fields.cell("who"), {
                        label: own.who,
                        options: Array.map(CaptchaWho.literals, (value) => ({ value, label: own[value] })),
                      }),
                    fields.submit(common.save),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetCaptcha.layer, SaveCaptcha.layer]));
