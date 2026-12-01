import crypto from "crypto";
import {
  store,
  hashPassword,
  verifyPassword,
  createToken,
  encryptAES256,
  getAuthUser,
  json
} from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod === "GET") {
    const user = getAuthUser(event);
    if (!user) return json(401, { error: "Chưa đăng nhập." });
    return json(200, {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
        role: user.role,
        usageCount: user.usageCount
      }
    });
  }

  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method Not Allowed" });
  }

  try {
    const { action, email, password, name } = JSON.parse(event.body || "{}");
    const cleanEmail = String(email || "").trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes("@") || !password || String(password).length < 6) {
      return json(400, { error: "Email hoặc mật khẩu không hợp lệ (mật khẩu tối thiểu 6 ký tự)." });
    }

    const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();

    if (action === "register") {
      if (store.users.has(cleanEmail)) {
        return json(409, { error: "Email đã tồn tại." });
      }
      const role = adminEmail && cleanEmail === adminEmail ? "admin" : "user";
      const user = {
        id: crypto.randomUUID(),
        email: cleanEmail,
        name: String(name || cleanEmail.split("@")[0]).trim(),
        passwordHash: hashPassword(String(password)),
        encryptedAccount: encryptAES256(JSON.stringify({ email: cleanEmail, registeredAt: Date.now() })),
        plan: "free",
        role,
        banned: false,
        usageCount: 0,
        createdAt: new Date().toISOString()
      };
      store.users.set(cleanEmail, user);
      store.logs.unshift({
        time: new Date().toISOString(),
        type: "REGISTER",
        userEmail: user.email,
        encryptedDetail: encryptAES256(`Registered role=${user.role}, plan=free`)
      });

      return json(201, {
        token: createToken(user),
        user: { id: user.id, email: user.email, name: user.name, plan: user.plan, role: user.role, usageCount: user.usageCount }
      });
    }

    if (action === "login") {
      const user = store.users.get(cleanEmail);
      if (!user || !verifyPassword(String(password), user.passwordHash)) {
        return json(401, { error: "Sai email hoặc mật khẩu." });
      }
      if (user.banned) {
        return json(403, { error: "Tài khoản đã bị khóa." });
      }
      return json(200, {
        token: createToken(user),
        user: { id: user.id, email: user.email, name: user.name, plan: user.plan, role: user.role, usageCount: user.usageCount }
      });
    }

    return json(400, { error: "Action không hợp lệ." });
  } catch (err) {
    return json(500, { error: "Lỗi xác thực.", detail: err.message });
  }
}