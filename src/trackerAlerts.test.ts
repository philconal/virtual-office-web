import { expect, test } from "vitest";
import { decisionText, sortAlerts, type TrackerAlert } from "./trackerAlerts";

const alert = (id: string, openedAt: string, resolvedAt: string | null = null): TrackerAlert =>
  ({ id, partId: null, kind: "part_overdue", label: "Phần việc quá hạn", detail: "", decision: null, openedAt, resolvedAt });

test("open alerts first, newest first within each group", () => {
  const list = [
    alert("closed-new", "2026-12-13T05:00:00Z", "2026-12-13T06:00:00Z"),
    alert("open-old", "2026-12-13T01:00:00Z"),
    alert("closed-old", "2026-12-13T02:00:00Z", "2026-12-13T03:00:00Z"),
    alert("open-new", "2026-12-13T04:00:00Z"),
  ];
  expect(sortAlerts(list).map((a) => a.id)).toEqual(["open-new", "open-old", "closed-new", "closed-old"]);
  expect(list[0].id).toBe("closed-new");
});

test("leader decision as a short line", () => {
  expect(decisionText(null)).toBeNull();
  expect(decisionText({ action: "wait", reason: "sắp xong", applied: true })).toBe("Leader: chờ thêm · sắp xong");
  expect(decisionText({ action: "reassign", agent: "qa", reason: "dev bận", applied: true })).toBe("Leader: giao lại cho qa · dev bận");
  expect(decisionText({ action: "reassign", agent: "ghost", reason: "", applied: false })).toBe("Leader: giao lại cho ghost (chưa thực hiện được)");
  expect(decisionText({ action: "invalid", reason: "thiếu action" })).toBe("Leader: quyết định không hợp lệ · thiếu action");
  expect(decisionText({ action: "escalate", reason: "x", applied: true })).toBe("Leader: escalate · x");
});
