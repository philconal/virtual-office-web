import type { WorkflowStep } from "./api";

/**
 * Bản sao menu bước và giới hạn của backend `workflow/WorkflowSteps.java` (FR-2.1, FR-2.4). Backend chưa có API trả menu,
 * nên đổi giới hạn ở đó thì sửa cả ở đây; lệch nhau cũng không lọt dữ liệu sai vì backend vẫn kiểm lại khi lưu.
 * def = giá trị bộ máy dùng khi bước không ghi tuỳ chọn: web để trống ô (hiện def làm placeholder) thay vì ghi def vào bước,
 * để bước giữ đúng hình dạng mẫu có sẵn và đổi mặc định ở backend thì bước cũ đi theo.
 */
export type Option =
  | { kind: "int"; min: number; max: number; def?: number }
  | { kind: "oneOf"; values: string[]; def: string }
  | { kind: "text"; max: number }
  | { kind: "labels"; maxItems: number; maxLength: number }
  | { kind: "flag" };

const rounds = (def: number): Option => ({ kind: "int", min: 1, max: 10, def });
const hours = (def?: number): Option => ({ kind: "int", min: 1, max: 720, def });
const roles: Option = { kind: "labels", maxItems: 20, maxLength: 40 };

export const MAX_STEPS = 30;

export const COMMON: Record<string, Option> = { needsPerson: { kind: "flag" }, dueInHours: hours() };

export const STEP_TYPES = ["clarify", "meeting", "plan", "approval", "assign", "review", "report"] as const;

export const MENU: Record<string, Record<string, Option>> = {
  clarify: { maxRounds: rounds(5) },
  meeting: { roundsDefault: rounds(3), roundsMax: rounds(6), roles, agendaHint: { kind: "text", max: 500 } },
  plan: { template: { kind: "oneOf", values: ["generic", "software"], def: "generic" } },
  approval: { maxRejections: rounds(3), approvers: { kind: "oneOf", values: ["owners"], def: "owners" } },
  assign: { deadlineHours: hours(24) },
  review: { roles },
  report: {},
};

export const TYPE_LABEL: Record<string, string> = {
  clarify: "Làm rõ yêu cầu", meeting: "Họp nhóm", plan: "Viết plan", approval: "Owner duyệt plan", assign: "Chia việc",
  review: "Kiểm tra kết quả", report: "Báo cáo cuối",
};

export const OPTION_LABEL: Record<string, string> = {
  maxRounds: "Số vòng hỏi tối đa", roundsDefault: "Số vòng họp mặc định", roundsMax: "Số vòng họp tối đa",
  roles: "Vai trò được mời (cách nhau dấu phẩy, trống = cả nhóm)", agendaHint: "Gợi ý chương trình họp", template: "Mẫu plan",
  maxRejections: "Số lần từ chối tối đa", approvers: "Người duyệt", deadlineHours: "Hạn mỗi phần việc (giờ)",
  needsPerson: "Cần người thật mà agent đại diện", dueInHours: "Hạn của bước (giờ)",
};

/** Tuỳ chọn riêng của loại bước trước, rồi tuỳ chọn chung. */
export const optionsOf = (type: string): [string, Option][] => [...Object.entries(MENU[type] ?? {}), ...Object.entries(COMMON)];

/** id bước mới: tên loại, trùng thì thêm -2, -3… (backend cần id duy nhất dạng a-z0-9_-). */
export function newStep(type: string, steps: WorkflowStep[]): WorkflowStep {
  const ids = new Set(steps.map((s) => s.id));
  let id = type;
  for (let n = 2; ids.has(id); n++) id = `${type}-${n}`;
  return { id, type, label: TYPE_LABEL[type] ?? type, options: {} };
}

/** Thêm vào cuối, nhưng trước bước report nếu report đang ở cuối (report phải là bước cuối). */
export function addStep(steps: WorkflowStep[], type: string): WorkflowStep[] {
  const s = newStep(type, steps);
  const at = type !== "report" && steps.at(-1)?.type === "report" ? steps.length - 1 : steps.length;
  return [...steps.slice(0, at), s, ...steps.slice(at)];
}

export const removeStep = (steps: WorkflowStep[], i: number) => steps.filter((_, j) => j !== i);

/** Đổi chỗ bước i với bước kề trên (-1) hoặc dưới (+1); ra ngoài danh sách thì giữ nguyên. */
export function moveStep(steps: WorkflowStep[], i: number, delta: -1 | 1): WorkflowStep[] {
  const j = i + delta;
  if (j < 0 || j >= steps.length) return steps;
  const out = [...steps];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** undefined = bỏ tuỳ chọn khỏi bước (bộ máy dùng mặc định). */
export function setOption(step: WorkflowStep, key: string, value: unknown): WorkflowStep {
  const { [key]: _, ...rest } = step.options;
  return { ...step, options: value === undefined ? rest : { ...rest, [key]: value } };
}

export const parseLabels = (text: string) => text.split(",").map((x) => x.trim()).filter(Boolean);

/** Giá trị số đang dùng: tuỳ chọn đã ghi, không thì mặc định của menu. */
const intValue = (s: WorkflowStep, key: string) => (s.options[key] as number | undefined) ?? (MENU[s.type]?.[key] as { def?: number })?.def;

function checkOption(o: Option, v: unknown): string | null {
  switch (o.kind) {
    case "int": return Number.isInteger(v) && (v as number) >= o.min && (v as number) <= o.max ? null : `cần số nguyên ${o.min}–${o.max}`;
    case "oneOf": return o.values.includes(v as string) ? null : `cần một trong ${o.values.join(", ")}`;
    case "text": return typeof v === "string" && v.length <= o.max ? null : `tối đa ${o.max} ký tự`;
    case "labels": return Array.isArray(v) && v.length <= o.maxItems && v.every((x) => typeof x === "string" && x.trim() && x.length <= o.maxLength)
      ? null : `tối đa ${o.maxItems} nhãn, mỗi nhãn 1–${o.maxLength} ký tự`;
    case "flag": return typeof v === "boolean" ? null : "cần bật hoặc tắt";
  }
}

/**
 * Kiểm ở web những gì ô nhập không tự chặn được (số ngoài khoảng, nhãn trống…), trả lỗi theo chỉ số bước. Luật về thứ tự
 * (approval sau plan, report cuối) để backend kiểm: nó trả 400 kèm stepIndex và web tô đúng bước (serverStepError).
 */
export function validateSteps(steps: WorkflowStep[]): Record<number, string> {
  const e: Record<number, string> = {};
  steps.forEach((s, i) => {
    const label = s.label.trim();
    if (!label || label.length > 80) e[i] = "Nhãn cần 1–80 ký tự";
    for (const [key, v] of Object.entries(s.options)) {
      const o = MENU[s.type]?.[key] ?? COMMON[key];
      const err = o ? checkOption(o, v) : "không dùng cho loại bước này";
      if (err) e[i] ??= `${OPTION_LABEL[key] ?? key}: ${err}`;
    }
    if (s.type === "meeting" && !e[i] && intValue(s, "roundsDefault")! > intValue(s, "roundsMax")!)
      e[i] = "Số vòng họp mặc định không được lớn hơn số vòng tối đa";
  });
  return e;
}

/** Lỗi lưu từ backend `{error, stepIndex, stepId}` → chỉ số bước để tô; lỗi không gắn bước (vd tên) trả null. */
export function serverStepError(body: unknown, steps: WorkflowStep[]): { index: number; message: string } | null {
  const b = body as { error?: string; stepIndex?: number; stepId?: string | null } | null;
  if (!b?.error || typeof b.stepIndex !== "number") return null;
  const index = b.stepIndex >= 0 && b.stepIndex < steps.length ? b.stepIndex : steps.findIndex((s) => s.id === b.stepId);
  return index < 0 ? null : { index, message: b.error };
}
