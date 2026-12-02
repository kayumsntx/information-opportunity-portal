import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Information & Opportunity Portal",
    template: "%s | Information & Opportunity Portal",
  },
  description:
    "Verified jobs, scholarships, education notices, migration guides, vocational training, and career articles.",
  openGraph: {
    type: "website",
    siteName: "Information & Opportunity Portal",
    title: "Information & Opportunity Portal",
    description:
      "Verified jobs, scholarships, education notices, migration guides, and career opportunities.",
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: "Information & Opportunity Portal",
    description:
      "Verified jobs, scholarships, education notices, migration guides, and career opportunities.",
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
      : undefined,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
