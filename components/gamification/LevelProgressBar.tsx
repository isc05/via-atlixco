import {
  ACTION_POINTS_PER_LEVEL,
  getLevelProgress,
} from '@/lib/gamification';

interface LevelProgressBarProps {
  level: number | null;
  actionPoints: number | null;
}

export default function LevelProgressBar({
  level,
  actionPoints,
}: LevelProgressBarProps) {
  const hasProgress = level !== null && actionPoints !== null;
  const pointsIntoLevel = hasProgress ? getLevelProgress(actionPoints).pointsIntoLevel : 0;
  const progress = (pointsIntoLevel / ACTION_POINTS_PER_LEVEL) * 100;

  return (
    <div className="flex w-full items-center gap-3">
      <div
        role="img"
        aria-label={hasProgress ? `Nivel ${level}` : 'Nivel no disponible'}
        className="grid size-9 shrink-0 rotate-45 place-items-center rounded-lg border-2 border-olive-seasoning bg-sunday-church text-night-sky"
      >
        <span className="-rotate-45 font-bold leading-none">
          {hasProgress ? level : '--'}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div
          className="relative h-5 w-full overflow-hidden rounded-full bg-volcano-snow"
          role="progressbar"
          aria-label={hasProgress ? `Progreso del nivel ${level}` : 'Progreso de nivel'}
          aria-valuemin={0}
          aria-valuemax={ACTION_POINTS_PER_LEVEL}
          aria-valuenow={hasProgress ? pointsIntoLevel : 0}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-tourist-flower transition-[width]"
            style={{ width: `${progress}%` }}
          />
          <span className="relative z-10 flex h-full items-center justify-center text-xs font-semibold text-night-sky">
            {hasProgress
              ? `${pointsIntoLevel}/${ACTION_POINTS_PER_LEVEL}`
              : `--/${ACTION_POINTS_PER_LEVEL}`}
          </span>
        </div>
      </div>
    </div>
  );
}