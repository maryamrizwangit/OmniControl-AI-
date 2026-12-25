// OmniControl AI · voice command understanding.
// parse(text) -> an intent object, or null when the phrase is a page-level command (click / type / numbers ...) that the page handles.
// Intents with fast:true use a closed vocabulary, so they are safe to run the moment the words are stable (before Chrome finalises the sentence).
(function (root) {
  "use strict";

  // ---------- sites: say "open <name>" ----------
  const SITES = {
    google: "https://www.google.com", youtube: "https://www.youtube.com", gmail: "https://mail.google.com", maps: "https://www.google.com/maps",
    drive: "https://drive.google.com", docs: "https://docs.google.com/document", sheets: "https://docs.google.com/spreadsheets", slides: "https://docs.google.com/presentation",
    calendar: "https://calendar.google.com", photos: "https://photos.google.com", translate: "https://translate.google.com", news: "https://news.google.com",
    meet: "https://meet.google.com", classroom: "https://classroom.google.com", playstore: "https://play.google.com", chromewebstore: "https://chromewebstore.google.com",
    instagram: "https://www.instagram.com", facebook: "https://www.facebook.com", messenger: "https://www.messenger.com", whatsapp: "https://web.whatsapp.com",
    twitter: "https://x.com", x: "https://x.com", tiktok: "https://www.tiktok.com", snapchat: "https://www.snapchat.com", telegram: "https://web.telegram.org",
    linkedin: "https://www.linkedin.com", pinterest: "https://www.pinterest.com", reddit: "https://www.reddit.com", tumblr: "https://www.tumblr.com", threads: "https://www.threads.net",
    discord: "https://discord.com/app", twitch: "https://www.twitch.tv", quora: "https://www.quora.com", medium: "https://medium.com",
    netflix: "https://www.netflix.com", primevideo: "https://www.primevideo.com", disneyplus: "https://www.disneyplus.com", hulu: "https://www.hulu.com", hbomax: "https://www.max.com", max: "https://www.max.com",
    spotify: "https://open.spotify.com", soundcloud: "https://soundcloud.com", applemusic: "https://music.apple.com", youtubemusic: "https://music.youtube.com", vimeo: "https://vimeo.com",
    amazon: "https://www.amazon.com", ebay: "https://www.ebay.com", walmart: "https://www.walmart.com", target: "https://www.target.com", etsy: "https://www.etsy.com",
    aliexpress: "https://www.aliexpress.com", alibaba: "https://www.alibaba.com", flipkart: "https://www.flipkart.com", daraz: "https://www.daraz.pk", shopify: "https://www.shopify.com",
    wikipedia: "https://www.wikipedia.org", github: "https://github.com", gitlab: "https://gitlab.com", stackoverflow: "https://stackoverflow.com", codepen: "https://codepen.io",
    chatgpt: "https://chatgpt.com", openai: "https://openai.com", claude: "https://claude.ai", gemini: "https://gemini.google.com", copilot: "https://copilot.microsoft.com", perplexity: "https://www.perplexity.ai",
    bing: "https://www.bing.com", duckduckgo: "https://duckduckgo.com", yahoo: "https://www.yahoo.com", outlook: "https://outlook.live.com", office: "https://www.office.com",
    onedrive: "https://onedrive.live.com", dropbox: "https://www.dropbox.com", notion: "https://www.notion.so", trello: "https://trello.com", slack: "https://app.slack.com",
    zoom: "https://zoom.us", teams: "https://teams.microsoft.com", canva: "https://www.canva.com", figma: "https://www.figma.com", paypal: "https://www.paypal.com",
    uber: "https://www.uber.com", airbnb: "https://www.airbnb.com", booking: "https://www.booking.com", tripadvisor: "https://www.tripadvisor.com", zillow: "https://www.zillow.com",
    imdb: "https://www.imdb.com", weather: "https://weather.com", cnn: "https://www.cnn.com", bbc: "https://www.bbc.com", nytimes: "https://www.nytimes.com", espn: "https://www.espn.com",
    udemy: "https://www.udemy.com", coursera: "https://www.coursera.org", khanacademy: "https://www.khanacademy.org", duolingo: "https://www.duolingo.com", quran: "https://quran.com",
    indeed: "https://www.indeed.com", glassdoor: "https://www.glassdoor.com", upwork: "https://www.upwork.com", fiverr: "https://www.fiverr.com", chrome: "https://www.google.com/chrome",
    adsense: "https://www.google.com/adsense", admob: "https://admob.google.com", playconsole: "https://play.google.com/console", firebase: "https://console.firebase.google.com", androidstudio: "https://developer.android.com/studio"
  };
  const ALIAS = {
    insta: "instagram", ig: "instagram", instagramcom: "instagram", fb: "facebook", face: "facebook", yt: "youtube", utube: "youtube", youtub: "youtube", youtubecom: "youtube", gmailcom: "gmail",
    mail: "gmail", email: "gmail", whatsup: "whatsapp", whatsapp: "whatsapp", watsapp: "whatsapp", wassap: "whatsapp", tweeter: "twitter", tictok: "tiktok", tiktock: "tiktok",
    linkdin: "linkedin", linkedln: "linkedin", pinrest: "pinterest", snap: "snapchat", netflicks: "netflix", amazoncom: "amazon", prime: "primevideo", amazonprime: "primevideo", primevideos: "primevideo",
    disney: "disneyplus", googlemaps: "maps", map: "maps", googledrive: "drive", googledocs: "docs", googlesheets: "sheets", googleslides: "slides", googlecalendar: "calendar", googlephotos: "photos",
    googletranslate: "translate", googlenews: "news", googlemeet: "meet", googleclassroom: "classroom", googleplay: "playstore", play: "playstore", googleplaystore: "playstore", appstore: "playstore",
    webstore: "chromewebstore", chromestore: "chromewebstore", googlechrome: "chrome", gpt: "chatgpt", chatgbt: "chatgpt", chatgpts: "chatgpt", chat: "chatgpt", openaichat: "chatgpt", bard: "gemini",
    stack: "stackoverflow", stackoverflowcom: "stackoverflow", git: "github", wiki: "wikipedia", wikipediaorg: "wikipedia", ytmusic: "youtubemusic", music: "youtubemusic", applemusic: "applemusic",
    hbo: "hbomax", ali: "aliexpress", express: "aliexpress", ddg: "duckduckgo", gdrive: "drive", gdocs: "docs", gsheets: "sheets", gmeet: "meet", skype: "teams", msteams: "teams",
    xcom: "x", whats: "whatsapp", whatsap: "whatsapp", bbcnews: "bbc", cnnnews: "cnn", nytimescom: "nytimes", newyorktimes: "nytimes", ny: "nytimes", twitterx: "twitter", threadsapp: "threads", coran: "quran", koran: "quran", console: "playconsole", googleplayconsole: "playconsole", googleadmob: "admob", googleadsense: "adsense", studio: "androidstudio"
  };
  // names that are also everyday words: only open them after "open/go to", never when said alone
  const BARE_NO = new Set(["maps", "map", "news", "mail", "email", "docs", "play", "music", "photos", "drive", "meet", "max", "target", "x", "chat", "chrome", "calendar", "slides", "sheets", "translate", "weather", "booking", "express", "console", "studio", "prime", "git", "face", "snap", "zoom", "teams", "office", "office", "disney", "wiki", "stack"]);

  // ---------- search engines ----------
  const ENGINES = {
    google: q => "https://www.google.com/search?q=" + q, youtube: q => "https://www.youtube.com/results?search_query=" + q, amazon: q => "https://www.amazon.com/s?k=" + q,
    wikipedia: q => "https://en.wikipedia.org/w/index.php?search=" + q, maps: q => "https://www.google.com/maps/search/" + q, images: q => "https://www.google.com/search?tbm=isch&q=" + q,
    bing: q => "https://www.bing.com/search?q=" + q, duckduckgo: q => "https://duckduckgo.com/?q=" + q, github: q => "https://github.com/search?q=" + q,
    reddit: q => "https://www.reddit.com/search/?q=" + q, twitter: q => "https://x.com/search?q=" + q, x: q => "https://x.com/search?q=" + q, ebay: q => "https://www.ebay.com/sch/i.html?_nkw=" + q,
    spotify: q => "https://open.spotify.com/search/" + q, netflix: q => "https://www.netflix.com/search?q=" + q, stackoverflow: q => "https://stackoverflow.com/search?q=" + q,
    pinterest: q => "https://www.pinterest.com/search/pins/?q=" + q, linkedin: q => "https://www.linkedin.com/search/results/all/?keywords=" + q, instagram: q => "https://www.google.com/search?q=site:instagram.com+" + q,
    facebook: q => "https://www.facebook.com/search/top?q=" + q, tiktok: q => "https://www.tiktok.com/search?q=" + q, news: q => "https://news.google.com/search?q=" + q,
    shopping: q => "https://www.google.com/search?tbm=shop&q=" + q, flights: q => "https://www.google.com/travel/flights?q=" + q, translate: q => "https://translate.google.com/?text=" + q,
    playstore: q => "https://play.google.com/store/search?q=" + q + "&c=apps", chatgpt: q => "https://chatgpt.com/?q=" + q, claude: q => "https://claude.ai/new?q=" + q
  };
  const ENGINE_ALIAS = { "google maps": "maps", map: "maps", "google images": "images", image: "images", pictures: "images", photos: "images", "you tube": "youtube", yt: "youtube", wiki: "wikipedia",
    "duck duck go": "duckduckgo", ddg: "duckduckgo", "stack overflow": "stackoverflow", "play store": "playstore", "google play": "playstore", insta: "instagram", fb: "facebook", "tik tok": "tiktok", "chat gpt": "chatgpt", gpt: "chatgpt", "google news": "news", "google shopping": "shopping" };
  const ENGINE_RE = Object.keys(ENGINES).concat(Object.keys(ENGINE_ALIAS)).sort((a, b) => b.length - a.length).map(s => s.replace(/ /g, "\\s+")).join("|");
  const engine = s => { s = s.toLowerCase().replace(/\s+/g, " ").trim(); return ENGINES[ENGINE_ALIAS[s] || s] ? (ENGINE_ALIAS[s] || s) : null; };

  const CHROME_PAGES = { history: "chrome://history", downloads: "chrome://downloads", bookmarks: "chrome://bookmarks", extensions: "chrome://extensions", settings: "chrome://settings", "chrome settings": "chrome://settings", passwords: "chrome://password-manager/passwords", "password manager": "chrome://password-manager/passwords", "reading list": "chrome://bookmarks", flags: "chrome://flags", "clear browsing data": "chrome://settings/clearBrowserData", "task manager": "chrome://inspect" };

  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, to: 2, too: 2, for: 4, won: 1, ate: 8, tree: 3 };
  const num = s => (/^\d+$/.test(s) ? +s : NUMW[s] || null);

  const clean = raw => {
    let t = String(raw || "").toLowerCase().replace(/[’']/g, "'").replace(/[.,!?;:"“”]+(\s|$)/g, "$1").replace(/[.,!?;:"“”]+$/g, "").replace(/\s+/g, " ").trim();
    let prev;
    do { prev = t; t = t.replace(/^(?:please|can you|could you|would you|will you|hey|hi|okay|ok|omni(?: control)?(?: ai)?|computer|chrome|i want to|i wanna|i would like to|i'd like to|i need to|let's|lets|go ahead and|just|now|and|then|so|um|uh)\s+/, ""); } while (t !== prev);
    return t.replace(/\s+(?:please|now|for me|thanks|thank you|right now|quickly)$/, "").trim();
  };

  // "open <what>" -> a URL, or "ambiguous" when the words could also be a button on the page
  function resolveSite(what) {
    let n = what.toLowerCase().replace(/^(?:the|a|an|my|up|to)\s+/, "").replace(/\s+(?:website|web site|site|app|application|page|homepage|home page|web|online)$/, "").trim();
    n = n.replace(/'/g, "").replace(/\s+dot\s+/g, ".").replace(/\s*\.\s*/g, ".");
    if (!n) return null;
    if (/^https?:\/\//.test(n)) return { url: n, sure: true };
    const flat0 = n.replace(/[\s.-]/g, ""), flat1 = flat0.replace(/(com|org|net)$/, "");
    const key = [flat0, flat1].map(k => (SITES[k] ? k : ALIAS[k])).find(k => k && SITES[k]);
    if (key && SITES[key]) return { url: SITES[key], sure: true, key, name: key };
    const dom = n.replace(/\s+/g, "");
    if (/^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/.test(dom)) return { url: "https://" + dom, sure: true, name: dom };
    return { url: "https://www.google.com/search?btnI=1&q=" + encodeURIComponent(n), sure: false, name: n, lucky: true };   // unknown name: Google's "I'm feeling lucky" jumps to the official site
  }

  // words that mean "something on this page", not "a website"
  const PAGE_WORDS = /\b(link|links|result|results|picture|pictures|image|photo|thumbnail|button|video|box|field|input|menu|checkbox|tab|number|this|that|it|here|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last)\b|^\d+$/;

  // single words that are also the start of a longer command ("click" ... "click Sign in") wait for the end of the sentence
  const NON_FAST = new Set(["back", "end", "click", "tap", "select", "press", "choose", "go", "send", "play", "mute", "unmute", "stop", "clear", "delete", "copy", "cut", "bookmark", "click this", "click that", "click it", "right", "left click"]);
  function parse(raw) { const r = parse0(raw); if (r && r.fast && NON_FAST.has(r.raw)) r.fast = false; return r; }
  function parse0(raw) {
    const t = clean(raw); let m; if (!t) return null;
    const A = (o) => Object.assign({ raw: t }, o);

    // --- sleep / wake / modes / sound ---
    if (/^(?:wake up|wake|resume|start listening|listen|i'm back|im back|unpause)$/.test(t)) return A({ a: "wake", fast: true });
    if (/^(?:sleep|go to sleep|stop listening|pause listening|mute yourself|be quiet)$/.test(t)) return A({ a: "sleep", fast: true });
    if ((m = t.match(/^(?:switch to |switch |use |enable |start |activate |turn on |go to |change to )?(hand|hands|head|nose|knows|voice|all|everything)(?: (?:control|mode|controls|control mode|features|only))?$/)) && (/\b(mode|control|controls|features|only)\b|^(?:switch|use|enable|start|activate|turn on|change to)/.test(t))) {
      return A({ a: "mode", v: { hand: "hands", knows: "nose", everything: "all" }[m[1]] || m[1], fast: true });
    }
    if (/^(?:all|everything) (?:mode|control|features)$/.test(t)) return A({ a: "mode", v: "all", fast: true });
    if (/^sounds? (off|on)$/.test(t) || /^(?:turn |switch )?sounds? (off|on)$/.test(t)) return A({ a: "sound", on: /on$/.test(t), fast: true });
    if (/^(?:voice commands|what can i say|show commands|command list)$/.test(t)) return null;

    // --- history-style navigation ---
    if (/^(?:go back|back|previous page|navigate back|page back|take me back|back page)$/.test(t)) return A({ a: "nav", op: "back", fast: true });
    if (/^(?:go forward|forward|next page|navigate forward|page forward)$/.test(t)) return A({ a: "nav", op: "forward", fast: true });
    if (/^(?:hard refresh|hard reload|force refresh|force reload|refresh without cache)$/.test(t)) return A({ a: "nav", op: "hard", fast: true });
    if (/^(?:refresh|reload|refresh page|reload page|refresh this page|reload this page|refresh the page|reload the page|refresh tab|reload tab|update page|refresh it)$/.test(t)) return A({ a: "nav", op: "reload", fast: true });
    if (/^(?:stop|stop loading|stop page|stop this page|cancel loading)$/.test(t)) return A({ a: "nav", op: "stop", fast: true });
    if (/^(?:go home|home page|home|open home|homepage)$/.test(t)) return A({ a: "open", url: "https://www.google.com", name: "home", fast: true });

    // --- tabs & windows ---
    if (/^(?:new tab|open (?:a )?new tab|open tab|create (?:a )?new tab|add tab|add new tab|another tab)$/.test(t)) return A({ a: "tab", op: "new", fast: true });
    if (/^(?:close tab|close this tab|close the tab|close current tab|close the current tab|shut tab|remove tab|close page|close this page|close this)$/.test(t)) return A({ a: "tab", op: "close", fast: true });
    if (/^(?:close other tabs|close all other tabs|close all tabs except this|close other pages)$/.test(t)) return A({ a: "tab", op: "closeOthers", fast: true });
    if (/^(?:next tab|tab right|right tab|go to next tab|switch tab|switch to next tab|move to next tab|next page tab|tab next)$/.test(t)) return A({ a: "tab", op: "next", fast: true });
    if (/^(?:previous tab|prev tab|last tab used|tab left|left tab|go to previous tab|switch to previous tab|move to previous tab|back tab|tab previous|before tab)$/.test(t)) return A({ a: "tab", op: "prev", fast: true });
    if (/^(?:first tab|go to first tab|leftmost tab)$/.test(t)) return A({ a: "tab", op: "first", fast: true });
    if (/^(?:last tab|go to last tab|rightmost tab|final tab)$/.test(t)) return A({ a: "tab", op: "last", fast: true });
    if ((m = t.match(/^(?:go to |switch to |open |show |select )?tab (?:number )?(\w+)$/)) && num(m[1])) return A({ a: "tab", op: "index", n: num(m[1]) });
    if (/^(?:reopen (?:the )?(?:closed )?tab|restore (?:the )?(?:closed )?tab|reopen last tab|undo close tab|open closed tab|reopen closed page|bring back (?:the )?tab)$/.test(t)) return A({ a: "tab", op: "reopen", fast: true });
    if (/^(?:duplicate tab|duplicate this tab|clone tab|copy tab)$/.test(t)) return A({ a: "tab", op: "duplicate", fast: true });
    if (/^(?:pin tab|pin this tab|pin this)$/.test(t)) return A({ a: "tab", op: "pin", fast: true });
    if (/^(?:unpin tab|unpin this tab|unpin this)$/.test(t)) return A({ a: "tab", op: "unpin", fast: true });
    if (/^(?:mute tab|mute this tab|mute site|mute this site|silence tab)$/.test(t)) return A({ a: "tab", op: "mute", fast: true });
    if (/^(?:unmute tab|unmute this tab|unmute site|unmute this site)$/.test(t)) return A({ a: "tab", op: "unmute", fast: true });
    if (/^(?:new window|open (?:a )?new window|create (?:a )?new window)$/.test(t)) return A({ a: "window", op: "new", fast: true });
    if (/^(?:new incognito(?: window| tab)?|open incognito(?: window| tab)?|incognito(?: mode| window)?|private window|new private window|open (?:a )?private window|go incognito)$/.test(t)) return A({ a: "window", op: "incognito", fast: true });
    if (/^(?:close window|close this window|close the window|close browser)$/.test(t)) return A({ a: "window", op: "close", fast: true });
    if (/^(?:full ?screen|go full ?screen|enter full ?screen|make full ?screen|browser full ?screen)$/.test(t)) return A({ a: "window", op: "fullscreen", fast: true });
    if (/^(?:exit full ?screen|leave full ?screen|normal window|restore window|restore|un ?maximi[sz]e|window normal|window restore)$/.test(t)) return A({ a: "window", op: "normal", fast: true });
    if (/^(?:maximi[sz]e|maximi[sz]e window|make window bigger|window maximi[sz]e)$/.test(t)) return A({ a: "window", op: "maximized", fast: true });
    if (/^(?:minimi[sz]e|minimi[sz]e window|hide window|window minimi[sz]e)$/.test(t)) return A({ a: "window", op: "minimized", fast: true });
    if (/^(?:bookmark|bookmark this|bookmark page|bookmark this page|add bookmark|add to bookmarks|save this page|save page|favourite this|favorite this|star this page)$/.test(t)) return A({ a: "bookmark", fast: true });
    if (/^(?:print|print page|print this page|print this|print the page)$/.test(t)) return A({ a: "print", fast: true });
    if (/^(?:zoom in|bigger|make it bigger|make bigger|text bigger|increase zoom|zoom bigger|enlarge)$/.test(t)) return A({ a: "zoom", op: "in", fast: true });
    if (/^(?:zoom out|smaller|make it smaller|make smaller|text smaller|decrease zoom|zoom smaller|shrink)$/.test(t)) return A({ a: "zoom", op: "out", fast: true });
    if (/^(?:reset zoom|zoom reset|normal size|actual size|default zoom|zoom normal|zoom hundred|zoom 100)$/.test(t)) return A({ a: "zoom", op: "reset", fast: true });
    if ((m = t.match(/^(?:open |show |go to |take me to )?(?:the )?(?:chrome )?(history|downloads|bookmarks|extensions|settings|chrome settings|passwords|password manager|reading list|flags|clear browsing data|task manager)(?: page| tab| manager)?$/)) && CHROME_PAGES[m[1]]) return A({ a: "chrome", url: CHROME_PAGES[m[1]], name: m[1], fast: true });

    // --- scrolling (closed vocabulary; the page does the work) ---
    if (/^(?:scroll down|down|go down|move down|scroll a bit|scroll a little|scroll down a bit|scroll down a little|scroll down more)$/.test(t)) return A({ a: "cmd", name: "down", fast: true });
    if (/^(?:scroll up|up|go up|move up|scroll up a bit|scroll up a little|scroll up more|scroll back)$/.test(t)) return A({ a: "cmd", name: "up", fast: true });
    if (/^(?:take me |go |jump |scroll |move |back )?(?:to )?(?:the )?(?:top|beginning|start)(?: of (?:the |this )?page)?$/.test(t)) return A({ a: "cmd", name: "top", fast: true });
    if (/^(?:take me |go |jump |scroll |move )?(?:to )?(?:the )?(?:bottom|end)(?: of (?:the |this )?page)?$/.test(t)) return A({ a: "cmd", name: "bottom", fast: true });
    if (/^(?:scroll left|move left|pan left)$/.test(t)) return A({ a: "page", text: "scroll left", fast: true });
    if (/^(?:scroll right|move right|pan right)$/.test(t)) return A({ a: "page", text: "scroll right", fast: true });
    if (/^(?:page down|next screen|scroll page down|screen down)$/.test(t)) return A({ a: "page", text: "page down", fast: true });
    if (/^(?:page up|previous screen|scroll page up|screen up)$/.test(t)) return A({ a: "page", text: "page up", fast: true });
    if (/^(?:click|tap|left click|click here|click it|click that|click this|select|press|choose|click on it|click now)$/.test(t)) return A({ a: "cmd", name: "click", fast: true });
    if (/^(?:right click|context menu)$/.test(t)) return A({ a: "cmd", name: "rclick", fast: true });
    if (/^(?:double click|double tap)$/.test(t)) return A({ a: "cmd", name: "dblclick", fast: true });
    if (/^(?:calibrate|fit my hand|calibrate hand)$/.test(t)) return A({ a: "calibrate", fast: true });
    if (/^(?:run test|start test)$/.test(t)) return A({ a: "test", fast: true });

    // --- page-level closed commands (video, keys, numbers, help): canonical text goes to the page ---
    if (/^(?:play|pause|resume video|play video|pause video|stop video|mute|unmute|volume up|volume down|louder|quieter|skip forward|skip ahead|skip back|rewind|faster|slower|restart video|play pause|toggle play)$/.test(t)) {
      const map = { "resume video": "play", "play video": "play", "pause video": "pause", "stop video": "pause", louder: "volume up", quieter: "volume down", "play pause": "pause", "toggle play": "pause" };
      return A({ a: "page", text: map[t] || t, fast: true });
    }
    if (/^(?:show numbers|numbers|number links|number the links|show links|label links|number everything)$/.test(t)) return A({ a: "page", text: "show numbers", fast: true });
    if (/^(?:hide numbers|numbers off|remove numbers|clear numbers)$/.test(t)) return A({ a: "page", text: "hide numbers", fast: true });
    if (/^(?:help|what can i say|show commands|show help)$/.test(t)) return A({ a: "page", text: "help", fast: true });
    if (/^(?:close help|hide help)$/.test(t)) return A({ a: "page", text: "close help", fast: true });
    if (/^(?:enter|submit|press enter|hit enter|confirm|go|search it|send)$/.test(t)) return A({ a: "page", text: "enter", fast: true });
    if (/^(?:select all|copy|cut|undo|redo|clear|delete|backspace|escape|press escape|tab key|space)$/.test(t)) return A({ a: "page", text: t === "tab key" ? "press tab" : t === "space" ? "press space" : t === "escape" ? "press escape" : t, fast: true });

    // --- search ---
    const enc = encodeURIComponent;
    if ((m = t.match(new RegExp("^(?:search|look up|google|find|look for|lookup)\\s+(?:for\\s+)?(.+?)\\s+(?:on|in|at|using|with)\\s+(" + ENGINE_RE + ")$")))) { const e = engine(m[2]); if (e) return A({ a: "open", url: ENGINES[e](enc(m[1])), name: "search " + m[1] }); }
    if ((m = t.match(new RegExp("^(?:search|look up|find|look for|lookup)\\s+(" + ENGINE_RE + ")\\s+(?:for\\s+)?(.+)$")))) { const e = engine(m[1]); if (e) return A({ a: "open", url: ENGINES[e](enc(m[2])), name: "search " + m[2] }); }
    if ((m = t.match(new RegExp("^(" + ENGINE_RE + ")\\s+search\\s+(?:for\\s+)?(.+)$")))) { const e = engine(m[1]); if (e) return A({ a: "open", url: ENGINES[e](enc(m[2])), name: "search " + m[2] }); }
    if ((m = t.match(/^play\s+(.+?)(?:\s+(?:on|in)\s+(?:youtube|you tube))?$/)) && !/^(?:video|music|it|this|that|pause|song)$/.test(m[1])) return A({ a: "open", url: ENGINES.youtube(enc(m[1])), name: "play " + m[1] });
    if ((m = t.match(/^(?:watch)\s+(.+?)(?:\s+(?:on|in)\s+(?:youtube|you tube))?$/))) return A({ a: "open", url: ENGINES.youtube(enc(m[1])), name: "watch " + m[1] });
    if ((m = t.match(/^(?:navigate|directions|take me|drive|route|show me the way|how do i get) to (.+)/))) { if (!/^(?:tab|the (?:top|bottom)|top|bottom|page)/.test(m[1])) return A({ a: "open", url: "https://www.google.com/maps/dir/?api=1&destination=" + enc(m[1]), name: "route to " + m[1] }); }
    if ((m = t.match(/^(?:weather|temperature|forecast)(?: (?:in|for|at))?\s*(.*)$/))) return A({ a: "open", url: ENGINES.google(enc("weather " + m[1])), name: "weather" });
    if ((m = t.match(/^(?:what is|what's|what are|who is|who was|who are|where is|where's|when is|when was|why is|why does|how to|how do you|how many|how much|define|meaning of|translate|convert|news about|latest news on|tell me about|show me)\s+(.+)$/)) && t.split(" ").length >= 3 && !/^(?:how (?:do|can) i|what can i|what gestures|what do i|what is my|show me (?:the )?(?:gestures|help|numbers|links))/.test(t) && !/^show me (?:the )?(?:first|second|third|numbers)/.test(t)) return A({ a: "open", url: ENGINES.google(enc(t)), name: "search" });
    if ((m = t.match(/^(?:search|google|look up|lookup|search for|find online|search online for|search the web for|web search)\s*(?:for\s+)?(.+)$/)) && m[1]) return A({ a: "search", q: m[1], url: ENGINES.google(enc(m[1])), name: "search " + m[1] });

    // --- open <site> ---
    if ((m = t.match(/^(?:open|go to|goto|visit|launch|start|browse|browse to|load|show|take me to|navigate to|bring up|pull up|switch to|run)\s+(.+)$/))) {
      const what = m[1].replace(/^(?:the|a|an|my)\s+/, "");
      if (CHROME_PAGES[what]) return A({ a: "chrome", url: CHROME_PAGES[what], name: what, fast: true });
      if (/^(?:the )?(?:help|playground|lesson|tutorial|studio|access studio|accessibility)/.test(what)) return null;
      if (PAGE_WORDS.test(what) && !/\.[a-z]{2,}/.test(what)) return null;
      const r = resolveSite(what);
      if (r) { return A({ a: "open", url: r.url, name: r.name, fast: !!r.sure && !!r.key, fb: !r.sure ? r.url : undefined, ambiguous: !r.sure }); }
    }
    // a bare, well-known site name: "instagram"
    { const flat = t.replace(/[\s.-]/g, ""); const key = SITES[flat] ? flat : ALIAS[flat];
      if (key && SITES[key] && !BARE_NO.has(flat) && !BARE_NO.has(key) && flat.length >= 4) return A({ a: "open", url: SITES[key], name: key, fast: true }); }
    // a spoken web address: "wikipedia dot org"
    if (/^[a-z0-9-]+(?: dot [a-z0-9-]+)+$|^[a-z0-9-]+(\.[a-z0-9-]+)+\.[a-z]{2,}$/.test(t) && !/\s(?!dot)/.test(t.replace(/ dot /g, "."))) { const r = resolveSite(t); if (r && r.sure) return A({ a: "open", url: r.url, name: r.name }); }
    return null;
  }

  const api = { parse, clean, resolveSite, SITES, ENGINES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NLU = api;
})(typeof self !== "undefined" ? self : this);
