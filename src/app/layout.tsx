import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "青色確定申告用 記帳アプリ",
  description: "報酬入金、交通費、減価償却費に絞った青色申告用の記帳アプリ",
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
