import { type FormEvent, useEffect, useState } from "react";
import { getDigest, setDigest } from "./api";
import { COMMON_ZONES, DIGEST_HOURS, digestError, type Digest } from "./digestForm";

/** Giờ gửi báo cáo buổi sáng (FR-8.6), chỉ owner: backend trả 403 cho member nên App không hiện form này cho member. */
export function DigestSettings({ workspaceId }: { workspaceId: string }) {
  const [digest, setForm] = useState<Digest | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { getDigest(workspaceId).then(setForm, (e) => setError(e.message)); }, [workspaceId]);

  const change = (d: Digest) => { setForm(d); setSaved(false); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!digest) return;
    const invalid = digestError(digest);
    setError(invalid ?? "");
    if (invalid) return;
    setSending(true);
    try {
      setForm(await setDigest(workspaceId, { hour: digest.hour, timeZone: digest.timeZone.trim() }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="connections" onSubmit={submit}>
      <div className="section">Báo cáo buổi sáng</div>
      {digest && (
        <>
          <select aria-label="Giờ gửi báo cáo" value={digest.hour} onChange={(e) => change({ ...digest, hour: Number(e.target.value) })}>
            {DIGEST_HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
          <input list="digest-zones" placeholder="Múi giờ, vd Asia/Ho_Chi_Minh" aria-label="Múi giờ báo cáo" value={digest.timeZone}
            onChange={(e) => change({ ...digest, timeZone: e.target.value })} required />
          <datalist id="digest-zones">{COMMON_ZONES.map((z) => <option key={z} value={z} />)}</datalist>
        </>
      )}
      {error && <div className="error">{error}</div>}
      {saved && <div className="muted">Đã lưu.</div>}
      {digest && <button className="send" disabled={sending}>Lưu giờ báo cáo</button>}
    </form>
  );
}
