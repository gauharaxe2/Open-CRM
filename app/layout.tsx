import type { Metadata } from "next";
import { Manrope, Noto_Sans_Arabic } from "next/font/google";
import { PoweredBy } from "@/components/powered-by";
import "./globals.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
const urdu = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-urdu",
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "Open-CRM",
  description: "Multi-workspace CRM for Axe's Era Enterprises. Built for Pakistan and international teams.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${urdu.variable} h-full`}>
      <body className="min-h-full antialiased">
        {children}
        <PoweredBy />
      </body>
    </html>
  );
}
