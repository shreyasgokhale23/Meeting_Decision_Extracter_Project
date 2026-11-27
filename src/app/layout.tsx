import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeetingLens",
  description: "AI-powered meeting transcript, action item and decision dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
