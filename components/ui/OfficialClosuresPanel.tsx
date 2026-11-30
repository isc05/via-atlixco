'use client';

interface OfficialClosureSummary {
  id: string;
  folio: string | null;
  streetName: string;
  betweenStreet1: string | null;
  betweenStreet2: string | null;
  category: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  impactLevel: string;
  alternativeRoute: string | null;
  affectedTransport: string | null;
  status: string;
}

interface OfficialClosuresPanelProps {
  isOpen: boolean;
  canScheduleClosures: boolean;
  closures: OfficialClosureSummary[];
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onSchedule: () => void;
}

function formatLocalDateTime(value: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(value));
}

export default function OfficialClosuresPanel({
  isOpen,
  canScheduleClosures,
  closures,
  isLoading,
  error,
  onClose,
  onSchedule,
}: OfficialClosuresPanelProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-1200 flex items-center justify-center bg-night-sky/60 p-3 sm:p-5"
      onClick={onClose}
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="official-closures-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-2 border-olive-seasoning bg-volcano-snow text-night-sky shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 bg-night-sky px-5 py-4 text-volcano-snow">
          <div>
            <h2 id="official-closures-title" className="m-0 text-xl font-bold">
              Cierres oficiales
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cierres oficiales"
            className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-volcano-snow/15"
          >
            <span className="material-icons-round" aria-hidden="true">close</span>
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {isLoading ? (
            <p role="status" className="m-0 p-4 text-center">
              Cargando cierres oficiales...
            </p>
          ) : error ? (
            <p role="alert" className="m-0 rounded-xl bg-enphasis-red/10 p-4 text-sm text-enphasis-red">
              {error}
            </p>
          ) : closures.length === 0 ? (
            <p className="m-0 rounded-xl border border-olive-seasoning bg-white/70 p-4 text-sm">
              Aún no has programado cierres oficiales.
            </p>
          ) : (
            closures.map((closure) => (
              <article
                key={closure.id}
                className="rounded-xl border border-olive-seasoning bg-white/70 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="m-0 font-bold text-enphasis-red">{closure.category}</h3>
                    <p className="m-0 mt-1 text-xs font-semibold">
                      Folio: {closure.folio ?? 'Sin folio'}
                    </p>
                  </div>
                  <span className="rounded-full bg-sunday-church px-3 py-1 text-xs font-bold">
                    {closure.status}
                  </span>
                </div>
                <p className="mb-0 mt-3 text-sm font-semibold">{closure.streetName}</p>
                {(closure.betweenStreet1 || closure.betweenStreet2) && (
                  <p className="m-0 text-xs">
                    Entre {closure.betweenStreet1 ?? '—'} y {closure.betweenStreet2 ?? '—'}
                  </p>
                )}
                <dl className="mb-0 mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="font-bold">Inicio</dt>
                    <dd className="m-0">{formatLocalDateTime(closure.scheduledStartAt)}</dd>
                  </div>
                  <div>
                    <dt className="font-bold">Reapertura</dt>
                    <dd className="m-0">{formatLocalDateTime(closure.scheduledEndAt)}</dd>
                  </div>
                  <div>
                    <dt className="font-bold">Impacto</dt>
                    <dd className="m-0">{closure.impactLevel}</dd>
                  </div>
                  <div>
                    <dt className="font-bold">Desvío</dt>
                    <dd className="m-0">{closure.alternativeRoute ?? 'Ninguna'}</dd>
                  </div>
                  <div>
                    <dt className="font-bold">Rutas afectadas</dt>
                    <dd className="m-0">{closure.affectedTransport ?? 'Ninguna'}</dd>
                  </div>
                </dl>
              </article>
            ))
          )}
        </div>

        <footer className="flex shrink-0 justify-end border-t border-olive-seasoning p-4">
          {canScheduleClosures && (
            <button
              type="button"
              onClick={onSchedule}
              className="flex cursor-pointer items-center gap-2 rounded-full border-2 border-volcano-snow bg-enphasis-red px-5 py-2 text-sm font-bold text-volcano-snow shadow-md hover:opacity-90"
            >
              <span className="material-icons-round text-xl" aria-hidden="true">
                add_road
              </span>
              Notificar
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
