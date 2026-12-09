"use client";

const PIECES = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  left: `${(i * 29 + 7) % 98}%`,
  delay: `${(i % 9) * 0.14}s`,
  duration: `${2.4 + (i % 5) * 0.35}s`,
  color: i % 3 === 0 ? "#FFD520" : i % 3 === 1 ? "#E21833" : "#FFFFFF",
  rotate: `${(i * 47) % 360}deg`,
}));

export function WinnerConfetti() {
  return (
    <div className="confetti-layer" aria-hidden="true">
      {PIECES.map((piece) => (
        <span
          key={piece.id}
          className="confetti-piece"
          style={{
            left: piece.left,
            animationDelay: piece.delay,
            animationDuration: piece.duration,
            backgroundColor: piece.color,
            transform: `rotate(${piece.rotate})`,
          }}
        />
      ))}
    </div>
  );
}
