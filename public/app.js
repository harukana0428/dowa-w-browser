// どわーwブラウザ — ブラウザUI本体（オリジナル実装）
// プロキシエンジン: Scramjet (controller) + libcurl-transport + Wisp
"use strict";

const $ = (sel) => document.querySelector(sel);
const store = {
  get(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v ?? fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
};

const ENGINES = {
  duckduckgo: { name: "DuckDuckGo", url: (q) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}` },
  brave: { name: "Brave", url: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}` },
  bing: { name: "Bing", url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  google: { name: "Google", url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  yahoo: { name: "Yahoo! JAPAN", url: (q) => `https://search.yahoo.co.jp/search?p=${encodeURIComponent(q)}` },
  startpage: { name: "Startpage", url: (q) => `https://www.startpage.com/sp/search?query=${encodeURIComponent(q)}` },
  ecosia: { name: "Ecosia", url: (q) => `https://www.ecosia.org/search?q=${encodeURIComponent(q)}` },
};
const SHORTCUTS = [
  { name: "YouTube", url: "https://www.youtube.com/", color: "#e62117", letter: "▶" },
  { name: "Reddit", url: "https://www.reddit.com/", color: "#ff4500", letter: "r" },
  { name: "Wikipedia", url: "https://ja.wikipedia.org/", color: "#555c6e", letter: "W" },
  { name: "Google", url: "https://www.google.com/", color: "#4285f4", letter: "G" },
  { name: "GitHub", url: "https://github.com/", color: "#333a45", letter: "⌥" },
  { name: "X", url: "https://x.com/", color: "#14171a", letter: "𝕏" },
  { name: "ニコニコ", url: "https://www.nicovideo.jp/", color: "#252525", letter: "ニ" },
  { name: "Twitch", url: "https://www.twitch.tv/", color: "#9146ff", letter: "T" },
];

const settings = Object.assign(
  { theme: "dark", engine: "bing", cloak: true },
  store.get("dowaBrowserSettings", {})
);
let bookmarks = store.get("dowaBrowserBookmarks", []);
let historyList = store.get("dowaBrowserHistory", []);
let favGames = store.get("dowaBrowserFavGames", []);

function applySettings() {
  document.body.dataset.theme = settings.theme;
  const engine = ENGINES[settings.engine] || ENGINES.bing;
  $("#address").placeholder = `${engine.name}で検索、またはURLを入力`;
  if (settings.cloak) {
    document.title = "MathLab | 数学学習サイト";
    $("#favicon").href = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%93%90%3C/text%3E%3C/svg%3E";
  } else {
    document.title = "どわーwブラウザ";
    $("#favicon").href = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='22' fill='%237aa2f7'/%3E%3Ctext x='50' y='72' font-size='58' font-weight='900' text-anchor='middle' fill='%2310131f'%3E%E3%81%A9%3C/text%3E%3C/svg%3E";
  }
  store.set("dowaBrowserSettings", settings);
}

/* ---------- アドレス入力の解釈 ---------- */
function inputToUrl(input) {
  const text = String(input || "").trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return text;
  // ドメインらしい形（空白なし・ドットあり）ならURLとして扱う
  if (!/\s/.test(text) && /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(text)) {
    return "https://" + text;
  }
  const engine = ENGINES[settings.engine] || ENGINES.bing;
  return engine.url(text);
}
function hostTitle(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return url; }
}

/* ---------- プロキシエンジン起動 ---------- */
let controllerPromise = null;
function bootStatus(text) {
  const bar = $("#boot-status");
  if (!text) { bar.classList.add("hidden"); return; }
  bar.textContent = text;
  bar.classList.remove("hidden");
}
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`読み込み失敗: ${src}`));
    document.head.append(s);
  });
}
function bootProxy() {
  if (controllerPromise) return controllerPromise;
  controllerPromise = (async () => {
    bootStatus("プロキシを起動しています…");
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true })
      );
    }
    const serviceworker = navigator.serviceWorker.controller || registration.active;
    if (!serviceworker) throw new Error("Service Workerが有効になりませんでした");
    for (const src of ["/scram/scramjet.js", "/controller/controller.api.js", "/utils/scramjet-utils.js"]) {
      await loadScript(src);
    }
    const api = window.$scramjetController;
    const { default: LibcurlClient } = await import("/libcurl/index.mjs");
    const scheme = location.protocol === "https:" ? "wss:" : "ws:";
    const transport = new LibcurlClient({ wisp: `${scheme}//${location.host}/wisp/` });
    const controller = new api.Controller({
      serviceworker,
      transport,
      config: {
        scramjetPath: "/scram/scramjet.js",
        wasmPath: "/scram/scramjet.wasm",
        injectPath: "/controller/controller.inject.js",
      },
    });
    await controller.wait();
    // Service Workerが寝てルーティングを忘れるのを防ぐ
    setInterval(() => {
      navigator.serviceWorker.controller?.postMessage("keepalive");
    }, 15000);
    // 使用中にサーバーがスリープして中継接続が切れるのを防ぐ
    setInterval(() => { fetch("/healthz").catch(() => {}); }, 4 * 60 * 1000);
    bootStatus(null);
    return controller;
  })().catch((err) => {
    controllerPromise = null;
    bootStatus(`プロキシ起動に失敗しました: ${err.message}`);
    throw err;
  });
  return controllerPromise;
}

/* ---------- タブ管理 ---------- */
let tabs = [];
let activeTabId = null;
let tabSeq = 0;

function activeTab() { return tabs.find((t) => t.id === activeTabId); }

function createTab(type = "home", opts = {}) {
  // Games / 設定は1つだけ開く
  if (type === "games" || type === "settings") {
    const existing = tabs.find((t) => t.type === type);
    if (existing) { activateTab(existing.id); return existing; }
  }
  const tab = {
    id: ++tabSeq,
    type,
    title: type === "games" ? "Games" : type === "settings" ? "設定" : "新しいタブ",
    url: "",
    frame: null,
    iframe: null,
    cleanup: null,
  };
  const page = document.createElement("div");
  page.className = "tab-page";
  tab.page = page;
  $("#tab-pages").append(page);

  if (type === "home") renderHome(tab);
  if (type === "games") renderGames(tab);
  if (type === "settings") renderSettings(tab);

  tabs.push(tab);
  activateTab(tab.id);
  if (opts.url) navigate(tab, opts.url);
  return tab;
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tab] = tabs.splice(i, 1);
  if (tab.cleanup) tab.cleanup();
  tab.page.remove();
  if (!tabs.length) { createTab("home"); return; }
  if (activeTabId === id) activateTab(tabs[Math.max(0, i - 1)].id);
  else renderTabs();
}

function activateTab(id) {
  activeTabId = id;
  for (const t of tabs) t.page.classList.toggle("active", t.id === id);
  const tab = activeTab();
  $("#address").value = tab?.url || "";
  updateStar();
  document.querySelectorAll(".side-btn[data-view]").forEach((b) => {
    const view = tab?.type === "games" ? "games" : tab?.type === "settings" ? "settings" : "home";
    b.classList.toggle("active", b.dataset.view === view);
  });
  renderTabs();
}

function renderTabs() {
  const wrap = $("#tabs");
  wrap.innerHTML = "";
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = "tab" + (tab.id === activeTabId ? " active" : "");
    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.title;
    const close = document.createElement("button");
    close.className = "tab-close";
    close.textContent = "×";
    close.title = "タブを閉じる";
    close.addEventListener("click", (e) => { e.stopPropagation(); closeTab(tab.id); });
    el.append(title, close);
    el.addEventListener("click", () => activateTab(tab.id));
    el.addEventListener("auxclick", (e) => { if (e.button === 1) closeTab(tab.id); });
    wrap.append(el);
  }
}

function setLoading(on) {
  $("#loading-bar").classList.toggle("hidden", !on);
}

/* ---------- ナビゲーション ---------- */
async function navigate(tab, input, isAutoRetry = false) {
  const url = inputToUrl(input);
  if (!url) return;
  if (!isAutoRetry) tab.autoRetries = 0;
  if (tab.type === "games" || tab.type === "settings") {
    tab = createTab("home");
  }
  tab.type = "web";
  tab.url = url;
  tab.title = hostTitle(url);
  if (tab.id === activeTabId) $("#address").value = url;
  renderTabs();
  setLoading(true);
  try {
    const controller = await bootProxy();
    if (!tab.iframe) {
      tab.page.innerHTML = "";
      const iframe = document.createElement("iframe");
      iframe.setAttribute("allow", "fullscreen; autoplay; encrypted-media; picture-in-picture");
      tab.iframe = iframe;
      tab.page.append(iframe);
      const utils = window.$scramjetUtils;
      tab.frame = controller.createFrame(iframe, {
        plugins: [
          new utils.HttpCachePlugin(),
          new utils.UrlWatcherPlugin((newUrl) => onUrlChange(tab, newUrl)),
          new utils.CatchEscapedLinksPlugin(
            (escaped) => `${location.origin}/?open=${encodeURIComponent(escaped.href)}`
          ),
        ],
      });
      iframe.addEventListener("load", () => {
        setLoading(false);
        syncTabTitle(tab);
        // 中継接続エラー（error code 7等）は一時的なことが多いので自動で再試行する
        let bodyText = "";
        try { bodyText = tab.iframe.contentDocument?.body?.innerText || ""; } catch {}
        if (bodyText.includes("Internal Service Worker Error")) {
          if ((tab.autoRetries || 0) < 2 && tab.url) {
            tab.autoRetries = (tab.autoRetries || 0) + 1;
            bootStatus(`接続できなかったので再試行しています… (${tab.autoRetries}/2)`);
            setTimeout(() => { bootStatus(null); navigate(tab, tab.url, true); }, 2000);
          } else {
            bootStatus("このサイトには接続できませんでした。再読み込みするか、別のサイトを試してね。");
            setTimeout(() => bootStatus(null), 6000);
          }
        }
      });
    }
    tab.frame.go(url);
    pushHistory(url, tab.title);
    updateStar();
  } catch (err) {
    setLoading(false);
    bootStatus(`開けませんでした: ${err.message}`);
  }
}

function onUrlChange(tab, newUrl) {
  if (!newUrl || newUrl === "about:blank") return;
  tab.url = newUrl;
  if (tab.type === "home") tab.type = "web";
  if (tab.id === activeTabId && document.activeElement !== $("#address")) {
    $("#address").value = newUrl;
  }
  syncTabTitle(tab);
  pushHistory(newUrl, tab.title);
  updateStar();
}
function syncTabTitle(tab) {
  try {
    const title = tab.iframe?.contentDocument?.title;
    if (title) tab.title = title;
    else if (tab.url) tab.title = hostTitle(tab.url);
  } catch {
    if (tab.url) tab.title = hostTitle(tab.url);
  }
  renderTabs();
}

function pushHistory(url, title) {
  if (!url || url.startsWith("about:")) return;
  historyList = historyList.filter((h) => h.url !== url);
  historyList.unshift({ url, title: title || hostTitle(url), at: Date.now() });
  historyList = historyList.slice(0, 200);
  store.set("dowaBrowserHistory", historyList);
}

/* ---------- ブックマーク ---------- */
function isBookmarked(url) { return bookmarks.some((b) => b.url === url); }
function updateStar() {
  const tab = activeTab();
  const on = tab?.url && isBookmarked(tab.url);
  const btn = $("#bookmark-btn");
  btn.textContent = on ? "★" : "☆";
  btn.classList.toggle("starred", !!on);
}
function toggleBookmark() {
  const tab = activeTab();
  if (!tab?.url) return;
  if (isBookmarked(tab.url)) {
    bookmarks = bookmarks.filter((b) => b.url !== tab.url);
  } else {
    bookmarks.unshift({ url: tab.url, title: tab.title || hostTitle(tab.url) });
  }
  store.set("dowaBrowserBookmarks", bookmarks);
  updateStar();
}

/* ---------- ホーム画面 ---------- */
function renderHome(tab) {
  tab.page.innerHTML = "";
  const scroll = document.createElement("div");
  scroll.className = "page-scroll";
  const home = document.createElement("div");
  home.className = "home";
  const engine = ENGINES[settings.engine] || ENGINES.bing;
  home.innerHTML = `
    <div class="home-logo">ど<span class="w">わーw</span>ブラウザ</div>
    <p class="home-sub">URLを入れるか、検索してね。タブもゲームも使えるよ。</p>
    <form class="home-search">
      <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
             placeholder="${engine.name}で検索、またはURLを入力">
      <button type="submit">検索</button>
    </form>
    <div class="shortcuts"></div>
    <div class="home-bookmarks"></div>`;
  const shortcuts = home.querySelector(".shortcuts");
  for (const s of SHORTCUTS) {
    const btn = document.createElement("button");
    btn.className = "shortcut";
    btn.innerHTML = `<span class="tile" style="background:${s.color}">${s.letter}</span>${s.name}`;
    btn.addEventListener("click", () => navigate(tab, s.url));
    shortcuts.append(btn);
  }
  const bmWrap = home.querySelector(".home-bookmarks");
  if (bookmarks.length) {
    bmWrap.innerHTML = "<h3>ブックマーク</h3>";
    for (const b of bookmarks.slice(0, 8)) {
      const item = document.createElement("button");
      item.className = "panel-item";
      item.innerHTML = `${escapeHtml(b.title)}<small>${escapeHtml(b.url)}</small>`;
      item.addEventListener("click", () => navigate(tab, b.url));
      bmWrap.append(item);
    }
  }
  home.querySelector(".home-search").addEventListener("submit", (e) => {
    e.preventDefault();
    navigate(tab, e.target.querySelector("input").value);
  });
  scroll.append(home);
  tab.page.append(scroll);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- Games ---------- */
function renderGames(tab) {
  tab.page.innerHTML = "";
  if (tab.cleanup) { tab.cleanup(); tab.cleanup = null; }
  const scroll = document.createElement("div");
  scroll.className = "page-scroll";
  const page = document.createElement("div");
  page.className = "inner-page";
  page.innerHTML = `
    <h1>🎮 Games</h1>
    <p class="lead">どわーwブラウザ内蔵のミニゲーム。全部このページの中で動くよ。</p>
    <div class="game-tools">
      <input type="search" placeholder="ゲームを検索" id="game-search">
      <div class="chip-row">
        <button class="chip active" data-filter="all">全部</button>
        <button class="chip" data-filter="fav">♥ お気に入り</button>
      </div>
    </div>
    <div class="game-grid"></div>`;
  const grid = page.querySelector(".game-grid");
  let filter = "all";
  let query = "";

  function drawGrid() {
    grid.innerHTML = "";
    const list = DowaGames.filter((g) =>
      (filter === "all" || favGames.includes(g.id)) &&
      g.name.toLowerCase().includes(query.toLowerCase()));
    if (!list.length) {
      grid.innerHTML = `<p class="panel-empty">該当するゲームがないよ。</p>`;
      return;
    }
    for (const game of list) {
      const card = document.createElement("button");
      card.className = "game-card";
      card.innerHTML = `
        <div class="icon">${game.icon}</div>
        <h3>${escapeHtml(game.name)}</h3>
        <p>${escapeHtml(game.desc)}</p>`;
      const fav = document.createElement("span");
      fav.className = "game-fav" + (favGames.includes(game.id) ? " on" : "");
      fav.textContent = favGames.includes(game.id) ? "♥" : "♡";
      fav.title = "お気に入り";
      fav.addEventListener("click", (e) => {
        e.stopPropagation();
        favGames = favGames.includes(game.id)
          ? favGames.filter((id) => id !== game.id)
          : [...favGames, game.id];
        store.set("dowaBrowserFavGames", favGames);
        drawGrid();
      });
      card.append(fav);
      card.addEventListener("click", () => openGame(tab, game));
      grid.append(card);
    }
  }
  page.querySelector("#game-search").addEventListener("input", (e) => {
    query = e.target.value;
    drawGrid();
  });
  page.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      filter = chip.dataset.filter;
      page.querySelectorAll(".chip").forEach((c) =>
        c.classList.toggle("active", c === chip));
      drawGrid();
    });
  });
  drawGrid();
  scroll.append(page);
  tab.page.append(scroll);
}

function openGame(tab, game) {
  tab.page.innerHTML = "";
  if (tab.cleanup) tab.cleanup();
  const scroll = document.createElement("div");
  scroll.className = "page-scroll";
  const page = document.createElement("div");
  page.className = "inner-page";
  page.innerHTML = `<h1>${game.icon} ${escapeHtml(game.name)}</h1>
    <p class="lead">${escapeHtml(game.desc)}</p>`;
  const back = document.createElement("button");
  back.className = "btn ghost";
  back.textContent = "← ゲーム一覧に戻る";
  back.style.marginBottom = "22px";
  back.addEventListener("click", () => renderGames(tab));
  const stage = document.createElement("div");
  stage.className = "game-stage";
  page.append(back, stage);
  scroll.append(page);
  tab.page.append(scroll);
  tab.cleanup = game.mount(stage) || null;
  tab.title = game.name;
  renderTabs();
}

/* ---------- 設定 ---------- */
function renderSettings(tab) {
  tab.page.innerHTML = "";
  const scroll = document.createElement("div");
  scroll.className = "page-scroll";
  const page = document.createElement("div");
  page.className = "inner-page";
  const engineOptions = Object.entries(ENGINES)
    .map(([key, e]) => `<option value="${key}" ${settings.engine === key ? "selected" : ""}>${e.name}</option>`)
    .join("");
  page.innerHTML = `
    <h1>⚙ 設定</h1>
    <p class="lead">設定はこの端末の中だけに保存されるよ。</p>
    <div class="setting-row">
      <div><h3>テーマ</h3><p>ブラウザの見た目の色。</p></div>
      <select id="set-theme">
        <option value="dark" ${settings.theme === "dark" ? "selected" : ""}>ダーク</option>
        <option value="light" ${settings.theme === "light" ? "selected" : ""}>ライト</option>
        <option value="rose" ${settings.theme === "rose" ? "selected" : ""}>ローズ</option>
        <option value="ocean" ${settings.theme === "ocean" ? "selected" : ""}>オーシャン</option>
      </select>
    </div>
    <div class="setting-row">
      <div><h3>検索エンジン</h3><p>アドレスバーに検索語を入れたときに使う検索。</p></div>
      <select id="set-engine">${engineOptions}</select>
    </div>
    <div class="setting-row">
      <div><h3>Cloak（タブ偽装）</h3><p>ONだとタブのタイトルとアイコンが数学サイト「MathLab」のままになる。</p></div>
      <label class="switch"><input type="checkbox" id="set-cloak" ${settings.cloak ? "checked" : ""}><i></i></label>
    </div>
    <div class="setting-row">
      <div><h3>履歴とブックマーク</h3><p>この端末に保存された履歴・ブックマークを消す。</p></div>
      <button class="danger-btn" id="set-clear">全部消す</button>
    </div>
    <div class="setting-row">
      <div><h3>どわーwブラウザについて</h3>
      <p>Scramjet + Wisp で動くWebプロキシ・ブラウザ。サイトによってはログインや動画再生がうまくいかないことがあるよ。</p></div>
    </div>`;
  page.querySelector("#set-theme").addEventListener("change", (e) => {
    settings.theme = e.target.value; applySettings();
  });
  page.querySelector("#set-engine").addEventListener("change", (e) => {
    settings.engine = e.target.value; applySettings();
    for (const t of tabs) if (t.type === "home") renderHome(t);
  });
  page.querySelector("#set-cloak").addEventListener("change", (e) => {
    settings.cloak = e.target.checked; applySettings();
  });
  page.querySelector("#set-clear").addEventListener("click", () => {
    historyList = []; bookmarks = [];
    store.set("dowaBrowserHistory", historyList);
    store.set("dowaBrowserBookmarks", bookmarks);
    updateStar();
    bootStatus("履歴とブックマークを消したよ");
    setTimeout(() => bootStatus(null), 2200);
  });
  scroll.append(page);
  tab.page.append(scroll);
}

/* ---------- 履歴・ブックマークパネル ---------- */
function togglePanel(force) {
  const panel = $("#panel");
  const show = force ?? panel.classList.contains("hidden");
  if (!show) { panel.classList.add("hidden"); return; }
  panel.innerHTML = "<h3>ブックマーク</h3>";
  if (!bookmarks.length) panel.innerHTML += `<p class="panel-empty">まだないよ。☆で追加できる。</p>`;
  for (const b of bookmarks) panel.append(panelItem(b));
  panel.innerHTML += "<h3>履歴</h3>";
  if (!historyList.length) panel.innerHTML += `<p class="panel-empty">まだないよ。</p>`;
  for (const h of historyList.slice(0, 30)) panel.append(panelItem(h));
  panel.classList.remove("hidden");
}
function panelItem(item) {
  const btn = document.createElement("button");
  btn.className = "panel-item";
  btn.innerHTML = `${escapeHtml(item.title || hostTitle(item.url))}<small>${escapeHtml(item.url)}</small>`;
  btn.addEventListener("click", () => {
    togglePanel(false);
    navigate(activeTab(), item.url);
  });
  return btn;
}

/* ---------- 入口（認証 → ブラウザ表示） ---------- */
let entered = false;
async function enterBrowser(openUrl) {
  const session = await fetch("/api/session").then((r) => r.json()).catch(() => ({ ok: false, authRequired: true }));
  if (session.authRequired && !session.ok) {
    $("#login-modal").classList.remove("hidden");
    $("#login-password").focus();
    if (openUrl) sessionStorage.setItem("dowaOpenUrl", openUrl);
    return;
  }
  showBrowser(openUrl);
}
function showBrowser(openUrl) {
  $("#login-modal").classList.add("hidden");
  $("#cloak-page").classList.add("hidden");
  $("#browser").classList.remove("hidden");
  if (!entered) {
    entered = true;
    createTab("home");
    bootProxy().catch(() => {});
  }
  const target = openUrl || sessionStorage.getItem("dowaOpenUrl");
  sessionStorage.removeItem("dowaOpenUrl");
  if (target) navigate(activeTab(), target);
}
function exitBrowser() {
  $("#browser").classList.add("hidden");
  $("#cloak-page").classList.remove("hidden");
  document.title = "MathLab | 数学学習サイト";
}

/* ---------- 初期化 ---------- */
applySettings();

document.querySelectorAll("[data-enter]").forEach((btn) =>
  btn.addEventListener("click", () => enterBrowser()));
document.querySelectorAll("[data-dummy]").forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(".cloak-cards")?.scrollIntoView({ behavior: "smooth" });
  }));

$("#login-cancel").addEventListener("click", () =>
  $("#login-modal").classList.add("hidden"));
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = $("#login-password").value;
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  }).catch(() => null);
  if (res?.ok) {
    $("#login-password").value = "";
    $("#login-error").classList.add("hidden");
    showBrowser();
  } else {
    const err = $("#login-error");
    err.textContent = "パスワードが違います。";
    err.classList.remove("hidden");
  }
});

$("#new-tab").addEventListener("click", () => createTab("home"));
$("#nav-back").addEventListener("click", () => activeTab()?.frame?.back());
$("#nav-forward").addEventListener("click", () => activeTab()?.frame?.forward());
$("#nav-reload").addEventListener("click", () => {
  const tab = activeTab();
  if (tab?.frame) { setLoading(true); tab.frame.reload(); }
});
$("#nav-home").addEventListener("click", () => {
  const tab = activeTab();
  if (!tab) return;
  if (tab.cleanup) { tab.cleanup(); tab.cleanup = null; }
  tab.type = "home"; tab.url = ""; tab.title = "新しいタブ";
  tab.iframe = null; tab.frame = null;
  renderHome(tab);
  activateTab(tab.id);
});
$("#address-form").addEventListener("submit", (e) => {
  e.preventDefault();
  navigate(activeTab(), $("#address").value);
  $("#address").blur();
});
$("#bookmark-btn").addEventListener("click", toggleBookmark);
$("#history-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  togglePanel();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#panel")) togglePanel(false);
});
document.querySelectorAll(".side-btn[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view;
    if (view === "home") {
      const home = tabs.find((t) => t.type === "home" || t.type === "web");
      if (home) activateTab(home.id);
      else createTab("home");
    } else {
      createTab(view);
    }
  });
});
$("#exit-btn").addEventListener("click", exitBrowser);
document.addEventListener("keydown", (e) => {
  if (!entered || $("#browser").classList.contains("hidden")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "t") {
    e.preventDefault(); createTab("home");
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
    e.preventDefault(); $("#address").focus(); $("#address").select();
  }
});

// ?open= 付きで開かれたら（別タブリンクを拾った場合）そのまま入って開く
const openParam = new URLSearchParams(location.search).get("open");
if (openParam) {
  history.replaceState(null, "", "/");
  enterBrowser(openParam);
}
