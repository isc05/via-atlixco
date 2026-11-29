export const ACTION_POINTS_PER_LEVEL = 100;

export interface GamificationBadge {
  id: number;
  code: string;
  name: string;
  description: string;
  iconUrl: string;
  requiredLevel: number;
  requiredActionPoints: number;
  unlocked: boolean;
  equipped: boolean;
}

export interface GamificationProfile {
  user: {
    status: string;
    role: string;
    collaborationLevel: number;
    actionPoints: number;
  };
  badges: GamificationBadge[];
}

export function getLevelProgress(actionPoints: number) {
  const pointsIntoLevel = Math.max(0, actionPoints) % ACTION_POINTS_PER_LEVEL;
  return { pointsIntoLevel };
}
