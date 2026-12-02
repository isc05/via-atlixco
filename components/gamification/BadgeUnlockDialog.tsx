"use client";

import { useEffect, useRef } from "react";
import type { GamificationBadge } from "@/lib/gamification";

interface BadgeUnlockDialogProps {
  badge: GamificationBadge | null;
  onClose: () => void;
}

export default function BadgeUnlockDialog({
  badge,
  onClose,
}: BadgeUnlockDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!badge) return;

    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [badge, onClose]);

  if (!badge) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="badge-unlock-title"
      className="fixed inset-0 z-[3000] flex items-center justify-center bg-night-sky/70 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="w-full max-w-sm rounded-3xl border-2 border-olive-seasoning bg-volcano-snow p-6 text-center text-night-sky shadow-2xl">
        <span
          className="material-icons-round text-5xl text-sunday-church"
          aria-hidden="true"
        >
          celebration
        </span>
        {/* Badge images are stored as URLs in the database and may use arbitrary hosts. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={badge.iconUrl}
          alt=""
          aria-hidden="true"
          className="mx-auto my-3 size-28 object-contain"
        />
        <p className="mb-1 mt-0 text-sm font-bold uppercase tracking-wider text-tourist-flower">
          ¡Insignia desbloqueada!
        </p>
        <h2 id="badge-unlock-title" className="m-0 text-2xl font-bold">
          {badge.name}
        </h2>
        <p className="mb-4 mt-2 text-sm">{badge.description}</p>
        <p className="mb-5 mt-0 rounded-xl bg-sunday-church/30 p-3 text-sm font-semibold">
          Nivel {badge.requiredLevel} · {badge.requiredActionPoints} puntos de
          acción
        </p>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="w-full cursor-pointer rounded-full bg-night-sky px-5 py-3 font-semibold text-volcano-snow hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-night-sky"
        >
          Continuar
        </button>
      </section>
    </div>
  );
}
