import { useEffect, useState } from "react";
import { consentStartUrl, peekConsent, type ConsentAction, type ConsentPeek } from "./api";
import { CONSENT_LABEL, CONSENT_OK, consentResultMessage } from "./people";

const ACTION_LABEL: Record<ConsentAction, string> = {
  accept: "Đăng nhập Microsoft để đồng ý", pause: "Tạm dừng", resume: "Tiếp tục", revoke: "Rút lại đồng ý",
};

export function Consent({ token, result }: { token: string; result: string | null }) {
  const [peek, setPeek] = useState<ConsentPeek | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { peekConsent(token).then(setPeek, (e) => setError(e.message)); }, [token]);

  return (
    <div className="app">
      <div className="hud login consent">
        <div className="title">Chia sẻ trạng thái Microsoft 365</div>
        {result && (
          <div className={CONSENT_OK.includes(result) ? "" : "error"} role={CONSENT_OK.includes(result) ? "status" : "alert"}>
            {consentResultMessage(result)}
          </div>
        )}
        {!peek && !error && <div className="muted">Đang tải…</div>}
        {error && <div className="error" role="alert">{error}</div>}
        {peek && (
          <>
            <div>
              Chào <b>{peek.personName}</b>, workspace <b>{peek.workspaceName}</b> muốn hiện trạng thái của bạn trên agent <b>{peek.agentName}</b>.
            </div>
            <div className="section">Sẽ đọc</div>
            <ul>{peek.reads.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className="section">Không bao giờ đọc</div>
            <ul>{peek.neverReads.map((r) => <li key={r}>{r}</li>)}</ul>
            <div>Trạng thái hiện tại: <b>{CONSENT_LABEL[peek.consent]}</b></div>
            {peek.actions.map((a) => (
              <a key={a} className={`send ${a === "revoke" ? "reject" : ""}`} href={consentStartUrl(token, a)}>{ACTION_LABEL[a]}</a>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
