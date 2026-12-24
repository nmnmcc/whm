/** How staff tell of an outage: from a draft that nobody else sees to the summary of what was learned. */
import { assert, layer } from "@effect/vitest";
import { Effect, String } from "effect";
import type { Page } from "playwright-core";

import { open, signIn } from "#demo/Browser";
import { staffEmail } from "#demo/Sample";

import { Installation } from "./installation.ts";
import { asked, cutOff, entryIn, listenTo, narrow, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

const press = (page: Page, name: string) => asked(() => page.getByRole("button", { name, exact: true }).last().click());
const heading = (page: Page, name: string) =>
  asked(() => page.getByRole("main").getByRole("heading", { name, exact: true }).first().waitFor());

/** Nothing stands in anybody's way and nothing is cut off, on a phone and on a large screen. */
const looks = Effect.fnUntraced(function* (page: Page, problems: ReadonlyArray<string>) {
  for (const viewport of [narrow, wide]) {
    yield* asked(() => page.setViewportSize(viewport));
    assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], [], page.url());
  }
});

layer(services, { timeout: "2 minutes", excludeTestServices: true })("An outage", (it) => {
  it.effect(
    "is a draft for staff until its first update, and is over with the last one, of which customers get mails",
    () =>
      Effect.gen(function* () {
        const { url } = yield* Installation;
        const client = yield* open(url);
        yield* signIn(client, "staff", staffEmail);
        const [server] = yield* client.staff.setup.servers();
        const { id: serverId, name } = yield* Effect.fromNullishOr(server);
        const { recipients } = yield* client.staff.staffContent.networkIssueAudience({
          query: { kind: "outage", serverId },
        });
        assert.isAbove(recipients, 0);

        const page = yield* opened(yield* Office);
        const problems = listenTo(page);
        const main = page.getByRole("main");
        const front = page.locator("dialog[open]");
        const looksRight = looks(page, problems);
        const views = main.getByRole("navigation", { name: "Network issues" });
        yield* asked(() => page.setViewportSize(wide));

        // The page of a server leads to a form that knows the server.
        yield* asked(() => page.goto(at(`/admin/servers/${serverId}`), { waitUntil: "networkidle" }));
        yield* asked(() => page.locator("main .head .menu > button").click());
        yield* asked(() => entryIn(page, "New network issue").click());
        yield* heading(page, "New network issue");
        assert.strictEqual(yield* asked(() => main.getByLabel(/^Server/u).inputValue()), serverId);
        yield* looksRight;
        yield* asked(() => main.getByLabel("Title", { exact: true }).first().fill("Mails arrive late"));
        yield* asked(() => main.getByRole("checkbox", { name: "Mail", exact: true }).check());
        yield* asked(() => main.getByLabel("Draft for staff only").check());
        yield* press(page, "Save");
        yield* heading(page, "Mails arrive late");
        const address = page.url();
        yield* asked(() => page.goto(at("/admin/network-issues?stage=draft"), { waitUntil: "networkidle" }));
        yield* asked(() => views.getByRole("link", { name: "Drafts 1" }).waitFor());
        yield* looksRight;

        yield* asked(() => main.getByRole("link", { name: "Mails arrive late" }).click());
        yield* asked(() => main.getByLabel("Status", { exact: true }).selectOption({ label: "Investigating" }));
        yield* asked(() => main.getByLabel("Text", { exact: true }).first().fill("We look for the **cause**."));
        yield* asked(() => main.getByLabel("Mail it to customers").check());
        yield* press(page, "Publish");
        yield* asked(() => main.getByText(`Mailed: ${recipients}`).waitFor());
        // What was told is no longer in the form.
        assert.strictEqual(yield* asked(() => main.getByLabel("Text", { exact: true }).first().inputValue()), "");
        assert.include(yield* asked(() => main.innerText()), name);
        yield* looksRight;

        yield* asked(() => main.getByRole("link", { name: "Edit issue" }).click());
        yield* asked(() => front.getByRole("button", { name: "Close", exact: true }).first().click());
        yield* asked(() => front.waitFor({ state: "detached" }));
        yield* asked(() => main.getByRole("link", { name: "Close issue" }).click());
        yield* asked(() => front.getByLabel("Text", { exact: true }).first().fill("All mails have arrived."));
        yield* looksRight;
        yield* press(page, "Close issue");
        yield* asked(() => front.waitFor({ state: "detached" }));
        yield* asked(() => main.getByText("Resolved", { exact: true }).first().waitFor());
        assert.strictEqual(yield* asked(() => main.getByText(`Mailed: ${recipients}`).count()), 2);

        yield* asked(() => main.getByRole("link", { name: "Summary" }).click());
        yield* asked(() => front.getByLabel("Text", { exact: true }).first().fill("The queue was full."));
        yield* asked(() => front.getByLabel("Published").check());
        yield* press(page, "Save");
        yield* asked(() => front.waitFor({ state: "detached" }));
        yield* heading(page, "Summary");
        yield* looksRight;

        // Everyone can read it now, and staff find it among what is over.
        yield* asked(() => page.goto(String.replace("/admin/network-issues", "/status")(address)));
        yield* heading(page, "Mails arrive late");
        yield* asked(() => main.getByText("The queue was full.").waitFor());
        yield* asked(() => page.goto(at("/admin/network-issues?stage=over"), { waitUntil: "networkidle" }));
        yield* asked(() => main.getByRole("link", { name: "Mails arrive late" }).first().waitFor());
        yield* looksRight;
      }).pipe(Effect.scoped),
  );
});
