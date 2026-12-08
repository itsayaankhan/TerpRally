import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const origin = process.env.TERPRALLY_TEST_URL ?? "http://127.0.0.1:4317";
const { webSocketDebuggerUrl } = await (
  await fetch(
    `${process.env.CHROME_DEBUG_URL ?? "http://127.0.0.1:19223"}/json/version`,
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
      reject(Error("Chrome timed out: " + method));
    }, 6000);
    requests.set(requestId, {
      resolve(value) {
        clearTimeout(timeout);
        resolve(value);
      },
      reject(cause) {
        clearTimeout(timeout);
        reject(cause);
      },
    });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}
console.log("Browser origin", origin);
const contexts = [];
async function page(path, mobile = false, android = false, projector = false) {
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
        width: android ? 360 : 430,
        height: android ? 780 : 932,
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
  if (projector)
    await send(
      "Emulation.setDeviceMetricsOverride",
      {
        width: 1280,
        height: 720,
        deviceScaleFactor: 1,
        mobile: false,
      },
      sessionId,
    );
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
  evaluate.reload = async () => {
    const originalTime = await evaluate("performance.timeOrigin");
    await evaluate("location.reload()");
    await until(
      evaluate,
      `performance.timeOrigin !== ${originalTime} && document.readyState === "complete"`,
    );
  };
  evaluate.resize = (width, height) =>
    send(
      "Emulation.setDeviceMetricsOverride",
      {
        width,
        height,
        deviceScaleFactor: 2,
        mobile,
      },
      sessionId,
    );
  evaluate.enter = async (selector, value) => {
    await send("Page.bringToFront", {}, sessionId);
    await until(
      evaluate,
      `(() => {
        const input = document.querySelector(${JSON.stringify(selector)});
        if (!input || input.disabled) return false;
        input.focus();
        input.select();
        return document.activeElement === input;
      })()`,
    );
    await send("Input.insertText", { text: value }, sessionId);
  };
  evaluate.tap = async (label) => {
    await send("Page.bringToFront", {}, sessionId);
    if (!mobile)
      return evaluate(
        [
          `[...document.querySelectorAll(".court-spot")].find(button => button.getAttribute("aria-label") === ${JSON.stringify(label)}).click()`,
        ][0],
      );
    const [x, y] = await until(
      evaluate,
      `(() => {
      const spot = [...document.querySelectorAll(".court-spot")].find(button => button.getAttribute("aria-label") === ${JSON.stringify(label)});
      if (!spot || spot.disabled) return null;
      const rect = spot.getBoundingClientRect();
      return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
    })()`,
    );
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
      { format: "png", captureBeyondViewport: false },
      sessionId,
    );
    await writeFile(file, Buffer.from(data, "base64"));
  };
  evaluate.shoot = async (power) => {
    await send("Page.bringToFront", {}, sessionId);
    await evaluate(
      'document.querySelector(".court-interactive").scrollIntoView({block:"center"})',
    );
    const [x, y, pixels] = await evaluate(`(() => {
      const rect = document.querySelector(".court-interactive").getBoundingClientRect();
      return [Math.round(rect.left + rect.width * 0.5), Math.round(rect.top + rect.height * 0.87), rect.height * 0.42];
    })()`);
    const endY = Math.round(y - pixels * power);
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
            touchPoints: [{ x, y: Math.round(y + ((endY - y) * part) / 3) }],
          },
          sessionId,
        );
      }
      await send(
        "Input.dispatchTouchEvent",
        { type: "touchEnd", touchPoints: [] },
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
        { type: "mouseMoved", x, y: endY, button: "left", buttons: 1 },
        sessionId,
      );
      await send(
        "Input.dispatchMouseEvent",
        {
          type: "mouseReleased",
          x,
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
const text = (value) =>
  `document.body?.innerText.replace(/\\s+/g, " ").includes(${JSON.stringify(value)})`;
const click = (label) =>
  `[...document.querySelectorAll("button")].find(button => button.textContent === ${JSON.stringify(label)}).click()`;
const link = (label) =>
  `[...document.links].find(link => link.textContent === ${JSON.stringify(label)})?.getAttribute("href")`;

const count = Number(process.env.RALLY_BROWSER_PLAYERS ?? 3);
const shots = process.env.TERPRALLY_SCREENSHOTS;
const save = (profile, name) =>
  shots ? profile.capture(shots + "/" + name + ".png") : Promise.resolve();
try {
  if (shots && count === 3) {
    const entry = await page("/", true, true);
    await until(entry, 'Boolean(document.querySelector("#code"))');
    await save(entry, "landing");
  }
  const presenter = await page("/presenter");
  await until(presenter, text("Unlock presenter"));
  await presenter.enter(
    'input[type="password"]',
    process.env.DEMO_OPERATOR_TOKEN,
  );
  await presenter(click("Unlock presenter"));
  await until(presenter, text("Create new event")).catch(async (error) => {
    const rendered = await presenter("document.body.innerText");
    if (!rendered.includes("Unlock presenter")) throw error;
    await presenter(
      `void fetch("/api/presenter", {method:"POST",headers:{authorization:"Bearer " + ${JSON.stringify(process.env.DEMO_OPERATOR_TOKEN)},"content-type":"application/json"},body:"{}"}).then((request)=>{if(request.ok) location.reload();})`,
    );
    await until(presenter, text("Create new event"));
  });
  await presenter(
    'document.querySelector("select[name=mode]").value = "standard"',
  );
  await presenter(click("Create new event"));
  const playPath = await until(presenter, link("Player lobby"), 12000).catch(
    async () => {
      throw Error(
        "Presenter could not create an event: " +
          (await presenter("document.body.innerText")).slice(0, 500),
      );
    },
  );
  const boardPath = await until(presenter, link("Open presentation board"));
  await presenter.reload();
  assert.equal(await until(presenter, link("Player lobby")), playPath);
  const board = await page(boardPath, false, false, true);
  const names = [
    "Touch Player",
    "Android Player",
    "Desktop Player",
    "Court Player",
    "Upper Deck",
  ];
  const players = await Promise.all(
    Array.from({ length: count }, (_, index) =>
      page(playPath, index < 2, index === 1),
    ),
  );
  const [first] = players;
  assert.match(
    await until(
      board,
      'document.querySelector("img")?.naturalWidth && document.querySelector("img").src',
    ),
    /^data:image\/png;base64,/,
  );
  for (const [index, profile] of players.entries()) {
    await until(profile, text("Join competition"));
    await profile.enter("#name", names[index]);
    await profile(click("Join competition"));
    await until(profile, text(names[index] + ", you’re in."));
  }
  await until(board, text(count + " joined"));
  await save(board, "stadium");
  await save(presenter, "presenter");
  const pressedAt = Date.now();
  await presenter(click("Start halftime"));
  await Promise.all(
    players.map((profile) =>
      until(
        profile,
        'document.querySelector(".court-interactive") !== null',
        12000,
      ),
    ),
  );
  for (const [index, profile] of players.entries())
    await profile.shoot(index === 0 ? 0.71 : 0.25);
  await until(board, text(count + " shots taken"));
  await save(first, "bucket");
  await first.reload();
  await until(first, 'document.querySelector(".court-interactive") !== null');
  await until(first, 'document.querySelector(".clutch-court") !== null', 72000);

  async function watch(length) {
    const observed = new Map();
    const expires = Date.now() + 14000;
    while (Date.now() < expires && observed.size < length) {
      const active = await first(`(() => {
        const spot = document.querySelector(".court-spot.lit");
        return spot ? [Number(spot.dataset.cueIndex), spot.getAttribute("aria-label")] : null;
      })()`);
      if (active && active[0] >= 0 && active[0] < length)
        observed.set(active[0], active[1]);
      await delay(50);
    }
    assert.equal(observed.size, length, JSON.stringify([...observed]));
    return Array.from({ length }, (_, index) => observed.get(index));
  }
  for (const [index, length] of [5, 7, 9].entries()) {
    await until(first, text(`Play ${index + 1} of 3`), 20000);
    const observed = await watch(length);
    await until(first, text("Tap the spots in order"));
    if (index === 0) await save(first, "clutch");
    const refreshInPlay =
      index === 1 && process.env.TERPRALLY_EXECUTE_REFRESH === "1";
    if (refreshInPlay) {
      await first.tap(observed[0]);
      await first.reload();
      await until(first, text("1/7 spots"));
      await until(first, text("Tap the spots in order"));
    }
    for (const label of observed.slice(refreshInPlay ? 1 : 0))
      await first.tap(label);
    await until(first, text("Play locked"));
    if (index === 0) {
      for (const profile of players.slice(1)) {
        await until(profile, text("Tap the spots in order"));
        await profile.tap(observed[0]);
        await profile(click("Bank 1 pass"));
        await until(profile, text("Play locked"));
      }
    }
  }

  await until(first, 'document.querySelector("#take-text") !== null', 25000);
  await board.reload();
  await until(board, text("THE PROMPT"));
  const testKeyboardViewport = process.env.TERPRALLY_TEST_KEYBOARD === "1";
  if (testKeyboardViewport) await first.resize(375, 460);
  await first.enter("#take-text", "f.u.c.k");
  if (testKeyboardViewport) {
    assert.equal(
      await first(`(() => {
      return [".arcade-clock", ".takes-stage h2", ".takes-actions button"].every(selector => {
        const {top, bottom} = document.querySelector(selector).getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      });
    })()`),
      true,
    );
    await save(first, "takes-compact");
    await first.resize(430, 932);
  }
  await first(click("Lock take"));
  await until(first, text("Please revise your response"));
  assert.equal(
    await first('document.querySelector("#take-text").value'),
    "f.u.c.k",
  );
  const takes = [
    "A tiny turtle in a red hat.",
    "A singing scoreboard.",
    "A turtle who loves overtime.",
    "The court needs snacks.",
    "Turtles call the plays.",
  ];
  for (const [index, profile] of players.entries()) {
    await until(profile, 'document.querySelector("#take-text") !== null');
    await profile.enter("#take-text", takes[index]);
    await profile(click("Lock take"));
    await until(profile, text("Take locked"));
  }
  await save(first, "takes");
  await until(board, text(count + " responses in"));
  assert.equal(await board(text(takes[0])), false);
  if (count < 3) {
    await until(first, text("No more matchups"), 50000);
  } else {
    await Promise.all(
      players.map((profile) =>
        until(
          profile,
          'document.querySelector(".takes-match button") !== null',
          55000,
        ),
      ),
    );
    await save(first, "voting");
    for (const [index, profile] of players.entries()) {
      const comparisons = count === 3 ? 1 : count === 4 ? 3 : 5;
      for (let match = 0; match < comparisons; match++) {
        const options = await until(
          profile,
          `((buttons) => buttons.some(button => button.disabled) || buttons.length !== 2 ? null : buttons.map(button => button.textContent))([...document.querySelectorAll(".takes-match button")])`,
        );
        assert.ok(options.every((value) => !value.includes(takes[index])));
        await profile('document.querySelector(".takes-match button").click()');
      }
    }
    await until(first, text("No more matchups"));
  }
  await first.reload();
  await until(first, text("No more matchups"), 10000);
  await until(
    board,
    'document.querySelector(".podium-results") !== null',
    68000,
  );
  const elapsed = Date.now() - pressedAt;
  await until(first, text("Your private reward reference"));
  await until(presenter, text("Winner · Touch Player"));
  assert.equal(await board(text("Your private reward reference")), false);
  if (count > 1)
    assert.equal(
      await players[1](text("Your private reward reference")),
      false,
    );
  const rewardPath = await until(first, link("Open reward screen"));
  await first(`location.assign(${JSON.stringify(rewardPath)})`);
  await until(first, text("championship score"));
  await until(first, text("Private reward reference"));
  if (count > 1) {
    await players[1](`location.assign(${JSON.stringify(rewardPath)})`);
    await until(players[1], text("This browser has no revealed reward"));
  }
  if (shots) {
    await delay(850);
    await save(board, "championship");
  }
  assert.deepEqual(runtimeErrors, []);
  console.log(JSON.stringify({ count, durationMs: elapsed, passed: true }));
} finally {
  for (const browserContextId of contexts)
    await send("Target.disposeBrowserContext", { browserContextId });
  socket.close();
}
