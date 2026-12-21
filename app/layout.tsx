import type { Metadata } from "next";
import { Suspense } from "react";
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
  description: "Multi-workspace CRM for Pakistan and international teams.",
};

const themeScript = `(function(){try{var t=localStorage.getItem("oc-theme");if(t!=="light"&&t!=="dark")t="dark";document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${urdu.variable} h-full`} data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full antialiased">
        {children}
        <Suspense fallback={null}>
          <PoweredBy />
        </Suspense>
      </body>
    </html>
  );
}
