import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MuseFlow — Your AI Creative Partner",
  description:
    "A conversational creative studio powered by fal Agent. Turn ideas into images and videos.",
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
