/** Copies commands from the manual. The buttons are there for whoever has scripts and a clipboard, and hidden for all others. */

/** For as long it is said that it worked. */
const told = 2000;

const buttons = isSecureContext ? document.querySelectorAll<HTMLButtonElement>("button.copy") : [];

for (const button of buttons) {
  const say = (isCopied: boolean) => {
    // The style shows the one or the other icon for it.
    button.toggleAttribute("data-copied", isCopied);
    button.ariaLabel = isCopied ? "Copied" : "Copy";
  };
  button.hidden = false;
  button.addEventListener("click", () => {
    void navigator.clipboard.writeText(button.parentElement?.querySelector("pre")?.textContent ?? "").then(() => {
      say(true);
      // oxlint-disable-next-line effecttsgo/global-timers -- Effect is far larger than all that the manual loads.
      setTimeout(say, told, false);
    });
  });
}
