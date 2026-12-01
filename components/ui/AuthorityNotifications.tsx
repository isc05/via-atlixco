'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface AuthorityNotification {
  id: string;
  reportId: string;
  title: string;
  streetName: string | null;
  isRead: boolean;
  createdAt: string;
  positiveVotes: number;
  negativeVotes: number;
}

interface NotificationsResponse {
  unreadCount: number;
  notifications: AuthorityNotification[];
  error?: string;
}

interface AuthorityNotificationsProps {
  onSelectReport: (reportId: string) => void;
}

const REFRESH_INTERVAL_MS = 5000;

function formatCreatedAt(value: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value));
}

export default function AuthorityNotifications({
  onSelectReport,
}: AuthorityNotificationsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AuthorityNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingNotificationId, setLoadingNotificationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestController = useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    if (requestController.current) return;

    const controller = new AbortController();
    requestController.current = controller;

    try {
      const response = await fetch('/authority-notifications', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const result = (await response.json()) as NotificationsResponse;
      if (!response.ok) {
        throw new Error(result.error ?? 'No se pudieron cargar las notificaciones.');
      }

      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
      setError(null);
    } catch (loadError) {
      if (!controller.signal.aborted) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'No se pudieron cargar las notificaciones.'
        );
      }
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
      if (requestController.current === controller) {
        requestController.current = null;
      }
    }
  }, []);

  useEffect(() => {
    const initialLoadId = window.setTimeout(
      () => void loadNotifications(),
      0
    );
    const intervalId = window.setInterval(
      () => void loadNotifications(),
      REFRESH_INTERVAL_MS
    );

    return () => {
      window.clearTimeout(initialLoadId);
      window.clearInterval(intervalId);
      requestController.current?.abort();
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen]);

  const selectNotification = async (notification: AuthorityNotification) => {
    setLoadingNotificationId(notification.id);
    setError(null);

    try {
      if (!notification.isRead) {
        const response = await fetch(
          `/authority-notifications/${encodeURIComponent(notification.id)}/read`,
          { method: 'PATCH' }
        );
        const result = (await response.json()) as { error?: string };
        if (!response.ok) {
          throw new Error(result.error ?? 'No se pudo abrir la notificación.');
        }

        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, isRead: true } : item
          )
        );
        setUnreadCount((current) => Math.max(0, current - 1));
      }

      setIsOpen(false);
      onSelectReport(notification.reportId);
    } catch (selectError) {
      setError(
        selectError instanceof Error
          ? selectError.message
          : 'No se pudo abrir la notificación.'
      );
    } finally {
      setLoadingNotificationId(null);
    }
  };

  return (
    <>
      <div className="absolute left-4 top-25 z-10">
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            void loadNotifications();
          }}
          aria-label={
            unreadCount > 0
              ? `Abrir notificaciones. ${unreadCount} reportes nuevos`
              : 'Abrir notificaciones de reportes'
          }
          aria-expanded={isOpen}
          className="relative flex cursor-pointer rounded-md bg-night-sky p-2 text-volcano-snow shadow-md"
        >
          <span className="material-icons-round text-3xl leading-none" aria-hidden="true">
            notifications
          </span>
          {unreadCount > 0 && (
            <span className="absolute -right-2 -top-2 grid min-h-6 min-w-6 place-items-center rounded-full border-2 border-volcano-snow bg-enphasis-red px-1 text-xs font-bold text-volcano-snow">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {isOpen && (
        <div
          className="fixed inset-0 z-1200 flex items-center justify-center bg-night-sky/60 p-3 sm:p-5"
          onClick={() => setIsOpen(false)}
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="authority-notifications-title"
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border-2 border-olive-seasoning bg-volcano-snow text-night-sky shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between gap-3 bg-night-sky px-5 py-4 text-volcano-snow">
              <div>
                <h2 id="authority-notifications-title" className="m-0 text-xl font-bold">
                  Reportes ciudadanos
                </h2>
                <p className="m-0 mt-1 text-xs text-volcano-snow/80">
                  {unreadCount} {unreadCount === 1 ? 'reporte nuevo' : 'reportes nuevos'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar notificaciones"
                className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-volcano-snow/15"
              >
                <span className="material-icons-round" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              {error && (
                <p
                  role="alert"
                  className="m-0 rounded-xl bg-enphasis-red/10 p-3 text-sm text-enphasis-red"
                >
                  {error}
                </p>
              )}
              {isLoading ? (
                <p role="status" className="m-0 p-4 text-center">
                  Cargando reportes nuevos...
                </p>
              ) : notifications.length === 0 ? (
                <p className="m-0 rounded-xl border border-olive-seasoning bg-white/70 p-4 text-sm">
                  No hay reportes ciudadanos pendientes de revisión.
                </p>
              ) : (
                notifications.map((notification) => (
                  <button
                    key={notification.id}
                    type="button"
                    disabled={loadingNotificationId !== null}
                    onClick={() => void selectNotification(notification)}
                    className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-olive-seasoning bg-white/70 p-4 text-left transition hover:bg-sunday-church/20 focus-visible:outline-2 focus-visible:outline-night-sky disabled:cursor-wait disabled:opacity-70"
                  >
                    <span
                      className={`material-icons-round mt-0.5 text-2xl ${
                        notification.isRead ? 'text-night-sky/50' : 'text-enphasis-red'
                      }`}
                      aria-hidden="true"
                    >
                      {loadingNotificationId === notification.id
                        ? 'hourglass_top'
                        : notification.isRead
                          ? 'mark_email_read'
                          : 'mark_email_unread'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-enphasis-red">
                          {notification.title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            notification.isRead
                              ? 'bg-night-sky/10 text-night-sky/70'
                              : 'bg-sunday-church text-night-sky'
                          }`}
                        >
                          {notification.isRead ? 'Revisado' : 'Nuevo'}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm">
                        {notification.streetName ?? 'Ubicación sin nombre de calle'}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-night-sky/70">
                        <span>{formatCreatedAt(notification.createdAt)}</span>
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-0.5">
                            <span className="material-icons-round text-sm" aria-hidden="true">
                              thumb_up
                            </span>
                            {notification.positiveVotes}
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <span className="material-icons-round text-sm" aria-hidden="true">
                              thumb_down
                            </span>
                            {notification.negativeVotes}
                          </span>
                        </span>
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
