import { useEffect, useState } from "react";
import {
  createTelegramLinkCode, getTelegramLink, NO_TELEGRAM_BOT, unlinkTelegram, type TelegramLinkCode, type TelegramLinkStatus,
} from "./api";
import { shortTime, telegramStartLink } from "./requirementOwner";

/** Liên kết Telegram của chính owner (FR-9.2); backend chỉ cho owner nên chỉ owner thấy mục này. */
export function TelegramLink() {
  const [status, setStatus] = useState<TelegramLinkStatus | null>(null);
  const [code, setCode] = useState<TelegramLinkCode | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = () => getTelegramLink().then((s) => { setStatus(s); if (s.linked) setCode(null); }, (e) => setError(e.message));
  useEffect(() => { reload(); }, []);
  // Liên kết hoàn tất bên Telegram (/start), trang này không nhận sự kiện đó: hỏi lại định kỳ khi đang có mã còn hạn.
  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      if (Date.parse(code.expiresAt) > Date.now()) reload();
      else {
        setCode(null);
        setError("Mã đã hết hạn, tạo mã mới.");
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [code]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const issue = () => run(async () => setCode(await createTelegramLinkCode()));
  const unlink = () => run(async () => { await unlinkTelegram(); await reload(); });

  if (!status) return error ? <div className="error">{error}</div> : null;
  const noBot = !status.linked && !status.botUsername;
  return (
    <div className="connections">
      <div className="section">Telegram</div>
      {status.linked && (
        <div>Đã liên kết{status.botUsername && <span className="muted"> · @{status.botUsername}</span>}
          {status.linkedAt && <span className="muted"> · {shortTime(status.linkedAt)}</span>}</div>
      )}
      {noBot && <div className="muted">{NO_TELEGRAM_BOT}</div>}
      {code && (
        <div className="invite-link">
          Mở <a href={telegramStartLink(code.botUsername, code.code)} target="_blank" rel="noreferrer">t.me/{code.botUsername}</a> và
          gửi <code>/start {code.code}</code>
          <div className="muted">Mã hết hạn lúc {shortTime(code.expiresAt)}</div>
        </div>
      )}
      {!status.linked && !noBot && (
        <button className="send" disabled={busy} onClick={issue}>{code ? "Tạo mã mới" : "Liên kết Telegram"}</button>
      )}
      {status.linked && <button className="send reject" disabled={busy} onClick={unlink}>Huỷ liên kết</button>}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}
