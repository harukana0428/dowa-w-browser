// どわーwブラウザ内蔵ミニゲーム（すべてオリジナル実装）
"use strict";

const DowaGames = [
  {
    id: "snake", name: "スネーク", icon: "🐍",
    desc: "エサを食べて長くなる定番。矢印キー・WASD・画面ボタン対応。",
    mount: mountSnake,
  },
  {
    id: "merge2048", name: "マージ2048", icon: "🔢",
    desc: "同じ数字をくっつけて大きくするパズル。2048を目指そう。",
    mount: mount2048,
  },
  {
    id: "breakout", name: "ブロック崩し", icon: "🧱",
    desc: "パドルでボールを跳ね返してブロックを全部消そう。マウス・タッチ対応。",
    mount: mountBreakout,
  },
  {
    id: "memory", name: "神経衰弱", icon: "🃏",
    desc: "同じ絵柄のペアをそろえる記憶ゲーム。手数が少ないほど高得点。",
    mount: mountMemory,
  },
];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function hudButton(label, fn) {
  const b = el("button", "btn primary", label);
  b.addEventListener("click", fn);
  return b;
}
function dpad(onDir) {
  const pad = el("div", "pad");
  const cells = [
    ["blank", ""], ["", "↑", [0, -1]], ["blank", ""],
    ["", "←", [-1, 0]], ["", "↓", [0, 1]], ["", "→", [1, 0]],
  ];
  for (const [cls, label, dir] of cells) {
    const b = el("button", cls, label);
    if (dir) b.addEventListener("pointerdown", (e) => { e.preventDefault(); onDir(dir[0], dir[1]); });
    pad.append(b);
  }
  return pad;
}

/* ---------------- スネーク ---------------- */
function mountSnake(root) {
  const N = 20, CELL = 20;
  const hud = el("div", "game-hud");
  const scoreEl = el("span"); scoreEl.innerHTML = "スコア <b>0</b>";
  const stateEl = el("span", null, "矢印キーかボタンでスタート");
  const canvas = el("canvas"); canvas.width = canvas.height = N * CELL;
  const ctx = canvas.getContext("2d");
  let snake, dir, nextDir, food, score, timer = null, alive;

  function placeFood() {
    do { food = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)]; }
    while (snake.some(([x, y]) => x === food[0] && y === food[1]));
  }
  function draw() {
    ctx.fillStyle = "#14151f"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f7768e";
    ctx.beginPath();
    ctx.arc(food[0] * CELL + CELL / 2, food[1] * CELL + CELL / 2, CELL / 2.6, 0, 7);
    ctx.fill();
    snake.forEach(([x, y], i) => {
      ctx.fillStyle = i === 0 ? "#9ece6a" : "#5f8f3e";
      ctx.beginPath();
      ctx.roundRect(x * CELL + 1.5, y * CELL + 1.5, CELL - 3, CELL - 3, 5);
      ctx.fill();
    });
  }
  function reset() {
    snake = [[10, 10], [9, 10], [8, 10]];
    dir = [1, 0]; nextDir = [1, 0]; score = 0; alive = true;
    scoreEl.innerHTML = "スコア <b>0</b>";
    stateEl.textContent = "矢印キーかボタンでスタート";
    placeFood(); draw();
    stop();
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function step() {
    dir = nextDir;
    const head = [snake[0][0] + dir[0], snake[0][1] + dir[1]];
    if (head[0] < 0 || head[1] < 0 || head[0] >= N || head[1] >= N ||
        snake.some(([x, y]) => x === head[0] && y === head[1])) {
      alive = false; stop();
      stateEl.textContent = `ゲームオーバー！ スコア ${score}`;
      return;
    }
    snake.unshift(head);
    if (head[0] === food[0] && head[1] === food[1]) {
      score += 10;
      scoreEl.innerHTML = `スコア <b>${score}</b>`;
      placeFood();
    } else snake.pop();
    draw();
  }
  function setDir(x, y) {
    if (!alive) return;
    if (dir[0] === -x && dir[1] === -y) return;
    nextDir = [x, y];
    if (!timer) { stateEl.textContent = "プレイ中"; timer = setInterval(step, 130); }
  }
  const onKey = (e) => {
    const map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
                  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
    const d = map[e.key];
    if (d) { e.preventDefault(); setDir(d[0], d[1]); }
  };
  document.addEventListener("keydown", onKey);
  hud.append(scoreEl, stateEl, hudButton("リスタート", reset));
  root.append(hud, canvas, dpad(setDir));
  reset();
  return () => { stop(); document.removeEventListener("keydown", onKey); };
}

/* ---------------- マージ2048 ---------------- */
function mount2048(root) {
  const N = 4, CELL = 92, GAP = 10;
  const size = N * CELL + (N + 1) * GAP;
  const hud = el("div", "game-hud");
  const scoreEl = el("span"); scoreEl.innerHTML = "スコア <b>0</b>";
  const stateEl = el("span", null, "矢印キーかボタンで動かそう");
  const canvas = el("canvas"); canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const COLORS = { 2:"#3b4261",4:"#414868",8:"#7aa2f7",16:"#5f8fe8",32:"#bb9af7",64:"#a87fe0",
                   128:"#e0af68",256:"#d99a3d",512:"#f7768e",1024:"#e05a75",2048:"#9ece6a" };
  let grid, score;

  function spawn() {
    const empty = [];
    grid.forEach((row, y) => row.forEach((v, x) => { if (!v) empty.push([x, y]); }));
    if (!empty.length) return;
    const [x, y] = empty[Math.floor(Math.random() * empty.length)];
    grid[y][x] = Math.random() < 0.9 ? 2 : 4;
  }
  function draw() {
    ctx.fillStyle = "#14151f"; ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = GAP + x * (CELL + GAP), py = GAP + y * (CELL + GAP), v = grid[y][x];
      ctx.fillStyle = v ? (COLORS[v] || "#9ece6a") : "#1f2233";
      ctx.beginPath(); ctx.roundRect(px, py, CELL, CELL, 12); ctx.fill();
      if (v) {
        ctx.fillStyle = v <= 4 ? "#c0caf5" : "#10131f";
        ctx.font = `900 ${v >= 1024 ? 30 : 38}px system-ui`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(v), px + CELL / 2, py + CELL / 2 + 2);
      }
    }
  }
  function reset() {
    grid = Array.from({ length: N }, () => Array(N).fill(0));
    score = 0; scoreEl.innerHTML = "スコア <b>0</b>";
    stateEl.textContent = "矢印キーかボタンで動かそう";
    spawn(); spawn(); draw();
  }
  function slide(row) {
    const vals = row.filter(Boolean);
    const out = [];
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); score += vals[i] * 2; i++; }
      else out.push(vals[i]);
    }
    while (out.length < N) out.push(0);
    return out;
  }
  function move(dx, dy) {
    const before = JSON.stringify(grid);
    for (let i = 0; i < N; i++) {
      let line = [];
      for (let j = 0; j < N; j++) {
        const x = dx === 1 ? N - 1 - j : dx === -1 ? j : i;
        const y = dy === 1 ? N - 1 - j : dy === -1 ? j : i;
        line.push(grid[y][x]);
      }
      line = slide(line);
      for (let j = 0; j < N; j++) {
        const x = dx === 1 ? N - 1 - j : dx === -1 ? j : i;
        const y = dy === 1 ? N - 1 - j : dy === -1 ? j : i;
        grid[y][x] = line[j];
      }
    }
    if (JSON.stringify(grid) !== before) {
      spawn();
      scoreEl.innerHTML = `スコア <b>${score}</b>`;
      if (grid.flat().includes(2048)) stateEl.textContent = "2048達成！ まだ続けられるよ";
      else if (!grid.flat().includes(0) && !canMove()) stateEl.textContent = `ゲームオーバー！ スコア ${score}`;
      draw();
    }
  }
  function canMove() {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (x + 1 < N && grid[y][x] === grid[y][x + 1]) return true;
      if (y + 1 < N && grid[y][x] === grid[y + 1][x]) return true;
    }
    return false;
  }
  const onKey = (e) => {
    const map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const d = map[e.key];
    if (d) { e.preventDefault(); move(d[0], d[1]); }
  };
  document.addEventListener("keydown", onKey);
  hud.append(scoreEl, stateEl, hudButton("リスタート", reset));
  root.append(hud, canvas, dpad(move));
  reset();
  return () => document.removeEventListener("keydown", onKey);
}

/* ---------------- ブロック崩し ---------------- */
function mountBreakout(root) {
  const W = 480, H = 420;
  const hud = el("div", "game-hud");
  const scoreEl = el("span"); scoreEl.innerHTML = "スコア <b>0</b>";
  const stateEl = el("span", null, "クリック / タップでスタート");
  const canvas = el("canvas"); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const ROW_COLORS = ["#f7768e", "#e0af68", "#9ece6a", "#7aa2f7", "#bb9af7"];
  let paddle, ball, bricks, score, running, raf = null, keys = {};

  function reset() {
    paddle = { x: W / 2 - 45, w: 90, h: 12, y: H - 26 };
    ball = { x: W / 2, y: H - 60, vx: 3.2, vy: -3.6, r: 7 };
    bricks = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++)
      bricks.push({ x: 14 + c * 57, y: 40 + r * 26, w: 51, h: 20, alive: true, color: ROW_COLORS[r] });
    score = 0; running = false;
    scoreEl.innerHTML = "スコア <b>0</b>";
    stateEl.textContent = "クリック / タップでスタート";
    draw();
  }
  function draw() {
    ctx.fillStyle = "#14151f"; ctx.fillRect(0, 0, W, H);
    for (const b of bricks) if (b.alive) {
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 5); ctx.fill();
    }
    ctx.fillStyle = "#c0caf5";
    ctx.beginPath(); ctx.roundRect(paddle.x, paddle.y, paddle.w, paddle.h, 6); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, 7); ctx.fill();
  }
  function step() {
    if (!running) return;
    if (keys.ArrowLeft) paddle.x -= 7;
    if (keys.ArrowRight) paddle.x += 7;
    paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x));
    ball.x += ball.vx; ball.y += ball.vy;
    if (ball.x < ball.r || ball.x > W - ball.r) ball.vx *= -1;
    if (ball.y < ball.r) ball.vy *= -1;
    if (ball.vy > 0 && ball.y + ball.r >= paddle.y && ball.y < paddle.y + paddle.h &&
        ball.x >= paddle.x && ball.x <= paddle.x + paddle.w) {
      const rel = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
      ball.vx = rel * 4.6; ball.vy = -Math.abs(ball.vy);
      ball.y = paddle.y - ball.r;
    }
    for (const b of bricks) {
      if (!b.alive) continue;
      if (ball.x > b.x && ball.x < b.x + b.w && ball.y > b.y && ball.y < b.y + b.h) {
        b.alive = false; ball.vy *= -1; score += 10;
        scoreEl.innerHTML = `スコア <b>${score}</b>`;
        break;
      }
    }
    if (bricks.every((b) => !b.alive)) {
      running = false; stateEl.textContent = `クリア！ スコア ${score}`;
    } else if (ball.y > H + 20) {
      running = false; stateEl.textContent = `ゲームオーバー！ スコア ${score}`;
    }
    draw();
    if (running) raf = requestAnimationFrame(step);
  }
  function start() {
    if (running) return;
    if (bricks.every((b) => !b.alive) || ball.y > H) reset();
    running = true; stateEl.textContent = "プレイ中";
    raf = requestAnimationFrame(step);
  }
  function movePaddle(clientX) {
    const rect = canvas.getBoundingClientRect();
    paddle.x = (clientX - rect.left) * (W / rect.width) - paddle.w / 2;
    paddle.x = Math.max(0, Math.min(W - paddle.w, paddle.x));
    if (!running) draw();
  }
  const onMove = (e) => movePaddle(e.clientX);
  const onTouch = (e) => { e.preventDefault(); movePaddle(e.touches[0].clientX); };
  const onKeyDown = (e) => { keys[e.key] = true; if (e.key.startsWith("Arrow")) e.preventDefault(); };
  const onKeyUp = (e) => { keys[e.key] = false; };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", (e) => { movePaddle(e.clientX); start(); });
  canvas.addEventListener("touchmove", onTouch, { passive: false });
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  hud.append(scoreEl, stateEl, hudButton("リスタート", () => { running = false; reset(); }));
  root.append(hud, canvas);
  reset();
  return () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
  };
}

/* ---------------- 神経衰弱 ---------------- */
function mountMemory(root) {
  const FACES = ["🍎", "🍌", "🍇", "🍓", "🍊", "🍋", "🍉", "🍒"];
  const hud = el("div", "game-hud");
  const movesEl = el("span"); movesEl.innerHTML = "手数 <b>0</b>";
  const stateEl = el("span", null, "同じ絵柄を2枚そろえよう");
  const grid = el("div", "memory-grid");
  let first = null, lock = false, moves = 0, pairs = 0;

  function reset() {
    first = null; lock = false; moves = 0; pairs = 0;
    movesEl.innerHTML = "手数 <b>0</b>";
    stateEl.textContent = "同じ絵柄を2枚そろえよう";
    const deck = [...FACES, ...FACES].sort(() => Math.random() - 0.5);
    grid.innerHTML = "";
    for (const face of deck) {
      const card = el("button", "memory-card", "？");
      card.dataset.face = face;
      card.addEventListener("click", () => flip(card));
      grid.append(card);
    }
  }
  function flip(card) {
    if (lock || card.classList.contains("open") || card.classList.contains("done")) return;
    card.classList.add("open");
    card.textContent = card.dataset.face;
    if (!first) { first = card; return; }
    moves++;
    movesEl.innerHTML = `手数 <b>${moves}</b>`;
    if (first.dataset.face === card.dataset.face) {
      first.classList.add("done"); card.classList.add("done");
      first = null; pairs++;
      if (pairs === FACES.length) stateEl.textContent = `クリア！ ${moves}手で全部そろえた`;
    } else {
      lock = true;
      const a = first; first = null;
      setTimeout(() => {
        a.classList.remove("open"); a.textContent = "？";
        card.classList.remove("open"); card.textContent = "？";
        lock = false;
      }, 750);
    }
  }
  hud.append(movesEl, stateEl, hudButton("シャッフル", reset));
  root.append(hud, grid);
  reset();
  return () => {};
}
