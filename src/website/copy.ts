/** Copies commands from the manual. The buttons are there for whoever has scripts and a clipboard, and hidden for all others. */

/** For as long it is said that it worked. */
const told = 2000;

const buttons = isSecureContext ? document.querySelectorAll<HTMLButtonElement>("button.copy") : [];

for (const button of buttons) {
  const icon = button.querySelector(".md-icon");
  const say = (name: string, label: string) => {
    icon?.replaceChildren(name);
    button.ariaLabel = label;
  };
  button.hidden = false;
  button.addEventListener("click", () => {
    void navigator.clipboard.writeText(button.parentElement?.querySelector("pre")?.textContent ?? "").then(() => {
      say("check", "Copied");
      // oxlint-disable-next-line effecttsgo/global-timers -- Effect is far larger than all that the manual loads.
      setTimeout(say, told, "content_copy", "Copy");
    });
  });
}
