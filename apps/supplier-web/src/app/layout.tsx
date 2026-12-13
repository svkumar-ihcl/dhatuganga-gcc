import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GCC Baqala Supplier Portal — Volume Tier Promotions",
  description:
    "FMCG distributor portal to fund AED volume tier promotions and view active baqala offers with 5% UAE VAT.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
