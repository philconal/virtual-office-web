// Giờ gửi báo cáo buổi sáng và múi giờ của workspace (FR-8.6).
export type Digest = { hour: number; timeZone: string };

export const DIGEST_HOURS = Array.from({ length: 24 }, (_, h) => h);
export const COMMON_ZONES = ["Asia/Ho_Chi_Minh", "Asia/Singapore", "Asia/Tokyo", "Europe/London", "America/New_York", "UTC"];

/**
 * Lỗi của form, null khi hợp lệ. Backend vẫn kiểm tra cuối (chỉ nhận tên vùng IANA nó biết); ở đây chỉ chặn sớm lỗi hay gặp như
 * "+07:00" hay "GMT+7", vì backend từ chối độ lệch giờ (Postgres hiểu theo POSIX, ngược dấu).
 */
export function digestError(d: Digest): string | null {
  if (!Number.isInteger(d.hour) || d.hour < 0 || d.hour > 23) return "Giờ phải từ 0 đến 23";
  const zone = d.timeZone.trim();
  if (!zone) return "Cần nhập múi giờ";
  if (zone.length > 64) return "Múi giờ quá dài";
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(zone) || /^(GMT|UTC)[+-]/i.test(zone))
    return "Múi giờ phải là tên vùng, vd Asia/Ho_Chi_Minh";
  return null;
}
