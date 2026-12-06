import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TerpRally | Maryland Terrapins Halftime Competition",
  description:
    "Live multiplayer halftime game show for University of Maryland basketball at XFINITY Center.",
};

export const viewport: Viewport = {
  themeColor: "#CE1126",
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
