import { useState } from "react";
import { formatDateTime } from "./portal-views.jsx";

export default function NotificationView(props) {
  const notifications = Array.isArray(props.notifications) ? props.notifications : [];
  const unreadCount = notifications.filter((item) => !item.isRead).length;

  const [unreadOnly, setUnreadOnly] = useState(false);
  const visible = unreadOnly ? notifications.filter(item => !item.isRead) : notifications;

  return (
    <section className="portal-stack">
      <section className="simple-panel">
        <div className="portal-detail-head">
          <div>
            <p className="card-label">알림함</p>
            <h3>승인 및 운영 알림</h3>
          </div>
          <div className="admin-inline-actions">
            <button className="ghost-btn refresh-btn" onClick={props.onRefreshNotifications} type="button">새로고침</button>
            <button className="ghost-btn" disabled={!unreadCount} onClick={props.onMarkAllNotificationsRead} type="button">전체 읽음</button>
            <button className="danger-btn" disabled={!notifications.length} onClick={props.onClearNotifications} type="button">전체 지우기</button>
          </div>
        </div>
        <p className="hint">승인, 결제, 외부 SSH, 자원 변경, 운영 정리 요청 상태를 한곳에서 확인합니다.</p>
        {props.notificationStatus?.message ? <div className={`inline-message ${props.notificationStatus.tone === "error" ? "is-error" : ""}`}>{props.notificationStatus.message}</div> : null}
      </section>

      <div className="qna-board">
        <button className="mini-btn" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(value => !value)} type="button">읽지 않은 알림만 보기</button>
        {visible.length ? visible.map((item) => (
          <article className={`qna-thread notification-thread ${item.isRead ? "is-read" : "is-unread"}`} key={item.id}>
            <div className="qna-thread-head">
              <strong>{item.title || "알림"}</strong>
              <span>{formatDateTime(item.createdAt)}</span>
            </div>
            <div className="qna-post-body">{item.body || "-"}</div>
            {item.type === "cloud_alarm" && <div className="hint">
              <p>{item.metadata?.state === "insufficient data" || item.title?.includes("측정값 부족")
                ? "판단에 필요한 측정값이 부족합니다. 자원 상태와 지표 수집 상태를 확인해 주세요."
                : item.metadata?.state === "ok" || item.title?.includes("조건 해제")
                  ? "알림 조건이 해제되어 정상 상태로 전환되었습니다."
                  : "설정된 임계 조건에 도달했습니다. 대상 자원과 측정 지표를 확인해 주세요."}</p>
              {item.metadata?.alarmId && <p>알림 ID: {item.metadata.alarmId}</p>}
              {item.metadata?.occurredAt && <p>발생 시각: {formatDateTime(item.metadata.occurredAt)}</p>}
            </div>}
            <div className="admin-inline-actions">
              <span className={`status-chip ${item.isRead ? "is-muted" : "is-success"}`}>{item.isRead ? "읽음" : "새 알림"}</span>
              {item.linkSection ? <button className="mini-btn open-btn" onClick={() => props.setSection(item.linkSection === "cloud" ? "terminalCloud" : item.linkSection)} type="button">관련 화면 열기</button> : null}
              {!item.isRead ? <button className="mini-btn read-btn" onClick={() => props.onMarkNotificationRead(item.id)} type="button">읽음 처리</button> : null}
              <button className="mini-btn danger-btn" onClick={() => props.onDeleteNotification(item.id)} type="button">지우기</button>
            </div>
          </article>
        )) : (
          <section className="simple-panel">
            <p className="hint">{unreadOnly ? "읽지 않은 알림이 없습니다." : "아직 도착한 알림이 없습니다."}</p>
          </section>
        )}
      </div>
    </section>
  );
}
