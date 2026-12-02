import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getReportDisplayName } from '@/lib/report-formatting';
import { isUserActiveOrSuspensionExpired } from '@/lib/user-status';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ reportId: string }> }
) {
  try {
    const { reportId } = await params;
    if (!UUID_PATTERN.test(reportId)) {
      return NextResponse.json({ error: 'El reporte solicitado no existe.' }, { status: 404 });
    }

    const now = new Date();
    await prisma.reports.updateMany({
      where: {
        id: reportId,
        status: { in: ['Reportado', 'Confirmado'] },
        expires_at: { lte: now },
      },
      data: { status: 'Expirado', updated_at: now },
    });

    const { userId: clerkId } = await auth();
    const [report, dbUser] = await Promise.all([
      prisma.reports.findUnique({
        where: { id: reportId },
        include: {
          Users: {
            select: {
              first_name: true,
              last_name_paternal: true,
              last_name_maternal: true,
              collaboration_level: true,
              action_points: true,
              UserBadges: {
                where: { is_equipped: true },
                orderBy: { unlocked_at: 'desc' },
                select: {
                  id: true,
                  Badges: {
                    select: {
                      name: true,
                      description: true,
                      icon_url: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      clerkId
        ? prisma.users.findUnique({
            where: { clerk_id: clerkId },
            select: {
              id: true,
              status: true,
              role: true,
              suspended_until: true,
              Authorities: {
                select: { is_verified: true },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    if (!report || report.report_type !== 'CIUDADANO') {
      return NextResponse.json({ error: 'El reporte solicitado no existe.' }, { status: 404 });
    }

    const previousDenuncia = dbUser
      ? await prisma.denuncias.findFirst({
          where: {
            reporter_user_id: dbUser.id,
            reported_report_id: report.id,
          },
          select: { id: true },
        })
      : null;
    const hasReported = previousDenuncia !== null;
    const canReport =
      dbUser !== null &&
      isUserActiveOrSuspensionExpired(dbUser) &&
      dbUser.role === 'CIUDADANO' &&
      report.user_id !== dbUser.id &&
      !hasReported;
    const reportDisabledMessage = hasReported
      ? 'Ya denunciaste este reporte.'
      : !clerkId
        ? 'Inicia sesión para denunciar este reporte.'
        : !dbUser
          ? 'Tu usuario todavía no está sincronizado.'
          : dbUser.role !== 'CIUDADANO'
            ? 'Solo los usuarios ciudadanos pueden denunciar.'
            : !isUserActiveOrSuspensionExpired(dbUser)
              ? 'Tu cuenta no puede denunciar actualmente.'
              : report.user_id === dbUser.id
                ? 'No puedes denunciar tu propio reporte.'
                : null;

    const rating = dbUser
      ? await prisma.reportRatings.findUnique({
          where: {
            report_id_user_id: {
              report_id: report.id,
              user_id: dbUser.id,
            },
          },
          select: { rating_type: true },
        })
      : null;
    const canVote =
      (dbUser !== null && isUserActiveOrSuspensionExpired(dbUser)) &&
      dbUser.role === 'CIUDADANO' &&
      report.status === 'Reportado' &&
      report.expires_at > now;

    const voteDisabledMessage = !clerkId
      ? 'Inicia sesión para votar.'
      : !dbUser
        ? 'Tu usuario todavía no está sincronizado.'
        : dbUser.role !== 'CIUDADANO'
          ? 'Solo los usuarios ciudadanos pueden votar.'
        : !isUserActiveOrSuspensionExpired(dbUser)
          ? 'Tu cuenta no puede votar actualmente.'
          : !canVote
            ? 'Este reporte ya no acepta votos.'
            : null;
    const ratingType = rating?.rating_type.trim().toUpperCase();
    const userVote =
      ratingType === 'POSITIVE' || ratingType === 'NEGATIVE' ? ratingType : null;

    return NextResponse.json(
      {
        id: report.id,
        title: report.title,
        description: report.description,
        streetName: report.street_name,
        status: report.status,
        evidencePhotoUrl: report.evidence_photo_url,
        createdAt: report.created_at.toISOString(),
        expiresAt: report.expires_at.toISOString(),
        authorName: getReportDisplayName(report.Users, 'Usuario desconocido'),
        collaborationLevel: report.Users.collaboration_level,
        actionPoints: report.Users.action_points,
        badges: report.Users.UserBadges.map(({ id, Badges }) => ({
          id,
          name: Badges.name,
          description: Badges.description,
          iconUrl: Badges.icon_url,
        })),
        positiveVotes: report.positive_votes,
        negativeVotes: report.negative_votes,
        userVote,
        canVote,
        voteDisabledMessage,
        canReport,
        hasReported,
        reportDisabledMessage,
        canManageStatus:
          dbUser?.role === 'AUTORIDAD' &&
          dbUser.Authorities?.is_verified === true,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[GET /reports/:reportId] Error fetching report details:', error);
    return NextResponse.json(
      { error: 'No se pudo cargar el detalle del reporte.' },
      { status: 500 }
    );
  }
}
