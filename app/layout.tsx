import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";

import "./globals.css";
import { Suspense } from "react";
import AnnouncementBar from "./components/AnnouncementBar";
import WhatsAppButton from "./components/WhatsAppButton";
import Footer from "./components/Footer"; // <-- IMPORTED FOOTER
import { AppProvider } from "./context/AppContext";
import TurnstileGate from './components/TurnstileGate'
import { TOUR_OPERATOR_ENABLED, BUSINESS } from "../lib/features";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-cormorant",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const SITE_URL = "https://peaceandafrova.com";

const DMC_TITLE = "Peace and Afrova Group | Private Mauritius Experiences";
const DMC_DESC = "Bespoke private travel experiences in Mauritius. Curated tours, transfers, and tailor-made itineraries.";
const SHOP_TITLE = "Peace and Afrova | African Hair, Beauty and Perfumery in Mauritius";
const SHOP_DESC = "Braiding hair, wigs, extensions and accessories, plus perfumery and cosmetics, delivered in Mauritius with personal style advice on WhatsApp.";

const title = TOUR_OPERATOR_ENABLED ? DMC_TITLE : SHOP_TITLE;
const description = TOUR_OPERATOR_ENABLED ? DMC_DESC : SHOP_DESC;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s | Peace and Afrova" },
  description,
  openGraph: { type: "website", siteName: "Peace and Afrova", title, description, url: SITE_URL, locale: "en_GB" },
  twitter: { card: "summary", title, description },
};

export const viewport: Viewport = {
  themeColor: "#4B2A48",
  width: "device-width",
  initialScale: 1,
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": TOUR_OPERATOR_ENABLED ? "TravelAgency" : "Organization",
  name: BUSINESS.legalName,
  url: SITE_URL,
  email: BUSINESS.email,
  telephone: BUSINESS.whatsappDisplay,
  address: { "@type": "PostalAddress", streetAddress: "D-39 Cité Allée, Forest Side", addressLocality: "Curepipe", postalCode: "1743-10", addressCountry: "MU" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${cormorant.variable} ${inter.variable}`}>
      <body className="font-sans antialiased">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
        <AppProvider>
          {/* These read the URL to hide themselves on utility screens, so they sit inside Suspense (required on dynamic routes). */}
          <Suspense fallback={null}><AnnouncementBar /></Suspense>
          {children}
          <TurnstileGate />
          <Suspense fallback={null}><Footer /></Suspense>
          <Suspense fallback={null}><WhatsAppButton /></Suspense>
        </AppProvider>
      </body>
    </html>
  );
}