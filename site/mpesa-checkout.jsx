"use client";

import { useEffect, useRef, useState } from "react";
import { subscriptionPayment } from "./firebase";

export default function MpesaCheckout({ plan, language, defaultPhone, t, onClose }) {
  const dialog = useRef(null);
  const checking = useRef(false);
  const [phone, setPhone] = useState(defaultPhone || "");
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const format = amount => new Intl.NumberFormat(language, { style: "currency", currency: "MZN" }).format(amount);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    let active = true;
    subscriptionPayment({ action: "status" }).then(result => {
      if (active) setStatus(result.status === "pending" ? result : { status: "idle" });
    }).catch(() => {
      if (active) setError("plans.mpesaUnavailable");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  const run = async action => {
    if (checking.current || busy) return;
    checking.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await subscriptionPayment(action === "start"
        ? { action, phone, planKey: plan.key, amount: plan.price } : { action });
      setStatus(result);
    } catch (error) {
      setError(error.code === "functions/invalid-argument" ? "plans.mpesaInvalid"
        : error.code === "functions/failed-precondition" ? "plans.mpesaChanged" : "plans.mpesaUnavailable");
    } finally {
      checking.current = false;
      setBusy(false);
    }
  };
  const pending = status?.status === "pending";
  const paid = status?.status === "paid";
  return <dialog ref={dialog} className="mpesa-dialog" aria-labelledby="mpesa-title" onClose={onClose}
    onCancel={event => { if (busy) event.preventDefault(); }}>
    <h2 id="mpesa-title">{t("plans.mpesaTitle")}</h2>
    <p>{pending || paid ? format(status.amount) : `${plan.label} · ${format(plan.price)}`}</p>
    {error && <p role="alert">{t(error)}</p>}
    {busy && <p role="status">{t("plans.mpesaWorking")}</p>}
    {pending && <p role="status">{t("plans.mpesaPending")}</p>}
    {paid && <p role="status">{t("plans.mpesaPaid")}</p>}
    {status?.status === "declined" && <p role="alert">{t("plans.mpesaDeclined")}</p>}
    {(pending || paid) && status.reference && <p><bdi>{status.reference}</bdi></p>}
    {status && !pending && !paid && <form onSubmit={event => { event.preventDefault(); run("start"); }}>
      <label>{t("plans.mpesaPhone")}<input type="tel" autoComplete="tel" name="phone" required
        value={phone} onChange={event => setPhone(event.target.value)} disabled={busy} /></label>
      <button className="button primary" disabled={busy}>{t("plans.mpesaPay")}</button>
    </form>}
    <div className="actions">
      {(pending || !status) && <button type="button" className="button neutral" onClick={() => run("status")} disabled={busy}>
        {t("plans.mpesaCheck")}
      </button>}
      <button type="button" className="button neutral" onClick={() => dialog.current.close()} disabled={busy}>{t("media.close")}</button>
    </div>
  </dialog>;
}
