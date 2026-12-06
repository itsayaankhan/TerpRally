"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ballAt,
  ballStart,
  evaluateShot,
  gestureShot,
  type Hoop,
} from "@/competition/bucket-blitz";
import type {
  BucketPlayer,
  BucketSessionState,
  ShotRequest,
} from "@/competition/contracts";

const width = 400;
const height = 500;
type Point = typeof ballStart;
type Trajectory = ReturnType<typeof evaluateShot>;
const centerHoop: Hoop = { x: 0.5, y: 0.35, radius: 0.095 };

function Court({
  hoop,
  point,
  preview,
  pulse = 0,
  ...pointer
}: {
  hoop: Hoop;
  point?: Point;
  preview?: string;
  pulse?: number;
  onPointerDown?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerMove?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerUp?: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerCancel?: () => void;
  onLostPointerCapture?: () => void;
}) {
  const x = hoop.x * width;
  const y = hoop.y * height;
  const radius = hoop.radius * width;
  return (
    <svg
      className={pointer.onPointerDown ? "court court-interactive" : "court"}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={
        pointer.onPointerDown
          ? "Basketball court. Drag upward from the ball and release to shoot."
          : "Basketball court and hoop"
      }
      {...pointer}
    >
      <defs>
        <linearGradient id="court-floor" x2="0" y2="1">
          <stop stopColor="#27151a" />
          <stop offset="1" stopColor="#8e1837" />
        </linearGradient>
        <radialGradient id="ball-orange" cx="32%" cy="25%">
          <stop stopColor="#ffc069" />
          <stop offset="1" stopColor="#e46920" />
        </radialGradient>
      </defs>
      <rect width={width} height={height} fill="#171316" />
      <path d="M0 86H400V500H0Z" fill="url(#court-floor)" />
      <path
        d="M18 480L87 100H313L382 480Z M117 100L86 325H314L283 100 M155 437H245"
        stroke="#f3b57d"
        strokeOpacity=".38"
        strokeWidth="2"
        fill="none"
      />
      <path
        d="M86 325a114 69 0 0 0 228 0 M29 420a190 137 0 0 1 342 0"
        stroke="#f3b57d"
        strokeOpacity=".38"
        strokeWidth="2"
        fill="none"
      />
      <path
        d={`M${x - radius - 12} ${y - 14}v-62h${2 * radius + 24}v62z`}
        fill="#251d23"
        stroke="#e5d2c2"
        strokeWidth="3"
      />
      <rect
        x={x - 18}
        y={y - 47}
        width="36"
        height="28"
        rx="1"
        fill="none"
        stroke="#e5d2c2"
      />
      <g key={pulse} className={pulse ? "hoop-pulse" : undefined}>
        <path
          d={`M${x - radius} ${y}l${radius * 0.43} 39h${radius * 1.14}l${radius * 0.43} -39 M${x - radius * 0.65} ${y}l${radius * 0.48} 39 M${x + radius * 0.65} ${y}l${-radius * 0.48} 39 M${x - radius * 0.81} ${y + 19}h${radius * 1.62}`}
          stroke="#f6ded1"
          strokeWidth="2"
          fill="none"
          opacity=".74"
        />
        <ellipse
          cx={x}
          cy={y}
          rx={radius}
          ry="7"
          fill="none"
          stroke="#ffb139"
          strokeWidth="5"
        />
      </g>
      {preview && (
        <path
          d={preview}
          fill="none"
          stroke="#ffe48a"
          strokeWidth="3"
          strokeDasharray="4 8"
          strokeLinecap="round"
          opacity=".85"
        />
      )}
      {point && (
        <g transform={`translate(${point.x * width} ${point.y * height})`}>
          <circle
            r="19"
            fill="url(#ball-orange)"
            stroke="#381408"
            strokeWidth="2"
          />
          <path
            d="M-18 0H18 M0-18V18 M-13-13Q2 0-13 13 M13-13Q-2 0 13 13"
            stroke="#58260f"
            strokeWidth="1.6"
            fill="none"
          />
        </g>
      )}
    </svg>
  );
}

function normalized(event: PointerEvent<SVGSVGElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
}

export function BucketCourt({
  player,
  totalAttempts,
  expired,
  shoot,
}: {
  player: BucketPlayer;
  totalAttempts: number;
  expired: boolean;
  shoot: (shot: ShotRequest) => Promise<boolean | undefined>;
}) {
  const [gesture, setGesture] = useState<{ from: Point; to: Point }>();
  const [flight, setFlight] = useState<{
    trajectory: Trajectory;
    hoop: Hoop;
  }>();
  const [point, setPoint] = useState<Point>(ballStart);
  const [pending, setPending] = useState(false);
  const held = useRef<{ pointer: number; from: Point } | null>(null);
  const attempt = player.attempt;
  const ready = !expired && !pending && !flight ? attempt : null;
  const hoop = flight?.hoop ?? attempt?.hoop ?? centerHoop;

  useEffect(() => {
    if (!flight) return;
    let frame = 0;
    const started = performance.now();
    function animate(now: number) {
      if (!flight) return;
      const elapsed = (now - started) / 850;
      if (elapsed >= flight.trajectory.duration) {
        setPoint(ballStart);
        setFlight(undefined);
        return;
      }
      setPoint(ballAt(flight.trajectory, elapsed));
      frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [flight]);

  function clearPointer() {
    held.current = null;
    setGesture(undefined);
  }

  async function release(event: PointerEvent<SVGSVGElement>) {
    if (!held.current || held.current.pointer !== event.pointerId) return;
    const { from } = held.current;
    const to = normalized(event);
    clearPointer();
    const shot = gestureShot(to.x - from.x, from.y - to.y);
    if (!shot || !ready) return;
    setPending(true);
    const trajectory = evaluateShot(shot, ready.hoop);
    try {
      const accepted = await shoot({ ...shot, attemptId: ready.id });
      if (accepted !== undefined) setFlight({ trajectory, hoop: ready.hoop });
    } finally {
      setPending(false);
    }
  }

  let preview: string | undefined;
  if (gesture && ready) {
    const shot = gestureShot(
      gesture.to.x - gesture.from.x,
      gesture.from.y - gesture.to.y,
    );
    if (shot) {
      const trajectory = evaluateShot(shot, hoop);
      preview = Array.from({ length: 25 }, (_, index) => {
        const point = ballAt(trajectory, (index * trajectory.duration) / 24);
        return `${index === 0 ? "M" : "L"}${point.x * width} ${point.y * height}`;
      }).join(" ");
    }
  }
  const last = player.lastShot;
  return (
    <div className="bucket-game">
      <div className="bucket-hud">
        <span>
          <strong>{player.baskets}</strong>{" "}
          {player.baskets === 1 ? "basket" : "baskets"}
        </span>
        <span>
          <strong>{totalAttempts - player.completedAttempts}</strong> attempts
          left
        </span>
      </div>
      <Court
        hoop={hoop}
        point={flight ? point : pending || attempt ? ballStart : undefined}
        preview={preview}
        onPointerDown={(event) => {
          if (!ready || held.current || event.button !== 0) return;
          const from = normalized(event);
          if (Math.hypot(from.x - ballStart.x, from.y - ballStart.y) > 0.12)
            return;
          held.current = { pointer: event.pointerId, from };
          event.currentTarget.setPointerCapture(event.pointerId);
          setGesture({ from, to: from });
        }}
        onPointerMove={(event) => {
          if (held.current?.pointer === event.pointerId) {
            setGesture({ from: held.current.from, to: normalized(event) });
          }
        }}
        onPointerUp={(event) => void release(event)}
        onPointerCancel={clearPointer}
        onLostPointerCapture={clearPointer}
      />
      <p className="bucket-feedback" role="status">
        {pending
          ? "Saving shot…"
          : flight
            ? "Shot in the air…"
            : last
              ? last.made
                ? "Basket made!"
                : "Shot missed"
              : "Drag up from the ball and release. Drag farther for more power."}
      </p>
      {!attempt && !flight && (
        <p className="rules">
          All shots taken. Results appear when the round ends.
        </p>
      )}
    </div>
  );
}

export function BucketBoard({
  activity,
}: {
  activity: NonNullable<BucketSessionState["bucket"]>;
}) {
  return (
    <div className="bucket-board">
      <Court hoop={centerHoop} pulse={activity.baskets} />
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
