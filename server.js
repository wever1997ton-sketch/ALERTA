const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(ROOT_DIR, "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const INDEX_FILE = path.join(ROOT_DIR, "index.html");
const DEFAULT_ADMIN_PASSWORD_HASH = "1433a95b77e8c1b38f6358663b21aac75e941d765e84e6e1bb4d30d451d4ea53";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const sessions = new Map();

ensureStateFile();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return serveFile(res, INDEX_FILE, "text/html; charset=utf-8");
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        ok: true,
        updatedAt: readState().updatedAt
      });
    }

    if (req.method === "GET" && url.pathname === "/api/state") {
      const state = readState();
      return sendJson(res, 200, {
        zones: state.zones,
        alerts: state.alerts,
        updatedAt: state.updatedAt
      });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/login") {
      const body = await readJsonBody(req);
      const password = String(body.password || "");
      const state = readState();

      if (hashText(password) !== state.adminPasswordHash) {
        return sendJson(res, 401, { error: "Senha incorreta." });
      }

      const token = crypto.randomBytes(24).toString("hex");
      sessions.set(token, Date.now());
      cleanupSessions();
      return sendJson(res, 200, { token });
    }

    if (req.method === "GET" && url.pathname === "/api/admin/session") {
      const token = getAuthToken(req);
      if (!isValidSession(token)) {
        return sendJson(res, 401, { error: "Sessão inválida." });
      }
      touchSession(token);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/password") {
      const token = getAuthToken(req);
      if (!isValidSession(token)) {
        return sendJson(res, 401, { error: "Sessão inválida." });
      }

      const body = await readJsonBody(req);
      const newPassword = String(body.newPassword || "").trim();
      if (newPassword.length < 4) {
        return sendJson(res, 400, { error: "A nova senha deve ter pelo menos 4 caracteres." });
      }

      const state = readState();
      state.adminPasswordHash = hashText(newPassword);
      state.updatedAt = new Date().toISOString();
      writeState(state);
      touchSession(token);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "POST" && url.pathname === "/api/admin/password/reset") {
      const token = getAuthToken(req);
      if (!isValidSession(token)) {
        return sendJson(res, 401, { error: "Sessão inválida." });
      }

      const state = readState();
      state.adminPasswordHash = DEFAULT_ADMIN_PASSWORD_HASH;
      state.updatedAt = new Date().toISOString();
      writeState(state);
      touchSession(token);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "PUT" && url.pathname === "/api/state") {
      const token = getAuthToken(req);
      if (!isValidSession(token)) {
        return sendJson(res, 401, { error: "Sessão inválida." });
      }

      const body = await readJsonBody(req);
      if (!Array.isArray(body.zones) || !Array.isArray(body.alerts)) {
        return sendJson(res, 400, { error: "Formato inválido para o estado do mapa." });
      }

      const nextState = {
        ...readState(),
        zones: sanitizeZones(body.zones),
        alerts: sanitizeAlerts(body.alerts),
        updatedAt: new Date().toISOString()
      };

      writeState(nextState);
      touchSession(token);
      return sendJson(res, 200, {
        zones: nextState.zones,
        alerts: nextState.alerts,
        updatedAt: nextState.updatedAt
      });
    }

    sendJson(res, 404, { error: "Rota não encontrada." });
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "Erro interno do servidor." });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Mapa Seguro disponível em http://localhost:${PORT}`);
  console.log(`Para acesso na rede local, use o IP do computador na porta ${PORT}.`);
  console.log(`Diretório de dados ativo: ${DATA_DIR}`);
});

function ensureStateFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STATE_FILE)) {
    const initialState = {
      zones: [],
      alerts: [],
      adminPasswordHash: DEFAULT_ADMIN_PASSWORD_HASH,
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(initialState, null, 2), "utf8");
  }
}

function readState() {
  ensureStateFile();
  const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  return {
    zones: Array.isArray(parsed.zones) ? parsed.zones : [],
    alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    adminPasswordHash: parsed.adminPasswordHash || DEFAULT_ADMIN_PASSWORD_HASH,
    updatedAt: parsed.updatedAt || new Date().toISOString()
  };
}

function writeState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

function serveFile(res, filePath, contentType) {
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { "Content-Type": contentType });
  res.end(content);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error("Corpo da requisição muito grande."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("JSON inválido."));
      }
    });
    req.on("error", reject);
  });
}

function hashText(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function getAuthToken(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return "";
  }
  return header.slice("Bearer ".length).trim();
}

function isValidSession(token) {
  if (!token || !sessions.has(token)) {
    return false;
  }
  const createdAt = sessions.get(token);
  if (Date.now() - createdAt > SESSION_TTL_MS) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function touchSession(token) {
  if (token && sessions.has(token)) {
    sessions.set(token, Date.now());
  }
}

function cleanupSessions() {
  const now = Date.now();
  for (const [token, createdAt] of sessions.entries()) {
    if (now - createdAt > SESSION_TTL_MS) {
      sessions.delete(token);
    }
  }
}

function sanitizeZones(zones) {
  return zones
    .filter((zone) => zone && Array.isArray(zone.points) && zone.points.length >= 3)
    .map((zone) => ({
      id: String(zone.id || createId()),
      name: String(zone.name || "Área de risco"),
      severity: ["alto", "medio", "baixo"].includes(zone.severity) ? zone.severity : "alto",
      points: zone.points
        .filter((point) => Array.isArray(point) && point.length >= 2)
        .map((point) => [Number(point[0]), Number(point[1])])
        .filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]))
    }))
    .filter((zone) => zone.points.length >= 3);
}

function sanitizeAlerts(alerts) {
  return alerts
    .filter((alert) => alert)
    .map((alert) => ({
      id: String(alert.id || createId()),
      title: String(alert.title || "Alerta"),
      message: String(alert.message || ""),
      lat: Number(alert.lat),
      lng: Number(alert.lng)
    }))
    .filter((alert) => Number.isFinite(alert.lat) && Number.isFinite(alert.lng));
}

function createId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}
