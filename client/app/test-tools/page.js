"use client";
import { useState } from "react";
import { api } from "../../lib/api";
export default function Tools() {
  const [key, setKey] = useState(""),
    [access, setAccess] = useState(""),
    [service, setService] = useState(1),
    [provider, setProvider] = useState(1),
    [payment, setPayment] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(path, body) {
    setBusy(true);
    try {
      const d = await api(path, {
        key: access,
        method: body ? "POST" : "GET",
        body,
      });
      setResult(JSON.stringify(d, null, 2));
      if (path === "/api/subscribe") setPayment(d._id);
    } catch (e) {
      setResult(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Testing panel</h1>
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
          <button>Unlock</button>
        </form>
      ) : (
        <>
          <div className="panel">
            <h2>Lead generation</h2>
            <label>
              Service
              <select
                value={service}
                onChange={(e) => setService(Number(e.target.value))}
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    Service {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="actions">
              {[1, 10, 20].map((n) => (
                <button
                  disabled={busy}
                  key={n}
                  onClick={() => run("/api/test/leads", { count: n, service })}
                >
                  Generate {n} {n === 1 ? "lead" : "leads"}
                </button>
              ))}
            </div>
          </div>
          <div className="panel">
            <h2>Payment simulation</h2>
            <label>
              Provider
              <select
                value={provider}
                onChange={(e) => setProvider(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    Provider {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={busy}
              onClick={() => run("/api/subscribe", { provider })}
            >
              Create pending payment
            </button>
            <label>
              Payment ID
              <input
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
                placeholder="Payment ID"
              />
            </label>
            <div className="actions">
              {[
                ["Success", "success", "normal"],
                ["Failure", "failed", "normal"],
                ["Duplicate", "success", "duplicate"],
                ["Invalid signature", "success", "invalid"],
              ].map(([label, status, mode]) => (
                <button
                  disabled={busy || !payment}
                  key={label}
                  onClick={() =>
                    run("/api/test/payment", {
                      paymentId: payment,
                      status,
                      mode,
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="panel">
            <h2>Recovery and inspection</h2>
            <div className="actions">
              <button disabled={busy} onClick={() => run("/api/test/state")}>
                View quotas and pending
              </button>
              <button
                disabled={busy}
                onClick={() => run("/api/test/retry", { kind: "allocation" })}
              >
                Retry allocations
              </button>
              <button
                disabled={busy}
                onClick={() => run("/api/test/notification-failure", {})}
              >
                Simulate notification failure
              </button>
              <button
                disabled={busy}
                onClick={() => run("/api/test/retry", { kind: "notification" })}
              >
                Retry notifications
              </button>
              <button
                onClick={() => {
                  setAccess("");
                  setKey("");
                  setResult("");
                }}
              >
                Lock
              </button>
            </div>
          </div>
          <h2>Operation result</h2>
          <pre role="status">{result || "No operation yet."}</pre>
        </>
      )}
    </>
  );
}
