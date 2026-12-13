import { expect, test } from "vitest";
import { COMMON_ZONES, DIGEST_HOURS, digestError } from "./digestForm";

test("hours 0 to 23 and the common zones are all valid", () => {
  expect(DIGEST_HOURS).toHaveLength(24);
  expect(DIGEST_HOURS[0]).toBe(0);
  expect(DIGEST_HOURS.at(-1)).toBe(23);
  for (const timeZone of COMMON_ZONES) expect(digestError({ hour: 8, timeZone })).toBeNull();
  expect(digestError({ hour: 0, timeZone: "America/Argentina/Buenos_Aires" })).toBeNull();
  expect(digestError({ hour: 23, timeZone: "  Asia/Tokyo  " })).toBeNull();
});

test("rejects hours out of range and non-integer", () => {
  for (const hour of [-1, 24, 7.5, NaN]) expect(digestError({ hour, timeZone: "UTC" })).toBe("Giờ phải từ 0 đến 23");
});

test("rejects empty, too long and offset-style zones", () => {
  expect(digestError({ hour: 8, timeZone: "  " })).toBe("Cần nhập múi giờ");
  expect(digestError({ hour: 8, timeZone: "A/" + "b".repeat(70) })).toBe("Múi giờ quá dài");
  for (const timeZone of ["+07:00", "GMT+7", "UTC-5", "Asia/Ho Chi Minh", "Asia//Tokyo"])
    expect(digestError({ hour: 8, timeZone })).toBe("Múi giờ phải là tên vùng, vd Asia/Ho_Chi_Minh");
});
