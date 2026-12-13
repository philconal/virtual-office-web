import { personBadge, type Person } from "./people";

// nhãn chữ luôn đi kèm chấm màu: không dựa vào màu để phân biệt trạng thái
export function PersonBadge({ person }: { person: Person }) {
  const { label, color } = personBadge(person.availability, person.until, new Date());
  return <span className="person"><span className="dot" style={{ background: color }} aria-hidden="true" /> {label}</span>;
}
