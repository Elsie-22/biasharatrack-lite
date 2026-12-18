"use strict";

const $ = (id) => document.getElementById(id);
const currency = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });
const kenyaTimeZone = "Africa/Nairobi";
const pageSize = 500;
const chartColors = ["#16a34a", "#0f2745", "#8fb0e0", "#f59e0b", "#9b6bd3", "#e36b5d"];
let dashboardData;
let salesChart;
let categoryChart;

function money(value) {
  return `KSh ${currency.format(Math.round(Number(value) || 0))}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function dateKeyInKenya(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: kenyaTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(value);
  const part = (type) => parts.find((entry) => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftDateKey(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function monthStartKey(dateKey, offset = 0) {
  const [year, month] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function kenyaMidnightIso(dateKey) {
  return new Date(`${dateKey}T00:00:00+03:00`).toISOString();
}

function formatDay(dateKey) {
  return new Intl.DateTimeFormat("en-KE", {
    day: "numeric",
    month: "short",
    timeZone: kenyaTimeZone
  }).format(new Date(`${dateKey}T12:00:00+03:00`));
}

function dayName(dateKey) {
  return new Intl.DateTimeFormat("en-KE", {
    weekday: "short",
    timeZone: kenyaTimeZone
  }).format(new Date(`${dateKey}T12:00:00+03:00`));
}

function setStatus(message, isError = false) {
  const status = $("dashboardStatus");
  status.textContent = message;
  status.classList.toggle("is-error", isError);
  status.hidden = !message;
}

async function fetchAllRows(buildQuery) {
  const rows = [];
  for (let first = 0; ; first += pageSize) {
    const { data, error } = await buildQuery().range(first, first + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error("The database returned an unexpected response.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function getBusiness(client, user) {
  let { data: membership, error } = await client
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!membership) {
    const businessName = String(user.user_metadata?.business_name || "").trim();
    if (!businessName) {
      throw new Error("No business is linked to this account. Sign out and register a business to continue.");
    }
    const result = await client.rpc("create_business", { p_business_name: businessName });
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error("The business could not be created.");
    membership = { business_id: result.data };
  }

  const businessResult = await client
    .from("businesses")
    .select("id, name, plan")
    .eq("id", membership.business_id)
    .single();
  if (businessResult.error) throw new Error(businessResult.error.message);
  return businessResult.data;
}

function getDashboardRange() {
  const todayKey = dateKeyInKenya();
  const todayStartKey = todayKey;
  const tomorrowStartKey = shiftDateKey(todayKey, 1);
  const yesterdayStartKey = shiftDateKey(todayKey, -1);
  const thisMonthStartKey = monthStartKey(todayKey);
  const nextMonthStartKey = monthStartKey(todayKey, 1);
  const previousMonthStartKey = monthStartKey(todayKey, -1);
  return {
    todayKey,
    todayStart: kenyaMidnightIso(todayStartKey),
    tomorrowStart: kenyaMidnightIso(tomorrowStartKey),
    yesterdayStart: kenyaMidnightIso(yesterdayStartKey),
    thisMonthStart: kenyaMidnightIso(thisMonthStartKey),
    nextMonthStart: kenyaMidnightIso(nextMonthStartKey),
    previousMonthStart: kenyaMidnightIso(previousMonthStartKey),
    now: new Date().toISOString(),
    lastSevenDays: Array.from({ length: 7 }, (_, index) => shiftDateKey(todayKey, index - 6))
  };
}

async function loadDashboardData(client, business, range) {
  const salesQuery = () => client
    .from("sales")
    .select("id, receipt_number, customer_id, payment_method, amount, balance_due, created_at, customer:customers!sales_customer_business_fk(name, phone)")
    .eq("business_id", business.id)
    .gte("created_at", range.previousMonthStart)
    .lt("created_at", range.now)
    .order("created_at", { ascending: false });

  const expensesQuery = () => client
    .from("expenses")
    .select("amount, created_at")
    .eq("business_id", business.id)
    .gte("created_at", range.previousMonthStart)
    .lt("created_at", range.now)
    .order("created_at", { ascending: false });

  const productsQuery = () => client
    .from("products")
    .select("id, name, category, quantity_on_hand, minimum_stock, cost_price, active")
    .eq("business_id", business.id)
    .eq("active", true)
    .order("name", { ascending: true });

  const debtsQuery = () => client
    .from("sales")
    .select("customer_id, balance_due, created_at, customer:customers!sales_customer_business_fk(name, phone)")
    .eq("business_id", business.id)
    .gt("balance_due", 0)
    .order("created_at", { ascending: false });

  const itemsQuery = () => client
    .from("sale_items")
    .select("quantity, unit_price, product:products!sale_items_product_business_fk(name, category), sale:sales!sale_items_sale_business_fk(created_at)")
    .eq("business_id", business.id)
    .gte("sale.created_at", range.thisMonthStart)
    .lt("sale.created_at", range.nextMonthStart);

  const [sales, expenses, products, debts, saleItems] = await Promise.all([
    fetchAllRows(salesQuery),
    fetchAllRows(expensesQuery),
    fetchAllRows(productsQuery),
    fetchAllRows(debtsQuery),
    fetchAllRows(itemsQuery)
  ]);
  return { business, sales, expenses, products, debts, saleItems, range };
}

function total(rows, field = "amount") {
  return rows.reduce((sum, row) => sum + Number(row[field] || 0), 0);
}

function rowDateKey(row) {
  return dateKeyInKenya(new Date(row.created_at));
}

function rowsWithin(rows, start, end) {
  const startTime = Date.parse(start);
  const endTime = Date.parse(end);
  return rows.filter((row) => {
    const rowTime = Date.parse(row.created_at);
    return rowTime >= startTime && rowTime < endTime;
  });
}

function buildDashboardModel(data) {
  const { sales, expenses, products, debts, saleItems, range } = data;
  const currentSales = rowsWithin(sales, range.thisMonthStart, range.now);
  const previousSales = rowsWithin(sales, range.previousMonthStart, range.thisMonthStart);
  const currentExpenses = rowsWithin(expenses, range.thisMonthStart, range.now);
  const previousExpenses = rowsWithin(expenses, range.previousMonthStart, range.thisMonthStart);
  const todaySales = rowsWithin(sales, range.todayStart, range.tomorrowStart);
  const yesterdaySales = rowsWithin(sales, range.yesterdayStart, range.todayStart);
  const lastSevenDays = range.lastSevenDays.map((key) => {
    const salesForDay = sales.filter((row) => rowDateKey(row) === key);
    const expensesForDay = expenses.filter((row) => rowDateKey(row) === key);
    return {
      key,
      label: dayName(key),
      sales: total(salesForDay),
      expenses: total(expensesForDay)
    };
  });

  const debtorMap = new Map();
  for (const debt of debts) {
    if (!debt.customer_id || !debt.customer) continue;
    const current = debtorMap.get(debt.customer_id) || {
      id: debt.customer_id,
      name: debt.customer.name,
      phone: debt.customer.phone || "—",
      balance: 0,
      lastPurchase: debt.created_at
    };
    current.balance += Number(debt.balance_due);
    if (debt.created_at > current.lastPurchase) current.lastPurchase = debt.created_at;
    debtorMap.set(debt.customer_id, current);
  }
  const debtors = Array.from(debtorMap.values()).sort((a, b) => b.balance - a.balance);

  const productMap = new Map();
  const categoryMap = new Map();
  for (const item of saleItems) {
    const name = item.product?.name || "Product";
    const category = item.product?.category || "Other";
    const amount = Number(item.quantity) * Number(item.unit_price);
    const product = productMap.get(name) || { name, sold: 0, amount: 0 };
    product.sold += Number(item.quantity);
    product.amount += amount;
    productMap.set(name, product);
    categoryMap.set(category, (categoryMap.get(category) || 0) + amount);
  }

  const lowStock = products
    .filter((product) => Number(product.quantity_on_hand) <= Number(product.minimum_stock))
    .sort((a, b) => Number(a.quantity_on_hand) - Number(b.quantity_on_hand));
  const colors = new Map();
  const categories = Array.from(categoryMap, ([name, amount], index) => ({
    name,
    amount,
    color: chartColors[index % chartColors.length]
  })).sort((a, b) => b.amount - a.amount);
  for (const [index, category] of categories.entries()) colors.set(category.name, chartColors[index % chartColors.length]);
  const stockValue = products.reduce((sum, product) => sum + Number(product.quantity_on_hand) * Number(product.cost_price), 0);

  return {
    business: data.business,
    user: data.user,
    today: {
      cash: total(todaySales.filter((sale) => sale.payment_method === "cash")),
      mpesa: total(todaySales.filter((sale) => sale.payment_method === "mpesa")),
      credit: total(todaySales.filter((sale) => sale.payment_method === "credit")),
      yesterdayTotal: total(yesterdaySales),
      salesCount: todaySales.length
    },
    month: {
      sales: total(currentSales),
      lastMonthSales: total(previousSales),
      expenses: total(currentExpenses),
      lastMonthExpenses: total(previousExpenses)
    },
    debts: {
      total: total(debts, "balance_due"),
      customers: debtors.length,
      debtors
    },
    stock: { value: stockValue, items: products.length },
    lastSevenDays,
    categories,
    recentSales: currentSales.slice(0, 6),
    lowStock,
    topProducts: Array.from(productMap.values()).sort((a, b) => b.amount - a.amount).slice(0, 5),
    categoryColors: colors
  };
}

function percentageChange(current, previous) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / previous) * 100;
}

function renderHeader(data) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: kenyaTimeZone
  }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const displayName = data.user.full_name || data.user.email.split("@")[0];
  const businessName = data.business.name;
  const initials = businessName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  $("greeting").textContent = `${greeting}, ${displayName}`;
  $("todayDate").textContent = new Intl.DateTimeFormat("en-KE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: kenyaTimeZone
  }).format(new Date());
  $("bizName").textContent = businessName;
  $("bizPlan").textContent = `${data.business.plan} plan`;
  $("bizInitials").textContent = initials;
  $("userAvatar").textContent = displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  $("userName").textContent = displayName;
  $("userEmail").textContent = data.user.email;
}

function renderTakings(data) {
  const { today } = data;
  const amount = today.cash + today.mpesa + today.credit;
  const change = percentageChange(amount, today.yesterdayTotal);
  const direction = change >= 0 ? "up" : "down";
  $("takingsAmount").textContent = money(amount);
  $("takingsSub").innerHTML = `${today.salesCount} sales today · <span class="${direction}">${change >= 0 ? "+" : ""}${change.toFixed(0)}%</span> vs yesterday`;

  const totalAmount = amount || 1;
  $("splitCash").style.width = `${(today.cash / totalAmount) * 100}%`;
  $("splitMpesa").style.width = `${(today.mpesa / totalAmount) * 100}%`;
  $("splitCredit").style.width = `${(today.credit / totalAmount) * 100}%`;
  $("legendCash").textContent = money(today.cash);
  $("legendMpesa").textContent = money(today.mpesa);
  $("legendCredit").textContent = money(today.credit);
  $("splitBar").setAttribute("aria-label", `Cash ${money(today.cash)}, M-Pesa ${money(today.mpesa)}, on credit ${money(today.credit)}`);
}

function renderStats(data) {
  const { month, debts, stock, lowStock } = data;
  const profit = month.sales - month.expenses;
  const salesChange = percentageChange(month.sales, month.lastMonthSales);
  const expenseChange = percentageChange(month.expenses, month.lastMonthExpenses);
  const cards = [
    { label: "Sales this month", value: money(month.sales), note: `${salesChange >= 0 ? "+" : ""}${salesChange.toFixed(1)}% vs last month`, tone: salesChange >= 0 ? "good" : "bad", icon: salesChange >= 0 ? "up" : "down" },
    { label: "Expenses this month", value: money(month.expenses), note: `${expenseChange >= 0 ? "+" : ""}${expenseChange.toFixed(1)}% vs last month`, tone: expenseChange > 0 ? "bad" : "good", icon: expenseChange >= 0 ? "up" : "down" },
    { label: "Profit this month", value: money(profit), note: "Sales minus expenses" },
    { label: "Customer debts", value: money(debts.total), note: `${debts.customers} customers owe you`, tone: debts.total > 0 ? "bad" : "" },
    { label: "Stock value", value: money(stock.value), note: `${stock.items} products in stock` },
    { label: "Low stock items", value: String(lowStock.length), note: lowStock.length ? "Reorder soon" : "Stock levels look good", tone: lowStock.length ? "bad" : "", icon: lowStock.length ? "alert" : null, warn: lowStock.length > 0 }
  ];

  $("stats").innerHTML = cards.map((card) => `
    <article class="stat ${card.warn ? "is-warning" : ""}">
      <div class="stat-label">${escapeHtml(card.label)}</div>
      <div class="stat-value">${escapeHtml(card.value)}</div>
      <div class="stat-note ${card.tone || ""}">
        ${card.icon ? `<svg class="icon" aria-hidden="true"><use href="#i-${card.icon}"/></svg>` : ""}
        ${escapeHtml(card.note)}
      </div>
    </article>`).join("");
}

function paymentBadge(method) {
  const labels = { mpesa: "M-Pesa", cash: "Cash", credit: "On credit" };
  const classes = { mpesa: "badge-mpesa", cash: "badge-cash", credit: "badge-credit" };
  const label = labels[method] || "Other";
  return `<span class="badge ${classes[method] || ""}">${label}</span>`;
}

function renderRecentSales(data, filter = "") {
  const search = filter.trim().toLowerCase();
  const rows = data.recentSales.filter((sale) => {
    const customer = sale.customer?.name || "Walk-in customer";
    return `${sale.receipt_number} ${customer} ${sale.payment_method}`.toLowerCase().includes(search);
  });
  $("salesBody").innerHTML = rows.length ? rows.map((sale) => `
    <tr>
      <td>${escapeHtml(sale.receipt_number)}</td>
      <td>${escapeHtml(sale.customer?.name || "Walk-in customer")}</td>
      <td>${paymentBadge(sale.payment_method)}</td>
      <td class="num">${money(sale.amount)}</td>
    </tr>`).join("") : '<tr><td colspan="4">No matching sales found.</td></tr>';
}

function renderLowStock(data) {
  $("lowStockList").innerHTML = data.lowStock.length ? data.lowStock.map((product) => {
    const left = Number(product.quantity_on_hand);
    const minimum = Number(product.minimum_stock);
    const percent = minimum > 0 ? Math.min(100, (left / minimum) * 100) : (left === 0 ? 0 : 100);
    const status = left === 0 ? '<span class="badge badge-out">Out of stock</span>' : `${left} left`;
    return `<li>
      <div class="list-main"><strong>${escapeHtml(product.name)}</strong><div class="meter"><i style="width:${percent}%"></i></div></div>
      <div class="list-end">${status}</div>
    </li>`;
  }).join("") : "<li><div class=\"list-main\"><strong>No low stock items</strong><span>Your active stock is above its reorder levels.</span></div></li>";
}

function renderDebts(data) {
  $("debtCount").textContent = String(data.debts.customers);
  $("debtBody").innerHTML = data.debts.debtors.length ? data.debts.debtors.slice(0, 6).map((debtor) => {
    const lastDateKey = dateKeyInKenya(new Date(debtor.lastPurchase));
    const lastPurchase = lastDateKey === data.range.todayKey ? "Today" : formatDay(lastDateKey);
    return `<tr>
      <td>${escapeHtml(debtor.name)}</td>
      <td>${escapeHtml(debtor.phone)}</td>
      <td>${escapeHtml(lastPurchase)}</td>
      <td class="num owed">${money(debtor.balance)}</td>
    </tr>`;
  }).join("") : '<tr><td colspan="4">No outstanding customer balances.</td></tr>';
}

function renderTopProducts(data) {
  $("topProducts").innerHTML = data.topProducts.length ? data.topProducts.map((product) => `
    <li><div class="list-main"><strong>${escapeHtml(product.name)}</strong><span>${product.sold} sold</span></div><div class="list-end">${money(product.amount)}</div></li>
  `).join("") : "<li><div class=\"list-main\"><strong>No sales recorded this month</strong></div></li>";
}

function renderCategoryLegend(data) {
  const totalAmount = data.categories.reduce((sum, item) => sum + item.amount, 0);
  $("categoryLegend").innerHTML = data.categories.length ? data.categories.map((category) => `
    <li><span class="swatch" style="background:${category.color}"></span>${escapeHtml(category.name)}<strong>${totalAmount ? ((category.amount / totalAmount) * 100).toFixed(0) : 0}%</strong></li>
  `).join("") : "<li>No categorized sales this month.</li>";
}

function renderCharts(data) {
  if (typeof Chart === "undefined") {
    console.error("Chart.js did not load. The dashboard data is available, but charts cannot be displayed.");
    return false;
  }

  Chart.defaults.font.family = '"Manrope", system-ui, sans-serif';
  Chart.defaults.color = "#4a5a70";
  if (salesChart) salesChart.destroy();
  if (categoryChart) categoryChart.destroy();

  salesChart = new Chart($("salesChart"), {
    type: "bar",
    data: {
      labels: data.lastSevenDays.map((day) => day.label),
      datasets: [
        { label: "Sales", data: data.lastSevenDays.map((day) => day.sales), backgroundColor: "#16a34a", borderRadius: 6, maxBarThickness: 28 },
        { label: "Expenses", data: data.lastSevenDays.map((day) => day.expenses), backgroundColor: "#0f2745", borderRadius: 6, maxBarThickness: 28 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "end", labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 3 } },
        tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${money(context.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, grid: { color: "#e5eaf1" }, ticks: { callback: (value) => value >= 1000 ? `${value / 1000}k` : value } }
      }
    }
  });

  categoryChart = new Chart($("categoryChart"), {
    type: "doughnut",
    data: {
      labels: data.categories.map((category) => category.name),
      datasets: [{
        data: data.categories.map((category) => category.amount),
        backgroundColor: data.categories.map((category) => category.color),
        borderWidth: 2,
        borderColor: "#fff"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (context) => `${context.label}: ${money(context.parsed)}` } }
      }
    }
  });
  return true;
}

function setupMenu() {
  const app = $("app");
  const button = $("menuBtn");
  const setOpen = (open) => {
    app.classList.toggle("menu-open", open);
    button.setAttribute("aria-expanded", String(open));
  };
  button.addEventListener("click", () => setOpen(!app.classList.contains("menu-open")));
  $("scrim").addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });
}

async function initializeDashboard() {
  const client = window.biasharaSupabase;
  if (!client) {
    setStatus(window.BIASHARA_SUPABASE_ERROR || "Supabase is not configured.", true);
    return;
  }

  const { data: authData, error: authError } = await client.auth.getSession();
  if (authError) throw new Error(authError.message);
  if (!authData.session) {
    window.location.replace("login.html");
    return;
  }
  const authUser = authData.session.user;

  const [business, profileResult] = await Promise.all([
    getBusiness(client, authUser),
    client.from("profiles").select("full_name").eq("id", authUser.id).maybeSingle()
  ]);
  if (profileResult.error) throw new Error(profileResult.error.message);
  const user = {
    id: authUser.id,
    email: authUser.email || "",
    full_name: profileResult.data?.full_name || authUser.user_metadata?.full_name || ""
  };
  const range = getDashboardRange();
  const data = await loadDashboardData(client, business, range);
  data.user = user;
  dashboardData = buildDashboardModel(data);
  dashboardData.range = range;

  renderHeader(dashboardData);
  renderTakings(dashboardData);
  renderStats(dashboardData);
  renderRecentSales(dashboardData);
  renderLowStock(dashboardData);
  renderDebts(dashboardData);
  renderTopProducts(dashboardData);
  renderCategoryLegend(dashboardData);
  const chartsLoaded = renderCharts(dashboardData);
  setStatus(chartsLoaded ? "" : "Your business data loaded, but the chart library could not be reached.");
  if (!chartsLoaded) $("dashboardFootnote").textContent = "Charts need an internet connection to load.";
  setupMenu();

  $("dashboardSearch").addEventListener("input", (event) => renderRecentSales(dashboardData, event.target.value));
  $("logoutBtn").addEventListener("click", async () => {
    $("logoutBtn").disabled = true;
    const { error } = await client.auth.signOut();
    if (error) {
      $("logoutBtn").disabled = false;
      setStatus(`Could not sign out: ${error.message}`, true);
      return;
    }
    window.location.replace("login.html");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initializeDashboard().catch((error) => {
    console.error("Dashboard initialization failed:", error);
    setStatus(`Could not load your business data: ${error instanceof Error ? error.message : "Unexpected error."}`, true);
  });
});
