import express from "express";
import helmet from "helmet";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pg from "pg";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const { Pool } = pg;
const app = express();
const here = path.dirname(fileURLToPath(import.meta.url));
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined
});

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(here, "public")));

const query = (sql, values = []) => pool.query(sql, values);
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function makeToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Please login" });
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please login again." });
  }
}

function admin(req, res, next) {
  if (req.user?.role === "admin") return next();
  return res.status(403).json({ error: "Admin access required" });
}

// Use a single checked-out connection for every multi-step transaction.
async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function bootstrapAdmin() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return;
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username) || password.length < 12) {
    throw new Error("ADMIN_USERNAME must be 3-20 characters and ADMIN_PASSWORD at least 12 characters.");
  }
  const existing = await query("SELECT id FROM users WHERE username=$1", [username]);
  if (existing.rowCount) {
    await query("UPDATE users SET role='admin' WHERE username=$1", [username]);
    console.log(`Admin role confirmed for ${username}.`);
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  await query(
    "INSERT INTO users(username,password_hash,role) VALUES($1,$2,'admin')",
    [username, hash]
  );
  console.log(`Initial admin account created: ${username}. Remove ADMIN_PASSWORD from environment after login.`);
}

app.get("/api/health", asyncRoute(async (_req, res) => {
  await query("SELECT 1");
  res.json({ ok: true, app: "DW KHAN TOURNAMENT" });
}));

app.post("/api/register", asyncRoute(async (req, res) => {
  const { username, password, phone = "" } = req.body || {};
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username || "")) {
    return res.status(400).json({ error: "Username must be 3-20 letters, numbers or underscores." });
  }
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (typeof phone !== "string" || phone.length > 30) {
    return res.status(400).json({ error: "Phone must be 30 characters or fewer." });
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = await query(
      "INSERT INTO users(username,password_hash,phone) VALUES($1,$2,$3) RETURNING id,username,role,deposit_wallet,winning_wallet,phone",
      [username, hash, phone.trim()]
    );
    const user = result.rows[0];
    res.status(201).json({ token: makeToken(user), user });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Username already exists." });
    throw error;
  }
}));

app.post("/api/login", asyncRoute(async (req, res) => {
  const { username, password } = req.body || {};
  const result = await query("SELECT * FROM users WHERE username=$1", [username || ""]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
    return res.status(401).json({ error: "Invalid username or password." });
  }
  res.json({
    token: makeToken(user),
    user: {
      id: user.id, username: user.username, role: user.role,
      deposit_wallet: user.deposit_wallet, winning_wallet: user.winning_wallet
    }
  });
}));

app.get("/api/me", auth, asyncRoute(async (req, res) => {
  const result = await query(
    "SELECT id,username,role,deposit_wallet,winning_wallet,phone FROM users WHERE id=$1",
    [req.user.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: "User not found." });
  res.json(result.rows[0]);
}));

app.get("/api/tournaments", asyncRoute(async (_req, res) => {
  const result = await query(`
    SELECT t.id,t.title,t.game,t.entry_fee,t.match_time,t.status,t.created_at,
      (SELECT COUNT(*) FROM tournament_entries e WHERE e.tournament_id=t.id) AS player_count
    FROM tournaments t ORDER BY t.match_time NULLS LAST, t.created_at DESC
  `);
  res.json(result.rows);
}));

app.post("/api/tournaments/:id/join", auth, asyncRoute(async (req, res) => {
  const result = await inTransaction(async (client) => {
    const tournament = (await client.query(
      "SELECT * FROM tournaments WHERE id=$1 FOR UPDATE", [req.params.id]
    )).rows[0];
    if (!tournament || tournament.status !== "open") throw new Error("Tournament is not open.");
    const user = (await client.query(
      "SELECT * FROM users WHERE id=$1 FOR UPDATE", [req.user.id]
    )).rows[0];
    if (!user) throw new Error("User not found.");
    const fee = Number(tournament.entry_fee);
    if (fee > 0) {
      if (Number(user.deposit_wallet) < fee) throw new Error("Insufficient deposit wallet balance.");
      await client.query("UPDATE users SET deposit_wallet=deposit_wallet-$1 WHERE id=$2", [fee, user.id]);
    }
    await client.query(
      "INSERT INTO tournament_entries(tournament_id,user_id) VALUES($1,$2)",
      [tournament.id, user.id]
    );
    return { ok: true, message: "Joined tournament." };
  });
  res.json(result);
}));

app.post("/api/deposits", auth, asyncRoute(async (req, res) => {
  const amount = Number(req.body?.amount);
  const reference = String(req.body?.reference || "").trim().slice(0, 120);
  if (!Number.isFinite(amount) || amount < 10 || amount > 50000) {
    return res.status(400).json({ error: "Deposit amount must be ₹10 to ₹50,000." });
  }
  const result = await query(
    "INSERT INTO deposit_requests(user_id,amount,reference) VALUES($1,$2,$3) RETURNING *",
    [req.user.id, amount, reference]
  );
  res.status(201).json(result.rows[0]);
}));

app.post("/api/withdrawals", auth, asyncRoute(async (req, res) => {
  const amount = Number(req.body?.amount);
  const upiId = String(req.body?.upi_id || "").trim();
  if (!Number.isFinite(amount) || amount < 50 || amount > 2000) {
    return res.status(400).json({ error: "Withdrawal amount must be ₹50 to ₹2,000." });
  }
  if (!/^[\w.-]{2,256}@[a-zA-Z][\w.-]{1,63}$/.test(upiId)) {
    return res.status(400).json({ error: "Enter a valid UPI ID." });
  }
  const result = await inTransaction(async (client) => {
    const user = (await client.query(
      "SELECT winning_wallet FROM users WHERE id=$1 FOR UPDATE", [req.user.id]
    )).rows[0];
    if (!user || Number(user.winning_wallet) < amount) throw new Error("Insufficient winning wallet balance.");
    await client.query("UPDATE users SET winning_wallet=winning_wallet-$1 WHERE id=$2", [amount, req.user.id]);
    const request = await client.query(
      "INSERT INTO withdrawal_requests(user_id,amount,upi_id,status) VALUES($1,$2,$3,'pending') RETURNING id,amount,upi_id,status,created_at",
      [req.user.id, amount, upiId]
    );
    return request.rows[0];
  });
  res.status(201).json(result);
}));

app.get("/api/history", auth, asyncRoute(async (req, res) => {
  const [deposits, withdrawals, matches] = await Promise.all([
    query("SELECT id,amount,reference,status,created_at FROM deposit_requests WHERE user_id=$1 ORDER BY created_at DESC", [req.user.id]),
    query("SELECT id,amount,upi_id,status,created_at FROM withdrawal_requests WHERE user_id=$1 ORDER BY created_at DESC", [req.user.id]),
    query(`SELECT t.title,t.game,t.match_time,e.created_at
      FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id
      WHERE e.user_id=$1 ORDER BY e.created_at DESC`, [req.user.id])
  ]);
  res.json({ deposits: deposits.rows, withdrawals: withdrawals.rows, matches: matches.rows });
}));

app.get("/api/admin/requests", auth, admin, asyncRoute(async (_req, res) => {
  const [deposits, withdrawals] = await Promise.all([
    query("SELECT d.*,u.username FROM deposit_requests d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC"),
    query("SELECT w.*,u.username FROM withdrawal_requests w JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC")
  ]);
  res.json({ deposits: deposits.rows, withdrawals: withdrawals.rows });
}));

app.post("/api/admin/deposits/:id/:decision", auth, admin, asyncRoute(async (req, res) => {
  const decision = req.params.decision;
  if (!["approve", "reject"].includes(decision)) return res.status(400).json({ error: "Invalid decision." });
  await inTransaction(async (client) => {
    const deposit = (await client.query(
      "SELECT * FROM deposit_requests WHERE id=$1 FOR UPDATE", [req.params.id]
    )).rows[0];
    if (!deposit || deposit.status !== "pending") throw new Error("Request is not pending.");
    const status = decision === "approve" ? "approved" : "rejected";
    await client.query("UPDATE deposit_requests SET status=$1 WHERE id=$2", [status, deposit.id]);
    if (status === "approved") {
      await client.query("UPDATE users SET deposit_wallet=deposit_wallet+$1 WHERE id=$2", [deposit.amount, deposit.user_id]);
    }
  });
  res.json({ ok: true, status: decision === "approve" ? "approved" : "rejected" });
}));

app.post("/api/admin/withdrawals/:id/:decision", auth, admin, asyncRoute(async (req, res) => {
  const decision = req.params.decision;
  if (!["approve", "reject"].includes(decision)) return res.status(400).json({ error: "Invalid decision." });
  await inTransaction(async (client) => {
    const withdrawal = (await client.query(
      "SELECT * FROM withdrawal_requests WHERE id=$1 FOR UPDATE", [req.params.id]
    )).rows[0];
    if (!withdrawal || withdrawal.status !== "pending") throw new Error("Request is not pending.");
    const status = decision === "approve" ? "approved" : "rejected";
    await client.query("UPDATE withdrawal_requests SET status=$1 WHERE id=$2", [status, withdrawal.id]);
    if (status === "rejected") {
      await client.query("UPDATE users SET winning_wallet=winning_wallet+$1 WHERE id=$2", [withdrawal.amount, withdrawal.user_id]);
    }
  });
  res.json({ ok: true, status: decision === "approve" ? "approved" : "rejected" });
}));

app.post("/api/admin/tournaments", auth, admin, asyncRoute(async (req, res) => {
  const { title, game, match_time = null, room_id = "", room_password = "" } = req.body || {};
  const entryFee = Number(req.body?.entry_fee ?? 0);
  if (!String(title || "").trim() || !String(game || "").trim() || !Number.isFinite(entryFee) || entryFee < 0) {
    return res.status(400).json({ error: "Enter a title, game and valid entry fee." });
  }
  const result = await query(
    `INSERT INTO tournaments(title,game,entry_fee,match_time,room_id,room_password)
     VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
    [String(title).trim(), String(game).trim(), entryFee, match_time || null, room_id, room_password]
  );
  res.status(201).json(result.rows[0]);
}));

app.patch("/api/admin/tournaments/:id/status", auth, admin, asyncRoute(async (req, res) => {
  const status = req.body?.status;
  if (!["open", "closed", "completed"].includes(status)) return res.status(400).json({ error: "Invalid status." });
  const result = await query("UPDATE tournaments SET status=$1 WHERE id=$2 RETURNING *", [status, req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: "Tournament not found." });
  res.json(result.rows[0]);
}));

app.post("/api/admin/tournaments/:id/results", auth, admin, asyncRoute(async (req, res) => {
  const userId = Number(req.body?.user_id);
  const rank = Number(req.body?.rank);
  const prize = Number(req.body?.prize);
  if (!Number.isInteger(userId) || userId < 1 || !Number.isInteger(rank) || rank < 1 || !Number.isFinite(prize) || prize < 0) {
    return res.status(400).json({ error: "Enter valid user ID, rank and prize." });
  }
  await inTransaction(async (client) => {
    await client.query(
      "INSERT INTO tournament_results(tournament_id,user_id,rank,prize) VALUES($1,$2,$3,$4)",
      [req.params.id, userId, rank, prize]
    );
    if (prize > 0) await client.query("UPDATE users SET winning_wallet=winning_wallet+$1 WHERE id=$2", [prize, userId]);
  });
  res.status(201).json({ ok: true });
}));

app.get("*", (_req, res) => res.sendFile(path.join(here, "public", "index.html")));

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Server error. Check server logs." });
});

const port = Number(process.env.PORT || 3000);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("Set JWT_SECRET to a random secret of at least 32 characters.");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
await bootstrapAdmin();
app.listen(port, () => console.log(`DW KHAN TOURNAMENT running on port ${port}`));
