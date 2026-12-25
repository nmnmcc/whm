/** What the pages about news share: the form in which it is written, and how what it tells of is named. */
import { Array, Option, pipe } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import { beginningOf } from "#components/Prose";
import { Part } from "#components/Record";
import { Day } from "#components/Show";
import type { Wording } from "#components/Words";
import { type AnnouncementInput, NewsReaders, NewsSubject, type NewsSubjectView } from "#domain/Content";
import type { Language } from "#domain/Language";
import type { Page } from "#domain/Page";
import type { PictureView } from "#domain/Pictures";
import { NewsPlace } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { TextTabs } from "../setup/Drafts.ts";
import { newestOf, picturesIn } from "./PictureForm.ts";

export class ListSubjects extends UiHttpApi.QueryService<ListSubjects>()("staff/ListAnnouncementSubjects", {
  ...queries,
  group: "staffContent",
  endpoint: "announcementSubjects",
}) {}

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: { readonly sees: (tag: NewsSubject["_tag"]) => boolean };
}

/** The name of what news tells of, or what it is if it has none or may not be known. */
const nameOf = ({ texts, words }: Pick<Reads, "texts" | "words">, { name, of }: NewsSubjectView) =>
  name === null ? texts.titles[of._tag] : words.translate(name);

const hrefOf = NewsSubject.match({
  Product: ({ id }) => StaffRoute.Product.href({ params: { id } }),
  PriceChange: ({ id }) => StaffRoute.PriceChange.href({ params: { id } }),
  NetworkIssue: ({ id }) => StaffRoute.NetworkIssue.href({ params: { id } }),
});

/** Leads to what news tells of, for those who may see it. */
export const SubjectLink = <M>(h: Html.H<M>, reads: Reads, about: NewsSubjectView) => {
  const name = nameOf(reads, about);
  return reads.visit.sees(about.of._tag) ? h.a.attr("href", hrefOf(about.of)).children(name) : h.span(name);
};

export const isSame = (one: NewsSubject, other: NewsSubject): boolean => one._tag === other._tag && one.id === other.id;

const keyOf = ({ _tag, id }: Pick<NewsSubject, "_tag"> & { readonly id: string }) => `${_tag} ${id}`;

type Written = typeof AnnouncementInput.Encoded;

/** The form for a piece of news, one language at a time, and beside it how the first page shows it. */
export const AnnouncementSheet = <M, End extends ReturnType<Fields<M, Written>["save"]>>(
  h: Html.H<M>,
  { texts, words }: Pick<Reads, "texts" | "words">,
  fields: Fields<M, Written>,
  form: Parameters<typeof TextTabs<M, Written, []>>[3] & { readonly whole: Form.Cell<Written, Written> },
  {
    end,
    language,
    open,
    pictures,
    subjects,
  }: {
    readonly language: Language;
    readonly open: (language: Language) => { readonly href: string };
    readonly subjects: ReadonlyArray<NewsSubjectView>;
    readonly pictures: AsyncResult.AsyncResult<Pick<Page<PictureView>, "entries">, Failure>;
    readonly end: End;
  },
) => {
  const { format, messages } = words;
  const { readers, newsPlace } = messages.vocabulary;
  const { announcements: own, articles } = texts.content;
  const { body, publishedAt, title } = form.whole.value;
  const subject = fields.cell("subject");
  const chosen = subject.value;
  const about = Array.findFirst(subjects, ({ of }) => chosen !== null && keyOf(of) === keyOf(chosen.of));
  const isOut = Option.exists(about, (one) => one.isOut);
  const text = { language, title: title[language] ?? "", body: body[language] ?? "" };
  return fields.beside(
    h.div
      .class("over")
      .children(
        TextTabs(h, words, texts, form, { language, open, cells: [fields.cell("title"), fields.cell("body")] }),
      ),
    h.div.class("form form-sheet").children(
      fields.inLanguage(fields.cell("title"), language, { label: own.title }),
      fields.inLanguage(fields.cell("body"), language, {
        label: own.body,
        hint: articles.bodyHint,
        rows: 10,
        markdown: picturesIn(texts, words, newestOf(pictures)),
      }),
      h.div.class("columns columns-s").children(
        fields.optionalMoment(fields.cell("publishedAt"), {
          label: articles.publishedAt,
          hint: articles.publishedAtHint,
        }),
        fields.select(fields.cell("readers"), {
          label: articles.readers,
          options: Array.map(NewsReaders.literals, (value) => ({ value, label: readers[value] })),
        }),
      ),
      fields.optionalSelect<string>(
        {
          path: subject.path,
          value: chosen === null ? null : keyOf(chosen.of),
          set: (key) =>
            subject.set(
              pipe(
                subjects,
                Array.findFirst(({ of }) => keyOf(of) === key),
                Option.match({
                  onNone: () => null,
                  // What is out already publishes nothing any more.
                  onSome: (one) => ({ of: one.of, isAwaited: !one.isOut && publishedAt === null }),
                }),
              ),
            ),
        },
        {
          label: own.about,
          options: Array.map(subjects, (one) => ({
            value: keyOf(one.of),
            label: Array.join(
              [
                texts.titles[one.of._tag],
                ...(one.name === null ? [] : [words.translate(one.name)]),
                ...(one.day === null ? [] : [format.day(one.day)]),
              ],
              " · ",
            ),
          })),
        },
      ),
      chosen !== null &&
        (chosen.isAwaited || !isOut) &&
        fields.checkbox(
          {
            path: `${subject.path}.isAwaited`,
            value: chosen.isAwaited,
            set: (isAwaited) => subject.set({ ...chosen, isAwaited }),
          },
          { label: own.together[chosen.of._tag] },
        ),
      end,
    ),
    h.div.class("stack stack-l").children(
      (text.title !== "" || text.body !== "") &&
        Part(
          h,
          { title: texts.catalog.products.preview },
          h.div
            .class("as-read")
            .attr("lang", text.language)
            .children(
              h.h3(text.title),
              h.p(beginningOf(text.body)),
              publishedAt !== null && h.p.class("faint small").children(Day(h, words, format.dayOf(publishedAt))),
            ),
        ),
      Part(
        h,
        { title: own.places },
        h.div.class("field").children(
          ...Array.map(NewsPlace.literals, (place) =>
            fields.member(fields.cell("places"), place, {
              label: newsPlace[place],
              about: place === "feed" && form.whole.value.readers !== "everyone" ? own.feedHint : undefined,
              isSwitch: true,
            }),
          ),
        ),
      ),
    ),
  );
};
