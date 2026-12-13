import { type FormEvent, useEffect, useState } from "react";
import { answerRequirement, getRequirement, getRequirementMessages, type Requirement, type RequirementMessage } from "./api";
import { groupMessages, kindLabel, ownerWait, shortTime } from "./requirementOwner";

/**
 * Hội thoại owner ↔ leader (FR-3.4). Sự kiện WebSocket không mang nội dung tin nên tải lại theo tick, và theo updatedAt để thấy
 * ngay dòng quyết định vừa ghi khi owner duyệt plan trên trang này. Chỉ owner trả lời được (backend 403 với member).
 */
export function Conversation({ requirement, owner, tick, onChanged }: {
  requirement: Requirement; owner: boolean; tick: number; onChanged: (r: Requirement) => void;
}) {
  const [messages, setMessages] = useState<RequirementMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const { id, updatedAt } = requirement;

  useEffect(() => {
    let live = true;
    getRequirementMessages(id).then((m) => live && setMessages(m), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [id, tick, updatedAt]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      setMessages(await answerRequirement(id, text.trim()));
      setText("");
      onChanged(await getRequirement(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="section">Hội thoại với leader</div>
      {messages.length === 0 && <div className="muted">Chưa có tin nào.</div>}
      <div className="chat">
        {groupMessages(messages).map((g) => (
          <div key={g.messages[0].id} className={`chat-group ${g.side}`}>
            <div className="muted">{g.author}</div>
            {g.messages.map((m) => (
              <div key={m.id} className={`entry ${g.side === "owner" ? "user" : "agent"}`}>
                <div className="kind">{kindLabel(m.kind)} · {shortTime(m.createdAt)}</div>
                {m.text}
              </div>
            ))}
          </div>
        ))}
      </div>
      {owner && ownerWait(requirement) === "answer" && (
        <form className="connections" onSubmit={submit}>
          <textarea rows={3} placeholder="Trả lời câu hỏi của leader" aria-label="Trả lời leader" maxLength={4000} value={text}
            onChange={(e) => setText(e.target.value)} required />
          <button className="send" disabled={sending || !text.trim()}>Gửi trả lời</button>
        </form>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </>
  );
}
