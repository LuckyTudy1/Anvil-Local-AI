import { Footer } from "@/components/site/footer";
import { Header } from "@/components/site/header";
import { BRAND } from "@/lib/brand";

/**
 * Structured data for the practice. Emitted once, on the marketing shell,
 * rather than duplicated per page.
 */
function OrganisationSchema() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://halden.co.uk";
  const schema = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${siteUrl}/#organisation`,
    name: BRAND.name,
    legalName: BRAND.legalName,
    description:
      "Bespoke web design studio. We build your website in full and show it to you free before you decide anything.",
    url: siteUrl,
    email: BRAND.email,
    telephone: BRAND.phone,
    foundingDate: String(BRAND.founded),
    areaServed: "GB",
    priceRange: "££££",
    address: { "@type": "PostalAddress", addressLocality: BRAND.location, addressCountry: "GB" },
    knowsAbout: ["Web design", "Web development", "Managed hosting", "Brand identity"],
    makesOffer: [
      {
        "@type": "Offer",
        name: "Free website preview",
        description:
          "The complete website is designed, built and presented before any payment is requested.",
        price: "0",
        priceCurrency: "GBP",
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OrganisationSchema />
      <Header />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
