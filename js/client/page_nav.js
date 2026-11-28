const captureMode = new URLSearchParams(location.search).get("capture") === "1";

function refused(what) {
  if (!captureMode) return false;
  console.warn("[nav] " + what + " suppressed in capture mode");
  return true;
}

export function reloadPage(reason = "reload") {
  if (refused(reason)) return;
  location.reload();
}

export function replacePage(href) {
  if (refused("replace " + href)) return;
  location.replace(href);
}

export function assignPage(href) {
  if (refused("assign " + href)) return;
  location.href = href;
}
