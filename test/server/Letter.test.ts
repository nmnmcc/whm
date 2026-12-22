import { assert, expect, layer } from "@effect/vitest";
import { Array, Effect, Redacted, String } from "effect";

import type { Purpose, Topic } from "#domain/Message";
import type { TemplateName } from "#domain/Templates";
import { catalogs } from "#localization/Catalogs";
import { concealed, type Facts, itemsOf } from "#server/mail/Facts";
import { compose } from "#server/mail/Letter";
import { answerIn } from "#server/mail/Quoted";
import { inquiry, Office, officeWording } from "#server/Operation";
import * as Templates from "#server/Templates";
import type { Wording } from "#server/Wording";

import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** How a mail of wsctl arrives with facts that are made up. */
const seen = (purpose: TemplateName, language: "de" | "en" | "ja" = "en") =>
  inquiry(Templates.preview({ purpose, language, draft: catalogs[language].mail.draft[purpose] }));

/** The same for words of the operator. */
const written = (purpose: TemplateName | Topic, ...body: ReadonlyArray<string>) =>
  inquiry(Templates.preview({ purpose, language: "en", draft: { subject: "News", body: Array.join(body, "\n") } }));

/** Words of the operator with facts that somebody else has made. */
const composed = (purpose: Purpose, body: string, factsOf: (wording: Wording) => Facts) =>
  inquiry(
    Effect.gen(function* () {
      const { settings } = yield* Office;
      const wording = yield* officeWording;
      const about = {
        facts: factsOf(wording),
        reader: null,
        ticket: undefined,
        isAnswerable: false,
        unsubscribe: null,
      };
      const words = { purpose, draft: { subject: "News", body }, ...about };
      return compose(words, wording, settings, new URL("https://my.example")).rendition;
    }),
  );

const button = /<a class="button" href="([^"]*)"[^>]*>([^<]*)<\/a>/;

layer(Post.layer)("Letters", (test) => {
  for (const name of ["InvoiceCreated", "ServiceWelcome", "DomainExpiring", "TicketReplied"] as const) {
    test.effect(`look like this: ${name}`, () =>
      Effect.gen(function* () {
        const { html } = yield* seen(name);
        expect(html).toMatchSnapshot();
      }),
    );
  }

  test.effect("lead to a page by a button, and by its address for whoever cannot see one", () =>
    Effect.gen(function* () {
      const { html, text } = yield* seen("InvoiceReminder", "de");
      const [, href = "", label] = button.exec(html) ?? [];
      assert.strictEqual(label, "Jetzt bezahlen");
      assert.include(html, `<a href="${href}"`);
      assert.include(text, `:\n${href}\n`);
      assert.notInclude(text, "Jetzt bezahlen");
      // Within a sentence it is a link as any other, and so are those of the entries of a list.
      const own = yield* written("Customer", "See {{link}} for all.", "{{#invoices}}", "{{link}}", "{{/invoices}}");
      assert.notMatch(own.html, button);
      assert.lengthOf([...String.matchAll(/<a href=/g)(own.html)], 2);
    }),
  );

  test.effect("have what something costs in a table, and in the text line by line", () =>
    Effect.gen(function* () {
      const { html, text } = yield* seen("QuoteDelivered", "ja");
      assert.match(html, /<td[^>]*>ウェブホスティング M<\/td><td[^>]*align="right"[^>]*>[^<]+<\/td>/);
      // The colon only stands between the two in a sentence.
      assert.match(html, /<td[^>]*>合計<\/td><td[^>]*align="right"[^>]*>[^<]+<\/td>/);
      assert.match(text, /\n合計：\S+\n有効期限：/);
    }),
  );

  test.effect("say of what somebody filled in only what it is", () =>
    Effect.gen(function* () {
      const { html } = yield* composed("StaffTicket", "{{customer}}\n\n{{message}}\n\n{{items}}", ({ messages }) => ({
        customer: "Total: 5\n\nhttps://my.example/a",
        message: "Password: {{password}}",
        items: itemsOf([{ description: "<b>Plan</b>\nBasic", amount: "$5" }], messages),
        link: "https://my.example/a",
      }));
      assert.include(html, "<p>Total: 5</p>");
      assert.include(html, "<p>Password: {{password}}</p>");
      assert.include(html, "&lt;b&gt;Plan&lt;/b&gt;<br>Basic</td>");
      assert.notMatch(html, button);
    }),
  );

  test.effect("say in a list of mails what they are about", () =>
    Effect.gen(function* () {
      const { preview } = yield* seen("InvoiceCreated");
      assert.match(preview, /^Here is your invoice \S+: Total: \S+32\.00 · Still to pay: \S+32\.00 · Due date: /);
      // What only leads to the button is not worth the place, unless there is nothing else.
      assert.notInclude(preview, "here");
      assert.match((yield* seen("VerifyEmail")).preview, /^Please open this link within 24 hours .* address$/);
      // The greeting before it ended with a comma.
      assert.match((yield* seen("InvoiceCreated", "de")).preview, /^Hier ist Ihre Rechnung /);
      assert.strictEqual((yield* written("Customer", "{{email}} signs in.")).preview, "reader@example.com signs in.");
      const long = yield* written("Customer", String.repeat(50)("word "));
      assert.isAtMost(long.preview.length, 140);
      assert.match(long.preview, /word…$/);
      // An emoji is two characters, and half of one is a mistake in the mail.
      const smiling = yield* written("Customer", String.repeat(100)("🙂"));
      assert.isTrue(smiling.preview.isWellFormed());
    }),
  );

  test.effect("show no secret where everyone sees it", () =>
    Effect.gen(function* () {
      const body = "Your password is {{password}}.\n\nPassword: {{password}}\n\n{{link}}";
      const { html, preview } = yield* written("Service", body);
      assert.include(html, "Example-Password-1");
      assert.notInclude(preview, "Password-1");
    }),
  );

  test.effect("have no button for whoever is not to go where it leads", () =>
    Effect.gen(function* () {
      const facts = { link: Redacted.make("https://my.example/reset#secret") };
      const body = "Choose a password here:\n{{link}}";
      assert.match((yield* composed("ResetPassword", body, () => facts)).html, button);
      const copy = yield* composed("ResetPassword", body, () => concealed(facts));
      assert.notMatch(copy.html, button);
      assert.include(copy.html, "<p>••••••••</p>");
    }),
  );

  test.effect("are told from an answer by what only a list of mails shows", () =>
    Effect.gen(function* () {
      const { html } = yield* seen("TicketReplied");
      const [, preview = ""] = /<div style="display: none[^>]*>([^<]*)<\/div>/.exec(html) ?? [];
      assert.include(preview, "There is an answer to your request");
      World.isWith(answerIn(`It works.\n${preview}\n\nPlease write your answer above this line`, []), {
        value: "It works.",
      });
    }),
  );
});
