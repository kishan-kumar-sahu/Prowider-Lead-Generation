"use client";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
export default function Dashboard() {
  const [key, setKey] = useState(""),
    [access, setAccess] = useState(""),
    [data, setData] = useState(null),
    [search, setSearch] = useState(""),
    [service, setService] = useState(""),
    [provider, setProvider] = useState(""),
    [page, setPage] = useState(1),
    [error, setError] = useState("");
  useEffect(() => {
    if (!access) return;
    let live = true;
    async function load() {
      try {
        const d = await api(
          "/api/dashboard?" +
            new URLSearchParams({
              search,
              service,
              provider,
              page: String(page),
            }),
          { key: access },
        );
        if (live) {
          setData(d);
          setError("");
        }
      } catch (e) {
        if (live) {
          setError(e.message);
          setData(null);
        }
      }
    }
    load();
    const t = setInterval(load, 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [access, search, service, provider, page]);
  return (
    <>
      <h1>Provider dashboard</h1>
      {!access ? (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            setAccess(key);
          }}
        >
          <label>
            Testing access key
            <input
              type="password"
              required
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <button>Open dashboard</button>
        </form>
      ) : (
        <>
          <p>Updates automatically every 3 seconds.</p>
          <div className="actions">
            <input
              placeholder="Search customer, city or mobile"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              value={service}
              onChange={(e) => {
                setService(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All services</option>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  Service {n}
                </option>
              ))}
            </select>
            <select
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All providers</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Provider {n}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                setAccess("");
                setKey("");
                setData(null);
              }}
            >
              Lock
            </button>
          </div>
          <p role="status">{error}</p>
          {data && (
            <>
              <div className="cards">
                {data.providers.map((p) => (
                  <section className="panel" key={p.number}>
                    <h2>{p.name}</h2>
                    <p>Services: {p.services.join(", ")}</p>
                    <p>Monthly quota: {p.quota}</p>
                    <p>Total leads: {p.totalReceived}</p>
                    <p>Received this month: {p.used}</p>
                    <p>Remaining: {p.quota - p.used}</p>
                    <p>
                      {p.active ? "Active" : "Inactive"} · Subscription:{" "}
                      {p.subscription}
                    </p>
                    <button
                      className="secondary"
                      onClick={() => {
                        setProvider(String(p.number));
                        setPage(1);
                      }}
                    >
                      View leads
                    </button>
                  </section>
                ))}
              </div>
              <h2>Received leads {provider && `· Provider ${provider}`}</h2>
              {data.leads.map((l) => (
                <article className="panel" key={l._id}>
                  <h3>
                    {l.name} · Service {l.service}
                  </h3>
                  <p>
                    {l.mobile} · {l.city}
                  </p>
                  <p>{l.description}</p>
                  <p>
                    {new Date(l.createdAt).toLocaleString()} · {l.status}
                  </p>
                  <p>
                    Providers: {l.providers.join(", ") || "None"}{" "}
                    {l.reason && `· ${l.reason}`}
                  </p>
                </article>
              ))}
              <div className="actions">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  Page {page} · {data.total} leads
                </span>
                <button
                  disabled={page * data.limit >= data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
