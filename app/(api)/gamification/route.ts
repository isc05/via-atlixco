import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import type { GamificationProfile } from '@/lib/gamification';

export async function GET() {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json({ error: 'Inicia sesión para consultar tu gamificación.' }, { status: 401 });
    }

    const dbUser = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        id: true,
        status: true,
        role: true,
        action_points: true,
        collaboration_level: true,
        Authorities: { select: { id: true } },
      },
    });

    if (!dbUser) {
      return NextResponse.json(
        { error: 'Usuario no sincronizado en la base de datos.' },
        { status: 404 }
      );
    }
    if (dbUser.role !== 'CIUDADANO' || dbUser.Authorities) {
      return NextResponse.json(
        { error: 'La gamificación solo está disponible para usuarios ciudadanos.' },
        { status: 403 }
      );
    }

    const badges = await prisma.badges.findMany({
      orderBy: [{ required_level: 'asc' }, { required_action_points: 'asc' }, { id: 'asc' }],
      include: {
        UserBadges: {
          where: { user_id: dbUser.id },
          select: { is_equipped: true },
        },
      },
    });

    const profile: GamificationProfile = {
      user: {
        status: dbUser.status,
        role: dbUser.role,
        collaborationLevel: dbUser.collaboration_level,
        actionPoints: dbUser.action_points,
      },
      badges: badges.map(({ UserBadges, ...badge }) => ({
        id: badge.id,
        code: badge.code,
        name: badge.name,
        description: badge.description,
        iconUrl: badge.icon_url,
        requiredLevel: badge.required_level,
        requiredActionPoints: badge.required_action_points,
        unlocked: UserBadges.length > 0,
        equipped: UserBadges[0]?.is_equipped ?? false,
      })),
    };

    return NextResponse.json(profile, { status: 200 });
  } catch (error) {
    console.error('[GET /gamification] Error fetching user gamification:', error);
    return NextResponse.json(
      { error: 'No se pudo consultar la información de gamificación.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json({ error: 'Inicia sesión para equipar insignias.' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'La solicitud no contiene JSON válido.' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'La solicitud de insignia no es válida.' }, { status: 400 });
    }

    const badgeId = (body as Record<string, unknown>).badgeId;
    const isEquipped = (body as Record<string, unknown>).isEquipped;
    if (
      typeof badgeId !== 'number' ||
      !Number.isSafeInteger(badgeId) ||
      typeof isEquipped !== 'boolean'
    ) {
      return NextResponse.json({ error: 'La insignia solicitada no es válida.' }, { status: 400 });
    }

    const dbUser = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        id: true,
        role: true,
        Authorities: { select: { id: true } },
      },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: 'Usuario no sincronizado en la base de datos.' },
        { status: 404 }
      );
    }
    if (dbUser.role !== 'CIUDADANO' || dbUser.Authorities) {
      return NextResponse.json(
        { error: 'La gamificación solo está disponible para usuarios ciudadanos.' },
        { status: 403 }
      );
    }

    const badgeOwnership = await prisma.userBadges.findUnique({
      where: {
        user_id_badge_id: {
          user_id: dbUser.id,
          badge_id: badgeId,
        },
      },
      select: { id: true },
    });
    if (!badgeOwnership) {
      return NextResponse.json(
        { error: 'Solo puedes equipar insignias que ya hayas desbloqueado.' },
        { status: 404 }
      );
    }

    await prisma.userBadges.update({
      where: { id: badgeOwnership.id },
      data: { is_equipped: isEquipped },
    });

    return NextResponse.json({ badgeId, isEquipped }, { status: 200 });
  } catch (error) {
    console.error('[PATCH /gamification] Error updating equipped badge:', error);
    return NextResponse.json(
      { error: 'No se pudo actualizar la insignia equipada.' },
      { status: 500 }
    );
  }
}
