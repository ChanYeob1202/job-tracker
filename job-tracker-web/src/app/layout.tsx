import type { Metadata } from "next";
import { DM_Sans, DM_Mono } from "next/font/google";
import AppShell from "./components/AppShell";
import { AuthProvider } from "@/context/AuthContext";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  weight: ["300", "400", "500"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Landr — Land your next role",
  description: "Track every job application in one place. Applications, interviews, and offers, organized.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${dmMono.variable} h-full antialiased`}
      // The theme script adds/removes the `dark` class before React loads, so
      // the server's <html> and the browser's can differ. That's on purpose.
      suppressHydrationWarning
    >
      <head>
        {/* Set light/dark before the first paint so the page never flashes. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <AuthProvider>
          <AppShell>
            {children}
          </AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
