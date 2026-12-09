import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "青色申告 記帳アプリ",
  description: "副業・業務委託向けの青色申告 記帳アプリ",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
