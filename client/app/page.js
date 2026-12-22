import Link from "next/link";
export default function Home() {
  return (
    <>
      <p className="eyebrow">LEAD GENERATION PLATFORM</p>
      <h1>Connect customer enquiries to service providers.</h1>
      <p>
        Submit a request, track provider leads and test automatic distribution.
      </p>
      <div className="actions">
        <Link className="btn" href="/request-service">
          Request a service
        </Link>
        <Link className="btn secondary" href="/dashboard">
          View dashboard
        </Link>
      </div>
    </>
  );
}
