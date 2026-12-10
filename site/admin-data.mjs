import { activeSubscription, dateOf } from "./subscription.mjs";

export const planKinds = [
  ["resumo", "admin.summaries"],
  ["fullAccess", "plans.fullAccess"],
  ["chat", "admin.chatPlan"],
];

export const planLabels = new Map([
  ["mensal", "plans.monthly"], ["monthly", "plans.monthly"],
  ["trimestral", "plans.quarterly"], ["quarterly", "plans.quarterly"],
  ["anual", "plans.annual"], ["annual", "plans.annual"], ["yearly", "plans.annual"],
]);

export function planLabel(plan, t) {
  const key = planLabels.get(plan.toLowerCase());
  return key ? t(key) : plan;
}

export function accountSubscriptions(data) {
  return planKinds.flatMap(([kind, label]) => activeSubscription(data, kind) ? [{
    kind, label, plan: String(data[`${kind}SubscriptionPlan`] ?? "").trim(),
    end: dateOf(data[`${kind}SubscriptionEnd`]),
  }] : []);
}

const firstText = (...values) => values
  .find(value => ["string", "number"].includes(typeof value) && String(value).trim() !== "")?.toString().trim() || "";

export function paymentAmount(data) {
  const raw = firstText(data.amountMzn, data.totalPaid, data.total, data.amount, data.valor);
  const amount = raw ? Number(raw) : NaN;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export const paymentStatus = data => firstText(data.paymentStatus, data.status, data.estado).toLowerCase();
export const paymentDate = data => [data.paidAt, data.completedAt, data.createdAt, data.date]
  .map(dateOf).find(date => date && Number.isFinite(date.getTime()));
export const paymentCurrency = data => data.amountMzn != null && String(data.amountMzn).trim() !== ""
  ? "MZN" : (firstText(data.currency, data.moeda) || "MZN").toUpperCase();

function paymentPlan(data) {
  const plan = firstText(data.subscriptionPlan, data.resumoSubscriptionPlan, data.planId, data.plan,
    data.packageId, data.package?.id, data.package);
  return plan.toLowerCase();
}

function packagePayment(data) {
  const plan = paymentPlan(data);
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.some(item => item?.bookId || item?.livroId || item?.summaryId || item?.resumoId)) return "";
  const kind = firstText(data.type, data.kind, data.paymentType).toLowerCase().replace(/[\s_-]/g, "");
  const explicit = ["subscription", "subscricao", "subscrição", "assinatura", "package", "pacote",
    "fullaccess", "summarysubscription", "resumosubscription"].includes(kind) ||
    Boolean(firstText(data.subscriptionPlan, data.resumoSubscriptionPlan, data.packageId));
  if (!explicit && (data.bookId || data.livroId || data.summaryId || data.resumoId)) return "";
  if (plan) return planLabels.get(plan) || plan;
  return explicit ? "admin.packages" : "";
}

function* confirmedPayments(entries, days, now) {
  const earliest = now - days * 86400000;
  const seen = new Set();
  for (const { data } of entries) {
    if (!["paid", "completed"].includes(paymentStatus(data))) continue;
    const date = paymentDate(data);
    if (days && (!date || date.getTime() < earliest || date.getTime() > now)) continue;
    const transaction = firstText(data.mpesaTransactionId, data.transactionId, data.paymentDetails?.mpesaTransactionId);
    if (transaction && seen.has(transaction)) continue;
    if (transaction) seen.add(transaction);
    yield { data, date };
  }
}

export function paymentTotals(entries, days, now = Date.now()) {
  const currencies = new Map();
  const packages = new Map();
  const packageCurrencies = new Map();
  let confirmed = 0;
  let missingAmount = 0;
  for (const { data } of confirmedPayments(entries, days, now)) {
    confirmed += 1;
    const amount = paymentAmount(data);
    if (amount === null) {
      missingAmount += 1;
      continue;
    }
    const currency = paymentCurrency(data);
    const cents = Math.round(amount * 100);
    currencies.set(currency, (currencies.get(currency) || 0) + cents);
    const plan = packagePayment(data);
    if (!plan) continue;
    const key = JSON.stringify([plan, currency]);
    const group = packages.get(key) || { plan, currency, count: 0, cents: 0 };
    group.count += 1;
    group.cents += cents;
    packages.set(key, group);
    packageCurrencies.set(currency, (packageCurrencies.get(currency) || 0) + cents);
  }
  return { confirmed, missingAmount, currencies, packageCurrencies, packages: [...packages.values()] };
}

export function paymentTrend(entries, days, now = Date.now()) {
  const dated = [...confirmedPayments(entries, days, now)].filter(({ date }) => date && date.getTime() <= now);
  if (!dated.length) return { periods: [], currencies: [] };
  const start = new Date(days ? now - days * 86400000 :
    dated.reduce((earliest, { date }) => Math.min(earliest, date.getTime()), now));
  const month = !days;
  const groups = new Map();
  const key = date => new Date(date.getFullYear(), date.getMonth(), month ? 1 : date.getDate()).getTime();
  for (const { data, date } of dated) {
    const time = key(date);
    const group = groups.get(time) || { count: 0, amounts: new Map() };
    group.count += 1;
    const amount = paymentAmount(data);
    if (amount !== null) {
      const currency = paymentCurrency(data);
      group.amounts.set(currency, (group.amounts.get(currency) || 0) + Math.round(amount * 100));
    }
    groups.set(time, group);
  }
  const currencies = [...new Set([...groups.values()].flatMap(group => [...group.amounts.keys()]))].sort();
  const periods = [];
  for (const date = new Date(key(start)); date.getTime() <= now;) {
    const group = groups.get(date.getTime());
    periods.push({ date: new Date(date), count: group?.count || 0, amounts: group?.amounts || new Map() });
    if (month) date.setMonth(date.getMonth() + 1);
    else date.setDate(date.getDate() + 1);
  }
  return { periods, currencies };
}
