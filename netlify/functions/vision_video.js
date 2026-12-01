import { store, PLAN_LIMITS, getAuthUser, encryptAES256, json } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "Method Not Allowed" });

  const user = getAuthUser(event);
  if (!user) return json(401, { error: "Vui lòng đăng nhập để sử dụng AI." });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(500, { error: "Thiếu GEMINI_API_KEY trên máy chủ." });

  try {
    const body = JSON.parse(event.body || "{}");
    const topic = String(body.topic || "").trim();
    const platform = String(body.platform || "TikTok").trim();
    const animStyle = String(body.animStyle || "Ken Burns + Hạt chuyển động").trim();
    const imageBase64 = String(body.imageBase64 || "").trim();
    const imageMimeType = String(body.imageMimeType || "image/jpeg").trim();

    const planRule = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
    if (user.usageCount >= planRule.dailyQuota) {
      return json(429, { error: `Đã đạt giới hạn ${planRule.dailyQuota} lượt/ngày.` });
    }

    const requestedCount = Number(body.count || 3);
    const count = Math.max(1, Math.min(requestedCount, planRule.maxVideos));

    const parts = [
      {
        text: `
Bạn là hệ thống AI chuyên gia làm video đạt xu hướng, kiểm tra & nâng cấp hình ảnh/video, và tạo hoạt hình tự động trên ${platform}.
Chủ đề người dùng nhập: "${topic || "Tự động phân tích từ ảnh và tạo chuỗi video đạt xu hướng"}"
Phong cách chuyển động hoạt hình được chọn: "${animStyle}"
Số lượng kịch bản/video cần tạo: ${count}

Nhiệm vụ của bạn:
1. Nếu có ảnh đính kèm: kiểm tra bố cục, ánh sáng, độ nét, màu sắc, điểm mạnh/yếu của ảnh và hướng dẫn cách biến ảnh thành ảnh/video đẹp, thu hút người xem hơn.
2. Tạo ${count} ý tưởng video đạt xu hướng giúp tăng tương tác (like, comment, share, lưu) và tăng lượt theo dõi (follow/subscribe) trên ${platform}.
3. Thiết kế thông số chuyển động hoạt hình tự động cho từng video (kiểu chuyển động camera, nhịp chuyển cảnh, chữ chạy/nhấn nhịp, hiệu ứng nền).

Trả về JSON thuần túy theo cấu trúc:
{
  "image_audit": {
    "has_image": true/false,
    "quality_score": "Điểm /10",
    "inspection_notes": "Nhận xét chi tiết bức ảnh đã tải lên",
    "enhancement_tips": "Cách chỉnh màu, bố cục, ánh sáng để ảnh và video đẹp hơn"
  },
  "videos": [
    {
      "title": "Tiêu đề bắt trend",
      "trend_reason": "Vì sao ý tưởng này dễ đạt xu hướng",
      "hook_3s": "3 giây đầu giữ chân người xem",
      "script": "Lời thoại / kịch bản hoàn chỉnh",
      "engagement_booster": "Cách kích thích bình luận, chia sẻ và bấm theo dõi",
      "animation_config": {
        "motion_type": "zoom_in | pan_left_right | float_pulse",
        "speed": 1.2,
        "overlay_text": "Dòng chữ ngắn nổi bật trên khung hình",
        "particle_effect": "sparkles | bubbles | none"
      }
    }
  ]
}
`.trim()
      }
    ];

    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: imageMimeType,
          data: imageBase64
        }
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    if (!response.ok) {
      const errDetail = await response.text();
      return json(502, { error: "Lỗi gọi AI Engine.", detail: errDetail });
    }

    const aiJson = await response.json();
    const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(rawText);

    user.usageCount += 1;
    const encryptedRecord = encryptAES256(
      JSON.stringify({ platform, topic, hasImage: Boolean(imageBase64), ts: Date.now() })
    );

    store.logs.unshift({
      time: new Date().toISOString(),
      type: "TREND_VIDEO_ANIMATION",
      userEmail: user.email,
      encryptedDetail: encryptedRecord
    });

    return json(200, {
      image_audit: parsed.image_audit || null,
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      encryptedRecord,
      usageCount: user.usageCount
    });
  } catch (err) {
    return json(500, { error: "Lỗi xử lý AI Video & Hoạt hình.", detail: err.message });
  }
}