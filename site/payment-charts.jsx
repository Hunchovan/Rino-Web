"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { paymentTrend } from "./admin-data.mjs";

function LineChart({ periods, values, title, language, monthly, currency, color, t }) {
  const canvas = useRef(null);
  const number = useMemo(() => new Intl.NumberFormat(language, currency && /^[A-Z]{3}$/.test(currency)
    ? { style: "currency", currency } : undefined), [currency, language]);
  const dates = useMemo(() => new Intl.DateTimeFormat(language, monthly
    ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" }), [language, monthly]);
  const total = values.reduce((sum, value) => sum + value, 0);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!context) return;
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    const draw = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = window.devicePixelRatio || 1;
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const ink = getComputedStyle(element).getPropertyValue("--muted").trim();
      const grid = getComputedStyle(element).getPropertyValue("--border").trim();
      const line = theme.matches ? color[1] : color[0];
      const peak = values.reduce((maximum, value) => Math.max(maximum, value), 0);
      const increment = Math.max(1, Math.ceil(peak / 4));
      const maximum = increment * 4;
      const axis = new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 });
      context.font = "11px system-ui";
      const left = context.measureText(axis.format(maximum)).width + 14;
      const right = width - 12;
      const baseline = height - 30;
      const top = 14;
      const x = index => values.length === 1 ? (left + right) / 2 : left + index * (right - left) / (values.length - 1);
      const y = value => baseline - value * (baseline - top) / maximum;
      context.font = "11px system-ui";
      context.fillStyle = ink;
      context.textAlign = "right";
      for (let step = 0; step <= 4; step += 1) {
        const value = increment * step;
        const position = y(value);
        context.fillText(axis.format(value), left - 8, position + 4);
        context.strokeStyle = grid;
        context.beginPath();
        context.moveTo(left, position);
        context.lineTo(right, position);
        context.stroke();
      }
      const tickCount = Math.min(width < 420 ? 3 : 5, periods.length);
      context.textAlign = "center";
      for (let tick = 0; tick < tickCount; tick += 1) {
        const index = tickCount === 1 ? 0 : Math.round(tick * (periods.length - 1) / (tickCount - 1));
        const label = dates.format(periods[index].date);
        const half = context.measureText(label).width / 2;
        context.fillText(label, Math.max(half, Math.min(width - half, x(index))), height - 8);
      }
      if (values.length > 1) {
        const area = context.createLinearGradient(0, top, 0, baseline);
        area.addColorStop(0, line + "44");
        area.addColorStop(1, line + "04");
        context.beginPath();
        context.moveTo(x(0), baseline);
        values.forEach((value, index) => context.lineTo(x(index), y(value)));
        context.lineTo(x(values.length - 1), baseline);
        context.closePath();
        context.fillStyle = area;
        context.fill();
        context.beginPath();
        context.moveTo(x(0), y(values[0]));
        values.slice(1).forEach((value, index) => context.lineTo(x(index + 1), y(value)));
        context.strokeStyle = line;
        context.lineWidth = 2.5;
        context.lineJoin = "round";
        context.stroke();
      }
      context.fillStyle = line;
      context.beginPath();
      context.arc(x(values.length - 1), y(values.at(-1)), 3.5, 0, Math.PI * 2);
      context.fill();
    };
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    theme.addEventListener("change", draw);
    draw();
    return () => { resize.disconnect(); theme.removeEventListener("change", draw); };
  }, [color, dates, language, periods, values]);

  const print = value => number.format(value) + (currency && !/^[A-Z]{3}$/.test(currency) ? " " + currency : "");
  return <section className="admin-line-chart">
    <h3>{title}</h3>
    <strong>{print(total)}</strong>
    <canvas ref={canvas} aria-hidden="true" />
    <details>
      <summary>{t("admin.chartData")}</summary>
      <table>
        <thead><tr><th scope="col">{t("admin.chartDate")}</th><th scope="col">{title}</th></tr></thead>
        <tbody>{periods.map(({ date }, index) => <tr key={date.getTime()}><td>{dates.format(date)}</td><td>{print(values[index])}</td></tr>)}</tbody>
      </table>
    </details>
  </section>;
}

const revenueColor = ["#0f7864", "#52dfb1"];
const salesColor = ["#5943bf", "#b8a8ff"];

export default function PaymentCharts({ rows, days, language, t, showVolume = false }) {
  const [currency, setCurrency] = useState("");
  const trend = useMemo(() => rows && paymentTrend(rows, days), [rows, days]);
  if (!trend?.periods.length) return rows && <p>{t("admin.noDatedPayments")}</p>;
  const selected = trend.currencies.includes(currency) ? currency : trend.currencies.find(value => value === "MZN") || trend.currencies[0];
  return <section className="admin-stack admin-trends">
    <div className="admin-toolbar">
      <div><h2>{t("admin.paymentTrend")}</h2><p>{t("admin.trendBasis")}</p></div>
      {trend.currencies.length > 1 && <label>{t("admin.chartCurrency")}
        <select value={selected} onChange={event => setCurrency(event.target.value)}>
          {trend.currencies.map(code => <option key={code} value={code}>{code}</option>)}
        </select>
      </label>}
    </div>
    <div className="admin-chart-grid">
      {selected ? <LineChart periods={trend.periods} values={trend.periods.map(period => (period.amounts.get(selected) || 0) / 100)}
        title={t("admin.revenue")} language={language} monthly={!days} currency={selected} color={revenueColor} t={t} />
        : <p>{t("admin.noPaymentAmounts")}</p>}
      {showVolume && <LineChart periods={trend.periods} values={trend.periods.map(period => period.count)}
        title={t("admin.confirmedSales")} language={language} monthly={!days} color={salesColor} t={t} />}
    </div>
  </section>;
}
