import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@/lib/generated/prisma';
import { prisma } from '@/lib/prisma';
import { isUserActiveOrSuspensionExpired } from '@/lib/user-status';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type VoteType = 'POSITIVE' | 'NEGATIVE';

function isVoteType(value: unknown): value is VoteType {
  return value === 'POSITIVE' || value === 'NEGATIVE';
}

function getCurrentVote(value: string | undefined): VoteType | null {
  const normalized = value?.trim().toUpperCase();
  return normalized === 'POSITIVE' || normalized === 'NEGATIVE' ? normalized : null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ reportId: string }> }
) {
  try {
    const { reportId } = await params;
    if (!UUID_PATTERN.test(reportId)) {
      return NextResponse.json({ error: 'El identificador del reporte no es válido.' }, { status: 400 });
    }

    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión para votar en un reporte.' },
        { status: 401 }
      );
    }

    const dbUser = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: { id: true, status: true, role: true, suspended_until: true },
    });
    if (!dbUser) {
      return NextResponse.json(
        { error: 'Tu usuario todavía no está sincronizado.' },
        { status: 404 }
      );
    }
    if (!isUserActiveOrSuspensionExpired(dbUser)) {
      return NextResponse.json(
        { error: 'Tu cuenta no puede votar actualmente.' },
        { status: 403 }
      );
    }
    if (dbUser.role !== 'CIUDADANO') {
      return NextResponse.json(
        { error: 'Solo los usuarios ciudadanos pueden votar.' },
        { status: 403 }
      );
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: 'El cuerpo de la solicitud no es válido.' }, { status: 400 });
    }

    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('ratingType' in payload) ||
      !isVoteType(payload.ratingType) ||
      !('userLatitude' in payload) ||
      typeof payload.userLatitude !== 'number' ||
      !Number.isFinite(payload.userLatitude) ||
      payload.userLatitude < -90 ||
      payload.userLatitude > 90 ||
      !('userLongitude' in payload) ||
      typeof payload.userLongitude !== 'number' ||
      !Number.isFinite(payload.userLongitude) ||
      payload.userLongitude < -180 ||
      payload.userLongitude > 180
    ) {
      return NextResponse.json(
        { error: 'El voto y la ubicación GPS deben ser válidos.' },
        { status: 400 }
      );
    }

    const ratingType = payload.ratingType;
    const userLatitude = payload.userLatitude;
    const userLongitude = payload.userLongitude;
    const result = await prisma.$transaction(
      async (tx) => {
        const report = await tx.reports.findUnique({
          where: { id: reportId },
          select: {
            report_type: true,
            status: true,
            expires_at: true,
            latitude: true,
            longitude: true,
            positive_votes: true,
            negative_votes: true,
          },
        });

        if (!report || report.report_type !== 'CIUDADANO') {
          return { kind: 'not-found' as const };
        }
        if (report.status !== 'Reportado' || report.expires_at <= new Date()) {
          return { kind: 'closed' as const };
        }

        const [distanceResult] = await tx.$queryRaw<
          Array<{ distancia: number | null }>
        >`
          SELECT [geo].[fn_DistanciaMetros](
            ${report.latitude},
            ${report.longitude},
            ${userLatitude},
            ${userLongitude}
          ) AS distancia
        `;

        if (distanceResult?.distancia == null || !Number.isFinite(distanceResult.distancia)) {
          throw new Error('La función geo.fn_DistanciaMetros no devolvió una distancia válida.');
        }
        if (distanceResult.distancia > 50) {
          return { kind: 'too-far' as const };
        }

        const uniqueRating = {
          report_id_user_id: {
            report_id: reportId,
            user_id: dbUser.id,
          },
        };
        const previousRating = await tx.reportRatings.findUnique({
          where: uniqueRating,
          select: { rating_type: true },
        });
        const previousVote = getCurrentVote(previousRating?.rating_type);

        if (previousVote === ratingType) {
          return {
            kind: 'success' as const,
            positiveVotes: report.positive_votes,
            negativeVotes: report.negative_votes,
            userVote: ratingType,
            status: report.status,
          };
        }

        await tx.reportRatings.upsert({
          where: uniqueRating,
          create: {
            report_id: reportId,
            user_id: dbUser.id,
            rating_type: ratingType,
            user_latitude: userLatitude,
            user_longitude: userLongitude,
          },
          update: {
            rating_type: ratingType,
            user_latitude: userLatitude,
            user_longitude: userLongitude,
          },
        });

        const positiveVotes =
          report.positive_votes +
          Number(ratingType === 'POSITIVE') -
          Number(previousVote === 'POSITIVE');
        const negativeVotes =
          report.negative_votes +
          Number(ratingType === 'NEGATIVE') -
          Number(previousVote === 'NEGATIVE');
        await tx.reports.update({
          where: { id: reportId },
          data: { positive_votes: positiveVotes, negative_votes: negativeVotes },
        });
        const updatedReport = await tx.reports.findUnique({
          where: { id: reportId },
          select: {
            positive_votes: true,
            negative_votes: true,
            status: true,
          },
        });
        if (!updatedReport) {
          throw new Error('No se pudo consultar el reporte después de actualizar sus votos.');
        }

        return {
          kind: 'success' as const,
          positiveVotes: updatedReport.positive_votes,
          negativeVotes: updatedReport.negative_votes,
          userVote: ratingType,
          status: updatedReport.status,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    if (result.kind === 'not-found') {
      return NextResponse.json({ error: 'El reporte solicitado no existe.' }, { status: 404 });
    }
    if (result.kind === 'closed') {
      return NextResponse.json(
        { error: 'Este reporte ya no acepta votos.' },
        { status: 409 }
      );
    }
    if (result.kind === 'too-far') {
      return NextResponse.json(
        { error: 'Debes estar a 50 m o menos del incidente para valorar este reporte.' },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        positiveVotes: result.positiveVotes,
        negativeVotes: result.negativeVotes,
        userVote: result.userVote,
        status: result.status,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[POST /reports/:reportId/ratings] Error updating report vote:', error);
    return NextResponse.json(
      { error: 'No se pudo registrar el voto.' },
      { status: 500 }
    );
  }
}
