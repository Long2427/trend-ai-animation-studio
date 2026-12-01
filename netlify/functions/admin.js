import { store, PLAN_LIMITS, getAuthUser, decryptAES256, json } from "./_shared.js";

export async function handler(event) {
  const admin = getAuthUser(event);
  if (!admin || admin.role !== "admin") {
    return json(403, { error: "Chỉ chủ web mới có quyền truy cập." });
  }

  if (event.httpMethod === "GET") {
    const users = Array.from(store.users.values()).map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      plan: u.plan,
      role: u.role,
      banned: u.banned,
      usageCount: u.usageCount,
      createdAt: u.createdAt
    }));

    const logs = store.logs.slice(0, 40).map((l) => ({
      time: l.time,
      type: l.type,
      userEmail: l.userEmail,
      decryptedInfo: decryptAES256(l.encryptedDetail)
    }));

    return json(200, {
      stats: {
        totalUsers: users.length,
        totalRequests: users.reduce((s, u) => s + u.usageCount, 0),
        activeUsers: users.filter((u) => !u.banned).length
      },
      users,
      logs
    });
  }

  if (event.httpMethod === "POST") {
    try {
      const { action, targetEmail, plan, banned } = JSON.parse(event.body || "{}");
      const target = store.users.get(String(targetEmail || "").trim().toLowerCase());
      if (!target) return json(404, { error: "Không tìm thấy người dùng." });

      if (action === "set_plan") {
        if (!PLAN_LIMITS[plan]) return json(400, { error: "Gói không hợp lệ." });
        target.plan = plan;
      } else if (action === "toggle_ban") {
        if (target.email === admin.email) return json(400, { error: "Không thể tự khóa Admin." });
        target.banned = Boolean(banned);
      } else {
        return json(400, { error: "Action không hợp lệ." });
      }
      return json(200, { message: "Đã cập nhật thành công." });
    } catch (err) {
      return json(500, { error: "Lỗi quản trị.", detail: err.message });
    }
  }

  return json(405, { error: "Method Not Allowed" });
}