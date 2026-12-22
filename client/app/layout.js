import "./style.css";
import Link from "next/link";
export const metadata = {
  title: "Prowider | Lead Platform",
  description: "Lead generation and distribution demo",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link className="brand" href="/">
            Prowider
          </Link>
          <nav>
            <Link href="/request-service">Request service</Link>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/test-tools">Test tools</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
