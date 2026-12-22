import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Manrope, Noto_Sans_Arabic } from "next/font/google";
import { PoweredBy } from "@/components/powered-by";
import { Preloader } from "@/components/preloader";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
const urdu = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-urdu",
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "AI CRM SPACE",
  description: "Multi-workspace CRM for Pakistan and international teams.",
  applicationName: "AI CRM SPACE",
  appleWebApp: {
    capable: true,
    title: "AI CRM SPACE",
    statusBarStyle: "black-translucent",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#050505",
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var t=localStorage.getItem("oc-theme");if(t!=="light"&&t!=="dark")t="dark";document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${urdu.variable} h-full`} data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full antialiased">
        <Preloader />
        {children}
        <Suspense fallback={null}>
          <PoweredBy />
        </Suspense>
        <PwaRegister />
      </body>
    </html>
  );
}
