import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import "./globals.css";

import AnnouncementBar from "./components/AnnouncementBar";
import WhatsAppButton from "./components/WhatsAppButton";
import Footer from "./components/Footer";
import { AppProvider } from "./context/AppContext";
import TurnstileGate from './components/TurnstileGate'
import { TOUR_OPERATOR_ENABLED } from "../lib/features";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-cormorant",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://peaceandafrova.com";

// Advanced Tourism SEO Metadata
const tourismMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Peace and Afrova | Private Mauritius Experiences & Transfers",
    template: "%s | Peace and Afrova Group",
  },
  description: "Bespoke private travel experiences in Mauritius. Curated tours, airport transfers, and tailor-made itineraries.",
  keywords: [
    "Mauritius airport transfer",
    "Mauritius private transfer",
    "Mauritius arrival concierge",
    "Mauritius eSIM",
    "Mauritius tours",
    "private Mauritius experiences",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Peace and Afrova Group",
    title: "Peace and Afrova | Private Mauritius Experiences",
    description: "Verified airport transfers, transparent pricing, live driver updates, and curated Mauritius experiences.",
    images: ["/og/mauritius-arrival.jpg"], // Make sure to add an image to public/og/ later
  },
  twitter: {
    card: "summary_large_image",
    title: "Peace and Afrova | Private Mauritius Experiences",
    description: "Land connected. Reach your hotel safely. Start enjoying Mauritius.",
    images: ["/og/mauritius-arrival.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

// Fallback Beauty Brand Metadata
const beautyMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Peace and Afrova | African Hair, Beauty & Perfumery in Mauritius",
    template: "%s | Peace and Afrova",
  },
  description: "Braiding, wigs, extensions, accessories, perfumery and cosmetics in Mauritius, with personal style advice on WhatsApp.",
  alternates: {
    canonical: "/",
  },
};

// Switch based on the feature flag
export const metadata: Metadata = TOUR_OPERATOR_ENABLED ? tourismMetadata : beautyMetadata;

// Mobile Viewport configuration
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0B3D2E", // Matches your dark green
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cormorant.variable} ${inter.variable}`}>
      <body className="font-sans antialiased">
        <AppProvider>
          <AnnouncementBar />
          
          {/* 🚨 CRITICAL FIX: Turnstile now WRAPS the children, protecting the whole app */}
          <TurnstileGate>
            {children}
          </TurnstileGate>
          
          <Footer />
          <WhatsAppButton />
        </AppProvider>
      </body>
    </html>
  );
}