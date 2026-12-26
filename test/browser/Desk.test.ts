/** What staff do with lists and records, all day long. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Order, Schedule, Schema, String, Struct } from "effect";
import type { Locator } from "playwright-core";
import type { BrowserContext } from "playwright-core";

import { colleagueEmail, hanako, joao, lena, staffEmail } from "#demo/Sample";
import * as CalendarDate from "#domain/CalendarDate";
import { CustomerId, DepartmentId } from "#domain/Ids";
import { block } from "#domain/Redaction";

import { failedSetup, placedOrder, refused } from "./failing.ts";
import { Installation } from "./installation.ts";
import {
  asked,
  browsers,
  cutOff,
  entryIn,
  listenTo,
  narrow,
  obstacles,
  opened,
  questionsFor,
  settled,
  signIn,
  visitor,
  wide,
} from "./person.ts";
import { at, Office, firstOf, look, send, boxOf, services } from "./walk.ts";

const HeardPin = Schema.Struct({ pin: Schema.String });
const Departments = Schema.NonEmptyArray(Schema.Struct({ id: DepartmentId }));

/** Somebody without an account writes, whom staff have on the telephone. */
const writeTicket = Effect.fnUntraced(function* (office: BrowserContext, subject: string, email: string) {
  const [desk] = yield* asked(() => office.request.get(at("/api/staff/departments"))).pipe(
    Effect.flatMap((found) => asked(() => found.json())),
    Effect.flatMap(Schema.decodeUnknownEffect(Departments)),
  );
  yield* asked(() =>
    office.request.post(at("/api/staff/tickets"), {
      headers: { "sec-fetch-site": "same-origin" },
      multipart: {
        input: `{
          "departmentId": "${desk.id}",
          "subject": "${subject}",
          "message": "The password is sesame, and the PIN is 4711.",
          "name": "Bo",
          "email": "${email}",
          "language": "en",
          "priority": "medium",
          "answers": {}
        }`,
      },
    }),
  );
});

const collator = new Intl.Collator("en");
const inEnglish = Order.make<string>((self, that) => {
  const result = collator.compare(self, that);
  return result < 0 ? -1 : result > 0 ? 1 : 0;
});

/** Whether a button is there, and cannot be pressed. */
const isOff = (button: Locator) => asked(() => button.getAttribute("aria-disabled"));

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The pages for staff", (it) => {
  it.effect("keep the field for an answer in view, and change a ticket where it says what it is", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const sent = Array.empty<string>();
      page.on("request", (request) => {
        if (request.method() === "PATCH") sent.push(request.method());
      });
      yield* asked(() => page.goto(at("/admin/tickets?status=pending&as=table"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Umlaute im Domainnamen" }).click());
      const field = page.getByRole("region", { name: "Write" }).getByRole("textbox");
      const isInView = Effect.map(
        asked(() => field.boundingBox()),
        (box) => box !== null && box.y > 0 && box.y + box.height <= wide.height,
      );
      const write = Effect.fnUntraced(function* (message: string) {
        yield* asked(() => field.focus());
        yield* asked(() => page.getByRole("radio", { name: "Internal note" }).click());
        yield* asked(() => field.fill(message));
        yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
        yield* asked(() => page.getByRole("log").getByText(String.takeRight(10)(message)).waitFor());
      });

      yield* asked(() => field.waitFor());
      yield* Effect.forEach(Array.range(1, 7), (number) =>
        write(`${String.repeat(20)(`A long note about it.\n\n`)}Note no. ${number}`),
      );
      assert.isTrue(yield* isInView);

      sent.length = 0;
      const priority = page.getByRole("combobox", { name: "Priority" });
      yield* asked(() => priority.selectOption({ label: "Low" }));
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => page.getByText("Undone").first().waitFor());
      assert.deepStrictEqual(sent, ["PATCH", "PATCH"]);

      // What is written is kept, so nobody is asked whether to leave it.
      const projects = page.getByRole("link", { name: "Projects", exact: true }).first();
      yield* asked(() => field.fill("Not done yet"));
      yield* asked(() => projects.click());
      yield* asked(() => page.waitForURL("**/admin/projects"));
      yield* asked(() => page.goBack());
      yield* asked(() => field.waitFor());
      assert.strictEqual(yield* asked(() => field.inputValue()), "Not done yet");

      // A form in front of the page goes alone, and what is written behind it stays.
      yield* asked(() => page.locator("main .head").getByRole("button").last().click());
      yield* asked(() => entryIn(page, "Edit subject").click());
      const subject = page.getByRole("textbox", { name: "Subject" });
      const question = page.getByRole("alertdialog", { name: "Discard changes" });
      yield* asked(() => subject.fill("Another subject"));
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => question.getByRole("button", { name: "Discard" }).click());
      // What closes is there until it has faded out.
      yield* asked(() => question.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => subject.count()), 0);
      assert.strictEqual(yield* asked(() => field.inputValue()), "Not done yet");

      // The time of the draft can be that of an earlier text, so it says nothing of this one.
      const { id } = yield* firstOf(yield* Office, "tickets?search=Umlaute");
      yield* asked(() => page.request.get(at(`/api/staff/tickets/${id}/drafts`)).then((answer) => answer.text())).pipe(
        Effect.repeat({ until: String.includes("Not done yet"), schedule: Schedule.spaced("200 millis"), times: 50 }),
      );
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => field.inputValue()), "Not done yet");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "take an answer back from the next page, go on with a colleague's, and hear of what they wrote meanwhile",
    () =>
      Effect.gen(function* () {
        const page = yield* opened(yield* Office);
        yield* asked(() => page.setViewportSize(wide));
        const problems = listenTo(page);
        const { url } = yield* Installation;
        const colleague = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
        yield* signIn(colleague, url, "staff", colleagueEmail);
        const { id } = yield* firstOf(yield* Office, "tickets?search=Neue+Startseite");
        const theirs = `/api/staff/tickets/${id}`;
        const headers = { "sec-fetch-site": "same-origin" };

        const write = page.getByRole("region", { name: "Write" });
        const field = write.getByRole("textbox").first();
        const press = (name: string) => asked(() => write.getByRole("button", { name, exact: true }).click());
        yield* asked(() => page.goto(at(`/admin/tickets/${id}`), { waitUntil: "networkidle" }));
        yield* asked(() => field.fill("We begin on Monday."));
        yield* press("Send and close");
        // It stands there already, as does what becomes of the ticket.
        yield* asked(() => page.locator("main .head").getByText("Closed").waitFor());
        yield* asked(() => page.getByRole("button", { name: "Internal note" }).waitFor());
        assert.strictEqual(yield* asked(() => field.count()), 0);
        yield* asked(() => page.getByRole("link", { name: "Projects", exact: true }).first().click());
        yield* asked(() => page.waitForURL("**/admin/projects"));
        yield* asked(() => page.locator(".toasts").getByRole("button", { name: "Undo" }).click());
        yield* asked(() => page.waitForURL(`**/admin/tickets/${id}`));
        yield* asked(() => field.waitFor());
        assert.strictEqual(yield* asked(() => field.inputValue()), "We begin on Monday.");

        yield* asked(() =>
          colleague.request.put(at(`${theirs}/draft`), {
            headers,
            data: { message: "A draft comes on Friday.", internal: false, note: "" },
          }),
        );
        yield* asked(() => colleague.request.put(at(`${theirs}/presence`), { headers }));
        // The page asks every few seconds who else is there.
        yield* asked(() => page.getByText("Grace Hopper is writing").waitFor());
        yield* asked(() => page.getByRole("button", { name: /^Take over/ }).click());
        yield* asked(() => page.getByText("Grace Hopper is writing").waitFor({ state: "detached" }));
        assert.strictEqual(yield* asked(() => field.inputValue()), "We begin on Monday.\n\nA draft comes on Friday.");

        yield* asked(() =>
          colleague.request.post(at(`${theirs}/replies`), {
            headers,
            multipart: { input: '{ "message": "They have changed their mind.", "internal": true }' },
          }),
        );
        yield* press("Send");
        yield* asked(() => page.getByText(/^Not sent, new message/).waitFor());
        yield* asked(() => page.getByRole("heading", { name: "New messages" }).waitFor());
        yield* asked(() => page.getByText("They have changed their mind.").waitFor());
        assert.deepStrictEqual(yield* obstacles(page), []);
        yield* asked(() => page.setViewportSize(narrow));
        assert.deepStrictEqual(yield* cutOff(page), []);
        yield* press("Save as note");
        yield* asked(() => page.getByRole("heading", { name: "New messages" }).waitFor({ state: "detached" }));
        yield* asked(() => page.getByRole("log").getByText("A draft comes on Friday.").waitFor());
        assert.strictEqual(yield* asked(() => field.inputValue()), "");
        // The one refusal that was asked for is all that went wrong.
        assert.deepStrictEqual(
          Array.filter(problems, (problem) => !String.includes("409")(problem)),
          [],
        );
      }).pipe(Effect.scoped),
  );

  it.effect("put a canned reply and an article where the cursor is, once they have seen what it is", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const { id } = yield* firstOf(yield* Office, "tickets?search=Umlaute");
      const write = page.getByRole("region", { name: "Write" });
      const field = write.getByRole("textbox").first();
      const dialog = page.getByRole("dialog");
      const search = dialog.getByRole("combobox");
      const press = (name: string) => asked(() => write.getByRole("button", { name, exact: true }).click());
      yield* asked(() => page.goto(at(`/admin/tickets/${id}`), { waitUntil: "networkidle" }));

      // What somebody has begun there is not what this is about.
      yield* asked(() => write.getByRole("radio", { name: "Reply" }).click());
      yield* asked(() => field.fill(""));
      yield* press("Canned replies");
      yield* asked(() => page.keyboard.type("umlaut"));
      yield* asked(() => dialog.getByRole("heading", { name: "Domains with umlauts" }).waitFor());
      assert.deepStrictEqual(yield* asked(() => dialog.locator("mark").allTextContents()), [
        "Lena Schmidt",
        "töchter.de",
      ]);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => dialog.waitFor({ state: "detached" }));
      yield* asked(() => page.keyboard.type("Bye"));
      const answer = yield* asked(() => field.inputValue());
      assert.match(answer, /^Guten Tag Lena Schmidt,\n\nja, töchter\.de kann .* derselbe\.Bye$/);

      // What is found stands in the list, and the keys go through it.
      yield* press("Help articles");
      yield* asked(() => search.fill("Domain"));
      const second = dialog.getByRole("option").nth(1);
      yield* asked(() => second.waitFor());
      yield* settled(page);
      const name = yield* asked(() => second.locator(".palette-name").textContent());
      yield* asked(() => search.press("ArrowDown"));
      yield* asked(() => dialog.getByRole("heading", { name: name ?? "" }).waitFor());
      yield* asked(() => dialog.getByRole("button", { name: "Insert" }).click());
      yield* asked(() => dialog.waitFor({ state: "detached" }));
      const linked = yield* asked(() => field.inputValue());
      assert.isTrue(String.startsWith(`${answer}[${name ?? ""}](`)(linked), linked);

      // Escape leaves the text as it is, and Enter does not send it where nothing is found.
      yield* press("Help articles");
      yield* asked(() => search.fill("zzzz"));
      yield* asked(() => dialog.getByText("Nothing found").waitFor());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => dialog.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => field.inputValue()), linked);

      const sent = yield* asked(() => {
        const request = page.waitForRequest((each) => String.endsWith(`/tickets/${id}/sending`)(each.url()));
        return write
          .getByRole("button", { name: "Send", exact: true })
          .click()
          .then(() => request);
      });
      assert.match(sent.postData() ?? "", /"canned":\["[\da-f-]+"\]/);
      yield* asked(() => page.locator(".toasts").getByRole("button", { name: "Undo" }).click());
      yield* asked(() => field.waitFor());
      assert.deepStrictEqual(problems, []);
    }),
  );

  it.effect("show what a ticket has led to, and make one of two of which they choose the one that stays", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/tickets?search=Alte+Fassung&as=table"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Alte Fassung einer Seite" }).first().click());
      const related = page
        .locator("section", { has: page.getByRole("heading", { name: "Related", exact: true }) })
        .last();
      const front = page.locator("dialog[open]");
      yield* asked(() => related.getByRole("button", { name: "New", exact: true }).click());
      yield* asked(() => entryIn(page, "New billable item").click());
      yield* asked(() => front.getByRole("textbox", { name: "Description" }).fill("Copy of a page"));
      yield* asked(() => front.getByRole("textbox", { name: "Unit price" }).fill("12"));
      yield* asked(() => front.getByRole("textbox", { name: "Quantity" }).fill("2"));
      // The customer would be asked first, and pays a tax on top.
      yield* asked(() => front.getByText("Proposal of €28.56").waitFor());
      yield* asked(() => front.locator("label", { hasText: "Bill after the customer has accepted" }).click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => related.getByRole("link", { name: "2 × Copy of a page" }).waitFor());

      yield* asked(() => page.locator("main .head").getByRole("button").last().click());
      yield* asked(() => entryIn(page, "Merge tickets").click());
      // What else the customer has open is offered before anybody types.
      yield* asked(() => front.getByRole("combobox", { name: "Other ticket" }).press("ArrowDown"));
      yield* asked(() => page.getByRole("option", { name: "Neue Startseite" }).click());
      yield* asked(() => front.locator("label", { hasText: "Neue Startseite" }).last().click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Merge" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Neue Startseite" }).waitFor());
      yield* asked(() => related.getByRole("link", { name: "2 × Copy of a page" }).waitFor());
      yield* asked(() => page.getByText("Former numbers").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("begin a project from a ticket with the tasks of a list, and bill its price once it is done", () =>
    Effect.gen(function* () {
      const staff = yield* Office;
      const page = yield* opened(staff);
      const problems = listenTo(page);
      const about = page.locator("main");
      yield* asked(() => page.goto(at("/admin/task-lists"), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByRole("link", { name: "New task list" }).click());
      yield* asked(() => about.getByRole("textbox", { name: "Name", exact: true }).fill("Move of a website"));
      yield* asked(() =>
        about.getByRole("combobox", { name: "Linked product" }).selectOption({ label: "Site migration, €49.00" }),
      );
      yield* asked(() => about.getByRole("combobox", { name: "Billing" }).selectOption({ label: "Fixed price" }));
      yield* asked(() => about.getByRole("button", { name: "Add task" }).click());
      const [titles, days, holders] = [
        about.getByRole("textbox", { name: "Task" }),
        about.getByRole("textbox", { name: "Working days" }),
        about.locator(".task-row").getByRole("combobox", { name: "Responsible" }),
      ];
      yield* asked(() => titles.first().fill("Copy the files"));
      yield* asked(() => days.first().fill("0"));
      yield* asked(() => titles.last().fill("Switch the domain"));
      yield* asked(() => days.last().fill("2"));
      yield* asked(() => holders.last().selectOption({ label: "Ada" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => about.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.waitForURL(/edit=[\da-f-]{36}$/u));
      yield* asked(() => about.getByRole("heading", { name: "Move of a website" }).waitFor());

      const { id } = yield* firstOf(staff, "tickets?search=Rechnungen+an+meine");
      yield* asked(() => page.goto(at(`/admin/tickets/${id}`), { waitUntil: "networkidle" }));
      const related = page
        .locator("section", { has: page.getByRole("heading", { name: "Related", exact: true }) })
        .last();
      yield* asked(() => related.getByRole("button", { name: "New", exact: true }).click());
      yield* asked(() => entryIn(page, "New project").click());

      // It is for whoever asked, whom nobody can change there.
      yield* asked(() => about.locator("output", { hasText: "Lena Schmidt" }).waitFor());
      assert.strictEqual(yield* asked(() => about.getByRole("combobox", { name: "Customer" }).count()), 0);
      yield* asked(() =>
        about.getByRole("combobox", { name: "Task list" }).selectOption({ label: "Move of a website, 2 tasks" }),
      );
      yield* asked(() => about.getByLabel("Start", { exact: true }).fill("2027-02-05"));
      yield* asked(() => about.getByRole("textbox", { name: "Task" }).last().fill("Switch both domains"));
      const due = about.locator('.task-row input[type="date"]');
      const written = Effect.forEach([0, 1], (row) => asked(() => due.nth(row).inputValue()));
      // The fifth is a Friday, and the company is closed on Sundays.
      assert.deepStrictEqual(yield* written, ["2027-02-05", "2027-02-08"]);
      // It costs what the product of the list does.
      assert.strictEqual(yield* asked(() => about.getByRole("textbox", { name: "Price" }).inputValue()), "49.00");
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => about.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.waitForURL(/\/projects\/[\da-f-]{36}$/u));
      yield* asked(() => about.getByRole("link", { name: "Switch both domains" }).waitFor());

      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => about.getByRole("combobox", { name: "Status" }).selectOption({ label: "Done" }));
      yield* asked(() => page.getByRole("button", { name: "Undo" }).waitFor());
      yield* asked(() => about.getByRole("link", { name: "History" }).click());
      yield* asked(() => page.getByText(/^Billed the project .* for €49\.00$/u).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("work on a project: time its tasks, tick them off, write a note, and change how it stands in place", () =>
    Effect.gen(function* () {
      const staff = yield* Office;
      const page = yield* opened(staff);
      const problems = listenTo(page);
      const about = page.locator("main");
      yield* asked(() => page.goto(at("/admin/projects/new"), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByRole("textbox", { name: "Title" }).fill("A new menu"));
      yield* asked(() => about.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.waitForURL(/\/projects\/[\da-f-]{36}$/u));
      const front = page.locator("dialog[open]");
      const add = Effect.fnUntraced(function* (title: string) {
        yield* asked(() => page.locator("main .head").getByRole("link", { name: "Add task" }).click());
        yield* asked(() => front.getByRole("textbox", { name: "Task" }).fill(title));
        yield* asked(() => front.getByRole("button", { name: "Save" }).click());
        yield* asked(() => about.getByRole("link", { name: title }).waitFor());
      });
      yield* add("Draw it");
      yield* add("Build it");

      // Whoever begins with something else has ended the first.
      const lineOf = (title: string) => about.getByRole("row", { name: title });
      const start = (title: string) => lineOf(title).getByRole("button", { name: "Start timer" });
      const stop = (title: string) => lineOf(title).getByRole("button", { name: "Stop timer" });
      yield* asked(() => start("Draw it").click());
      yield* asked(() => stop("Draw it").waitFor());
      yield* asked(() => start("Build it").click());
      yield* asked(() => stop("Build it").waitFor());
      yield* asked(() => start("Draw it").waitFor());
      yield* asked(() => stop("Build it").click());
      yield* asked(() => start("Build it").waitFor());

      yield* asked(() => lineOf("Draw it").getByRole("checkbox").check());
      yield* asked(() => start("Draw it").waitFor({ state: "detached" }));

      const due = about.getByLabel("Due", { exact: true });
      yield* asked(() => due.fill("2020-01-01"));
      yield* asked(() => due.blur());
      yield* asked(() => about.getByText("Due before it begins").waitFor());
      yield* asked(() => due.fill("2030-03-01"));
      // What was told before waits below, where nobody can press it, so only one can be taken back.
      const undo = page
        .locator(".toast:not([data-limited])", { hasText: "Saved" })
        .getByRole("button", { name: "Undo" });
      yield* asked(() => undo.waitFor());
      assert.strictEqual(yield* asked(() => page.getByRole("button", { name: "Undo" }).count()), 1);
      yield* asked(() => undo.click());
      yield* asked(() => page.getByText("Undone").first().waitFor());
      const left = yield* asked(() => due.inputValue()).pipe(
        Effect.repeat({ until: String.isEmpty, schedule: Schedule.spaced("200 millis"), times: 50 }),
      );
      assert.strictEqual(left, "");

      yield* asked(() => about.locator("textarea").fill("The colours are not decided."));
      yield* asked(() =>
        about
          .locator('input[type="file"]')
          .setInputFiles({ name: "colours.txt", mimeType: "text/plain", buffer: Buffer.from("Red") }),
      );
      yield* asked(() => about.locator(".composer").getByRole("button", { name: "Save" }).click());
      const note = about.getByRole("log").getByRole("listitem").filter({ hasText: "The colours are not decided." });
      yield* asked(() => note.getByRole("link", { name: "colours.txt" }).waitFor());

      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("find what is due on all projects, tick it off and time it there, and keep the list as a view", () =>
    Effect.gen(function* () {
      const staff = yield* Office;
      const page = yield* opened(staff);
      const problems = listenTo(page);
      const about = page.locator("main");
      const front = page.locator("dialog[open]");
      yield* asked(() => page.goto(at("/admin/projects/new"), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByRole("textbox", { name: "Title" }).fill("Winter catalogue"));
      yield* asked(() => about.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.waitForURL(/\/projects\/[\da-f-]{36}$/u));
      for (const title of ["Choose the pictures", "Print the catalogue"]) {
        yield* asked(() => page.locator("main .head").getByRole("link", { name: "Add task" }).click());
        yield* asked(() => front.getByRole("textbox", { name: "Task" }).fill(title));
        yield* asked(() => front.getByRole("button", { name: "Save" }).click());
        yield* asked(() => about.getByRole("link", { name: title }).waitFor());
      }

      yield* asked(() => page.goto(at("/admin/projects"), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByRole("searchbox").fill("catalogue"));
      yield* asked(() => page.waitForURL(/search=catalogue/u));
      const line = about.getByRole("row", { name: "Winter catalogue" });
      yield* asked(() => line.getByText("0 / 2").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);

      const lists = about.getByRole("navigation", { name: "Lists" });
      yield* asked(() => lists.getByRole("link", { name: "Tasks" }).click());
      yield* asked(() => page.waitForURL(/\/projects\/tasks$/u));
      yield* asked(() => about.getByRole("searchbox").fill("catalogue"));
      const taskOf = (title: string) => about.getByRole("row", { name: title });
      yield* asked(() => taskOf("Print the catalogue").getByRole("button", { name: "Start timer" }).click());
      yield* asked(() => taskOf("Print the catalogue").getByRole("button", { name: "Stop timer" }).click());
      yield* asked(() => taskOf("Print the catalogue").getByRole("button", { name: "Start timer" }).waitFor());
      yield* asked(() => taskOf("Choose the pictures").getByRole("checkbox").check());
      yield* asked(() => taskOf("Choose the pictures").waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* obstacles(page), []);

      yield* asked(() => about.getByRole("link", { name: "Save current view" }).click());
      yield* asked(() => front.getByRole("textbox", { name: "Name" }).fill("Catalogue"));
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      const view = about.getByRole("link", { name: "Catalogue 1" });
      yield* asked(() => view.waitFor());

      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.goto(at("/admin/projects?search=catalogue"), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByText("1 / 2").waitFor());
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("enter time by its length or by the clock, and bill what is chargeable", () =>
    Effect.gen(function* () {
      const staff = yield* Office;
      const page = yield* opened(staff);
      const problems = listenTo(page);
      const about = page.locator("main");
      const front = page.locator("dialog[open]");
      const { id: customer } = yield* firstOf(staff, "customers?search=Lena");
      yield* asked(() => page.goto(at(`/admin/projects/new?customer=${customer}`), { waitUntil: "networkidle" }));
      yield* asked(() => about.getByRole("textbox", { name: "Title" }).fill("A newsletter"));
      yield* asked(() => about.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.waitForURL(/\/projects\/[\da-f-]{36}$/u));
      yield* asked(() => about.getByRole("link", { name: "Time", exact: true }).click());
      const begin = asked(() => about.getByRole("link", { name: "Enter time" }).click());
      const save = asked(() => front.getByRole("button", { name: "Save" }).click());

      yield* begin;
      const duration = front.getByRole("textbox", { name: "Duration" });
      yield* asked(() => duration.fill("25:00"));
      yield* save;
      yield* asked(() => front.getByText("One day at most").waitFor());
      yield* asked(() => duration.fill("75 min"));
      yield* asked(() => front.getByRole("textbox", { name: "What was done" }).fill("Wrote the first one"));
      yield* asked(() => front.getByText("112.50").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* save;
      const written = about.getByRole("row", { name: "Wrote the first one" });
      yield* asked(() => written.getByText("1:15").waitFor());

      yield* begin;
      yield* asked(() => front.locator("label", { hasText: "Start and end" }).click());
      yield* asked(() => front.getByLabel("Began").fill("2026-01-05T09:00"));
      yield* asked(() => front.getByLabel("End", { exact: true }).fill("2026-01-05T09:30"));
      yield* asked(() => front.getByRole("textbox", { name: "What was done" }).fill("Mended what we had broken"));
      yield* asked(() => front.getByRole("checkbox", { name: "Chargeable" }).uncheck());
      yield* save;
      const mended = about.getByRole("row", { name: "Mended what we had broken" });
      yield* asked(() => mended.getByText("Free of charge").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));

      const status = about.getByRole("combobox", { name: "Status" });
      yield* asked(() => status.selectOption({ label: "Not billed" }));
      yield* asked(() => mended.waitFor({ state: "detached" }));
      yield* asked(() => status.selectOption({ label: "All" }));
      yield* asked(() => mended.waitFor());

      yield* asked(() => about.getByRole("link", { name: "Bill", exact: true }).click());
      yield* asked(() => front.getByText("1 billable item").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      // The hours cost 112.50, and the customer pays 19% of tax on them.
      yield* asked(() => front.getByRole("button", { name: "Bill €133.88" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => about.getByRole("link", { name: "Time", exact: true }).click());
      yield* asked(() => written.getByRole("link", { name: "Billed" }).waitFor());
      yield* asked(() => mended.getByRole("link", { name: "Edit" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("hand a ticket over with a note, say who has to do with it, and know the keys of its menu", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/tickets?search=Neue+Startseite&as=table"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Neue Startseite" }).first().click());
      const front = page.locator("dialog[open]");
      const menu = page.locator("main .head").getByRole("button").last();
      const press = (key: string) => asked(() => page.keyboard.press(key));

      yield* asked(() => page.getByRole("link", { name: "Hand over" }).click());
      const people = front.getByRole("radiogroup", { name: "Assigned to" });
      yield* asked(() => people.getByRole("row", { name: "Grace Hopper" }).locator("label").click());
      yield* asked(() => front.getByRole("textbox", { name: "Note" }).fill("They want to see a draft."));
      yield* asked(() => front.locator("label", { hasText: "Watch" }).click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Hand over" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => page.getByText("They want to see a draft.").first().waitFor());

      yield* asked(() => menu.click());
      yield* asked(() => entryIn(page, "Participants").click());
      yield* asked(() => front.getByRole("button", { name: "Add address" }).click());
      yield* asked(() => front.getByRole("textbox", { name: "E-mail address" }).last().fill("books@example.com"));
      yield* asked(() => front.getByText("2 of 20").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));

      // The key of a page goes before what the same key does elsewhere, and says nothing while somebody types.
      yield* press("p");
      yield* asked(() => page.locator("main .head").getByText("Pinned").waitFor());
      yield* press("m");
      yield* asked(() => front.getByRole("heading", { name: "Merge tickets" }).waitFor());
      yield* press("Escape");
      yield* asked(() => front.waitFor({ state: "detached" }));
      // Of two keys that belong together the page hears none.
      yield* press("n");
      yield* press("b");
      yield* asked(() => page.waitForURL("**/admin/notes**"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("see how a closed ticket went, keep it as a document, and open it again", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const subject = "Rechnungen an meine Kanzlei";
      yield* asked(() =>
        page.goto(at(`/admin/tickets?status=closed&as=table&search=${encodeURIComponent(subject)}`), {
          waitUntil: "networkidle",
        }),
      );
      yield* asked(() => page.getByRole("link", { name: subject }).first().click());
      const main = page.locator("main");
      yield* asked(() => main.getByText("5 / 5", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* asked(() => main.locator(".timeline li > span").allInnerTexts()), [
        "Opened",
        "First reply",
        "Closed",
        "Rated",
      ]);
      assert.deepStrictEqual(yield* obstacles(page), []);

      const pdf = main.getByRole("link", { name: "Open as PDF" });
      const [file] = yield* asked(() => Promise.all([page.waitForEvent("download"), pdf.click()]));
      assert.match(file.suggestedFilename(), /\.pdf$/u);

      yield* asked(() => main.getByRole("button", { name: "Reopen" }).click());
      yield* asked(() => main.getByRole("button", { name: "Close ticket" }).waitFor());
      yield* asked(() => main.getByText("5 / 5", { exact: true }).waitFor({ state: "detached" }));
      yield* settled(page);
      yield* asked(() => main.getByRole("button", { name: "Close ticket" }).click());
      yield* asked(() => main.getByRole("button", { name: "Reopen" }).waitFor());
      yield* settled(page);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("answer tickets one after the other beside the list of them", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const subjects = ["How long is the queue", "How short is the queue"] as const;
      yield* Effect.forEach(subjects, (subject) => writeTicket(office, subject, "bo@queue.example"));
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const list = "/admin/tickets?status=any&search=queue";
      const rows = page.locator(".pane-list tbody tr");
      const entry = page.locator(".pane-entry");
      const shows = (name: string) => asked(() => entry.getByRole("heading", { name, exact: true }).waitFor());
      const press = (key: string) => asked(() => page.keyboard.press(key));

      // The last message is on top, and it is the one that they see first.
      yield* asked(() => page.goto(at(list), { waitUntil: "networkidle" }));
      yield* shows(subjects[1]);
      yield* asked(() => page.waitForURL(/[?&]open=/u));
      assert.strictEqual(yield* asked(() => rows.count()), 2);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* press("j");
      yield* shows(subjects[0]);
      yield* press("k");
      yield* shows(subjects[1]);
      yield* press("j");
      yield* shows(subjects[0]);

      const filing = entry.locator(".filing");
      yield* asked(() => filing.getByRole("combobox", { name: "Priority" }).selectOption({ label: "High" }));
      yield* asked(() => page.getByRole("combobox", { name: "Sort by" }).selectOption({ label: "Priority" }));
      yield* asked(() => page.waitForURL(/[?&]order=priority/u));
      yield* asked(() => rows.nth(0).getByRole("link", { name: subjects[0] }).waitFor());
      yield* asked(() => rows.nth(0).getByText("High", { exact: true }).waitFor());

      // What has left the list stays open, so that nobody loses what they look at.
      yield* asked(() => page.goto(at("/admin/tickets?status=pending&search=queue"), { waitUntil: "networkidle" }));
      const [first] = yield* asked(() => rows.getByRole("link").allInnerTexts());
      assert.isDefined(first);
      yield* shows(first);
      yield* asked(() => page.waitForURL(/[?&]open=/u));
      yield* asked(() => filing.getByRole("combobox", { name: "Status" }).selectOption({ label: "Closed" }));
      yield* asked(() => rows.getByRole("link", { name: first }).waitFor({ state: "detached" }));
      yield* shows(first);
      yield* press("j");
      yield* asked(() => entry.getByRole("heading", { name: first, exact: true }).waitFor({ state: "detached" }));

      yield* asked(() => page.getByRole("link", { name: "Table", exact: true }).click());
      yield* asked(() => page.getByRole("row").getByRole("checkbox").first().waitFor());
      const { searchParams } = new URL(page.url());
      assert.sameMembers([...searchParams.keys()], ["as", "search", "status"]);

      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => page.goto(at(list), { waitUntil: "networkidle" }));
      assert.isFalse(yield* asked(() => entry.isVisible()));
      yield* asked(() => rows.getByRole("link", { name: subjects[0] }).click());
      yield* asked(() => page.waitForURL(/\/admin\/tickets\/[^?/]+$/u));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("black out what they select in a ticket, and work on some tickets at once until they delete them", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const subjects = ["First offer", "Second offer", "Third offer"];
      yield* Effect.forEach(subjects, (subject, index) =>
        writeTicket(office, subject, index === 0 ? "a@spam.example" : "b@spam.example"),
      );

      const page = yield* opened(office);
      const problems = listenTo(page);
      const list = at("/admin/tickets?status=any&as=table&search=offer");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "First offer" }).first().click());
      yield* asked(() => page.getByRole("button", { name: /^More/ }).first().click());
      yield* asked(() => page.getByRole("link", { name: "Black out words" }).click());
      const front = page.locator("dialog[open]");
      const text = front.getByRole("textbox", { name: "Text" });
      const select = Effect.fnUntraced(function* (words: string) {
        const start = yield* Effect.fromOption(String.indexOf(words)(yield* asked(() => text.inputValue())));
        const range = [start, start + words.length] as const;
        yield* asked(() =>
          text.evaluate((field, [from, to]) => {
            if (field instanceof HTMLTextAreaElement) field.setSelectionRange(from, to);
          }, range),
        );
      });
      const take = front.getByRole("button", { name: "Add selection" });
      yield* select("sesame");
      yield* asked(() => take.click());
      yield* select("4711");
      yield* asked(() => take.click());
      yield* asked(() => front.getByRole("button", { name: "Black out 2 places" }).waitFor());
      assert.strictEqual(yield* asked(() => text.inputValue()), `The password is ${block}, and the PIN is ${block}.`);
      yield* asked(() => front.getByRole("button", { name: "Remove part 2" }).click());
      yield* asked(() => front.getByRole("heading", { name: "Effects" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Black out 1 place" }).click());
      yield* asked(() => page.locator("main").getByText(`The password is ${block}, and the PIN is 4711.`).waitFor());
      yield* asked(() => front.waitFor({ state: "detached" }));

      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const choose = Effect.forEach(subjects, (subject) =>
        asked(() => page.getByRole("row", { name: subject }).getByRole("checkbox").check()),
      );
      const bar = page.locator(".chosen");
      yield* choose;
      yield* asked(() => bar.getByRole("link", { name: "Tags" }).click());
      yield* asked(() => front.getByRole("textbox", { name: "Add" }).fill("spring offer"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* choose;
      yield* asked(() => bar.getByRole("link", { name: "Tags" }).click());
      yield* asked(() => front.getByRole("checkbox", { name: "spring" }).check());
      yield* asked(() => front.getByRole("button", { name: "Save" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* choose;
      yield* asked(() => bar.getByRole("link", { name: "Hand over" }).click());
      // Who can be chosen follows from the department.
      yield* asked(() => front.getByRole("combobox", { name: "Department" }).selectOption({ label: "Technical help" }));
      const people = front.getByRole("radiogroup", { name: "Assigned to" });
      yield* asked(() => people.getByRole("row", { name: "Grace Hopper" }).locator("label").click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Hand over" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("row", { name: "Third offer" }).getByText("Grace Hopper").waitFor());

      yield* choose;
      yield* asked(() => bar.getByRole("link", { name: "Delete" }).click());
      yield* asked(() => front.getByRole("checkbox", { name: "Block 2 senders" }).check());
      yield* asked(() => front.getByRole("checkbox", { name: "Third offer" }).uncheck());
      yield* asked(() => front.getByRole("listitem").filter({ hasText: "Tickets" }).getByText("2").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("button", { name: "Delete 2 tickets" }).click());
      yield* asked(() => page.getByRole("link", { name: "Second offer" }).waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("link", { name: "Third offer" }).first().waitFor());
      yield* settled(page);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep the way to save a long form in view as long as something is not saved", () =>
    Effect.gen(function* () {
      const session = yield* Office;
      yield* Effect.forEach([wide, narrow], (viewport) =>
        Effect.gen(function* () {
          const page = yield* opened(session);
          yield* asked(() => page.setViewportSize(viewport));
          yield* asked(() => page.goto(at("/admin/settings/invoices"), { waitUntil: "networkidle" }));
          const format = page.getByRole("textbox", { name: "Format" }).first();
          const before = yield* asked(() => format.inputValue());
          yield* asked(() => format.fill("7-{NUMBER}"));
          yield* asked(() => page.getByText("1 change", { exact: true }).waitFor());
          const box = yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).boundingBox());
          assert.isTrue(box !== null && box.y > 0 && box.y + box.height <= viewport.height);
          yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
          assert.strictEqual(yield* asked(() => format.inputValue()), before);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("go on to where a form leads that was filled in and sent, and hold nobody back", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const office = yield* visitor(browser, { baseURL: url, locale: "en-GB" });
      yield* signIn(office, url, "staff", staffEmail);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/customers/new"), { waitUntil: "networkidle" }));
      yield* send(
        page,
        {
          name: "Noor Haddad",
          email: "noor@example.com",
          // The browser proposes its own country.
          "address.lines": "1 High Street",
          "address.locality": "Leeds",
          "address.postcode": "LS1 4AP",
        },
        /\/[\da-f-]{36}$/u,
      );

      yield* asked(() => page.goto(at("/admin/customer-groups?edit=new"), { waitUntil: "networkidle" }));
      const inFront = page.locator("dialog[open]");
      yield* asked(() => inFront.getByRole("textbox").first().fill("Waits for a call"));
      yield* asked(() => inFront.locator("button[type=submit]").click());
      yield* asked(() => page.waitForURL("**/admin/customer-groups"));
      yield* asked(() => inFront.waitFor({ state: "detached" }));

      // This page comes again as a whole, as the name of whoever reads it stands on all of them.
      yield* asked(() => page.goto(at("/admin/profile"), { waitUntil: "networkidle" }));
      const signature = page.locator("main form [name=signature]");
      yield* asked(() => signature.fill("Ask for me."));
      yield* asked(() =>
        Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Save", exact: true }).click()]),
      );
      assert.strictEqual(yield* asked(() => signature.inputValue()), "Ask for me.");
      assert.deepStrictEqual(problems, []);

      const customer = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(customer, url, "customer", hanako);
      const ticket = yield* opened(customer);
      const others = listenTo(ticket);
      yield* asked(() => ticket.goto(at("/tickets/new"), { waitUntil: "networkidle" }));
      yield* asked(() => ticket.locator("main form select").first().selectOption({ index: 1 }));
      yield* send(ticket, { subject: "A question", message: "Where do I begin?" }, /\/tickets\/[A-Z\d]+$/u);
      assert.deepStrictEqual(others, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff find a customer with the keyboard alone", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/health"), { waitUntil: "networkidle" }));
      // Keys are heard once the page listens to them.
      yield* settled(page);
      yield* asked(() => page.keyboard.press("/"));
      // Playwright types faster than a page is drawn.
      yield* asked(() => page.locator(".palette input:focus").waitFor());
      yield* asked(() => page.keyboard.type("tochter lena"));
      yield* asked(() => page.getByRole("option", { name: "Lena Schmidt" }).first().waitFor());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Lena Schmidt" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff put a list in order, choose from it and go through it with the keyboard", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const problems = listenTo(page);
      const rows = page.locator(".records tbody th a");
      const head = page.getByRole("columnheader", { name: "Customer" });
      const bar = page.getByRole("group", { name: "Selection" });
      const everyone = page.getByRole("checkbox", { name: "Select all" });
      const press = (key: string) => asked(() => page.keyboard.press(key));
      const names = asked(() => rows.allInnerTexts());
      const isAtFirst = asked(() => rows.first().evaluate((row) => row === document.activeElement));

      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => head.getByRole("button").click());
      yield* asked(() => page.waitForURL("**/admin/customers?order=name"));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => head.getAttribute("aria-sort")), "ascending");
      const ordered = yield* names;
      assert.isAbove(ordered.length, 2);
      assert.deepStrictEqual(ordered, Array.sort(ordered, inEnglish));

      // Everything that a filter offers can be chosen, and taken back.
      const state = page.getByRole("combobox", { name: "Status" });
      yield* asked(() => state.selectOption("Active"));
      yield* asked(() => page.waitForURL("**/admin/customers?status=active&order=name"));
      yield* asked(() => state.selectOption("All"));
      yield* asked(() => page.waitForURL("**/admin/customers?order=name"));
      yield* asked(() => rows.nth(ordered.length - 1).waitFor());

      assert.strictEqual(yield* asked(() => bar.count()), 0);
      yield* asked(() => rows.first().focus());
      yield* press("ArrowDown");
      yield* press("x");
      yield* asked(() => bar.getByText("1 selected", { exact: true }).waitFor());
      assert.isTrue(yield* asked(() => page.getByRole("checkbox", { name: `Select ${ordered[1]}` }).isChecked()));
      assert.isTrue(yield* asked(() => everyone.and(page.locator(":indeterminate")).isVisible()));
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => rows.nth(1).focus());
      yield* press("x");
      yield* asked(() => bar.waitFor({ state: "detached" }));

      // Nobody is lost once the bar has gone with what they pressed in it.
      yield* asked(() => everyone.click());
      yield* asked(() => bar.getByRole("button", { name: "Select none" }).click());
      yield* asked(() => page.locator(".several:focus").waitFor());

      yield* asked(() => rows.last().focus());
      yield* press("Home");
      assert.isTrue(yield* isAtFirst);
      yield* press("Enter");
      yield* asked(() => page.getByRole("heading", { level: 1, name: ordered[0] ?? "" }).waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => rows.first().waitFor());
      assert.deepStrictEqual(yield* names, ordered);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show an entry of a list as a block on a small screen, which says everything once", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(narrow));
      const problems = listenTo(page);
      const list = page.locator(".records");
      const rows = list.locator("tbody tr");
      const bar = page.getByRole("group", { name: "Selection" });
      const numbers = asked(() => rows.locator("th a").allInnerTexts());

      yield* asked(() => page.goto(at("/admin/invoices"), { waitUntil: "networkidle" }));
      assert.isFalse(yield* asked(() => list.locator("thead").isVisible()));
      const texts = yield* asked(() => rows.allInnerTexts());
      assert.isAbove(texts.length, 2);
      for (const text of texts) {
        const amounts = Array.filter(String.split(text, /\s*\n\s*/u), (line) => /^[A-Z]{0,2}[€$¥]/u.test(line));
        assert.deepStrictEqual(amounts, Array.dedupe(amounts), text);
      }

      // What the heads of the columns do on a wide one is found elsewhere.
      const newest = yield* numbers;
      yield* asked(() => page.getByRole("button", { name: "Filters", exact: true }).click());
      yield* asked(() => page.getByRole("combobox", { name: "Sort by" }).selectOption("Invoice, ascending"));
      yield* asked(() => page.waitForURL("**/admin/invoices?order=number"));
      yield* asked(() =>
        rows
          .locator("th")
          .first()
          .getByText(newest.at(-1) ?? "", { exact: true })
          .waitFor(),
      );
      assert.deepStrictEqual(yield* numbers, Array.reverse(newest));
      yield* asked(() => rows.getByRole("checkbox").first().click());
      yield* asked(() => bar.getByRole("button", { name: "Select all" }).click());
      yield* asked(() => bar.getByText(`${texts.length} selected`, { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => bar.getByRole("button", { name: "Select all" }).count()), 0);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say in the last row of a list what each part of it comes to, on a wide screen as on a small one", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const list = page.locator(".records");
      const total = list.locator("tfoot tr");
      const parts = page.getByRole("navigation", { name: "Parts of the list" });

      yield* asked(() => page.goto(at("/admin/invoices"), { waitUntil: "networkidle" }));
      yield* asked(() => parts.getByRole("link", { name: /^Unpaid/u }).click());
      yield* asked(() => page.waitForURL("**/admin/invoices?status=unpaid"));
      yield* asked(() => list.getByRole("columnheader", { name: "Scheduled" }).waitFor());
      const said = yield* asked(() => parts.locator("[aria-current] .views-count").innerText());
      yield* asked(() => list.locator("tbody tr").nth(Number.parseInt(said, 10)).waitFor({ state: "detached" }));
      // Several currencies are owed, and nothing adds them up.
      const amounts = Effect.map(
        asked(() => total.locator("td").innerText()),
        String.split(/\s*\n\s*/u),
      );
      const beside = yield* amounts;
      assert.isAbove(beside.length, 1);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* amounts, beside);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);

      // Nothing is owed for what is only written.
      yield* asked(() => parts.getByRole("link", { name: /^Drafts/u }).click());
      yield* asked(() => page.waitForURL("**/admin/invoices?status=draft"));
      yield* asked(() => total.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff remind a customer of all that is overdue, and say before what comes of it", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const list = page.locator(".records");
      const customers = list.locator("tbody tr.group");
      const bar = page.getByRole("group", { name: "Selection" });
      const inFront = page.locator("dialog[open]");

      yield* asked(() => page.goto(at("/admin/invoices?status=overdue&group=customer"), { waitUntil: "networkidle" }));
      yield* asked(() => customers.first().waitFor());
      const below = yield* asked(() => list.locator("tbody").first().locator("tr:not(.group)").count());
      assert.isAbove(below, 0);
      yield* asked(() => customers.first().getByRole("checkbox").click());
      yield* asked(() => bar.getByText(`${below} selected`, { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);

      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => bar.getByRole("link", { name: "Send reminder" }).click());
      const effects = inFront.locator(".effects li");
      yield* asked(() => effects.first().getByText("Mails").waitFor());
      assert.strictEqual(yield* asked(() => effects.first().locator(".number").innerText()), "1");
      const agreed = CalendarDate.addDays(CalendarDate.fromMidnight(yield* DateTime.now), 5);
      yield* asked(() => inFront.getByLabel("Agreed payment date").fill(agreed));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => inFront.getByRole("button", { name: "Send 1 mail" }).click());
      yield* asked(() => bar.waitFor({ state: "detached" }));
      yield* asked(() => page.waitForURL((address) => !address.searchParams.has("form")));
      // The mail goes out a moment later.
      const sent = list.locator("tbody").first().getByText("Reminder").first();
      yield* asked(() => page.reload({ waitUntil: "networkidle" })).pipe(
        Effect.andThen(asked(() => sent.isVisible())),
        Effect.repeat({ until: (isThere) => isThere, schedule: Schedule.spaced("500 millis"), times: 20 }),
      );
      yield* asked(() => sent.waitFor());

      // Until the day has come nobody asks for the money, unless staff wait no longer.
      yield* asked(() => list.locator("tbody").first().locator("tr:not(.group) th a").first().click());
      const state = page.locator("main .head .status");
      yield* asked(() => state.getByText("Payment promised", { exact: true }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Stop waiting" }).click());
      yield* asked(() => state.getByText("Payment promised", { exact: true }).waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("are called as in the menu, and have those that share their place below that", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.goto(at("/admin/downloads"), { waitUntil: "networkidle" }));
      const heading = page.getByRole("heading", { level: 1 });
      const beside = page.locator("main .views").first();
      const current = beside.locator("[aria-current]");
      assert.strictEqual(yield* asked(() => heading.innerText()), "Files");
      assert.strictEqual(yield* asked(() => current.innerText()), "Files to download");
      const [title, tabs] = yield* Effect.all([boxOf(heading), boxOf(beside)]);
      assert.isAtLeast(tabs.y, title.y + title.height);

      yield* asked(() => beside.getByRole("link", { name: "Pictures" }).click());
      yield* asked(() => current.getByText("Pictures", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => heading.innerText()), "Files");
      assert.match(yield* asked(() => page.title()), /^Pictures · /u);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff see what is owed, and settle it by hand", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const rows = page.locator(".records tbody tr:not(.group)");
      const parts = page
        .getByRole("navigation", { name: "Parts of the list" })
        .getByRole("link")
        .filter({ has: page.locator(".views-count") });
      const bar = page.getByRole("group", { name: "Selection" });
      const inFront = page.locator("dialog[open]");
      const count = asked(() => rows.count());

      yield* asked(() => page.goto(at("/admin/invoices"), { waitUntil: "networkidle" }));
      // Each part of the list has just what it counts, and the last of them leads back to all.
      yield* Effect.forEach(Array.reverse(yield* asked(() => parts.all())), (part) =>
        Effect.gen(function* () {
          const said = Number.parseInt(yield* asked(() => part.locator(".views-count").innerText()), 10);
          yield* asked(() => part.click());
          yield* asked(() => part.and(page.locator("[aria-current]")).waitFor());
          yield* asked(() => rows.nth(said).waitFor({ state: "detached" }));
          if (said > 0) yield* asked(() => rows.nth(said - 1).waitFor());
          assert.strictEqual(yield* count, said);
        }),
      );
      assert.isAbove(yield* count, 0);

      // On a small screen what can be done with an invoice leaves the list in sight.
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => rows.first().getByRole("checkbox").click());
      yield* asked(() => bar.waitFor());
      assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), narrow.width);
      const { height } = yield* boxOf(bar);
      assert.isBelow(height, narrow.height / 4);
      // It leaves the page wide.
      assert.deepStrictEqual(yield* cutOff(page), []);

      yield* asked(() => page.goto(at("/admin/invoices?status=unpaid"), { waitUntil: "networkidle" }));
      yield* asked(() => rows.locator("th a").first().focus());
      yield* asked(() => page.keyboard.press("x"));
      yield* asked(() => bar.getByRole("button", { name: "More" }).focus());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => entryIn(page, "Extend due date").focus());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => inFront.locator("input:focus").waitFor());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => bar.waitFor({ state: "detached" }));
      // Invoices of several customers are never made one.
      yield* asked(() => page.getByRole("checkbox", { name: "Select all" }).click());
      yield* asked(() => bar.getByRole("button", { name: "More" }).focus());
      yield* asked(() => page.keyboard.press("Enter"));
      const merge = entryIn(page, "Merge invoices");
      yield* asked(() => merge.getByText("of one customer").waitFor());
      assert.strictEqual(yield* asked(() => merge.getAttribute("aria-disabled")), "true");
      yield* asked(() => page.keyboard.press("Escape"));

      yield* asked(() => rows.locator("th a").first().click());
      const paying = page.getByRole("link", { name: "Record payment" });
      yield* asked(() => paying.waitFor());
      // What it is about comes before what can be done, which is a few buttons and a menu.
      yield* asked(() => page.setViewportSize(narrow));
      const [title, owed, first] = yield* Effect.all([
        boxOf(page.getByRole("heading", { level: 1 })),
        boxOf(page.locator("main .head .status").first()),
        boxOf(paying),
      ]);
      assert.isBelow(owed.y - title.y, 400);
      assert.isBelow(owed.y, first.y);
      // A line of the invoice may be long, and is told whole wherever it is corrected.
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => entryIn(page, "Issue credit note").click());
      const taken = page.getByRole("group", { name: "Lines" });
      // Of several lines, none is ticked at first.
      yield* asked(() => taken.getByRole("checkbox").first().check());
      yield* asked(() => page.locator("main form").getByRole("textbox", { name: "Amount" }).first().waitFor());
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.locator("main form").getByRole("link", { name: "Cancel" }).click());
      assert.isAtMost(yield* asked(() => page.locator("main .head :is(a.button, button):visible").count()), 5);

      yield* asked(() => paying.click());
      yield* asked(() => inFront.getByRole("combobox").first().selectOption({ label: "Other" }));
      yield* asked(() => inFront.getByRole("textbox", { name: "Name of the method" }).fill("Cash"));
      yield* asked(() => inFront.locator("button[type=submit]").click());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => page.locator("main .head .status").getByText("Paid", { exact: true }).waitFor());

      yield* asked(() => page.getByRole("link", { name: "Refund" }).click());
      yield* asked(() => inFront.getByRole("textbox", { name: "Amount" }).fill("1.00"));
      yield* asked(() => inFront.getByRole("textbox", { name: "Reason" }).fill("One hour less"));
      yield* asked(() => inFront.getByRole("button", { name: "Refund" }).click());
      yield* asked(() => page.getByRole("button", { name: "Show" }).click());
      yield* asked(() => page.waitForURL("**/admin/corrections?search=*"));
      yield* asked(() => page.locator("main").getByText("One hour less").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff work off the orders that wait, one after the other, with one key for each", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const rows = page.locator(".pane-list .records tbody tr");
      const shown = page.locator(".pane-entry").getByRole("heading", { name: /^Order \d+$/u });
      const told = page.getByText(/^Order \d+ accepted$/u);
      const inFront = page.getByRole("dialog");
      const press = (key: string) => asked(() => page.keyboard.press(key));
      const stands = (status: string) =>
        asked(() => page.locator(".pane-entry .head .status").getByText(status, { exact: true }).waitFor());
      const title = asked(() => shown.innerText());
      const shows = (name: string) =>
        asked(() => page.locator(".pane-entry").getByRole("heading", { name, exact: true }).waitFor());

      yield* asked(() => page.goto(at("/admin?kind=Order"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Check orders one by one" }).click());
      yield* asked(() => shown.waitFor());
      yield* asked(() => page.waitForURL(/[?&]open=/u));
      const waiting = yield* asked(() => rows.count());
      assert.isAbove(waiting, 1);
      const first = yield* title;
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* shows(first);

      const second = yield* asked(() => rows.nth(1).getByRole("link").innerText());
      assert.notStrictEqual(second, first);
      yield* press("j");
      yield* shows(second);
      yield* press("k");
      yield* shows(first);

      // Nobody is told and no money goes back, so that it can be undone.
      yield* press("r");
      yield* asked(() => inFront.getByRole("combobox", { name: "Reason" }).selectOption({ label: "Other" }));
      const keeping = inFront.getByRole("radio", { name: "No refund" });
      if ((yield* asked(() => keeping.count())) > 0) yield* asked(() => keeping.check());
      yield* asked(() => inFront.getByRole("heading", { name: "Effects" }).waitFor());
      yield* asked(() => inFront.getByRole("checkbox", { name: "Notify the customer by mail" }).uncheck());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Refuse" }).click());
      yield* asked(() => page.getByText(/^Order \d+ cancelled$/u).waitFor());
      yield* shows(first);
      yield* stands("Cancelled");
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* stands("Pending");

      // Whoever presses twice accepts it once, and it stays where it is.
      yield* press("a");
      yield* press("a");
      yield* asked(() => told.waitFor());
      yield* asked(() => rows.nth(waiting - 1).waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => rows.count()), waiting - 1);
      yield* shows(first);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* stands("Pending");
      yield* asked(() => rows.nth(waiting - 1).waitFor());

      // Where there is no room for both, the order is there alone, and the list one step back.
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => rows.first().waitFor({ state: "hidden" }));
      yield* asked(() => page.getByRole("link", { name: "All waiting orders" }).click());
      yield* asked(() => rows.first().waitFor());
      yield* asked(() => shown.waitFor({ state: "hidden" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff order for a customer whom they find by the address, and say what is missing", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const sum = page.getByRole("region", { name: "Total" });
      const take = (what: string, option: string) =>
        Effect.gen(function* () {
          yield* asked(() => page.keyboard.type(what));
          yield* asked(() => page.getByRole("option", { name: option }).waitFor());
          yield* asked(() => page.keyboard.press("Enter"));
        });

      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: "New", exact: true }).click());
      yield* asked(() => entryIn(page, "Order").click());
      yield* asked(() => page.getByRole("dialog").getByRole("combobox", { name: "Customer" }).click());
      yield* take(joao, "João Souza");
      yield* asked(() => page.waitForURL("**/new-order"));

      yield* asked(() => page.getByRole("combobox", { name: "Add product" }).click());
      yield* take("hosting start", "Starter");
      yield* asked(() => sum.getByText("Domain missing").waitFor());
      yield* asked(() => sum.getByText("Language of the invoice: Português (Brasil)").waitFor());
      yield* asked(() => page.getByRole("textbox", { name: "Domain" }).fill("novo.example"));
      yield* asked(() => sum.getByText(/novo\.example/u).waitFor());
      yield* asked(() => sum.getByText("Total", { exact: true }).nth(1).waitFor());
      assert.strictEqual(yield* asked(() => sum.getByText("Domain missing").count()), 0);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => sum.getByRole("button", { name: "Place order" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: /^Order \d+$/u }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have many rows on a wide screen, and a card for each where there is little room", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const row = page.locator(".records tbody tr").first();
      const box = Effect.flatMap(
        asked(() => row.boundingBox()),
        (found) => Effect.fromNullishOr(found),
      );
      yield* asked(() => page.goto(at("/admin/orders"), { waitUntil: "networkidle" }));
      const { height, y } = yield* box;
      assert.isAtLeast(Math.floor((wide.height - y) / height), 6);

      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      // What somebody owes stands beside their name. Who owes nothing has nothing there.
      const owing = page.locator(".records tbody tr", { has: page.locator(".cell-beside:not(:empty)") }).first();
      const middles = asked(() =>
        owing.locator("th, .cell-beside").evaluateAll((cells) =>
          // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
          cells.flatMap((cell) => {
            const { height: high, top } = cell.getBoundingClientRect();
            return cell.checkVisibility() ? [Math.round(top + high / 2)] : [];
          }),
        ),
      );
      // The second is what a wide screen shows when it is enlarged to twice the size.
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 640, height: 450 },
      ]) {
        yield* asked(() => page.setViewportSize(viewport));
        assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), viewport.width);
        const [name, ...beside] = yield* middles;
        assert.isNotEmpty(beside);
        for (const middle of beside) assert.closeTo(middle, name ?? 0, 2);
      }
    }).pipe(Effect.scoped),
  );

  it.effect("give some orders a label at once, and find them by it", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const rows = page.locator(".records tbody tr");
      const bar = page.getByRole("group", { name: "Selection" });
      const inFront = page.locator("dialog[open]");
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/orders"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Labels", exact: true }).click());
      const grips = asked(() =>
        inFront
          .getByRole("button", { name: /^Move /u })
          // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
          .evaluateAll((all) => all.map((each) => each.getAttribute("aria-label"))),
      );
      // Whoever adds a label types its name at once.
      for (const name of ["Ask on Monday", "Called"]) {
        yield* asked(() => inFront.getByRole("button", { name: "New label" }).click());
        yield* asked(() => page.keyboard.type(name));
      }
      const grip = inFront.getByRole("button", { name: "Move Called" });
      yield* asked(() => grip.press("Enter"));
      yield* asked(() => grip.press("ArrowUp"));
      yield* asked(() => grip.press("Enter"));
      yield* asked(() => inFront.getByText("Called: place 1 of 2").waitFor({ state: "attached" }));
      assert.deepStrictEqual(yield* grips, ["Move Called", "Move Ask on Monday"]);
      const other = inFront.getByRole("button", { name: "Move Ask on Monday" });
      yield* asked(() => grip.dragTo(other));
      // The rows are drawn anew a moment after the drop.
      yield* asked(() => inFront.locator("li").last().getByRole("button", { name: "Move Called" }).waitFor());
      assert.deepStrictEqual(yield* grips, ["Move Ask on Monday", "Move Called"]);
      yield* asked(() => inFront.getByRole("button", { name: "Delete: Ask on Monday" }).click());
      yield* asked(() => other.waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* grips, ["Move Called"]);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => rows.filter({ hasText: "Pending" }).first().getByRole("checkbox").click());
      yield* asked(() => rows.filter({ hasText: "Accepted" }).first().getByRole("checkbox").click());
      yield* asked(() => bar.getByRole("link", { name: "Add label" }).click());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => inFront.getByRole("combobox", { name: "Label" }).selectOption("Called"));
      yield* asked(() => inFront.getByRole("button", { name: "Save", exact: true }).click());
      // It is for those that wait. The other one stays as it was, and stays chosen.
      yield* asked(() => page.getByText("Label is for orders with another status").first().waitFor());
      yield* asked(() => bar.getByText("1 selected").waitFor());
      yield* asked(() => rows.filter({ hasText: "Pending" }).getByText("Called").waitFor());

      yield* asked(() => page.getByRole("link", { name: /^Pending \d/u }).click());
      yield* asked(() => page.waitForURL(/status=pending/u));
      yield* asked(() => page.goto(at("/admin/orders"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("combobox", { name: "Label" }).selectOption("Called"));
      yield* asked(() => page.waitForURL(/labelId=/u));
      yield* asked(() => page.getByRole("link", { name: "All 1" }).waitFor());
      const file = yield* asked(() => page.getByRole("link", { name: "Export", exact: true }).getAttribute("href"));
      const sheet = yield* asked(() => office.request.get(new URL(file ?? "", page.url()).href));
      const lines = String.split(yield* asked(() => sheet.text()), "\r\n");
      assert.lengthOf(Array.filter(lines, String.isNonEmpty), 2);
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep a filter that is set to something with a long name on a small screen", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => page.goto(at("/admin/automation/runs")));
      // The walk through all pages comes here only when the run that it happens to open has such a task.
      // A run of all of the work, among which every task can be chosen.
      const run = page.locator("tbody tr").filter({ hasText: "All tasks" }).first();
      yield* asked(() => run.getByRole("link").first().click());
      yield* asked(() => page.waitForURL("**/runs/*"));
      yield* asked(() => page.goto(`${page.url()}?task=exchange_rates`, { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("combobox").filter({ hasText: "European Central Bank" }).waitFor());
      assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), narrow.width);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "show what a group changes for customers before they are in it, and begin a new one with whom nobody found",
    () =>
      Effect.gen(function* () {
        const page = yield* opened(yield* Office);
        const problems = listenTo(page);
        const rows = page.locator(".records tbody tr");
        const bar = page.getByRole("group", { name: "Selection" });
        const inFront = page.locator("dialog[open]");
        const group = inFront.getByRole("combobox", { name: "Group" });
        const save = inFront.getByRole("button", { name: "Save", exact: true });
        const row = rows.filter({ hasText: "João Souza" });
        yield* asked(() => page.setViewportSize(wide));

        yield* asked(() => page.goto(at("/admin/customers?search=joao@example.com"), { waitUntil: "networkidle" }));
        yield* asked(() => row.getByRole("checkbox").click());
        yield* asked(() => bar.getByRole("link", { name: "Add to group" }).click());
        yield* asked(() => group.selectOption("Agencies, 10%"));
        yield* asked(() => inFront.getByRole("table").getByText(/US\$/u).first().waitFor());
        assert.deepStrictEqual(yield* obstacles(page), []);
        yield* asked(() => page.setViewportSize(wide));
        yield* asked(() => save.click());
        yield* asked(() => row.getByText("Agencies").waitFor());
        yield* asked(() => bar.waitFor({ state: "detached" }));

        yield* asked(() => row.getByRole("checkbox").click());
        yield* asked(() => bar.getByRole("link", { name: "Add to group" }).click());
        // What somebody would lose with the group stands there, and they can keep it.
        yield* asked(() => group.selectOption("No group"));
        yield* asked(() => inFront.getByRole("checkbox", { name: "Keep terms of the former group" }).uncheck());
        yield* asked(() => save.click());
        yield* asked(() => row.getByText("Agencies").waitFor({ state: "detached" }));

        yield* asked(() => page.goto(at("/admin/customers?search=nobody@example.com"), { waitUntil: "networkidle" }));
        yield* asked(() => page.locator("main").getByRole("link", { name: "New customer" }).click());
        yield* asked(() => page.waitForURL("**/admin/customers/new?email=nobody%40example.com"));
        assert.strictEqual(
          yield* asked(() => page.getByLabel("E-mail address", { exact: true }).inputValue()),
          "nobody@example.com",
        );
        assert.deepStrictEqual(problems, []);
      }).pipe(Effect.scoped),
  );

  it.effect("lay accounts beside each other that may be of one customer, and list no more what is ignored", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      // Two people in one office have one number.
      for (const search of ["lena@example.com", "joao@example.com"]) {
        const { id } = yield* firstOf(office, `customers?search=${search}`);
        const changed = yield* asked(() =>
          office.request.patch(at(`/api/staff/customers/${id}`), {
            headers: { "sec-fetch-site": "same-origin" },
            data: { phone: "+49 221 4710118" },
          }),
        );
        assert.isTrue(changed.ok());
      }
      const page = yield* opened(office);
      const problems = listenTo(page);
      const tab = page.getByRole("link", { name: /^Duplicates/u });
      const phone = page.getByRole("row", { name: /^Phone/u });
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => tab.getByText("1", { exact: true }).waitFor());
      yield* asked(() => tab.click());
      yield* asked(() => phone.getByText("Same", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.getByRole("link", { name: "Merge", exact: true }).click());
      const other = page.getByRole("combobox", { name: "Other account" });
      yield* asked(() => other.waitFor());
      yield* settled(page);
      assert.include(["Lena Schmidt", "João Souza"], yield* asked(() => other.inputValue()));
      yield* asked(() => page.goBack());

      yield* asked(() => page.getByRole("button", { name: "Ignore" }).click());
      yield* asked(() => phone.waitFor({ state: "detached" }));
      yield* asked(() => tab.getByText("0", { exact: true }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Restore" }).click());
      yield* asked(() => phone.waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("do the same with services of several customers, and leave a price out in several currencies", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/services"), { waitUntil: "networkidle" }));
      const rows = page.locator(".records tbody tr");
      const bar = page.getByRole("group", { name: "Selection" });
      const hers = rows.filter({ hasText: "Lena Schmidt" }).first();
      const abroad = rows.filter({ hasText: "hanako.example" });
      yield* asked(() => hers.getByRole("checkbox").check());
      yield* asked(() => bar.getByRole("link", { name: "Price", exact: true }).waitFor());
      yield* asked(() => abroad.getByRole("checkbox").check());
      yield* asked(() => bar.getByText("2 selected").waitFor());
      yield* asked(() => bar.getByRole("link", { name: "Price", exact: true }).waitFor({ state: "detached" }));

      yield* asked(() => bar.getByRole("link", { name: "Put off suspension" }).click());
      const form = page.locator("dialog[open]");
      yield* asked(() => form.getByLabel(/Do not suspend before/u).fill("2099-12-31"));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => form.getByRole("button", { name: "Apply" }).click());
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* asked(() => bar.waitFor({ state: "detached" }));
      const { id } = yield* firstOf(yield* Office, "services?search=hanako.example");
      yield* asked(() => page.goto(at(`/admin/services/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("31 Dec 2099").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say what a service is late with, and spare and watch it on its page", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const { id } = yield* firstOf(office, "services?search=souza.example");
      const address = at(`/admin/services/${id}`);
      const menu = page.locator("main .head").getByRole("button", { name: "More" });
      const now = CalendarDate.fromMidnight(yield* DateTime.now);
      yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).first().click());
      yield* asked(() => page.waitForURL("**/edit"));
      yield* asked(() => page.getByRole("combobox", { name: "Status" }).selectOption({ label: "Active" }));
      yield* asked(() => page.getByLabel("Next due date").fill(CalendarDate.addDays(now, -2)));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.waitForURL(`**/admin/services/${id}`));

      yield* asked(() => page.getByRole("heading", { name: "Unpaid invoices" }).waitFor());
      yield* asked(() => page.getByRole("link", { name: "Record payment" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      const spared = page.getByLabel(/^Do not suspend before the end of/u);
      yield* asked(() => spared.fill("2099-12-31"));
      yield* asked(() => page.getByRole("switch", { name: "Send reminders meanwhile" }).uncheck());
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).waitFor({ state: "detached" }));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => spared.inputValue()), "2099-12-31");
      assert.isFalse(yield* asked(() => page.getByRole("switch", { name: "Send reminders meanwhile" }).isChecked()));

      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("button", { name: "Watch", exact: true }).click());
      yield* asked(() => menu.click());
      yield* asked(() => page.getByRole("button", { name: "Stop watching" }).waitFor());
      assert.strictEqual(new URL(page.url()).pathname, new URL(address, page.url()).pathname);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff suspend a service until a day and change its password, and say before what comes of it", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const head = page.locator("main .head");
      const form = page.locator("dialog[open]");
      const choose = Effect.fnUntraced(function* (name: string) {
        yield* asked(() => head.getByRole("button", { name: "More" }).click());
        yield* asked(() => page.getByRole("link", { name, exact: true }).click());
        yield* asked(() => form.waitFor());
      });
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      yield* asked(() =>
        page
          .getByRole("link", { name: /^Starter/u })
          .first()
          .click(),
      );
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const id = String.replace(/^.*\//u, "")(new URL(page.url()).pathname);
      yield* choose("Suspend");
      yield* asked(() => form.getByLabel(/^Reason shown to the customer/u).fill("Too many mails"));
      yield* asked(() => form.getByLabel(/^Internal note on the suspension/u).fill("4,200 in the queue"));
      yield* asked(() => form.getByLabel(/^Resume on/u).fill("2099-12-31"));
      const billing = form.getByRole("combobox", { name: "Billing during the suspension" });
      yield* asked(() => billing.selectOption({ label: "Paused, all dates move on" }));
      yield* asked(() => form.getByText("None meanwhile").waitFor());
      yield* asked(() => billing.selectOption({ label: "As usual" }));
      yield* asked(() => form.getByText("None meanwhile").waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => form.getByRole("button", { name: "Suspend", exact: true }).click());
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* asked(() => page.getByText("4,200 in the queue").waitFor());
      yield* asked(() => page.getByText("31 Dec 2099").first().waitFor());

      const home = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(home, url, "customer", lena);
      const own = yield* opened(home);
      yield* asked(() => own.goto(at(`/services/${id}`), { waitUntil: "networkidle" }));
      const said = yield* asked(() => own.locator("main").innerText());
      assert.include(said, "Too many mails");
      assert.include(said, "2099");
      assert.notInclude(said, "4,200");

      yield* asked(() => head.getByRole("button", { name: "Resume" }).click());
      yield* asked(() => head.getByRole("button", { name: "Resume" }).waitFor({ state: "detached" }));
      yield* choose("Change password");
      yield* asked(() => form.getByRole("radio", { name: "Entered by hand" }).check());
      yield* asked(() => form.getByLabel("New password", { exact: true }).fill("Correct-Horse-1"));
      yield* asked(() => form.getByText("lena@example.com").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => form.getByRole("button", { name: "Change", exact: true }).click());
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* choose("Change password");
      yield* asked(() => form.getByText("Last changed").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff end a service on a day, say before what comes of it, and keep it after all", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const head = page.locator("main .head");
      const form = page.locator("dialog[open]");
      const choose = Effect.fnUntraced(function* (name: string) {
        yield* asked(() => head.getByRole("button", { name: "More" }).click());
        yield* asked(() => page.getByRole("link", { name, exact: true }).click());
        yield* asked(() => form.waitFor());
      });
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const plan = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => plan.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const id = String.replace(/^.*\//u, "")(new URL(page.url()).pathname);

      yield* choose("End service");
      yield* asked(() => form.getByRole("radio", { name: /paid until then/u }).waitFor());
      yield* asked(() => form.getByRole("radio", { name: /, today/u }).check());
      yield* asked(() => form.getByRole("checkbox", { name: "Unused time back as credit" }).waitFor());
      yield* asked(() => form.getByRole("radio", { name: "On another day" }).check());
      yield* asked(() => form.getByLabel("Day", { exact: true }).fill("2099-12-31"));
      yield* asked(() => form.getByLabel("Reason", { exact: true }).selectOption({ label: "No longer offered" }));
      yield* asked(() => form.getByLabel(/^Reason shown to the customer/u).fill("Der Server wird abgeschaltet"));
      yield* asked(() => form.getByText("31 Dec 2099").waitFor());
      yield* asked(() => form.getByText("lena@example.com").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => form.getByRole("button", { name: "End service", exact: true }).click());
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("heading", { name: "Ends on 31 Dec 2099" }).waitFor());

      const home = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(home, url, "customer", lena);
      const own = yield* opened(home);
      yield* asked(() => own.goto(at(`/services/${id}`), { waitUntil: "networkidle" }));
      const said = yield* asked(() => own.locator("main").innerText());
      assert.include(said, "Der Server wird abgeschaltet");
      assert.include(said, "2099");
      // Why it was decided is for staff, and only they can take it back.
      assert.notInclude(said, "Nicht mehr angeboten");
      assert.notInclude(said, "Kündigung zurücknehmen");

      yield* choose("Change the end");
      assert.strictEqual(yield* asked(() => form.getByLabel("Day", { exact: true }).inputValue()), "2099-12-31");
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => form.waitFor({ state: "detached" }));
      yield* asked(() => page.locator("main").getByRole("button", { name: "Keep service" }).click());
      const doubt = page.getByRole("alertdialog");
      yield* asked(() => doubt.getByRole("button", { name: "Keep service" }).click());
      yield* asked(() => page.getByRole("heading", { name: "Ends on 31 Dec 2099" }).waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show the record of a service beside what its server says, which staff take over field by field", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const plan = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => plan.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).first().click());
      yield* asked(() => page.waitForURL("**/admin/services/*/edit"));

      const line = (name: string) =>
        page.locator("main form tbody tr").filter({ has: page.getByRole("rowheader", { name, exact: true }) });
      yield* asked(() => line("User name").getByText("Same", { exact: true }).waitFor());
      const domain = line("Domain").getByRole("textbox");
      yield* asked(() => domain.fill("elsewhere.example"));
      yield* asked(() => line("Domain").locator(".late", { hasText: "toechter.example" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => line("Domain").getByRole("button", { name: "Use this" }).click());
      assert.strictEqual(yield* asked(() => domain.inputValue()), "toechter.example");
      yield* asked(() => line("Domain").getByText("Same", { exact: true }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Read again" }).click());
      yield* asked(() => page.locator("main form [name=notes]").fill("Asked for a quiet server"));
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.waitForURL(/\/admin\/services\/[\da-f-]{36}$/u));
      yield* asked(() => page.getByText("Asked for a quiet server").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("work out what another plan costs, or have it come with the renewal, until that is taken back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const service = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => service.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      yield* asked(() => page.getByRole("link", { name: "Change plan or options" }).click());
      yield* asked(() => page.waitForURL("**/admin/services/*/change"));

      yield* asked(() => page.locator("label.check-row", { hasText: "Business" }).click());
      yield* asked(() =>
        page
          .getByText(/ × \d+ \/ \d+ days$/u)
          .first()
          .waitFor(),
      );
      yield* asked(() => page.getByRole("button", { name: /^Issue invoice for /u }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.locator("label.check", { hasText: "With the renewal" }).click());
      yield* asked(() => page.getByRole("button", { name: "Change with the renewal" }).click());
      yield* asked(() => page.waitForURL(/\/admin\/services\/[\da-f-]{36}$/u));
      const coming = page.getByRole("heading", { name: "Changes to Business" });
      yield* asked(() => coming.waitFor());
      yield* asked(() => page.getByRole("button", { name: "Keep current plan" }).click());
      yield* asked(() => coming.waitFor({ state: "detached" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("tell whether a caller knows the PIN of the person, and keep a note of the call", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { url } = yield* Installation;
      const headers = { "sec-fetch-site": "same-origin" };
      const allowed = { headers, data: { phonePin: true } };
      yield* asked(() => office.request.put(at("/api/staff/settings/safeguards"), allowed));
      const customer = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(customer, url, "customer", lena);
      yield* asked(() => customer.request.post(at("/api/self/new-phone-pin"), { headers }));
      const shown = yield* asked(() => customer.request.post(at("/api/self/phone-pin"), { headers }));
      const { pin } = yield* Schema.decodeUnknownEffect(HeardPin)(yield* asked(() => shown.json()));

      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main .head").getByRole("button").last().click());
      yield* asked(() => entryIn(page, "Check caller").click());
      const front = page.getByRole("dialog", { name: "Check caller" });
      const heard = front.getByLabel("PIN or code from the caller");
      const compare = Effect.fnUntraced(function* (said: string, verdict: string) {
        yield* asked(() => heard.fill(said));
        yield* asked(() => front.getByRole("button", { name: "Compare" }).click());
        yield* asked(() => front.getByRole("status").filter({ hasText: verdict }).waitFor());
      });
      yield* compare("000", "PIN or code wrong");
      yield* compare(pin, "PIN correct");
      yield* asked(() => front.getByText("Quotes and their acceptance").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => front.getByRole("textbox", { name: "Note on the call" }).fill("Asked for the invoice of May"));
      yield* asked(() => front.getByRole("button", { name: "Save note" }).click());
      yield* asked(() => front.waitFor({ state: "detached" }));
      yield* asked(() => page.goto(at(`/admin/customers/${id}/notes`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("Lena Schmidt: Asked for the invoice of May").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show where somebody is signed in, and sign them out there", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { url } = yield* Installation;
      const customer = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(customer, url, "customer", joao);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const { id } = yield* firstOf(office, `users?search=${joao}`);
      yield* asked(() => page.goto(at(`/admin/users/${id}`), { waitUntil: "networkidle" }));
      const part = (name: string) =>
        page.locator("main section", { has: page.getByRole("heading", { level: 2, name, exact: true }) });
      const sessions = part("Sessions");
      yield* asked(() => sessions.getByRole("button", { name: "Sign out" }).first().waitFor());
      yield* asked(() => part("Accounts").getByText("All permissions").waitFor());
      yield* asked(() => part("Sign-in log").getByText("Signed in").first().waitFor());
      yield* asked(() => page.getByRole("button", { name: "Sign out everywhere" }).click());
      yield* asked(() => page.locator("dialog[open]").getByRole("button", { name: "Sign out everywhere" }).click());
      yield* asked(() => sessions.getByText("Not signed in anywhere").waitFor());
      assert.strictEqual((yield* asked(() => customer.request.get(at("/api/self")))).status(), 401);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(narrow));
      assert.deepStrictEqual(yield* cutOff(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "make one account of two, once it is chosen whose words count, and not of two with different currencies",
    () =>
      Effect.gen(function* () {
        const office = yield* Office;
        const page = yield* opened(office);
        const problems = listenTo(page);
        yield* asked(() => page.setViewportSize(wide));
        const headers = { "sec-fetch-site": "same-origin" };
        const add = Effect.fnUntraced(function* (email: string, language: string, currency: string) {
          const data = {
            name: "Selin Kaya",
            company: "",
            address: null,
            phone: null,
            taxId: "",
            timeZone: null,
            marketing: "none",
            email,
            language,
            currency,
          };
          const made = yield* asked(() => office.request.post(at("/api/staff/customers"), { headers, data }));
          return yield* Schema.decodeUnknownEffect(CustomerId)(yield* asked(() => made.json()));
        });
        const one = yield* add("selin@example.com", "de", "EUR");
        const other = yield* add("s.kaya@example.net", "fr", "EUR");
        const abroad = yield* add("selin@example.org", "en", "USD");

        const merge = page.getByRole("button", { name: "Merge accounts" });
        yield* asked(() =>
          page.goto(at(`/admin/customers/${one}/merge?other=${abroad}`), { waitUntil: "networkidle" }),
        );
        yield* asked(() => page.getByText("Different currencies: EUR and USD").waitFor());
        assert.isTrue(yield* asked(() => merge.isDisabled()));
        assert.deepStrictEqual(yield* obstacles(page), []);

        yield* asked(() => page.setViewportSize(wide));
        yield* asked(() => page.goto(at(`/admin/customers/${one}/merge?other=${other}`), { waitUntil: "networkidle" }));
        const radio = (name: string) => page.getByRole("radio", { name, exact: true });
        const theirs = radio("E-mail address, Other account: s.kaya@example.net");
        yield* asked(() => theirs.waitFor());
        // What nobody has chosen is as in the account that remains.
        yield* asked(() => radio("Remaining account, Other account: Selin Kaya").click());
        assert.isTrue(yield* asked(() => theirs.isChecked()));
        yield* asked(() => radio("E-mail address, This account: selin@example.com").click());
        yield* asked(() => page.getByText("Mails", { exact: true }).first().waitFor());
        assert.deepStrictEqual(yield* obstacles(page), []);
        yield* asked(() => page.setViewportSize(narrow));
        assert.deepStrictEqual(yield* cutOff(page), []);
        yield* asked(() => merge.click());
        yield* asked(() => page.waitForURL(`**/admin/customers/${other}`));
        const address = (text: string) => page.locator("main .head").getByText(text);
        yield* asked(() => address("selin@example.com").waitFor());

        // For some days both can be had back.
        const notice = page.locator(".notice", { hasText: "can be split until" });
        yield* asked(() => notice.waitFor());
        assert.deepStrictEqual(yield* cutOff(page), []);
        assert.deepStrictEqual(yield* obstacles(page), []);
        yield* asked(() => notice.getByRole("button", { name: "Split accounts" }).click());
        yield* asked(() => page.locator("dialog[open]").getByRole("button", { name: "Split accounts" }).click());
        yield* asked(() => notice.waitFor({ state: "detached" }));
        yield* asked(() => address("s.kaya@example.net").waitFor());
        yield* asked(() => page.goto(at(`/admin/customers/${one}`), { waitUntil: "networkidle" }));
        yield* asked(() => address("selin@example.com").waitFor());
        assert.deepStrictEqual(problems, []);
      }).pipe(Effect.scoped),
  );

  it.effect("offer another plan in a quote, whose form keeps what has to stay", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      yield* asked(() =>
        page
          .getByRole("link", { name: /^Starter/u })
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("link", { name: "Change plan or options" }).click());
      yield* asked(() => page.locator("label.check-row", { hasText: "Business" }).click());
      yield* asked(() => page.getByRole("button", { name: "Save as quote" }).click());
      yield* asked(() => page.waitForURL(/\/admin\/quotes\/[\da-f-]{36}$/u));
      // It speaks the language of its customer.
      const name = /^Wechsel von Starter zu Business/u;
      yield* asked(() => page.getByRole("heading", { level: 1, name }).waitFor());
      yield* asked(() => page.getByText(/^Preis danach: /u).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.getByRole("link", { name: "Edit", exact: true }).click());
      const subject = page.getByRole("textbox", { name: "Subject" });
      yield* asked(() => subject.fill("More room for the shop"));
      const takeOut = page.getByRole("button", { name: "Remove", exact: true });
      assert.isTrue(yield* asked(() => takeOut.first().isDisabled()));
      assert.strictEqual(yield* asked(() => page.getByLabel("With deposit").count()), 0);
      yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: "More room for the shop" }).waitFor());
      yield* asked(() => page.locator("aside, .beside").getByRole("link", { name: "Starter" }).first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("show what becomes of services, with all that ends with one, and keep in the list what is taken back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const service = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => service.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const id = String.replace(/^.*\//u, "")(new URL(page.url()).pathname);
      const data = {
        endsOn: "2099-12-31",
        cause: "wish",
        reason: "The shop closes",
        isRefunded: false,
        stopDomain: false,
        isMailed: false,
      };
      const answer = yield* asked(() =>
        office.request.post(at(`/api/staff/services/${id}/cancellation`), {
          headers: { "sec-fetch-site": "same-origin" },
          data,
        }),
      );
      assert.isTrue(answer.ok(), yield* asked(() => answer.text()));

      yield* asked(() => page.goto(at("/admin/changes"), { waitUntil: "networkidle" }));
      // The first one is open without being asked for, and has an address of its own.
      yield* asked(() => page.waitForURL(/open=/u));
      yield* asked(() => page.getByRole("heading", { name: "Cancel Starter" }).waitFor());
      yield* asked(() => page.getByText("The shop closes").waitFor());
      yield* asked(() => page.getByRole("heading", { name: "Ends with it" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.locator("main article").getByRole("button", { name: "Keep service" }).click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("button", { name: "Keep service" }).click());
      yield* asked(() => page.locator("main article .head").getByText("Withdrawn").waitFor());

      yield* asked(() => page.getByRole("link", { name: /^Cancellations/u }).click());
      yield* asked(() => page.waitForURL(/kind=cancellation/u));
      const row = page.locator("main tbody tr").filter({ hasText: "toechter.example" }).first();
      yield* asked(() => row.getByText("Withdrawn").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("move services of a customer to one due day, and say what the days until then cost", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      const quotes = Array.empty<string>();
      page.on("request", (request) => {
        if (String.endsWith("/due-day/quotes")(request.url())) quotes.push(request.url());
      });
      yield* asked(() => page.setViewportSize(wide));
      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const service = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => service.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => page.getByRole("link", { name: "Move due date" }).click());
      yield* asked(() => page.waitForURL("**/admin/services/*/change?kind=day"));

      // The next such day is meant, which is within the cycle whatever today is.
      yield* asked(() => page.getByLabel("Due day").selectOption({ label: "Day 28 of the month" }));
      yield* asked(() =>
        page
          .getByText(/ × \d+ \/ \d+ days$/u)
          .first()
          .waitFor(),
      );
      yield* asked(() => page.getByRole("button", { name: /^Issue invoice for /u }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.locator("label.check", { hasText: "No charge" }).click());
      // What it costs has no answer once it was done. The page is on its way then, and does not ask any more.
      const before = quotes.length;
      assert.isAbove(before, 0);
      yield* asked(() => page.getByRole("button", { name: "Move due date" }).click());
      yield* asked(() => page.waitForURL(/\/admin\/services\/[\da-f-]{36}$/u));
      yield* asked(() => page.locator("main .figures").getByText(/28/u).first().waitFor());
      assert.lengthOf(quotes, before);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff give a service to another customer who can take it, and say before what comes of it", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/customers/new"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator('main form [name="address.isWhole"]').uncheck());
      yield* send(page, { name: "Nora Blau", email: "nora@example.com" }, /\/[\da-f-]{36}$/u);

      const list = at("/admin/services?search=toechter.example&status=active");
      yield* asked(() => page.goto(list, { waitUntil: "networkidle" }));
      const plan = page.getByRole("link", { name: /^Starter/u }).first();
      yield* asked(() => plan.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const head = page.locator("main .head");
      const form = page.locator("dialog[open]");
      const who = form.getByRole("combobox", { name: /^New customer/u });
      const give = Effect.fnUntraced(function* (name: string) {
        yield* asked(() => head.getByRole("button", { name: "More" }).click());
        yield* asked(() => page.getByRole("link", { name: "Move to another customer", exact: true }).click());
        yield* asked(() => form.waitFor());
        yield* asked(() => who.fill("example.com"));
        yield* asked(() => form.getByRole("option", { name }).waitFor());
      });
      const move = Effect.fnUntraced(function* (name: string) {
        yield* asked(() => form.getByRole("option", { name }).click());
        yield* asked(() => form.getByRole("button", { name: "Move", exact: true }).click());
        yield* asked(() => form.waitFor({ state: "detached" }));
        yield* asked(() => page.locator("main").getByRole("link", { name, exact: true }).first().waitFor());
      });

      yield* give("Nora Blau");
      // Whoever has it, and whoever pays in another currency, stands there and cannot be taken.
      const off = form.getByRole("option", { disabled: true });
      const said = Array.join(yield* asked(() => off.allInnerTexts()), " ");
      assert.include(said, "Lena Schmidt");
      assert.include(said, "USD");
      assert.notInclude(said, "Nora Blau");
      yield* asked(() => form.getByRole("option", { name: "Nora Blau" }).click());
      yield* asked(() => form.getByRole("heading", { name: "Effects" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      const all = form.getByRole("table").getByRole("checkbox").first();
      yield* asked(() => all.uncheck());
      yield* asked(() => form.getByRole("button", { name: "Move", exact: true }).click());
      yield* asked(() => form.getByRole("group", { name: "What moves" }).getByText("Required").waitFor());
      yield* asked(() => all.check());
      yield* asked(() => who.fill("nora"));
      yield* move("Nora Blau");

      yield* give("Lena Schmidt");
      yield* move("Lena Schmidt");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("see all products of a customer in one list, and what they cost together", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Products", exact: true }).last().click());
      const rows = page.locator(".records tbody tr");
      yield* asked(() => rows.filter({ hasText: "Domain" }).first().waitFor());
      yield* asked(() => rows.filter({ hasText: "Starter" }).first().waitFor());
      yield* asked(() => page.getByRole("heading", { name: "Total" }).waitFor());
      yield* asked(() => page.getByText("12 months").waitFor());

      yield* asked(() => page.getByLabel("Type", { exact: true }).selectOption("domain"));
      yield* asked(() => page.waitForURL(/kind=domain/u));
      yield* asked(() => rows.filter({ hasText: "Starter" }).first().waitFor({ state: "detached" }));
      yield* asked(() => rows.filter({ hasText: "Domain" }).first().waitFor());
      yield* asked(() =>
        page
          .getByRole("navigation", { name: "Status" })
          .getByRole("link", { name: /^Ended/u })
          .click(),
      );
      yield* asked(() => page.waitForURL(/part=ended/u));
      yield* asked(() => page.getByText("Nothing found").first().waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say why a service could not be set up, and set it up with what staff correct", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* failedSetup(office, { customer: lena, domain: "taken.example" });

      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at(`/admin/services/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByText("Set-up failed").waitFor());
      yield* asked(() =>
        page
          .getByText(/already has an account named/u)
          .first()
          .waitFor(),
      );
      yield* asked(() => page.getByRole("button", { name: "Test connection" }).click());
      yield* asked(() => page.getByText("Connected", { exact: true }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // What was given up is on the page of how wsctl is, and each of it has a page of its own.
      yield* asked(() => page.goto(at("/admin/health"), { waitUntil: "networkidle" }));
      const failed = page.getByRole("row", { name: "taken.example" });
      yield* asked(() => failed.getByRole("link", { name: "Set up a service without a welcome mail" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: /: taken\.example$/u }).waitFor());
      yield* asked(() => page.getByRole("link", { name: "taken.example" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => page.getByRole("link", { name: "Dismiss" }).click());
      yield* asked(() => page.getByRole("radio", { name: "Active" }).click());
      yield* asked(() => page.getByRole("button", { name: "Mark as set up" }).waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.getByRole("dialog").getByRole("link", { name: "Cancel", exact: true }).click());

      yield* asked(() => page.getByRole("link", { name: "Try again" }).click());
      yield* asked(() => page.getByLabel("User name").fill("taken"));
      const questions = questionsFor(page, "/staff/failures");
      yield* asked(() => page.getByRole("button", { name: "Try again" }).click());
      yield* asked(() => page.waitForURL(`**/admin/services/${id}`));
      yield* asked(() => page.getByText("Set-up failed").waitFor({ state: "detached" }));
      yield* asked(() => page.getByRole("main").getByText("Active", { exact: true }).first().waitFor());
      assert.deepStrictEqual(questions, [], "what was given up is gone once it is tried again");
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say on the page of an order what has become of it, and do again what failed", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { orderId } = yield* failedSetup(office, { customer: lena, domain: "again.example" });
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at(`/admin/orders/${orderId}`), { waitUntil: "networkidle" }));
      const now = page.locator(".timeline [aria-current]");
      yield* asked(() => now.getByText("Set-up failed").waitFor());
      const item = page.getByRole("row", { name: "again.example" });
      yield* asked(() => item.getByText(/already has an account named/u).waitFor());
      yield* asked(() => item.getByText("1 attempt", { exact: true }).waitFor());
      yield* asked(() => page.locator(".log").getByText("Accepted order").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      // The name is still that of another account, so it fails once more.
      yield* asked(() => page.getByRole("button", { name: "Try again" }).click());
      const tried = asked(() => page.reload({ waitUntil: "networkidle" })).pipe(
        Effect.andThen(asked(() => item.getByText("2 attempts", { exact: true }).isVisible())),
      );
      assert.isTrue(
        yield* tried.pipe(
          Effect.repeat({ until: (isThere) => isThere, schedule: Schedule.spaced("500 millis"), times: 20 }),
        ),
      );
      yield* refused(office, orderId);
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      yield* asked(() => page.locator(".head").getByText("Cancelled").waitFor());
      assert.strictEqual(yield* asked(() => page.getByText("Set-up failed").count()), 0);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("ask when and how each thing in an order is set up, and say what comes of it", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { orderId, serviceId } = yield* placedOrder(office, { customer: lena, domain: "chosen.example" });
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at(`/admin/orders/${orderId}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => page.getByRole("link", { name: "Accept with options" }).click());
      const form = page.getByRole("dialog", { name: /^Accept order/u });
      const fields = form.getByRole("group", { name: /chosen\.example$/u });
      const time = fields.getByLabel("Set-up");
      const effects = form.locator(".effects");
      yield* asked(() => effects.getByText("lena@example.com").waitFor());
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => page.setViewportSize(wide));

      yield* asked(() => time.selectOption("On acceptance"));
      yield* asked(() => effects.getByText("Set-up").waitFor());
      yield* asked(() => fields.getByLabel("Send welcome mail").uncheck());
      yield* asked(() => effects.getByText("lena@example.com").waitFor({ state: "detached" }));
      yield* asked(() => time.selectOption("By staff"));
      yield* asked(() => effects.waitFor({ state: "detached" }));
      yield* asked(() => fields.getByLabel("User name").fill("chosen"));
      yield* asked(() => fields.getByLabel("Language").selectOption("Japanese"));
      yield* asked(() => form.getByRole("button", { name: "Accept" }).click());
      yield* asked(() => page.locator(".log").getByText("Accepted order").waitFor());

      // Nothing was set up, and what was chosen is kept for whoever does it.
      yield* asked(() => page.goto(at(`/admin/services/${serviceId}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main .head").getByText("Pending").waitFor());
      yield* asked(() => page.locator("main").getByText("chosen", { exact: true }).waitFor());
      yield* refused(office, orderId);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff see an account as its customer does, and change something only for a reason that is told", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const context = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const problems = listenTo(page);
      const bar = page.getByRole("complementary", { name: "Staff access" });
      const front = page.getByRole("dialog", { name: "View as customer" });
      const save = page.getByRole("button", { name: "Save", exact: true });

      yield* asked(() => page.goto(at("/admin/customers")));
      yield* asked(() => page.getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => page.getByRole("link", { name: "View as customer" }).click());
      yield* asked(() => front.getByRole("button", { name: "Open" }).click());
      yield* asked(() => page.waitForURL(`${url}/`));
      yield* asked(() => bar.getByText("Read-only").waitFor());
      yield* asked(() => page.goto(at("/account"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* isOff(save), "true");
      const seen = yield* Effect.forEach(
        ["/", "/account", "/account/members", "/account/contacts"],
        (path) => look(context, at(path)),
        { concurrency: 4 },
      );
      assert.deepStrictEqual(Array.flatMap(seen, Struct.get("problems")), []);

      yield* asked(() => bar.getByRole("link", { name: "Allow editing" }).click());
      yield* asked(() => front.getByLabel("Reason").fill("A call on Monday"));
      yield* asked(() => front.getByRole("button", { name: "Open" }).click());
      yield* asked(() => page.waitForURL(`${url}/`));
      yield* asked(() => bar.getByText("Can edit").waitFor());
      yield* asked(() => page.goto(at("/account"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByLabel("News and offers").selectOption("One per quarter"));
      yield* asked(() => save.click());
      yield* asked(() => page.getByText("Saved", { exact: true }).waitFor());
      // Who gets into an account is for its customer alone.
      yield* asked(() => page.goto(at("/account/members?do=invite"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* isOff(page.getByRole("button", { name: "Send", exact: true })), "true");
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => bar.getByRole("button", { name: "End" }).click());
      yield* asked(() => page.waitForURL("**/admin/customers/*"));
      yield* asked(() => page.goto(at("/account")));
      yield* asked(() => page.waitForURL(`**/login?next=${encodeURIComponent(at("/account"))}`));
      assert.deepStrictEqual(problems, []);

      // She reads German, whatever staff read.
      const own = yield* visitor(browser, { baseURL: url, locale: "de" });
      yield* signIn(own, url, "customer", lena);
      const theirs = yield* opened(own);
      yield* asked(() => theirs.goto(at("/account/members")));
      const told = theirs.getByRole("row").filter({ hasText: "A call on Monday" });
      yield* asked(() => told.getByText("Neuigkeiten und Angeboten einmal pro Quartal zugestimmt").waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("say whose something is, and what sticks to them, wherever something of a customer is shown", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const kinds = [
        "services",
        "domains",
        "orders",
        "invoices",
        "transactions",
        "billables",
        "quotes",
        "disputes",
        "projects",
        "tickets",
      ];
      yield* Effect.forEach(kinds, (kind) =>
        Effect.gen(function* () {
          const record = yield* firstOf(office, `${kind}?customerId=${id}`);
          yield* asked(() => page.goto(at(`/admin/${kind}/${record.id}`), { waitUntil: "networkidle" }));
          yield* asked(() => page.getByText("Wants a call before anything").first().waitFor());
          const whose = page
            .locator("main aside section")
            .filter({ has: page.getByRole("heading", { name: "Customer" }) });
          yield* asked(() => page.locator("main .figures").getByRole("link", { name: "Lena Schmidt" }).waitFor());
          // A ticket has a card of its own, which names a state only if something is not well.
          const known = kind === "tickets" ? "lena@example.com" : "Active";
          yield* asked(() => whose.getByText(known, { exact: true }).first().waitFor());
        }),
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep the customer open beside one page after the other, and the way back to where one came from", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize({ width: 1680, height: 1000 }));
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      const held = page.locator("main section", { has: page.getByRole("heading", { name: "Services" }) }).last();
      yield* asked(() => held.getByRole("link", { name: "All", exact: true }).click());
      const list = `**/admin/services?customerId=${id}`;
      yield* asked(() => page.waitForURL(list));
      const service = page.locator("main tbody th a").first();
      yield* asked(() => service.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const beside = page.locator(".side").getByText(lena);
      yield* asked(() => page.getByRole("button", { name: "Open beside the page" }).click());
      yield* asked(() => beside.waitFor());
      yield* asked(() => page.locator("main a[href*='/admin/orders/']").first().click());
      yield* asked(() => page.waitForURL("**/admin/orders/*"));
      yield* asked(() => beside.waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => page.goBack());
      yield* asked(() => page.waitForURL(list));
      yield* asked(() => service.waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => page.waitForURL(`**/admin/customers/${id}`));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff agree on a term with one press and take it back, and change one part of the details alone", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${hanako}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      const sent = (end: string) =>
        asked(() =>
          page.waitForRequest((request) => request.method() === "PATCH" && String.endsWith(end)(request.url())),
        );
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      const term = page.getByRole("switch", { name: "No late fees" });
      const [agreed] = yield* Effect.all([sent(`/${id}/terms`), asked(() => term.click())], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(agreed.postDataJSON(), { lateFeeExempt: true });
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => page.getByText("Undone").waitFor());
      assert.isFalse(yield* asked(() => term.isChecked()));

      yield* asked(() => page.goto(at(`/admin/customers/${id}/profile`), { waitUntil: "networkidle" }));
      const change = Effect.fn("change")(function* (part: string, field: string, value: string) {
        yield* asked(() => page.locator(`main a[href*='edit=${part}']`).click());
        const front = page.locator("dialog[open]");
        yield* asked(() => front.locator(`[name='${field}']`).fill(value));
        const [changed] = yield* Effect.all(
          [sent(`/${id}`), asked(() => front.locator("button[type=submit]").click())],
          { concurrency: "unbounded" },
        );
        yield* asked(() => page.waitForURL(`**/admin/customers/${id}/profile`));
        yield* asked(() => page.locator("main").getByText(value).first().waitFor());
        return changed.postDataJSON();
      });
      assert.hasAllKeys(yield* change("contact", "company", "山田商店"), ["name", "company", "phone"]);
      assert.hasAllKeys(yield* change("address", "address.lines", "渋谷区神南1-1-1"), ["address"]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );
});
