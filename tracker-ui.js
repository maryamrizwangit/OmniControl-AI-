// tracker page only: saves the voice language the person picks (tracker.js reads it from storage)
const langSel = document.getElementById("lang");
if (langSel) langSel.addEventListener("change", () => chrome.storage.local.set({ voiceLang: langSel.value }));
