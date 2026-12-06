import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TerpRally | Maryland Halftime",
  description: "A live halftime competition for Maryland basketball fans.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
