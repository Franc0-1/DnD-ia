import type { Metadata } from "next";
import { Atkinson_Hyperlegible, Crimson_Pro, Newsreader } from "next/font/google";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible({
  variable: "--font-atkinson",
  subsets: ["latin"],
  weight: ["400", "700"],
});
const crimson = Crimson_Pro({ variable: "--font-crimson", subsets: ["latin"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "dnd-ia",
  description: "D&D 5e con amigos y una IA como DM",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${atkinson.variable} ${crimson.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
