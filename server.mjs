// どわーwブラウザ — Scramjet + Wisp Webプロキシ・ブラウザ（オリジナル実装）
// 入口は数学学習サイト風ページ。認証後にブラウザUIが開く。
// パスワード: 環境変数 DOWA_PASSWORD（どわーwシリーズ共通）。
//   未設定の場合は認証なしで開く（ローカル開発用）。本番では必ず設定すること。
import http from "node:http";
import net from "node:net";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import express from "express";
import { scramjetPath } from "@mercuryworkshop/scramjet/path";
import { controllerPath } from "@mercuryworkshop/scramjet-controller/path";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const dirOf = (spec) => path.dirname(require.resolve(spec));

const PORT = Number(process.env.PORT || 8080);
const PASSWORD = process.env.DOWA_PASSWORD || "";
const AUTH_REQUIRED = PASSWORD.length > 0;
const SECRET = crypto
  .createHash("sha256")
  .update("dowa-w-browser:" + PASSWORD)
  .digest();
const COOKIE_NAME = "dowa_auth";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

// ---- 上流プロキシ経由の接続（任意） ----
// 直接TCP接続ができないネットワークで動かす場合に、環境変数
// UPSTREAM_PROXY=http://host:port を設定すると、Wispの中継接続を
// HTTP CONNECT トンネル経由にする。通常のホスティングでは不要。
if (process.env.UPSTREAM_PROXY) {
  installUpstreamProxy(new URL(process.env.UPSTREAM_PROXY));
  // 名前解決は上流プロキシ側に任せる（CONNECT先にホスト名を渡すため）。
  // このモードでは解決先IPのプライベート判定が効かない点に注意。
  wisp.options.dns_method = async (hostname) => hostname;
  console.log("上流プロキシ経由で中継します");
}
function installUpstreamProxy(proxy) {
  const origConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    let options = {};
    let cb;
    if (typeof args[0] === "object") { options = args[0]; cb = args[1]; }
    else if (typeof args[0] === "number") {
      options = { port: args[0], host: args[1] };
      cb = args[2];
    }
    const destHost = options.host;
    const destPort = options.port;
    if (!destHost || !destPort || destHost === proxy.hostname) {
      return origConnect.apply(this, args);
    }
    const socket = this;
    const dataListeners = socket.listeners("data");
    const connectListeners = socket.listeners("connect");
    socket.removeAllListeners("data");
    socket.removeAllListeners("connect");
    const origWrite = socket.write.bind(socket);
    let established = false;
    const queue = [];
    socket.write = (chunk, enc, callback) => {
      if (established) return origWrite(chunk, enc, callback);
      queue.push([chunk, enc, callback]);
      return true;
    };
    let buf = Buffer.alloc(0);
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf("\r\n\r\n");
      if (idx < 0) return;
      const head = buf.subarray(0, idx).toString();
      const rest = buf.subarray(idx + 4);
      socket.removeListener("data", onData);
      if (!/^HTTP\/1\.[01] 200/.test(head)) {
        socket.destroy(new Error("upstream CONNECT failed: " + head.split("\r\n")[0]));
        return;
      }
      established = true;
      for (const l of dataListeners) socket.on("data", l);
      for (const [c, e, callback] of queue) origWrite(c, e, callback);
      queue.length = 0;
      if (rest.length) socket.unshift(rest);
      for (const l of connectListeners) l.call(socket);
      if (cb) cb.call(socket);
    };
    socket.on("data", onData);
    origConnect.call(
      socket,
      { host: proxy.hostname, port: Number(proxy.port || 3128) },
      () => {
        const auth = proxy.username
          ? `Proxy-Authorization: Basic ${Buffer.from(
              decodeURIComponent(proxy.username) + ":" + decodeURIComponent(proxy.password || "")
            ).toString("base64")}\r\n`
          : "";
        origWrite(
          `CONNECT ${destHost}:${destPort} HTTP/1.1\r\nHost: ${destHost}:${destPort}\r\n${auth}Proxy-Connection: keep-alive\r\n\r\n`
        );
      }
    );
    return socket;
  };
}

// ---- Wisp 中継の安全設定: localhost / プライベートIP / 直接IP への中継を塞ぐ ----
wisp.options.allow_loopback_ips = false;
wisp.options.allow_private_ips = false;
wisp.options.allow_direct_ip = false;
wisp.options.hostname_blacklist = [
  /^localhost$/i,
  /\.local$/i,
  /^metadata\.google\.internal$/i,
];
wisp.options.port_whitelist = [80, 443];
wisp.options.allow_udp_streams = false;
wisp.options.stream_limit_total = 256;
wisp.options.stream_limit_per_host = 64;

// ---- セッショントークン（HMAC署名付き、有効期限入り） ----
function makeToken() {
  const exp = String(Date.now() + SESSION_MS);
  const mac = crypto.createHmac("sha256", SECRET).update(exp).digest("hex");
  return `${exp}.${mac}`;
}
function verifyToken(token) {
  if (!token) return false;
  const [exp, mac] = String(token).split(".");
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const expect = crypto.createHmac("sha256", SECRET).update(exp).digest("hex");
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function isAuthed(req) {
  if (!AUTH_REQUIRED) return true;
  return verifyToken(parseCookies(req)[COOKIE_NAME]);
}
function passwordMatches(input) {
  const a = Buffer.from(String(input || ""));
  const b = Buffer.from(PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);

app.use((_req, res, next) => {
  // Scramjet が cross-origin isolation をプロキシ先へ引き継ぐために必要
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.get("/healthz", (_req, res) => res.json({ ok: true }));

app.get("/api/session", (req, res) => {
  res.json({ authRequired: AUTH_REQUIRED, ok: isAuthed(req) });
});

app.post("/api/login", express.json({ limit: "4kb" }), (req, res) => {
  if (!AUTH_REQUIRED) return res.json({ ok: true });
  if (!passwordMatches(req.body?.password)) {
    return res.status(401).json({ ok: false, error: "パスワードが違います" });
  }
  const secure =
    req.secure || req.headers["x-forwarded-proto"] === "https"
      ? "; Secure"
      : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${makeToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure}`
  );
  res.json({ ok: true });
});

app.post("/api/logout", (_req, res) => {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  res.json({ ok: true });
});

// プロキシ本体のファイルは認証後にだけ配る（未認証の第三者に中継を使わせない）
const PROXY_ASSET_PREFIXES = ["/scram/", "/controller/", "/utils/", "/libcurl/"];
app.use((req, res, next) => {
  if (
    PROXY_ASSET_PREFIXES.some((p) => req.path.startsWith(p)) &&
    !isAuthed(req)
  ) {
    return res.status(401).json({ error: "unauthorized" });
  }
  next();
});

app.use("/scram/", express.static(scramjetPath));
app.use("/controller/", express.static(controllerPath));
app.use("/utils/", express.static(dirOf("@mercuryworkshop/scramjet-utils")));
app.use("/libcurl/", express.static(dirOf("@mercuryworkshop/libcurl-transport")));
app.use(
  express.static(path.join(__dirname, "public"), {
    setHeaders(res, filePath) {
      if (filePath.endsWith("sw.js")) {
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Service-Worker-Allowed", "/");
      }
    },
  })
);

// SPAフォールバック（プロキシ経由のパスはService Worker側で処理される）
app.use((_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const server = http.createServer(app);

server.on("upgrade", (req, socket, head) => {
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  if (pathname !== "/wisp/") {
    socket.end();
    return;
  }
  if (!isAuthed(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    socket.end();
    return;
  }
  req.url = pathname;
  wisp.routeRequest(req, socket, head);
});

server.listen(PORT, () => {
  console.log(
    `どわーwブラウザ起動: http://0.0.0.0:${PORT} (認証: ${AUTH_REQUIRED ? "あり" : "なし"})`
  );
});
