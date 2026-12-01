import { store, PLAN_LIMITS, getAuthUser, encryptAES256, json } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "Method Not Allowed" });
  const user = getAuthUser(event);
  if (!user) return json(401, { error: "Vui lòng đăng nhập." });

  try {
    const { targetPlan } = JSON.parse(event.body || "{}");
    if (!PLAN_LIMITS[targetPlan]) return json(400, { error: "Gói không hợp lệ." });

    user.plan = targetPlan;
    store.logs.unshift({
      time: new Date().toISOString(),
      type: "PLAN_CHANGE",
      userEmail: user.email,
      encryptedDetail: encryptAES256(`Switched plan to ${targetPlan}`)
    });

    return json(200, {
      message: `Đã chuyển sang gói ${PLAN_LIMITS[targetPlan].label}.`,
      user: { id: user.id, email: user.email, name: user.name, plan: user.plan, role: user.role, usageCount: user.usageCount }
    });
  } catch (err) {
    return json(500, { error: "Lỗi cập nhật gói.", detail: err.message });
  }
}