// Toolbar icon opens (or focuses) the OmniControl AI tab, which then shows a small floating pill.
chrome.action.onClicked.addListener(async (tab) => {
  const url = chrome.runtime.getURL("tracker.html");
  const found = await chrome.tabs.query({ url: url + "*" });
  if (found.length) { chrome.tabs.update(found[0].id, { active: true }); chrome.windows.update(found[0].windowId, { focused: true }); return; }
  chrome.tabs.create({ url: url + "?back=" + (tab && tab.id ? tab.id : ""), pinned: true, active: true });
});

// First install: greet the new user with the welcome tour instead of a settings page.
chrome.runtime.onInstalled.addListener((d) => {
  if (d.reason === "install") { chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }); }
});

// Open (or focus) one of our own pages: the Playground or the welcome tour.
async function openPage(page, sender) {
  if (!["playground", "welcome", "studio", "home"].includes(page)) return;
  const url = chrome.runtime.getURL(page + ".html");
  const found = await chrome.tabs.query({ url: url + "*" });
  if (found.length) { chrome.tabs.update(found[0].id, { active: true }); chrome.windows.update(found[0].windowId, { focused: true }); return; }
  chrome.tabs.create({ url });
}

// "Start browsing" at the end of the tour: open a start page, then start OmniControl AI (camera is already allowed) and come back to it.
async function launch() {
  const page = await chrome.tabs.create({ url: "https://www.google.com/", active: false });
  const url = chrome.runtime.getURL("tracker.html");
  const found = await chrome.tabs.query({ url: url + "*" });
  if (found.length) { chrome.tabs.update(page.id, { active: true }); return; }
  chrome.tabs.create({ url: url + "?back=" + page.id + "&autostart=1", pinned: true, active: true });
}

chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m) return;
  if (m.kind === "open") openPage(m.page, sender);
  if (m.kind === "launch") launch();
});
