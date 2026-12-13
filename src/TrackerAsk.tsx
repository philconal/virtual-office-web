import { type FormEvent, useState } from "react";
import { sendTask } from "./api";
import { TRACKER } from "./officeState";

/**
 * Hỏi Tracker về tiến độ (FR-8.5 web): câu hỏi là một task thường của agent tracker, nên mở AgentPanel của tracker để xem
 * task đang chạy và câu trả lời (AGENT_MESSAGE) như mọi agent khác.
 */
export function TrackerAsk({ onAsked }: { onAsked: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError("");
    try {
      await sendTask(TRACKER, text.trim());
      setText("");
      onAsked();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="connections" onSubmit={submit}>
      <div className="section">Hỏi Tracker</div>
      <input placeholder="vd: nhóm A đang ở đâu?" aria-label="Hỏi Tracker" maxLength={4000} value={text}
        onChange={(e) => setText(e.target.value)} required />
      {error && <div className="error">{error}</div>}
      <button className="send" disabled={sending || !text.trim()}>Hỏi</button>
    </form>
  );
}
