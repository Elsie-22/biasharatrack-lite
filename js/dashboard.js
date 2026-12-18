/* =========================================================
   BiasharaTrack Lite - dashboard.js
   Stage 1: the dashboard runs on SAMPLE DATA.
   In Stage 3 we replace the `sample` object with real data from Supabase.
   ========================================================= */

"use strict";

/* ---------- 1) Sample data (shaped like the database rows we'll build later) ---------- */
const sample = {
  today: { cash: 21400, mpesa: 22650, credit: 4200, yesterdayTotal: 41300, salesCount: 38 },

  month: { sales: 842500, lastMonthSales: 771000, expenses: 318200, lastMonthExpenses: 305400 },

  debts: { total: 64800, customers: 4 },

  stock: { value: 1245000, items: 412 },

  last7Days: {
    labels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    sales: [28400, 33100, 29800, 36500, 41300, 52700, 48250],
    expenses: [9200, 12500, 8100, 15400, 10800, 11300, 9700]
  },

  categories: [
    { name: "Groceries",   amount: 356000, color: "#16a34a" },
    { name: "Household",   amount: 214500, color: "#0f2745" },
    { name: "Beverages",   amount: 168000, color: "#8fb0e0" },
    { name: "Toiletries",  amount: 104000, color: "#f59e0b" }
  ],

  recentSales: [
    { receipt: "RCP-0412", customer: "Walk-in customer", method: "mpesa",  amount: 1850 },
    { receipt: "RCP-0411", customer: "Grace Wambui",     method: "credit", amount: 4200 },
    { receipt: "RCP-0410", customer: "Walk-in customer", method: "cash",   amount: 640 },
    { receipt: "RCP-0409", customer: "Peter Otieno",     method: "mpesa",  amount: 3120 },
    { receipt: "RCP-0408", customer: "Walk-in customer", method: "cash",   amount: 980 },
    { receipt: "RCP-0407", customer: "Amina Hassan",     method: "mpesa",  amount: 2275 }
  ],

  lowStock: [
    { name: "Unga Jogoo 2kg",       left: 0,  min: 20 },
    { name: "Brookside Milk 500ml", left: 6,  min: 30 },
    { name: "Sugar Mumias 1kg",     left: 9,  min: 25 },
    { name: "Omo Detergent 500g",   left: 11, min: 20 }
  ],

  debtors: [
    { name: "Grace Wambui",  phone: "0712 345 678", last: "Today",      balance: 24300 },
    { name: "John Kamau",    phone: "0722 987 654", last: "3 days ago", balance: 18500 },
    { name: "Mary Achieng",  phone: "0733 456 789", last: "1 week ago", balance: 12000 },
    { name: "Hassan Ali",    phone: "0700 112 233", last: "2 weeks ago", balance: 10000 }
  ],

  topProducts: [
    { name: "Unga Jogoo 2kg",    sold: 184, amount: 33120 },
    { name: "Sugar Mumias 1kg",  sold: 160, amount: 28800 },
    { name: "Cooking oil 1L",    sold: 121, amount: 27830 },
    { name: "Bread Superloaf",   sold: 310, amount: 20150 },
    { name: "Brookside Milk 500ml", sold: 280, amount: 16800 }
  ]
};

/* ---------- 2) Small helper functions ---------- */

// Format a number as Kenyan shillings: 48250 -> "KSh 48,250"
const money = (n) => "KSh " + Math.round(n).toLocaleString("en-KE");

// Percentage change between two numbers
const pctChange = (now, before) => (before === 0 ? 0 : ((now - before) / before) * 100);

// SAFETY: when we put text into HTML, escape it first.
// Later, names come from users and the database. Without this, someone could save
// a customer called "<script>...</script>" and attack other users (XSS).
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

const $ = (id) => document.getElementById(id);

const methodBadge = {
  mpesa:  '<span class="badge badge-mpesa">M-Pesa</span>',
  cash:   '<span class="badge badge-cash">Cash</span>',
  credit: '<span class="badge badge-credit">On credit</span>'
};

/* ---------- 3) Render functions: each one fills one part of the page ---------- */

/* Helpers for names and labels */
const initials = (name) =>
  String(name || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const capitalize = (t) => String(t || "").charAt(0).toUpperCase() + String(t || "").slice(1);

function planLabel(biz) {
  if (biz.subscription_status === "trial") {
    const days = Math.max(0, Math.ceil((new Date(biz.trial_ends_at) - Date.now()) / 86400000));
    return `Free trial · ${days} ${days === 1 ? "day" : "days"} left`;
  }
  return `${capitalize(biz.plan)} plan`;
}

function renderHeader(ctx) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  $("greeting").textContent = `${greeting}, ${ctx.firstName}`;
  $("todayDate").textContent = new Date().toLocaleDateString("en-KE", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });

  $("bizName").textContent = ctx.business.name;
  $("bizPlan").textContent = planLabel(ctx.business);
  $("bizInitials").textContent = initials(ctx.business.name);

  $("userName").textContent = ctx.fullName || "Your account";
  $("userRole").textContent = capitalize(ctx.role);
  $("userAvatar").textContent = initials(ctx.fullName);
}

function renderTakings() {
  const t = sample.today;
  const total = t.cash + t.mpesa + t.credit;
  const change = pctChange(total, t.yesterdayTotal);
  const dir = change >= 0 ? "up" : "down";

  $("takingsAmount").textContent = money(total);
  $("takingsSub").innerHTML =
    `${t.salesCount} sales today · <span class="${dir}">${change >= 0 ? "+" : ""}${change.toFixed(0)}%</span> vs yesterday`;

  // Widths of the 3 coloured segments, as percentages of the total
  $("splitCash").style.width   = (t.cash / total) * 100 + "%";
  $("splitMpesa").style.width  = (t.mpesa / total) * 100 + "%";
  $("splitCredit").style.width = (t.credit / total) * 100 + "%";

  $("legendCash").textContent   = money(t.cash);
  $("legendMpesa").textContent  = money(t.mpesa);
  $("legendCredit").textContent = money(t.credit);

  $("splitBar").setAttribute(
    "aria-label",
    `Cash ${money(t.cash)}, M-Pesa ${money(t.mpesa)}, on credit ${money(t.credit)}`
  );
}

function renderStats() {
  const m = sample.month;
  const profit = m.sales - m.expenses;
  const salesChange = pctChange(m.sales, m.lastMonthSales);
  const expChange = pctChange(m.expenses, m.lastMonthExpenses);
  const lowCount = sample.lowStock.length;

  const cards = [
    { label: "Sales this month", value: money(m.sales),
      note: `${salesChange >= 0 ? "+" : ""}${salesChange.toFixed(1)}% vs last month`,
      cls: salesChange >= 0 ? "good" : "bad", icon: salesChange >= 0 ? "up" : "down" },
    { label: "Expenses this month", value: money(m.expenses),
      note: `${expChange >= 0 ? "+" : ""}${expChange.toFixed(1)}% vs last month`,
      cls: expChange > 0 ? "bad" : "good", icon: expChange >= 0 ? "up" : "down" },
    { label: "Profit this month", value: money(profit),
      note: "Sales minus expenses", cls: "", icon: null },
    { label: "Customer debts", value: money(sample.debts.total),
      note: `${sample.debts.customers} customers owe you`, cls: "bad", icon: null },
    { label: "Stock value", value: money(sample.stock.value),
      note: `${sample.stock.items} products in stock`, cls: "", icon: null },
    { label: "Low stock items", value: String(lowCount),
      note: "Reorder soon", cls: "bad", icon: "alert", warn: true }
  ];

  // Build one HTML card per item and insert them all into the page
  $("stats").innerHTML = cards.map((c) => `
    <div class="stat ${c.warn ? "is-warning" : ""}">
      <div class="stat-label">${escapeHtml(c.label)}</div>
      <div class="stat-value">${escapeHtml(c.value)}</div>
      <div class="stat-note ${c.cls}">
        ${c.icon ? `<svg class="icon"><use href="#i-${c.icon}"/></svg>` : ""}${escapeHtml(c.note)}
      </div>
    </div>`).join("");
}

function renderRecentSales() {
  $("salesBody").innerHTML = sample.recentSales.map((s) => `
    <tr>
      <td>${escapeHtml(s.receipt)}</td>
      <td>${escapeHtml(s.customer)}</td>
      <td>${methodBadge[s.method] || ""}</td>
      <td class="num">${money(s.amount)}</td>
    </tr>`).join("");
}

function renderLowStock() {
  $("lowStockList").innerHTML = sample.lowStock.map((p) => {
    const pct = Math.min(100, (p.left / p.min) * 100);
    const status = p.left === 0
      ? '<span class="badge badge-out">Out of stock</span>'
      : `${p.left} left`;
    return `
      <li>
        <div class="list-main">
          <strong>${escapeHtml(p.name)}</strong>
          <div class="meter"><i style="width:${pct}%"></i></div>
        </div>
        <div class="list-end">${status}</div>
      </li>`;
  }).join("");
}

function renderDebts() {
  $("debtBody").innerHTML = sample.debtors.map((d) => `
    <tr>
      <td>${escapeHtml(d.name)}</td>
      <td>${escapeHtml(d.phone)}</td>
      <td>${escapeHtml(d.last)}</td>
      <td class="num owed">${money(d.balance)}</td>
    </tr>`).join("");
  $("debtCount").textContent = sample.debts.customers;
}

function renderTopProducts() {
  $("topProducts").innerHTML = sample.topProducts.map((p) => `
    <li>
      <div class="list-main">
        <strong>${escapeHtml(p.name)}</strong>
        <span>${p.sold} sold</span>
      </div>
      <div class="list-end">${money(p.amount)}</div>
    </li>`).join("");
}

function renderCategoryLegend() {
  const total = sample.categories.reduce((sum, c) => sum + c.amount, 0);
  $("categoryLegend").innerHTML = sample.categories.map((c) => `
    <li>
      <span class="swatch" style="background:${c.color}"></span>
      ${escapeHtml(c.name)}
      <strong>${((c.amount / total) * 100).toFixed(0)}%</strong>
    </li>`).join("");
}

/* ---------- 4) Charts (Chart.js) ---------- */
function renderCharts() {
  if (typeof Chart === "undefined") {
    // Happens if you are offline: the rest of the page still works.
    console.warn("Chart.js did not load. Check your internet connection.");
    return;
  }

  Chart.defaults.font.family = '"Manrope", system-ui, sans-serif';
  Chart.defaults.color = "#4a5a70";

  const d = sample.last7Days;
  new Chart($("salesChart"), {
    type: "bar",
    data: {
      labels: d.labels,
      datasets: [
        { label: "Sales", data: d.sales, backgroundColor: "#16a34a", borderRadius: 6, maxBarThickness: 28 },
        { label: "Expenses", data: d.expenses, backgroundColor: "#0f2745", borderRadius: 6, maxBarThickness: 28 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "end", labels: { boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 3 } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${money(ctx.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, grid: { color: "#e5eaf1" },
             ticks: { callback: (v) => (v >= 1000 ? v / 1000 + "k" : v) } }
      }
    }
  });

  new Chart($("categoryChart"), {
    type: "doughnut",
    data: {
      labels: sample.categories.map((c) => c.name),
      datasets: [{
        data: sample.categories.map((c) => c.amount),
        backgroundColor: sample.categories.map((c) => c.color),
        borderWidth: 2, borderColor: "#fff"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: { display: false },     // we drew our own legend in HTML
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${money(ctx.parsed)}` } }
      }
    }
  });
}

/* ---------- 5) Mobile sidebar open/close ---------- */
function setupMenu() {
  const app = $("app");
  const btn = $("menuBtn");

  const setOpen = (open) => {
    app.classList.toggle("menu-open", open);
    btn.setAttribute("aria-expanded", String(open));
  };

  btn.addEventListener("click", () => setOpen(!app.classList.contains("menu-open")));
  $("scrim").addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
}

/* ---------- 6) Login check + real account data ---------- */
function showFatal(message) {
  document.querySelector(".content").innerHTML =
    `<div class="card"><h2>We could not load your account</h2><p class="muted" style="margin-top:8px">${escapeHtml(message)}</p></div>`;
}

// Returns { firstName, fullName, role, business } or null (and redirects to login)
async function loadContext() {
  if (!db) { window.location.replace("login.html"); return null; }

  const { data: { session } } = await db.auth.getSession();
  if (!session) { window.location.replace("login.html"); return null; }
  const uid = session.user.id;

  // Two requests at the same time. RLS guarantees we only get OUR rows back.
  const [profileRes, memberRes] = await Promise.all([
    db.from("profiles").select("full_name").eq("id", uid).maybeSingle(),
    db.from("business_members")
      .select("role, businesses(id, name, plan, subscription_status, trial_ends_at)")
      .eq("user_id", uid)
      .order("created_at", { ascending: true })
      .limit(1)
  ]);

  if (memberRes.error) { console.error(memberRes.error); showFatal("Could not read your business. Please refresh."); return null; }

  const membership = memberRes.data && memberRes.data[0];
  if (!membership || !membership.businesses) {
    showFatal("No business is linked to this account yet.");
    return null;
  }

  const fullName = (profileRes.data && profileRes.data.full_name) || session.user.email;
  return {
    fullName,
    firstName: fullName.split(" ")[0],
    role: membership.role,
    business: membership.businesses
  };
}

function setupLogout() {
  $("logoutBtn").addEventListener("click", async () => {
    await db.auth.signOut();
    window.location.replace("login.html");
  });
  // If the session ends in another tab, leave this page too
  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") window.location.replace("login.html");
  });
}

/* ---------- 7) Start everything when the page is ready ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  setupMenu();

  const ctx = await loadContext();
  if (!ctx) return;

  setupLogout();
  renderHeader(ctx);
  renderTakings();
  renderStats();
  renderRecentSales();
  renderLowStock();
  renderDebts();
  renderTopProducts();
  renderCategoryLegend();
  renderCharts();
});