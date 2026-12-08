import { movingHoopAt } from "../src/competition/bucket-blitz.ts";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const origin = process.env.TERPRALLY_TEST_URL ?? "http://127.0.0.1:4320";
const { webSocketDebuggerUrl } = await (
  await fetch(
    `${process.env.CHROME_DEBUG_URL ?? "http://127.0.0.1:19222"}/json/version`,
  )
).json();
const socket = new WebSocket(webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, { once: true });
  socket.addEventListener("error", reject, { once: true });
});
const requests = new Map();
const runtimeErrors = [];
const shotStatuses = [];
let id = 0;
socket.addEventListener("message", ({ data }) => {
  const { id, result, error, method, params } = JSON.parse(data);
  if (method === "Runtime.exceptionThrown")
    runtimeErrors.push(params.exceptionDetails.text);
  if (
    method === "Network.responseReceived" &&
    params.response.url.endsWith("/shot")
  )
    shotStatuses.push(params.response.status);
  const pending = requests.get(id);
  if (!pending) return;
  requests.delete(id);
  if (error) pending.reject(Error(error.message));
  else pending.resolve(result);
});
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const requestId = ++id;
    const timeout = setTimeout(() => {
      requests.delete(requestId);
      reject(Error(`Chrome command timed out: ${method}`));
    }, 5000);
    requests.set(requestId, {
      resolve(value) {
        clearTimeout(timeout);
        resolve(value);
      },
      reject(error) {
        clearTimeout(timeout);
        reject(error);
      },
    });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}
console.log("Browser origin", origin);
const contexts = [];
async function page(path, mobile = false, android = false) {
  const { browserContextId } = await send("Target.createBrowserContext");
  contexts.push(browserContextId);
  const { targetId } = await send("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const { sessionId } = await send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  if (mobile) {
    await send(
      "Emulation.setDeviceMetricsOverride",
      {
        width: android ? 360 : 390,
        height: android ? 780 : 844,
        deviceScaleFactor: 2,
        mobile: true,
      },
      sessionId,
    );
    await send(
      "Emulation.setTouchEmulationEnabled",
      { enabled: true, maxTouchPoints: 1 },
      sessionId,
    );
  }
  await send("Runtime.enable", {}, sessionId);
  await send("Network.enable", {}, sessionId);
  await send("Page.navigate", { url: origin + path }, sessionId);
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send(
      "Runtime.evaluate",
      { expression, returnByValue: true },
      sessionId,
    );
    if (exceptionDetails)
      throw Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text,
      );
    return result.value;
  };
  evaluate.tap = async (label) => {
    await send("Page.bringToFront", {}, sessionId);
    if (!mobile)
      return evaluate(
        [
          `[...document.querySelectorAll(".court-spot")].find(button => button.getAttribute("aria-label") === ${JSON.stringify(label)}).click()`,
        ][0],
      );
    const [x, y] = await evaluate(`(() => {
      const spot = [...document.querySelectorAll(".court-spot")].find(button => button.getAttribute("aria-label") === ${JSON.stringify(label)});
      const rect = spot.getBoundingClientRect();
      return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
    })()`);
    await send(
      "Input.dispatchTouchEvent",
      { type: "touchStart", touchPoints: [{ x, y }] },
      sessionId,
    );
    await send(
      "Input.dispatchTouchEvent",
      { type: "touchEnd", touchPoints: [] },
      sessionId,
    );
  };
  evaluate.capture = async (file) => {
    await send("Page.bringToFront", {}, sessionId);
    const { data } = await send(
      "Page.captureScreenshot",
      { format: "png", captureBeyondViewport: false, fromSurface: true },
      sessionId,
    );
    await writeFile(file, Buffer.from(data, "base64"));
  };
  evaluate.shoot = async (power, cancel = false, aim = () => 0) => {
    await send("Page.bringToFront", {}, sessionId);
    await evaluate(
      'document.querySelector(".court-interactive").scrollIntoView({block:"center"})',
    );
    const [x, y, pixels, width] = await evaluate(`(() => {
      const rect = document.querySelector(".court-interactive").getBoundingClientRect();
      return [Math.round(rect.left + rect.width * 0.5), Math.round(rect.top + rect.height * 0.87), rect.height * 0.42, rect.width];
    })()`);
    const endY = Math.round(y - pixels * power);
    const endX = Math.round(x + aim() * width);
    if (mobile) {
      await send(
        "Input.dispatchTouchEvent",
        { type: "touchStart", touchPoints: [{ x, y }] },
        sessionId,
      );
      for (let part = 1; part <= 3; part++) {
        await send(
          "Input.dispatchTouchEvent",
          {
            type: "touchMove",
            touchPoints: [
              {
                x: Math.round(x + ((endX - x) * part) / 3),
                y: Math.round(y + ((endY - y) * part) / 3),
              },
            ],
          },
          sessionId,
        );
      }
      await send(
        "Input.dispatchTouchEvent",
        { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] },
        sessionId,
      );
    } else {
      await send(
        "Input.dispatchMouseEvent",
        {
          type: "mousePressed",
          x,
          y,
          button: "left",
          buttons: 1,
          clickCount: 1,
        },
        sessionId,
      );
      await send(
        "Input.dispatchMouseEvent",
        { type: "mouseMoved", x: endX, y: endY, button: "left", buttons: 1 },
        sessionId,
      );
      await send(
        "Input.dispatchMouseEvent",
        {
          type: "mouseReleased",
          x: endX,
          y: endY,
          button: "left",
          buttons: 0,
          clickCount: 1,
        },
        sessionId,
      );
    }
  };
  return evaluate;
}
async function until(evaluate, expression, timeout = 7000) {
  const end = Date.now() + timeout;
  do {
    const value = await evaluate(expression).catch(() => null);
    if (value) return value;
    await delay(100);
  } while (Date.now() < end);
  throw Error("Browser timed out waiting for " + expression);
}
function fill(selector, value) {
  return `(input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })(document.querySelector(${JSON.stringify(selector)}))`;
}
const text = (value) =>
  `document.body?.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(value)})`;
const click = (label) =>
  `[...document.querySelectorAll("button")].find(button => button.textContent === ${JSON.stringify(label)}).click()`;

const operator = process.env.DEMO_OPERATOR_TOKEN;
assert.ok(operator, "Set DEMO_OPERATOR_TOKEN.");
async function operation(path, status) {
  const response = await fetch(origin + path, {
    method: "POST",
    headers: {
      authorization: `Bearer ${operator}`,
      "content-type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status);
  return response.json();
}

try {
  const rally = await operation("/api/sessions", 201);
  const root = "/api/sessions/" + rally.code;
  const [phone, android, board] = await Promise.all([
    page(rally.joinPath, true),
    page(rally.joinPath, true, true),
    page(rally.boardPath),
  ]);
  await Promise.all(
    [phone, android].map(async (player, index) => {
      await until(player, text("Join competition"));
      await player(fill("#name", ["Phone Champion", "Android Player"][index]));
      await player(click("Join competition"));
      await until(player, text("you’re in"));
    }),
  );
  await phone(`(() => {
    const real = window.fetch;
    let loseShot = true;
    let losePlay = true;
    window.failedFinalReads = 0;
    window.pendingShots = 0;
    window.peakPendingShots = 0;
    window.fetch = async (...args) => {
      const url = args[0];
      if (url === "${root}/shot") {
        window.pendingShots++;
        window.peakPendingShots = Math.max(window.peakPendingShots, window.pendingShots);
        try {
          const receipt = await real(...args);
          await new Promise(resolve => setTimeout(resolve, 650));
          if (receipt.ok && loseShot) {
            loseShot = false;
            throw new TypeError("Test dropped the accepted shot response");
          }
          return receipt;
        } finally {
          window.pendingShots--;
        }
      }
      const response = await real(...args);
      if (url === "${root}/play" && response.ok && losePlay) {
        losePlay = false;
        throw new TypeError("Test dropped the accepted memory response");
      }
      if (url === "${root}" && response.ok &&
          (await response.clone().json()).stage === "results" && window.failedFinalReads < 3) {
        window.failedFinalReads++;
        return new Response(JSON.stringify({error:"The session is temporarily unavailable."}), {status:503});
      }
      return response;
    };
  })()`);
  const started = Date.now();
  await operation(root + "/start", 200);
  await Promise.all(
    [phone, android].map((player) =>
      until(
        player,
        'Boolean(document.querySelector(".court-interactive"))',
        10000,
      ),
    ),
  );
  for (const player of [phone, android]) {
    assert.equal(
      await player(
        'document.querySelector(".shot-caption").getBoundingClientRect().bottom <= innerHeight',
      ),
      true,
    );
  }
  const snapshot = await (await fetch(origin + root + "?view=board")).json();
  const startMs = Date.parse(snapshot.stageStartsAt);
  const duration = Date.parse(snapshot.stageEndsAt) - startMs;
  const hoop = snapshot.bucket.continuousHoop;
  const expectedX = () =>
    (movingHoopAt(
      hoop,
      Date.now() - startMs + (hoop.motion?.flightMs ?? 0) + 45,
      duration,
    ).x -
      0.5) /
    1.6;
  const positionBefore = await phone(
    'document.querySelector("[data-hoop-net]").getAttribute("transform")',
  );
  await delay(120);
  assert.notEqual(
    await phone(
      'document.querySelector("[data-hoop-net]").getAttribute("transform")',
    ),
    positionBefore,
  );
  await phone.shoot(0.71, true);
  assert.ok(await phone(text("0 baskets")));
  await phone.shoot(0.71, false, expectedX);
  const replenishedAt = Date.now();
  await phone.shoot(0.71, false, expectedX);
  const releaseIntervalMs = Date.now() - replenishedAt;
  assert.ok(
    await phone(
      'document.querySelector(".court > g[aria-hidden=true]:has(> g > ellipse)")?.children.length >= 2',
    ),
  );
  assert.ok(await phone("window.peakPendingShots >= 2"));
  await android.shoot(0.2);
  await until(phone, text("2 baskets"));
  await until(android, text("Missed"));
  if (process.env.TERPRALLY_SCREENSHOTS)
    await phone.capture(process.env.TERPRALLY_SCREENSHOTS + "/bucket.png");
  await until(board, text("3 shots taken"));
  await until(board, text("ROUND COMPLETE"), 30000);
  await android("location.reload()");
  await until(
    android,
    'Boolean(document.querySelector(".clutch-court"))',
    12000,
  );
  async function watch(player, expected) {
    const labels = [];
    let last;
    const end = Date.now() + 9000;
    while (Date.now() < end && labels.length < expected) {
      const active = await player(
        'document.querySelector(".court-spot.lit")?.getAttribute("aria-label")',
      );
      if (active && active !== last) labels.push(active);
      last = active;
      await delay(75);
    }
    assert.equal(labels.length, expected, JSON.stringify(labels));
    return labels;
  }
  const plays = await Promise.all([watch(phone, 5), watch(android, 5)]);
  assert.deepEqual(plays[0], plays[1]);
  await until(phone, text("Tap the spots in order"));
  for (const label of plays[0]) await phone.tap(label);
  await until(phone, text("Play locked"));
  assert.equal(
    await phone(
      'document.querySelector(".clutch-controls").getBoundingClientRect().bottom <= innerHeight',
    ),
    true,
  );
  await until(phone, text("Play 2 of 2"), 18000);
  const secondPlay = await watch(phone, 7);
  await until(phone, text("Tap the spots in order"));
  for (const label of secondPlay) await phone.tap(label);
  await until(phone, text("Play locked"));
  await until(
    board,
    'Boolean(document.querySelector(".podium-results"))',
    24000,
  );
  const revealMs = Date.now() - started;
  if (process.env.TERPRALLY_SCREENSHOTS)
    await board.capture(process.env.TERPRALLY_SCREENSHOTS + "/projector.png");

  await until(
    phone,
    '[...document.querySelectorAll("button")].some(button => button.textContent === "Reconnect")',
  );
  assert.equal(
    await phone('Boolean(document.querySelector(".clutch-court"))'),
    false,
  );
  assert.equal(await phone("window.failedFinalReads"), 3);
  await until(phone, text("Your private reward reference"), 9000);
  await until(phone, text("Your private reward reference"));
  assert.ok(await phone(text("12/12 remembered")));
  assert.equal(await android(text("Your private reward reference")), false);
  assert.equal(await board(text("Your private reward reference")), false);
  assert.ok(await board(text("Phone Champion")));
  assert.deepEqual(runtimeErrors, []);
  assert.ok(shotStatuses.filter((status) => status === 200).length >= 4);
  console.log(
    `Quick Rally browser reveal after ${revealMs} ms. Second touch shot released after ${releaseIntervalMs} ms with two active flights and two pending writes. Passed dropped writes, automatic 503 recovery, and reward privacy.`,
  );
} finally {
  for (const browserContextId of contexts)
    await send("Target.disposeBrowserContext", { browserContextId });
  socket.close();
}
