// Conveniences only: every page works without this file.
"use strict";
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-submit]")) e.target.form.requestSubmit();
});
document.addEventListener("click", (e) => {
  if (!e.target.matches("[data-insert]")) return;
  const box = document.getElementById(e.target.dataset.insert);
  box.setRangeText(e.target.value, box.selectionStart, box.selectionEnd, "end");
  box.focus();
});
document.addEventListener("submit", (e) => {
  const q = e.submitter?.dataset.confirm ?? e.target.dataset.confirm;
  if (q && !window.confirm(q)) e.preventDefault();
});
