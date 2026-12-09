"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  ballStart,
  ballRadius,
  courtWidth as W,
  courtHeight as H,
  rimStroke,
  evaluateShot,
  gestureShot,
  movingHoopAt,
  projectCourt,
  rimHeight,
  shotPoint,
  type Hoop,
} from "@/competition/bucket-blitz";
import { playMiss, playSwish } from "./arcade-audio";
import type {
  BucketPlayer,
  ContinuousShotRequest,
  ContinuousShotReceipt,
  ArcadeSessionState,
  ShotRequest,
} from "@/competition/contracts";

type Flight = ReturnType<typeof evaluateShot>;
type ScreenPoint = ReturnType<typeof shotPoint>;
type Point = typeof ballStart;
type AirborneShot = { id: string; trajectory: Flight; launchedAt: number };

const emptyShots: AirborneShot[] = [];

type RoundClock = {
  startsAt: number;
  endsAt: number;
  serverAtReceipt: number;
  receivedAt: number;
};

function elapsedAt(clock: RoundClock, now: number) {
  return (
    clock.serverAtReceipt + Math.max(0, now - clock.receivedAt) - clock.startsAt
  );
}

const rest: ScreenPoint = { ...ballStart, scale: 1, groundY: 0.958 };
const centerHoop: Hoop = { x: 0.5, y: 0.42, depth: 0.78, radius: 0.085 };

function basketball() {
  return (
    <>
      <circle
        r={ballRadius}
        fill="var(--ball-fill)"
        stroke="#3d190c"
        strokeWidth="1.5"
      />
      <path
        d="M-19 0h38 M0-19v38 M-15-12Q4 0-15 12 M15-12Q-4 0 15 12"
        fill="none"
        stroke="#492416"
        strokeWidth="1.7"
      />
    </>
  );
}

function Court({
  hoop,
  point,
  turn = 0,
  preview,
  pulse = 0,
  airborne = emptyShots,
  onLanding,
  clock,
  ...pointer
}: {
  hoop: Hoop;
  point?: ScreenPoint;
  turn?: number;
  preview?: string;
  pulse?: number;
  airborne?: readonly AirborneShot[];
  onLanding?: (shot: AirborneShot) => void;
  clock?: RoundClock;
  onPointerDown?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerMove?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerUp?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerCancel?: (event: PointerEvent<SVGSVGElement>) => void;
  onLostPointerCapture?: (event: PointerEvent<SVGSVGElement>) => void;
}) {
  const id = useId();
  const flightLayer = useRef<SVGGElement>(null);
  const hoopBackboard = useRef<SVGGElement>(null);
  const hoopNet = useRef<SVGGElement>(null);
  useEffect(() => {
    const layer = flightLayer.current;
    if (!layer || (!airborne.length && !clock)) return;
    const nodes = Array.from(layer.children, (node) => ({
      shadow: node.children[0],
      ball: node.children[1],
    }));
    const finished = new Set<string>();
    const speed =
      hoop.motion?.flightMs ??
      (matchMedia("(prefers-reduced-motion: reduce)").matches ? 350 : 590);
    let frame = 0;
    function update(now: number) {
      let moving = false;
      if (clock && hoop.motion) {
        const elapsed = elapsedAt(clock, now);
        const position = movingHoopAt(
          hoop,
          elapsed,
          clock.endsAt - clock.startsAt,
        );
        const transform = `translate(${(position.x - hoop.x) * W} 0)`;
        hoopBackboard.current?.setAttribute("transform", transform);
        hoopNet.current?.setAttribute("transform", transform);
        moving = elapsed < clock.endsAt - clock.startsAt;
      }
      for (const [index, shot] of airborne.entries()) {
        if (finished.has(shot.id)) continue;
        const elapsed = Math.max(0, (now - shot.launchedAt) / speed);
        if (elapsed >= shot.trajectory.duration) {
          finished.add(shot.id);
          onLanding?.(shot);
          continue;
        }
        const point = shotPoint(shot.trajectory, elapsed);
        const { shadow, ball } = nodes[index];
        shadow.setAttribute(
          "transform",
          `translate(${point.x * W} ${point.groundY * H}) scale(${point.scale})`,
        );
        ball.setAttribute(
          "transform",
          `translate(${point.x * W} ${point.y * H}) scale(${point.scale}) rotate(${elapsed * 360})`,
        );
      }
      if (moving || finished.size < airborne.length)
        frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [airborne, clock, hoop, onLanding]);
  const rim =
    hoop.depth === undefined
      ? hoop
      : projectCourt(hoop.x, hoop.depth, rimHeight);
  const x = rim.x * W;
  const y = rim.y * H;
  const r = hoop.radius * W;
  const rimDepth =
    hoop.depth === undefined
      ? 7.5
      : (projectCourt(hoop.x, hoop.depth - hoop.radius * 1.75, rimHeight).y -
          rim.y) *
        H;
  const deep =
    point &&
    point.groundY <
      (hoop.depth === undefined
        ? 0.5
        : projectCourt(hoop.x, hoop.depth, 0).groundY + 0.015);
  const ball = point && (
    <g
      transform={`translate(${point.x * W} ${point.y * H}) scale(${point.scale}) rotate(${turn})`}
      style={{ "--ball-fill": `url(#${id}-ball)` } as React.CSSProperties}
    >
      <g className={point === rest ? "ball-ready" : undefined}>
        {basketball()}
      </g>
    </g>
  );
  return (
    <svg
      className={pointer.onPointerDown ? "court court-interactive" : "court"}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={
        pointer.onPointerDown
          ? "Basketball court. Swipe from the ball toward the rim."
          : "Basketball arena"
      }
      {...pointer}
    >
      <defs>
        <linearGradient id={`${id}-wood`} x2="0" y2="1">
          <stop stopColor="#85623c" />
          <stop offset="0.65" stopColor="#c39458" />
          <stop offset="1" stopColor="#e1b77a" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x2="1" y2="1">
          <stop stopColor="#cabca5" stopOpacity=".48" />
          <stop offset=".55" stopColor="#23202b" stopOpacity=".94" />
          <stop offset="1" stopColor="#53434a" />
        </linearGradient>
        <radialGradient id={`${id}-ball`} cx="28%" cy="22%" r="78%">
          <stop stopColor="#ffd397" />
          <stop offset=".53" stopColor="#f69042" />
          <stop offset="1" stopColor="#9a3619" />
        </radialGradient>
        <linearGradient id={`${id}-arena`} x2="0" y2="1">
          <stop stopColor="#09090b" />
          <stop offset="1" stopColor="#4a0711" />
        </linearGradient>
        <pattern
          id={`${id}-seats`}
          width="20"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M1 8q4-7 9 0m2-4q2-4 6 0"
            stroke="#ffd520"
            strokeOpacity=".22"
            fill="none"
          />
        </pattern>
        <clipPath id={`${id}-floor`}>
          <path d="M107 202h186L484 490H-84Z" />
        </clipPath>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-arena)`} />
      <path d="M0 12h400M0 27h400" stroke="#25212b" strokeWidth="7" />
      {[24, 56, 344, 376].map((lamp) => (
        <path
          key={lamp}
          d={`M${lamp - 8} 34h16`}
          stroke="#ffe1a0"
          strokeWidth="4"
          strokeLinecap="round"
          opacity=".9"
        />
      ))}
      <path d="M0 87h400v134H0Z" fill={`url(#${id}-seats)`} />
      <path
        d="M0 119h400m-400 39h400m-400 32h400"
        stroke="#0e0c13"
        strokeWidth="5"
        opacity=".9"
      />
      <path d="M0 196h400v54H0Z" fill="#ce1126" />
      <path
        d="M0 198h400"
        stroke="#ffd520"
        strokeOpacity=".92"
        strokeWidth="3"
      />
      <g clipPath={`url(#${id}-floor)`}>
        <rect y="202" width={W} height="288" fill={`url(#${id}-wood)`} />
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            d={`M${164 + i * 3.2} 182L${-178 + i * 36} 490`}
            stroke="#59391f"
            strokeOpacity={i % 2 ? ".18" : ".34"}
          />
        ))}
        <path
          d="M0 225h400M0 256h400M0 293h400M0 337h400M0 389h400M0 451h400"
          stroke="#fce2a0"
          strokeOpacity=".18"
        />
        <path
          d="M117 209h166l142 274H-25Z"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.5"
        />
        <path
          d="M173 210h54l36 162H137Z"
          fill="#ce1126"
          fillOpacity=".88"
          stroke="#ffffff"
          strokeWidth="2.2"
        />
        <path
          d="M137 372a63 27 0 0 0 126 0m-123-2a60 26 0 0 1 120 0 M115 223C70 270 48 337 58 382c16 51 76 76 142 76s126-25 142-76c10-45-12-112-57-159"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.5"
        />
        <path
          d="M100 255h200m-224 53h248m-250 96h252"
          fill="none"
          stroke="#f8da9a"
          strokeOpacity=".24"
        />
      </g>
      <g aria-hidden="true">
        <path d="M0 197h400v16H0z" fill="#3a101e" />
        <text
          x="200"
          y="208"
          textAnchor="middle"
          fill="#ffdf8f"
          fontSize="9"
          fontWeight="900"
          letterSpacing="3"
        >
          MARYLAND · TERPRALLY
        </text>
        <path
          d="M32 108h59v26H32z M309 108h59v26h-59z"
          fill="#991939"
          stroke="#ecbd61"
          strokeWidth="2"
        />
        <path
          d="M32 121h59m-29-13v26m247-13h59m-29-13v26"
          stroke="#f5d895"
          strokeWidth="2"
          opacity=".8"
        />
      </g>
      {point && (
        <ellipse
          cx={point.x * W}
          cy={point.groundY * H}
          rx={20 * point.scale}
          ry={5 * point.scale}
          fill="#463223"
          opacity=".42"
        />
      )}
      <g ref={hoopBackboard}>
        <path
          d={`M${x + 5} ${y - 34}v-103l${(200 - x) * 0.25} -40`}
          stroke="#2c252d"
          strokeWidth="13"
          fill="none"
        />
        <rect
          x={x - r - 19}
          y={y - 78}
          width={2 * r + 38}
          height="64"
          rx="5"
          fill={`url(#${id}-glass)`}
          stroke="#efe4ce"
          strokeWidth="3"
        />
        <path
          d={`M${x - r - 13} ${y - 71}h${2 * r + 26} M${x - 18} ${y - 20}v-27h36v27Z`}
          stroke="#fff2d9"
          strokeWidth="2"
          opacity=".77"
          fill="none"
        />
      </g>
      {preview && (
        <path
          d={preview}
          fill="none"
          stroke="#fff2ae"
          strokeWidth="3"
          strokeDasharray="2 8"
          strokeLinecap="round"
          opacity=".95"
        />
      )}
      {deep && ball}
      <g ref={flightLayer} aria-hidden="true">
        {airborne.map(({ id: shotId }) => (
          <g
            key={shotId}
            style={{ "--ball-fill": `url(#${id}-ball)` } as React.CSSProperties}
          >
            <ellipse rx={20} ry={5} fill="#463223" opacity=".32" />
            <g>{basketball()}</g>
          </g>
        ))}
      </g>
      <g ref={hoopNet} data-hoop-net="">
        <g
          key={pulse}
          className={pulse ? "swish-rim" : undefined}
          style={{ transformOrigin: `${x}px ${y}px` }}
        >
          <path
            d={`M${x - r} ${y}l${r * 0.39} 39h${r * 1.22}l${r * 0.39} -39z M${x - r * 0.72} ${y + 9}l${r * 1.18} 28m${r * 0.27}-27l${-r * 1.16} 27 M${x - r * 0.8} ${y + 18}h${r * 1.6}m${-r * 1.46} 11h${r * 1.32}`}
            fill="#f3ede922"
            stroke="#fff7e6"
            strokeOpacity=".88"
            strokeWidth="1.6"
          />
          <ellipse
            cx={x}
            cy={y}
            rx={r}
            ry={rimDepth}
            fill="#1b142555"
            stroke="#ff9a38"
            strokeWidth={rimStroke}
          />
          <path
            d={`M${x - r} ${y}a${r} ${rimDepth} 0 0 0 ${2 * r} 0`}
            stroke="#ffd279"
            strokeWidth="2.4"
            fill="none"
          />
        </g>
      </g>
      {!deep && ball}
    </svg>
  );
}

function normalized(event: PointerEvent<SVGSVGElement>): Point {
  const matrix = event.currentTarget.getScreenCTM();
  const point = new DOMPoint(event.clientX, event.clientY);
  const local = matrix ? point.matrixTransform(matrix.inverse()) : point;
  return { x: local.x / W, y: local.y / H };
}

export function BucketCourt({
  player,
  totalAttempts,
  slot,
  deadline,
  expired,
  shoot,
}: {
  player: BucketPlayer;
  totalAttempts: number | null;
  slot?: { ordinal: number; endsAt: string };
  deadline: number;
  expired: boolean;
  shoot: (shot: ShotRequest) => Promise<void>;
}) {
  const [preview, setPreview] = useState<string>();
  const [flight, setFlight] = useState<{ trajectory: Flight; hoop: Hoop }>();
  const [frame, setFrame] = useState(0);
  const [pendingId, setPendingId] = useState<string>();
  const launchLock = useRef<string>(null);
  const [sent, setSent] = useState<ShotRequest>();
  const [miss, setMiss] = useState<string>();
  const held = useRef<{
    pointer: number;
    from: Point;
    attemptId: string;
    width: number;
    height: number;
  } | null>(null);
  const attempt = player.attempt;
  const ready =
    !expired && !flight && pendingId !== attempt?.id ? attempt : null;
  const hoop = flight?.hoop ?? attempt?.hoop ?? centerHoop;
  const last = player.lastShot;
  const landing =
    flight &&
    flight.trajectory.hoopTime !== null &&
    frame >= flight.trajectory.hoopTime;
  const confirmed = sent && last?.id === sent.attemptId ? last : null;

  useEffect(() => {
    if (!flight) return;
    let animation = 0;
    const start = performance.now();
    const motion = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 350
      : 590;
    const trajectory = flight.trajectory;
    function animate(now: number) {
      const time = (now - start) / motion;
      if (time >= trajectory.duration) {
        setFlight(undefined);
        setFrame(0);
        return;
      }
      setFrame(time);
      animation = requestAnimationFrame(animate);
    }
    animation = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animation);
  }, [flight]);

  function clearPointer(event: PointerEvent<SVGSVGElement>) {
    if (held.current?.pointer !== event.pointerId) return;
    held.current = null;
    setPreview(undefined);
  }

  async function save(shot: ShotRequest) {
    setPendingId(shot.attemptId);
    try {
      await shoot(shot);
    } finally {
      if (launchLock.current === shot.attemptId) launchLock.current = null;
      setPendingId((current) =>
        current === shot.attemptId ? undefined : current,
      );
    }
  }

  function release(event: PointerEvent<SVGSVGElement>) {
    if (held.current?.pointer !== event.pointerId) return;
    const { from, attemptId, width, height } = held.current;
    const rect = event.currentTarget.getBoundingClientRect();
    const to = normalized(event);
    clearPointer(event);
    if (
      !ready ||
      launchLock.current === attemptId ||
      ready.id !== attemptId ||
      Math.abs(rect.width - width) > 1 ||
      Math.abs(rect.height - height) > 1 ||
      performance.now() >= deadline
    )
      return;
    const shot = gestureShot(
      to.x - from.x,
      from.y - to.y,
      ready.hoop.depth === undefined,
    );
    if (!shot) return;
    const submission = { ...shot, attemptId: ready.id, ordinal: ready.ordinal };
    launchLock.current = ready.id;
    setSent(submission);
    setFrame(0);
    const trajectory = evaluateShot(shot, ready.hoop);
    if (trajectory.model === "court" && ready.hoop.depth !== undefined) {
      const lateral = trajectory.targetX - ready.hoop.x;
      const depth = trajectory.targetDepth - ready.hoop.depth;
      setMiss(
        trajectory.rimContact
          ? "Off the rim"
          : Math.abs(lateral) * 1.75 > Math.abs(depth)
            ? lateral < 0
              ? "Wide left"
              : "Wide right"
            : depth < 0
              ? "Short"
              : "Long",
      );
    } else setMiss(undefined);
    setFlight({ trajectory, hoop: ready.hoop });
    void save(submission);
  }

  return (
    <div className="bucket-game">
      <div className="arcade-hud">
        <span>
          <strong>{player.baskets}</strong>{" "}
          {player.baskets === 1 ? "basket" : "baskets"}
        </span>
        {slot ? (
          <strong className="shot-slot">
            SHOT {slot.ordinal + 1} / {totalAttempts}
          </strong>
        ) : totalAttempts === null ? (
          <span>
            {player.completedAttempts}{" "}
            {player.completedAttempts === 1 ? "shot" : "shots"} taken
          </span>
        ) : (
          <span
            className="attempt-marks"
            aria-label={`${totalAttempts - player.completedAttempts} attempts left`}
          >
            {Array.from({ length: totalAttempts }, (_, index) => (
              <i
                key={index}
                className={
                  index < player.completedAttempts ? "used" : undefined
                }
              />
            ))}
          </span>
        )}
      </div>
      <Court
        hoop={hoop}
        point={
          flight
            ? shotPoint(flight.trajectory, frame)
            : ready
              ? rest
              : undefined
        }
        preview={preview}
        turn={frame * 360}
        pulse={
          flight?.trajectory.made && landing
            ? (sent?.ordinal ?? 0) + 1
            : confirmed?.made && !flight
              ? confirmed.ordinal + 1
              : 0
        }
        onPointerDown={(event) => {
          if (
            !ready ||
            held.current ||
            event.button !== 0 ||
            performance.now() >= deadline
          )
            return;
          const from = normalized(event);
          if (Math.hypot(from.x - ballStart.x, from.y - ballStart.y) > 0.16)
            return;
          const { width, height } = event.currentTarget.getBoundingClientRect();
          held.current = {
            pointer: event.pointerId,
            from,
            attemptId: ready.id,
            width,
            height,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (
            !ready ||
            held.current?.pointer !== event.pointerId ||
            held.current.attemptId !== ready.id
          )
            return;
          const from = held.current.from;
          const to = normalized(event);
          const shot = gestureShot(
            to.x - from.x,
            from.y - to.y,
            ready.hoop.depth === undefined,
          );
          if (!shot) {
            setPreview(undefined);
            return;
          }
          const trajectory = evaluateShot(shot, ready.hoop);
          // Stop the guide before the rim. It shows direction without solving the shot.
          setPreview(
            Array.from({ length: 10 }, (_, index) => {
              const location = shotPoint(trajectory, index * 0.055);
              return `${index ? "L" : "M"}${location.x * W} ${location.y * H}`;
            }).join(" "),
          );
        }}
        onPointerUp={release}
        onPointerCancel={clearPointer}
        onLostPointerCapture={clearPointer}
      />
      <div className="shot-caption" aria-live="polite">
        {flight && !landing ? (
          <span>Shot in the air</span>
        ) : flight && landing ? (
          <strong
            className={flight.trajectory.made ? "shot-made" : "shot-missed"}
          >
            {flight.trajectory.made
              ? "SWISH!"
              : miss
                ? `Missed · ${miss}`
                : "Missed"}
          </strong>
        ) : pendingId && !confirmed ? (
          <span>Confirming shot…</span>
        ) : last ? (
          <strong className={last.made ? "shot-made" : "shot-missed"}>
            {last.made
              ? "SWISH!"
              : confirmed && miss
                ? `Missed · ${miss}`
                : "Missed"}
          </strong>
        ) : (
          <span>Swipe up from the ball toward the rim.</span>
        )}
        {!expired && !attempt && !flight && (
          <span>
            {slot
              ? "Next ball on the clock."
              : "Round complete. Waiting for the clock."}
          </span>
        )}
      </div>
    </div>
  );
}

function newShotId() {
  // getRandomValues also works when phones connect to a local HTTP rehearsal.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function ContinuousBucketCourt({
  player,
  hoop,
  deadline,
  clock,
  submit,
}: {
  player: BucketPlayer;
  hoop: Hoop;
  deadline: number;
  clock?: RoundClock;
  submit: (shot: ContinuousShotRequest) => Promise<ContinuousShotReceipt>;
}) {
  const [airborne, setAirborne] = useState(emptyShots);
  const [preview, setPreview] = useState<string>();
  const [acknowledged, setAcknowledged] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [issue, setIssue] = useState("");
  const [swishes, setSwishes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const held = useRef<{ pointer: number; from: Point } | null>(null);
  const inFlight = useRef(0);
  const active = useRef(true);
  const shotOutcomes = useRef(new Map<string, boolean>());

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const syncStreak = useCallback((shotId: string, made: boolean) => {
    shotOutcomes.current.set(shotId, made);
    let current = 0;
    let best = 0;
    for (const outcome of shotOutcomes.current.values()) {
      if (outcome) {
        current += 1;
        if (current > best) best = current;
      } else {
        current = 0;
      }
    }
    setStreak(current);
    setBestStreak(best);
  }, []);

  const onLanding = useCallback(
    (shot: AirborneShot) => {
      setAirborne((current) => current.filter((entry) => entry.id !== shot.id));
      const confirmedMade = shotOutcomes.current.get(shot.id);
      const made = confirmedMade ?? shot.trajectory.made;
      syncStreak(shot.id, made);
      if (made) {
        setSwishes((count) => count + 1);
        playSwish();
        setFeedback(
          shot.trajectory.precision >= 800 ? "PURE SWISH!" : "SWISH!",
        );
        return;
      }
      playMiss();
      if (shot.trajectory.model === "court") {
        if (shot.trajectory.rimContact) {
          setFeedback("Off the rim!");
          return;
        }
        const dx = shot.trajectory.targetX - shot.trajectory.rimX;
        const dz = (shot.trajectory.targetDepth - (hoop.depth ?? 0.78)) / 1.75;
        if (Math.abs(dx) > Math.abs(dz)) {
          setFeedback(dx < 0 ? "Wide left" : "Wide right");
        } else {
          setFeedback(dz < 0 ? "Too short" : "Too long");
        }
        return;
      }
      setFeedback("Missed");
    },
    [hoop.depth, syncStreak],
  );

  function clear(event: PointerEvent<SVGSVGElement>) {
    if (held.current?.pointer !== event.pointerId) return;
    held.current = null;
    setPreview(undefined);
  }

  function release(event: PointerEvent<SVGSVGElement>) {
    if (held.current?.pointer !== event.pointerId) return;
    const { from } = held.current;
    clear(event);
    const to = normalized(event);
    if (performance.now() >= deadline) return;
    const gesture = gestureShot(to.x - from.x, from.y - to.y);
    if (!gesture) return;
    if (inFlight.current >= 16) {
      setIssue("Still confirming shots. Try again in a moment.");
      return;
    }
    const shotId = newShotId();
    const launchedAt = performance.now();
    const elapsed = clock ? elapsedAt(clock, launchedAt) : 0;
    const releasedAtMs = clock
      ? Math.round(clock.startsAt + elapsed)
      : undefined;
    const target =
      clock && hoop.motion
        ? movingHoopAt(
            hoop,
            elapsed + hoop.motion.flightMs,
            clock.endsAt - clock.startsAt,
          )
        : hoop;
    const trajectory = evaluateShot(gesture, target);
    setAirborne((current) => [
      ...current,
      {
        id: shotId,
        trajectory,
        launchedAt,
      },
    ]);
    inFlight.current++;
    setIssue("");
    void submit({ ...gesture, shotId, releasedAtMs })
      .then((receipt) => {
        if (!active.current) return;
        setAcknowledged((current) => Math.max(current, receipt.baskets));
        syncStreak(shotId, receipt.made);
        if (receipt.hoopX !== undefined) {
          const reconciled = evaluateShot(gesture, {
            ...hoop,
            x: receipt.hoopX,
          });
          setAirborne((current) =>
            current.map((entry) =>
              entry.id === shotId
                ? { ...entry, trajectory: reconciled }
                : entry,
            ),
          );
          if (receipt.made !== trajectory.made)
            setFeedback(receipt.made ? "Basket confirmed" : "Miss confirmed");
        }
      })
      .catch((error: unknown) => {
        if (active.current)
          setIssue(
            error instanceof Error
              ? error.message
              : "Shot could not be confirmed.",
          );
      })
      .finally(() => {
        inFlight.current--;
      });
  }

  const score = Math.max(player.baskets, acknowledged);
  return (
    <div className="bucket-game">
      <div className="arcade-hud">
        <span>
          <strong>{score}</strong> {score === 1 ? "basket" : "baskets"}
        </span>
        {streak >= 2 ? (
          <span key={streak} className="streak-badge" aria-live="polite">
            {streak} IN A ROW
          </span>
        ) : bestStreak >= 2 ? (
          <span className="best-streak">Best streak · {bestStreak}</span>
        ) : null}
      </div>
      <Court
        hoop={hoop}
        point={rest}
        airborne={airborne}
        pulse={swishes}
        preview={preview}
        onLanding={onLanding}
        clock={clock}
        onPointerDown={(event) => {
          if (
            held.current ||
            event.button !== 0 ||
            performance.now() >= deadline
          )
            return;
          const from = normalized(event);
          if (Math.hypot(from.x - ballStart.x, from.y - ballStart.y) > 0.16)
            return;
          held.current = { pointer: event.pointerId, from };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (held.current?.pointer !== event.pointerId) return;
          const to = normalized(event);
          const from = held.current.from;
          const gesture = gestureShot(to.x - from.x, from.y - to.y);
          if (!gesture) {
            setPreview(undefined);
            return;
          }
          const trajectory = evaluateShot(gesture, hoop);
          setPreview(
            Array.from({ length: 10 }, (_, index) => {
              const point = shotPoint(trajectory, index * 0.055);
              return `${index ? "L" : "M"}${point.x * W} ${point.y * H}`;
            }).join(" "),
          );
        }}
        onPointerUp={release}
        onPointerCancel={clear}
        onLostPointerCapture={clear}
      />
      <div className="shot-caption" aria-live="polite">
        {feedback ? (
          <strong
            className={
              feedback.includes("SWISH")
                ? "shot-made shot-feedback-pill"
                : "shot-missed shot-feedback-pill"
            }
          >
            {feedback}
          </strong>
        ) : (
          <span>Lead the moving rim. Keep shooting until the buzzer.</span>
        )}
        {issue && <span className="arcade-error">{issue}</span>}
      </div>
    </div>
  );
}

export function BucketBoard({
  activity,
  clock,
}: {
  activity: NonNullable<ArcadeSessionState["bucket"]>;
  clock?: RoundClock;
}) {
  return (
    <div className="bucket-board">
      <div className="board-arena">
        <Court
          hoop={activity.continuousHoop ?? centerHoop}
          clock={clock}
          pulse={activity.baskets}
        />
        {activity.baskets > 0 && (
          <div
            key={activity.baskets}
            className="arena-callout"
            aria-hidden="true"
          >
            SWISH
          </div>
        )}
      </div>
      <div className="bucket-board-stats">
        <span>
          <strong>{activity.baskets}</strong> baskets made
        </span>
        <span>
          <strong>{activity.completedAttempts}</strong> shots taken
        </span>
      </div>
    </div>
  );
}
