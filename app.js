const $ = (selector) => document.querySelector(selector);
const state = { token: localStorage.getItem("dw_token") || "", user: null };
const money = (value) => `₹${Number(value || 0).toFixed(2)}`;
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function setSession(token, user) {
  state.token = token; state.user = user; localStorage.setItem("dw_token", token); renderSession();
}
function logout() {
  state.token = ""; state.user = null; localStorage.removeItem("dw_token"); renderSession(); toast("You have logged out.");
}
function renderSession() {
  const loggedIn = Boolean(state.token && state.user);
  $("#authPanel").classList.toggle("hidden", loggedIn);
  $("#dashboard").classList.toggle("hidden", !loggedIn);
  $("#adminPanel").classList.toggle("hidden", !loggedIn || state.user.role !== "admin");
  $("#logoutBtn").classList.toggle("hidden", !loggedIn);
  $("#whoami").textContent = loggedIn ? `@${state.user.username}` : "Guest";
}
async function loadMe() {
  if (!state.token) return renderSession();
  try { state.user = await api("/api/me"); renderSession(); await refreshDashboard(); }
  catch { logout(); }
}
async function refreshDashboard() {
  const [user, tournaments, history] = await Promise.all([api("/api/me"), api("/api/tournaments"), api("/api/history")]);
  state.user = user; $("#depositBalance").textContent = money(user.deposit_wallet); $("#winningBalance").textContent = money(user.winning_wallet);
  renderTournaments(tournaments); renderHistory(history);
  if (user.role === "admin") await loadAdmin();
}
function renderTournaments(items) {
  const root = $("#tournamentList");
  if (!items.length) { root.innerHTML = '<p class="muted">No tournaments have been posted yet.</p>'; return; }
  root.innerHTML = items.map(t => `<article class="tournament-item">
    <div><h3>${escapeHtml(t.title)}</h3><p>${escapeHtml(t.game)} · Entry ${money(t.entry_fee)} · ${Number(t.player_count || 0)} players</p><p>${t.match_time ? new Date(t.match_time).toLocaleString() : "Time to be announced"}</p><span class="status">${escapeHtml(t.status)}</span></div>
    ${t.status === "open" ? `<button class="btn btn-primary" data-join="${t.id}">JOIN</button>` : '<span class="muted">CLOSED</span>'}
  </article>`).join("");
}
function renderHistory(data) {
  const groups = [["Deposits", data.deposits], ["Withdrawals", data.withdrawals], ["Matches", data.matches]];
  $("#history").innerHTML = groups.map(([title, rows]) => `<div class="history-box"><h3>${title}</h3>${rows.length ? rows.slice(0,5).map(row => `<p>${escapeHtml(row.title || row.status || "Request")} · ${row.amount !== undefined ? money(row.amount) : ""} ${row.status ? `· ${escapeHtml(row.status)}` : ""}</p>`).join("") : '<p>No records yet.</p>'}</div>`).join("");
}
async function loadAdmin() {
  const data = await api("/api/admin/requests");
  const root = $("#adminRequests");
  const deposits = data.deposits.filter(x => x.status === "pending").map(x => ({...x, kind:"deposit"}));
  const withdrawals = data.withdrawals.filter(x => x.status === "pending").map(x => ({...x, kind:"withdrawal"}));
  const all = [...deposits, ...withdrawals];
  if (!all.length) { root.innerHTML = '<p class="muted">No pending requests.</p>'; return; }
  root.innerHTML = all.map(x => `<article class="request-item"><h3>${x.kind === "deposit" ? "Deposit" : "Withdrawal"} · ${money(x.amount)}</h3><p>Player: ${escapeHtml(x.username)} · ${x.kind === "withdrawal" ? `UPI: ${escapeHtml(x.upi_id)}` : `Ref: ${escapeHtml(x.reference || "Not provided")}`}</p><div class="request-actions"><button class="btn btn-primary btn-small" data-request="${x.kind}:${x.id}:approve">APPROVE</button><button class="btn btn-ghost btn-small" data-request="${x.kind}:${x.id}:reject">REJECT</button></div></article>`).join("");
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  try { const data = await api("/api/login", { method:"POST", body:JSON.stringify(Object.fromEntries(form)) }); setSession(data.token, data.user); await refreshDashboard(); toast("Login successful."); }
  catch (error) { toast(error.message); }
});
$("#registerForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  try { const data = await api("/api/register", { method:"POST", body:JSON.stringify(Object.fromEntries(form)) }); setSession(data.token, data.user); await refreshDashboard(); toast("Account created successfully."); }
  catch (error) { toast(error.message); }
});
$("#logoutBtn").addEventListener("click", logout);
$("#refreshBtn").addEventListener("click", async () => { try { await refreshDashboard(); toast("Dashboard updated."); } catch(e) { toast(e.message); } });
$("#tournamentList").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-join]"); if (!button) return;
  button.disabled = true;
  try { const data = await api(`/api/tournaments/${button.dataset.join}/join`, { method:"POST", body:"{}" }); toast(data.message); await refreshDashboard(); }
  catch(e) { toast(e.message); button.disabled = false; }
});
$("#depositForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  try { await api("/api/deposits", { method:"POST", body:JSON.stringify(Object.fromEntries(form)) }); event.currentTarget.reset(); toast("Deposit request sent for admin approval."); await refreshDashboard(); }
  catch(e) { toast(e.message); }
});
$("#withdrawForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  try { await api("/api/withdrawals", { method:"POST", body:JSON.stringify(Object.fromEntries(form)) }); event.currentTarget.reset(); toast("Withdrawal request sent. Amount reserved from winning wallet."); await refreshDashboard(); }
  catch(e) { toast(e.message); }
});
$("#createTournamentForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = new FormData(event.currentTarget); const data = Object.fromEntries(form);
  if (data.match_time) data.match_time = new Date(data.match_time).toISOString(); else data.match_time = null;
  try { await api("/api/admin/tournaments", { method:"POST", body:JSON.stringify(data) }); event.currentTarget.reset(); toast("Tournament created."); await refreshDashboard(); }
  catch(e) { toast(e.message); }
});
$("#adminRequests").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-request]"); if (!button) return;
  const [kind,id,decision] = button.dataset.request.split(":"); button.disabled = true;
  try { await api(`/api/admin/${kind === "deposit" ? "deposits" : "withdrawals"}/${id}/${decision}`, { method:"POST", body:"{}" }); toast(`Request ${decision}d.`); await refreshDashboard(); }
  catch(e) { toast(e.message); button.disabled = false; }
});
loadMe();
