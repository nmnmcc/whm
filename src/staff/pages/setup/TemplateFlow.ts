/** The mails that wsctl sends, in the order in which a customer gets them, with the days that the settings say. */
import { Array, Option, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import type { Settings } from "#domain/Settings";
import type { TemplateEntry, TemplateName } from "#domain/Templates";
import type { MailKind } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";

/** One of the mails, and when it is sent. Without a time the settings leave it out. */
type Step = readonly [message: TemplateName, when: string | null];

/** The settings that say when something is sent. */
type Rules = Pick<
  Settings,
  | "closeTicketsAfter"
  | "domainNoticesAfter"
  | "domainNoticesBefore"
  | "overdueNoticeDays"
  | "remindDaysBefore"
  | "suspendAfter"
>;

interface Course {
  readonly name: string;
  readonly kinds: ReadonlyArray<MailKind>;
  readonly steps: ReadonlyArray<Step>;
  /** The section of the settings that says when. */
  readonly rules?: "domains" | "flow" | "support";
}

const coursesOf = ({ format, messages }: Wording, { setup }: StaffTexts, rules: Rules): ReadonlyArray<Course> => {
  const { due, expiry, silent, steps: at } = setup.mails;
  const { mailKind } = messages.vocabulary;
  const around = (say: (offset: string) => string, days: ReadonlyArray<number>) =>
    Array.isReadonlyArrayEmpty(days) ? null : say(format.list(Array.map(days, format.offset)));
  const { closeTicketsAfter, domainNoticesAfter, domainNoticesBefore, overdueNoticeDays, remindDaysBefore } = rules;
  return [
    {
      name: setup.mails.account,
      kinds: ["general", "product"],
      steps: [
        ["VerifyEmail", at.registered],
        ["Welcome", at.verified],
        ["OrderConfirmation", at.ordered],
        ["ServiceWelcome", at.setUp],
        ["CancellationReceived", at.cancelling],
        ["ServiceEnded", at.ended],
      ],
    },
    {
      name: mailKind.invoice,
      kinds: ["invoice", "affiliate"],
      rules: "flow",
      steps: [
        ["InvoiceCreated", at.issued],
        ["InvoiceReminder", around(due, remindDaysBefore === null ? [] : [-remindDaysBefore])],
        ["PaymentFailed", at.declined],
        ["InvoicePaid", at.paid],
        ["InvoiceOverdue", around(due, overdueNoticeDays)],
        ["ServiceSuspended", around(due, Array.fromNullishOr(rules.suspendAfter))],
      ],
    },
    {
      name: mailKind.domain,
      kinds: ["domain"],
      rules: "domains",
      steps: [
        ["DomainRegistered", at.registered],
        [
          "DomainExpiring",
          around(
            expiry,
            Array.map(domainNoticesBefore, (days) => -days),
          ),
        ],
        ["DomainRenewed", at.renewed],
        ["DomainExpired", around(expiry, domainNoticesAfter)],
        ["DomainEnded", at.released],
      ],
    },
    {
      name: mailKind.support,
      kinds: ["support", "network"],
      rules: "support",
      steps: [
        ["TicketOpened", at.received],
        ["TicketReplied", at.answered],
        ["TicketClosed", closeTicketsAfter === null ? null : silent(format.hours(closeTicketsAfter))],
        ["TicketOpinion", at.closed],
      ],
    },
  ];
};

export const TemplateFlow = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rules: Rules,
  entries: ReadonlyArray<TemplateEntry>,
) => {
  const { setup, templates } = texts;
  const own = setup.mails;
  const courses = coursesOf(words, texts, rules);
  const placed = Array.flatMap(courses, ({ steps }) => Array.map(steps, ([message]) => message));
  const linkTo = (message: TemplateName) =>
    h.a.attr("href", StaffRoute.MailTemplate.href({ params: { message } })).children(templates.title[message]);

  const stepOf = ([message, when]: Step) =>
    Option.match(
      Array.findFirst(entries, (entry) => entry.message === message),
      {
        onNone: () => null,
        onSome: ({ behind, disabled, lately, replaced }) => {
          const isOff = disabled || when === null;
          return h.li
            .key(message)
            .class(isOff && "timeline-off")
            .children(
              h.span.class("timeline-day").children(when ?? own.unplanned),
              h.div.children(
                h.strong(linkTo(message)),
                h.div
                  .class("row small faint")
                  .children(
                    h.span(isOff ? setup.isOff : words.format.number(lately.sent)),
                    Array.isReadonlyArrayNonEmpty(behind)
                      ? h.span(own.standing.behind)
                      : Array.isReadonlyArrayNonEmpty(replaced) && h.span(own.isOwn),
                  ),
              ),
            );
        },
      },
    );

  return h.div.class("stack").children(
    ...Array.map(courses, ({ kinds, name, rules: section, steps }) => {
      const others = Array.filter(
        entries,
        ({ kind, message }) => Array.contains(kinds, kind) && !Array.contains(placed, message),
      );
      return h.div
        .key(name)
        .class("card")
        .children(
          Part(
            h,
            {
              title: name,
              more:
                section !== undefined &&
                h.a.attr("href", StaffRoute.Settings.href({ params: { section } })).children(own.dates),
            },
            h.ol
              .class("timeline timeline-wraps")
              .attr("aria-label", name)
              .children(...Array.map(steps, stepOf)),
            h.ul
              .class("row small")
              .attr("aria-label", own.others(name))
              .children(
                ...Array.map(Array.map(others, Struct.get("message")), (message) =>
                  h.li.key(message).children(linkTo(message)),
                ),
              ),
          ),
        );
    }),
  );
};
