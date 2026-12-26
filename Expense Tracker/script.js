const STORAGE_KEY = "expenseTracker.transactions";
const BACKUP_KEY = STORAGE_KEY + ".backup";
const MAX_AMOUNT = 1000000000; // ₹100 crore

const CATEGORIES = {
  expense: ["Food", "Transport", "Housing", "Bills", "Shopping", "Health", "Education", "Entertainment", "Other"],
  income: ["Salary", "Freelance", "Business", "Investment", "Gift", "Other"]
};

const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

let transactions = load();
let editingId = null;
let period = today().slice(0, 7); // "YYYY-MM" or "all"

// ---------- Local Storage ----------
function isValid(t) {
  return Boolean(t) &&
    typeof t.id === "string" &&
    (t.type === "income" || t.type === "expense") &&
    typeof t.description === "string" &&
    typeof t.category === "string" &&
    Number.isFinite(t.amount) && t.amount > 0 && t.amount <= MAX_AMOUNT &&
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t.date);
}

// Keep a copy of data we can't read, so the next save doesn't destroy it
function backUp(raw) {
  try {
    if (localStorage.getItem(BACKUP_KEY) === raw) return;
    localStorage.setItem(BACKUP_KEY, raw);
    alert("Some saved data was damaged and can't be shown. A copy is kept in Local Storage under \"" + BACKUP_KEY + "\".");
  } catch {
    alert("Some saved data is damaged and could not be backed up.");
  }
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) throw new Error("Not a list");
    const good = data.filter(isValid);
    if (good.length < data.length) backUp(raw);
    return good;
  } catch {
    if (raw !== null) backUp(raw);
    return [];
  }
}

// Returns true only if the data was really saved
function save(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    transactions = list;
    return true;
  } catch {
    alert("Could not save. Your browser storage may be full or blocked.");
    return false;
  }
}

// ---------- Helpers ----------
// Add in paise (whole numbers) to avoid errors like 0.1 + 0.2 = 0.30000000000000004
const sum = (items) => items.reduce((total, t) => total + Math.round(t.amount * 100), 0) / 100;

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const formatDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

// textContent (not innerHTML) keeps user input from being run as code
function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function fillSelect(select, options) {
  select.replaceChildren(...options.map((o) => new Option(o, o)));
}

// ---------- Rendering ----------
const monthName = (key, month = "long") =>
  new Date(key + "-01T00:00:00").toLocaleDateString("en-IN", { month, year: "numeric" });

const ofType = (items, type) => items.filter((t) => t.type === type);
const inPeriod = () => transactions.filter((t) => period === "all" || t.date.startsWith(period));
const difference = (a, b) => Math.round((a - b) * 100) / 100;

function renderPeriods() {
  const months = new Set([today().slice(0, 7), ...transactions.map((t) => t.date.slice(0, 7))]);
  if (period !== "all") months.add(period);
  $("period").replaceChildren(
    ...[...months].sort().reverse().map((m) => new Option(monthName(m), m)),
    new Option("All time", "all")
  );
  $("period").value = period;
}

function render() {
  renderPeriods();
  const items = inPeriod();
  const expenses = ofType(items, "expense");
  const totalIncome = sum(ofType(items, "income"));
  const totalExpense = sum(expenses);

  $("balance").textContent = money.format(difference(sum(ofType(transactions, "income")), sum(ofType(transactions, "expense"))));
  $("totalIncome").textContent = money.format(totalIncome);
  $("totalExpense").textContent = money.format(totalExpense);
  $("net").textContent = money.format(difference(totalIncome, totalExpense));

  renderList();
  renderInsights(expenses, totalIncome, totalExpense);
  renderTrend();
}

// Rows for the selected month and category, newest first
function visibleRows() {
  const category = $("filter").value;
  return inPeriod()
    .filter((t) => category === "All" || (t.type === "expense" && t.category === category))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function renderList() {
  const category = $("filter").value;
  const shown = visibleRows();

  $("list").replaceChildren(...shown.map((t) => {
    const row = el("tr");
    const sign = t.type === "income" ? "+" : "−";

    const edit = el("button", "Edit");
    edit.onclick = () => startEdit(t.id);
    const del = el("button", "Delete");
    del.onclick = () => remove(t.id);
    const actions = el("td", "", "row-actions");
    actions.append(edit, del);

    row.append(
      el("td", formatDate(t.date)),
      el("td", t.description, "desc"),
      el("td", t.category),
      el("td", sign + money.format(t.amount), "num amount " + t.type),
      actions
    );
    return row;
  }));

  document.querySelector(".table-wrap").hidden = shown.length === 0;
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = category === "All" ? "No transactions for this period." : `No ${category} expenses for this period.`;

  $("filterTotal").hidden = category === "All";
  $("filterTotal").textContent = `${category} total: ${money.format(sum(shown))}`;
}

// Bar chart: six months ending at the selected month
function renderTrend() {
  const end = new Date((period === "all" ? today().slice(0, 7) : period) + "-01T00:00:00");
  const data = [5, 4, 3, 2, 1, 0].map((back) => {
    const d = new Date(end.getFullYear(), end.getMonth() - back, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const items = transactions.filter((t) => t.date.startsWith(key));
    return { key, income: sum(ofType(items, "income")), expense: sum(ofType(items, "expense")) };
  });
  const max = Math.max(1, ...data.flatMap((m) => [m.income, m.expense]));

  $("trendTitle").textContent = `Income vs Expenses (6 months to ${monthName(data[5].key, "short")})`;
  $("trend").replaceChildren(...data.map((m) => {
    const column = el("div", "", "month");
    const bars = el("div", "", "bars");
    for (const [type, label] of [["income", "Income"], ["expense", "Expenses"]]) {
      const bar = el("div", "", type);
      bar.style.height = (m[type] / max) * 100 + "%";
      bar.title = `${monthName(m.key)} ${label}: ${money.format(m[type])}`;
      bars.append(bar);
    }
    column.append(bars, el("small", monthName(m.key, "short")));
    return column;
  }));
}

function renderInsights(expenses, totalIncome, totalExpense) {
  const byCategory = CATEGORIES.expense
    .map((name) => ({ name, total: sum(expenses.filter((t) => t.category === name)) }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);

  const messages = [];

  if (byCategory.length) {
    messages.push(`Biggest expense category: ${byCategory[0].name} (${money.format(byCategory[0].total)})`);
  }
  if (totalExpense > totalIncome) {
    messages.push("Warning: your expenses are higher than your income.");
  } else if (totalIncome > 0) {
    const rate = Math.round(((totalIncome - totalExpense) / totalIncome) * 100);
    messages.push(`You have kept ${rate}% of your income.`);
  }

  if (!messages.length) messages.push("Add transactions to see insights.");

  $("insights").replaceChildren(...messages.map((m) => el("li", m)));

  $("breakdown").replaceChildren(...byCategory.map((c) => {
    const percent = Math.round((c.total / totalExpense) * 100);
    const row = el("div", "", "bar-row");
    const label = el("div", "", "bar-label");
    label.append(el("span", c.name), el("span", `${percent}%`));
    const bar = el("div", "", "bar");
    const fill = el("div");
    fill.style.width = percent + "%";
    bar.append(fill);
    row.append(label, bar);
    return row;
  }));
}

// ---------- Add, edit, delete ----------
function resetForm() {
  editingId = null;
  $("form").reset();
  fillSelect($("category"), CATEGORIES.expense);
  $("date").value = today();
  $("formTitle").textContent = "Add Transaction";
  $("submitBtn").textContent = "Add Transaction";
  $("cancelBtn").hidden = true;
}

function startEdit(id) {
  const t = transactions.find((item) => item.id === id);
  if (!t) return;

  editingId = id;
  $("type").value = t.type;
  fillSelect($("category"), CATEGORIES[t.type]);
  $("description").value = t.description;
  $("amount").value = t.amount;
  $("category").value = t.category;
  $("date").value = t.date;
  $("formTitle").textContent = "Edit Transaction";
  $("submitBtn").textContent = "Save Changes";
  $("cancelBtn").hidden = false;
  $("form").scrollIntoView({ behavior: "smooth", block: "center" });
}

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2000);
}

async function confirmDelete() {
  const box = $("confirmBox");
  box.returnValue = "";
  box.showModal();
  await new Promise((resolve) => box.addEventListener("close", resolve, { once: true }));
  return box.returnValue === "delete";
}

async function remove(id) {
  if (!(await confirmDelete())) return;
  // load() again so changes made in another tab are not lost
  if (!save(load().filter((t) => t.id !== id))) return;
  if (editingId === id) resetForm();
  render();
  toast("Transaction deleted");
}

$("form").addEventListener("submit", (event) => {
  event.preventDefault();

  const description = $("description").value.trim();
  const amount = Math.round(Number($("amount").value) * 100) / 100;

  if (!description || !(amount > 0 && amount <= MAX_AMOUNT)) {
    alert("Please enter a description and an amount above zero, up to ₹100 crore.");
    return;
  }

  const data = {
    id: editingId ?? Date.now().toString(36) + Math.random().toString(36).slice(2),
    type: $("type").value,
    description,
    amount,
    category: $("category").value,
    date: $("date").value
  };

  const latest = load();
  const exists = latest.some((t) => t.id === data.id);
  const updated = exists ? latest.map((t) => (t.id === data.id ? data : t)) : [...latest, data];

  // If saving fails, keep the form filled in so nothing typed is lost
  if (!save(updated)) return;

  const message = editingId ? "Changes saved" : "Transaction added";
  if (period !== "all") period = data.date.slice(0, 7); // show the saved entry
  const filter = $("filter").value;
  if (filter !== "All" && (data.type !== "expense" || data.category !== filter)) {
    $("filter").value = "All";
  }
  resetForm();
  render();
  toast(message);
});

// Another tab changed the data: show the latest version
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  transactions = load();
  if (editingId && !transactions.some((t) => t.id === editingId)) resetForm();
  render();
});

$("type").addEventListener("change", () => fillSelect($("category"), CATEGORIES[$("type").value]));
$("filter").addEventListener("change", renderList);
$("cancelBtn").addEventListener("click", resetForm);

$("period").addEventListener("change", () => {
  period = $("period").value;
  render();
});

// ---------- CSV export ----------
function csvCell(value) {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = "'" + text; // stop spreadsheets running it as a formula
  return `"${text.replace(/"/g, '""')}"`;
}

$("exportBtn").addEventListener("click", () => {
  const rows = visibleRows();
  if (!rows.length) return toast("Nothing to export");

  const lines = [
    ["Date", "Type", "Description", "Category", "Amount (INR)"],
    ...rows.map((t) => [t.date, t.type, t.description, t.category, t.amount])
  ].map((row) => row.map(csvCell).join(","));

  // The leading \uFEFF helps Excel read the file as UTF-8
  download("\uFEFF" + lines.join("\r\n"), "text/csv;charset=utf-8", `expenses-${period}.csv`);
});

// ---------- Backup and restore ----------
function download(content, type, filename) {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("backupBtn").addEventListener("click", () => {
  const all = load();
  if (!all.length) return toast("Nothing to back up");
  download(JSON.stringify(all, null, 2), "application/json", `expense-backup-${today()}.json`);
});

$("restoreBtn").addEventListener("click", () => $("restoreFile").click());

// Adds the transactions that are missing; never changes or removes existing ones
$("restoreFile").addEventListener("change", async () => {
  const file = $("restoreFile").files[0];
  $("restoreFile").value = ""; // lets you pick the same file again
  if (!file) return;

  let data;
  try {
    data = JSON.parse(await file.text());
    if (!Array.isArray(data)) throw new Error("Not a list");
  } catch {
    alert("That is not a backup file from this app.");
    return;
  }

  const latest = load();
  const ids = new Set(latest.map((t) => t.id));
  const added = [];
  let invalid = 0;

  for (const t of data) {
    if (!isValid(t) || !CATEGORIES[t.type].includes(t.category)) {
      invalid++;
    } else if (!ids.has(t.id)) {
      ids.add(t.id);
      const { id, type, description, amount, category, date } = t;
      added.push({ id, type, description, amount, category, date });
    }
  }

  if (added.length) {
    if (!save([...latest, ...added])) return;
    period = "all"; // show everything that was restored
    $("filter").value = "All";
    render();
  }
  alert(`Restored ${added.length} transaction(s).` + (invalid ? ` Skipped ${invalid} invalid record(s).` : ""));
});

// ---------- Start ----------
fillSelect($("filter"), ["All", ...CATEGORIES.expense]);
resetForm();
render();
