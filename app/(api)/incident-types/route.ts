import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { OFFICIAL_CLOSURE_CATEGORIES } from '@/lib/official-closure-language';

/**
 * GET /incident-types
 * Retrieves the active closure categories available to the requested audience.
 */
export async function GET(request: Request) {
  try {
    const audience = new URL(request.url).searchParams.get('for');
    const isAuthorityAudience = audience === 'authority';
    const availableFor =
      isAuthorityAudience
        ? ['AUTORIDAD', 'AMBOS']
        : ['CIUDADANO', 'AMBOS'];
    const incidentTypes = await prisma.incidentTypes.findMany({
      where: {
        available_for: {
          in: availableFor,
        },
        ...(isAuthorityAudience && {
          code: { in: Object.keys(OFFICIAL_CLOSURE_CATEGORIES) },
        }),
      },
      orderBy: {
        id: 'asc',
      },
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        default_duration_hours: true,
      },
    });

    return NextResponse.json(incidentTypes, { status: 200 });
  } catch (error) {
    console.error('[GET /incident-types] Error fetching catalog:', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el catálogo de categorías de cierre.' },
      { status: 500 }
    );
  }
}