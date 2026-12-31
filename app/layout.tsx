import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sharing Media — Xyroozy",
  description: "Berbagi aplikasi, file, gambar, video, dan ngobrol dalam satu ruang.",
  applicationName: "Sharing Media",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Sharing Media" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B0B0C",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
