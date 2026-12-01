import crypto from "crypto";

const AES_ALGO = "aes-256-gcm";

const globalStore = globalThis.__TREND_AI_STORE__ || {
  users: new Map(),
  logs: []
};
globalThis.__TREND_AI_STORE__ = globalStore;

export const store = globalStore;

// Thiết lập miễn phí 100% cho người dùng cơ bản và các gói mở rộng
export const PLAN_LIMITS = {
  free: { maxVideos: 5, dailyQuota: 50, label: "Free 100%" },
  pro: { maxVideos: 20, dailyQuota: 300, label: "Pro" },
  agency: { maxVideos: 50, dailyQuota: 1000, label: "Agency" }
};

function getJwtSecret() {
  return process.env.JWT_SECRET || "change-this-jwt-secret-in-netlify-env";
}

function getAesKey() {
  const raw = process.env.DATA_ENCRYPTION_KEY || "change-this-aes-key-in-netlify-env";
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptAES256(plainText) {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(AES_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptAES256(cipherPayload) {
  const [ivHex, tagHex, dataHex] = String(cipherPayload || "").split(":");
  if (!ivHex || !tagHex || !dataHex) return "";
  const key = getAesKey();
  const decipher = crypto.createDecipheriv(AES_ALGO, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || "").split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  return keyBuf.length === derivedBuf.length && crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      role: user.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    })
  ).toString("base64url");

  const sig = crypto.createHmac("sha256", getJwtSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function getAuthUser(event) {
  const authHeader = event.headers?.authorization || event.headers?.Authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || !token.includes(".")) return null;

  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", getJwtSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!data.exp || Date.now() > data.exp) return null;

  const user = store.users.get(data.email);
  if (!user || user.banned) return null;
  return user;
}

export function json(statusCode, data) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(data)
  };
}