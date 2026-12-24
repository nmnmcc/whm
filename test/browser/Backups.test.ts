/** How whoever runs wsctl sets up its backups, and sees whether they are made. */
import { assert, layer } from "@effect/vitest";
import { Effect, HashMap, Layer, Ref } from "effect";

import { SftpServer, user } from "../support/sftp.ts";
import { asked, listenTo, obstacles, opened, wide } from "./person.ts";
import { at, Office, services } from "./walk.ts";

layer(Layer.provideMerge(SftpServer.layer, services), { timeout: "2 minutes", excludeTestServices: true })(
  "The backups",
  (it) => {
    it.effect("go to a server once it is tried, and the page says how each was made or why it was not", () =>
      Effect.gen(function* () {
        const server = yield* SftpServer;
        const page = yield* opened(yield* Office);
        const problems = listenTo(page);
        const inFront = page.locator("dialog[open]");
        const press = (name: string) => asked(() => page.getByRole("button", { name, exact: true }).click());
        const pressInFront = (name: string) => asked(() => inFront.getByRole("button", { name, exact: true }).click());
        const fill = (label: string, value: string) =>
          asked(() => inFront.getByRole("textbox", { name: label }).first().fill(value));
        const row = (name: RegExp) => asked(() => page.getByRole("row", { name }).waitFor());
        yield* asked(() => page.setViewportSize(wide));

        yield* asked(() => page.goto(at("/admin/backups"), { waitUntil: "networkidle" }));
        yield* asked(() => page.getByText("No backups", { exact: true }).waitFor());
        yield* asked(() => page.getByRole("link", { name: "Backup settings" }).click());
        yield* asked(() => inFront.getByRole("radio", { name: "SFTP server" }).check());
        yield* pressInFront("Create key");
        const line = yield* asked(() => inFront.getByText(/^ssh-ed25519 /u).innerText());
        yield* server.authorize(line);
        yield* fill("Server", "127.0.0.1");
        yield* fill("Port", `${server.port}`);
        yield* fill("User", user);
        yield* fill("Folder", "backups");
        yield* fill("Fingerprint of the server", server.hostKey);
        yield* fill("Days to keep", "7");

        // What is tried is what is filled in, though nothing of it is saved yet.
        yield* pressInFront("Test");
        yield* asked(() => page.getByText("Destination works").waitFor());
        assert.deepStrictEqual(yield* obstacles(page), []);
        yield* asked(() => page.setViewportSize(wide));
        yield* pressInFront("Save");
        yield* asked(() => inFront.waitFor({ state: "detached" }));

        yield* press("Back up now");
        yield* row(/ Verified .* Download$/u);
        assert.strictEqual(HashMap.size(yield* Ref.get(server.files)), 1);

        yield* Ref.set(server.trouble, "full");
        yield* press("Back up now");
        yield* asked(() => page.getByRole("heading", { name: "Last attempt" }).waitFor());
        yield* row(/^Writing Failed/u);
        yield* row(/^Verification Not run/u);
        assert.deepStrictEqual(yield* obstacles(page), []);
        assert.deepStrictEqual(problems, []);
      }).pipe(Effect.scoped),
    );
  },
);
