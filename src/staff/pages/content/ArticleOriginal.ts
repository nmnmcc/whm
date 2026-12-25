/** The text of an article in the language from which the others are translated, beside how readers will see it. */
import { Function, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Look } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Prose } from "#components/Prose";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import type { Ready } from "#components/Writing";
import { ArticleTextInput } from "#domain/ArticleTexts";
import { type ArticleRecord, ArticleSettings, type CategoryRecord } from "#domain/Content";
import { ArticleId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { searchFields } from "../../SearchFields.ts";
import { readersIn } from "./ArticleFields.ts";
import { InLanguage, textIn, WriteArticle } from "./ArticleTranslation.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export class SettleArticle extends UiHttpApi.CommandService<SettleArticle>()("staff/EditArticleSettings", {
  ...commands,
  group: "staffContent",
  endpoint: "editArticleSettings",
}) {}

const TextForm = Form.about("TextForm", InLanguage, {
  input: Schema.Struct(Struct.pick(ArticleTextInput.fields, ["title", "body"])),
  command: WriteArticle,
  args: (payload, params) => ({ params, payload }),
});

const SettingsForm = Form.about("SettingsForm", ArticleId, {
  input: ArticleSettings,
  command: SettleArticle,
  args: (payload, id) => ({ params: { id }, payload }),
});
const settingsOf = Form.filled(ArticleSettings);

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

export const OriginalText = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  {
    article,
    language,
    look,
    ready,
    success,
  }: {
    readonly article: ArticleRecord;
    readonly language: Language;
    /** What can be put into the text. */
    readonly ready: ReadonlyArray<Ready>;
    readonly success: string | undefined;
    readonly look: Look;
  },
) => {
  const { announcements, articles: own } = texts.content;
  return TextForm(h, {
    key: language,
    props: {
      subject: { id: article.id, language },
      initial: Struct.pick(textIn(article, language), ["title", "body"]),
      ...(success === undefined ? {} : { success }),
    },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const { body, title } = form.whole.value;
      return fields.beside(
        h.div.class("form form-sheet").children(
          fields.text(fields.cell("title"), { label: announcements.title }),
          fields.writing(fields.cell("body"), {
            label: own.body,
            hint: own.bodyHint,
            rows: 14,
            isOwn: true,
            lang: language,
            ready,
          }),
          fields.save(look),
        ),
        Part(
          h,
          { title: texts.catalog.products.preview },
          h.div.class("as-read").attr("lang", language).children(h.h3(title), Prose(h, body)),
        ),
      );
    },
  });
};

/** Where an article stands, who reads it, and from when on. */
export const ArticleSettingsPart = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  article: ArticleRecord,
  categories: ReadonlyArray<CategoryRecord>,
) => {
  const { articles: own, categories: sections } = texts.content;
  return Part(
    h,
    { title: own.settings },
    SettingsForm(h, {
      props: { subject: article.id, initial: settingsOf(article) },
      view: (form) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          h.div.class("columns columns-s").children(
            fields.select(fields.cell("categoryId"), {
              label: own.category,
              options: choicesOf(placesOf(words, categories)),
            }),
            fields.select(fields.cell("readers"), { label: own.readers, options: readersIn(words) }),
            fields.series(
              fields.cell("tags"),
              { show: Function.identity, read: Function.identity },
              { label: own.tags, hint: own.tagsHint },
            ),
            fields.optionalMoment(fields.cell("publishedAt"), {
              label: own.publishedAt,
              hint: own.publishedAtHint,
            }),
            fields.integer(fields.cell("position"), { label: sections.position }),
          ),
          searchFields(fields, texts.catalog, fields.cell("searchTexts")),
          fields.save("side"),
        );
      },
    }),
  );
};
