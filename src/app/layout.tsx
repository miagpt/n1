import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import { basePath, siteUrl, staticBuild } from "@/lib/base";

const title = "ScopeCut — планировщик релиза";
const description =
  "Соберите релиз под бюджет: часы, ценность и зависимости. Точный расчёт до 16 задач, сравнение сценариев, экспорт JSON и Markdown.";
const canonical = siteUrl.replace(/\/+$/, "") + "/";

export const metadata: Metadata = {
  metadataBase: new URL(canonical),
  title: { default: title, template: "%s · ScopeCut" },
  description,
  applicationName: "ScopeCut",
  keywords: [
    "ScopeCut",
    "планировщик релиза",
    "управление бэклогом",
    "оценка задач",
    "зависимости задач",
    "MVP",
  ],
  authors: [{ name: "ScopeCut" }],
  creator: "ScopeCut",
  alternates: { canonical },
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "ScopeCut",
    title,
    description,
    url: canonical,
  },
  twitter: { card: "summary", title, description },
  manifest: staticBuild ? `${basePath}/manifest.webmanifest` : undefined,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4359ed",
  colorScheme: "light",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
