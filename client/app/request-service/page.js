"use client";
import { useState } from "react";
import { api } from "../../lib/api";
export default function Request() {
  const [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg("");
    try {
      const result = await api("/api/enquiries", {
        method: "POST",
        body: Object.fromEntries(new FormData(form)),
      });
      setMsg(
        `Enquiry saved. Status: ${result.status}${result.reason ? " — " + result.reason : ""}`,
      );
      form.reset();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Request a service</h1>
      <form className="panel" onSubmit={submit}>
        <label>
          Customer name
          <input name="name" required maxLength={120} />
        </label>
        <label>
          Mobile number
          <input
            name="mobile"
            type="tel"
            pattern="[0-9]{10}"
            title="Enter 10 digits"
            required
          />
        </label>
        <label>
          City
          <input name="city" required maxLength={120} />
        </label>
        <label>
          Service type
          <select name="service" required defaultValue="">
            <option value="" disabled>
              Select a service
            </option>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                Service {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Requirement description
          <textarea name="description" required maxLength={2000} />
        </label>
        <button disabled={busy}>
          {busy ? "Submitting…" : "Submit enquiry"}
        </button>
        <p role="status">{msg}</p>
      </form>
    </>
  );
}
