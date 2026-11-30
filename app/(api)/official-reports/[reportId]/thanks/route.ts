import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@/lib/generated/prisma';
import { prisma } from '@/lib/prisma';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface NewlyUnlockedBadge {
  id: number;
  name: string;
  description: string;
  iconUrl: string;
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ reportId: string }> }
) {
  try {
    const { reportId } = await params;
    if (!UUID_PATTERN.test(reportId)) {
      return NextResponse.json(
        { error: 'El identificador del cierre oficial no es válido.' },
        { status: 400 }
      );
    }

    const { userId: clerkId } = await auth();
    if (!clerkId) {
      return NextResponse.json(
        { error: 'Inicia sesión como ciudadano para agradecer a la autoridad.' },
        { status: 401 }
      );
    }

    const user = await prisma.users.findUnique({
      where: { clerk_id: clerkId },
      select: {
        id: true,
        role: true,
        status: true,
        Authorities: { select: { id: true } },
      },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'Tu usuario todavía no está sincronizado.' },
        { status: 404 }
      );
    }
    if (user.role !== 'CIUDADANO' || user.Authorities) {
      return NextResponse.json(
        { error: 'Solo los usuarios ciudadanos pueden agradecer a la autoridad.' },
        { status: 403 }
      );
    }
    if (user.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Tu cuenta no puede agradecer actualmente.' },
        { status: 403 }
      );
    }

    let result:
      | { kind: 'not-found' }
      | { kind: 'closed' }
      | {
          kind: 'success';
          thanksCount: number;
          actionPoints: number;
          collaborationLevel: number;
          hasThanked: true;
          newlyUnlockedBadges: NewlyUnlockedBadge[];
        };
    try {
      result = await prisma.$transaction(async (tx) => {
        const report = await tx.officialReports.findUnique({
          where: { id: reportId },
          select: {
            id: true,
            status: true,
            scheduled_end_at: true,
            thanks_count: true,
          },
        });

        if (!report) return { kind: 'not-found' as const };
        if (
          !['Notificado', 'Confirmado'].includes(report.status) ||
          report.scheduled_end_at <= new Date()
        ) {
          return { kind: 'closed' as const };
        }

        const uniqueThanks = {
          official_report_id_user_id: {
            official_report_id: reportId,
            user_id: user.id,
          },
        };
        const existingThanks = await tx.officialReportThanks.findUnique({
          where: uniqueThanks,
          select: { id: true },
        });

        if (existingThanks) {
          const [currentReport, currentUser] = await Promise.all([
            tx.officialReports.findUnique({
              where: { id: reportId },
              select: { thanks_count: true },
            }),
            tx.users.findUnique({
              where: { id: user.id },
              select: { action_points: true, collaboration_level: true },
            }),
          ]);
          if (!currentReport) {
            throw new Error('No se pudo consultar el contador actualizado.');
          }
          if (!currentUser) {
            throw new Error('No se pudo consultar la gamificación actualizada.');
          }

          return {
            kind: 'success' as const,
            thanksCount: currentReport.thanks_count,
            actionPoints: currentUser.action_points,
            collaborationLevel: currentUser.collaboration_level,
            hasThanked: true as const,
            newlyUnlockedBadges: [],
          };
        }

        const previouslyOwnedBadges = await tx.userBadges.findMany({
          where: { user_id: user.id },
          select: { badge_id: true },
        });
        const previouslyOwnedBadgeIds = new Set(
          previouslyOwnedBadges.map(({ badge_id }) => badge_id)
        );

        await tx.officialReportThanks.create({
          data: { official_report_id: reportId, user_id: user.id },
        });

        const [updatedReport, updatedUser, updatedUserBadges] =
          await Promise.all([
            tx.officialReports.findUnique({
              where: { id: reportId },
              select: { thanks_count: true },
            }),
            tx.users.findUnique({
              where: { id: user.id },
              select: { action_points: true, collaboration_level: true },
            }),
            tx.userBadges.findMany({
              where: { user_id: user.id },
              select: { badge_id: true },
            }),
          ]);
        if (!updatedReport) {
          throw new Error('No se pudo consultar el contador actualizado.');
        }
        if (!updatedUser) {
          throw new Error('No se pudo consultar la gamificación actualizada.');
        }

        const newlyUnlockedBadgeIds = updatedUserBadges
          .map(({ badge_id }) => badge_id)
          .filter((badgeId) => !previouslyOwnedBadgeIds.has(badgeId));
        const newlyUnlockedBadges =
          newlyUnlockedBadgeIds.length > 0
            ? await tx.badges.findMany({
                where: { id: { in: newlyUnlockedBadgeIds } },
                select: {
                  id: true,
                  name: true,
                  description: true,
                  icon_url: true,
                },
              })
            : [];

        return {
          kind: 'success' as const,
          thanksCount: updatedReport.thanks_count,
          actionPoints: updatedUser.action_points,
          collaborationLevel: updatedUser.collaboration_level,
          hasThanked: true as const,
          newlyUnlockedBadges: newlyUnlockedBadges.map((badge) => ({
            id: badge.id,
            name: badge.name,
            description: badge.description,
            iconUrl: badge.icon_url,
          })),
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const [thanks, report, updatedUser] = await Promise.all([
          prisma.officialReportThanks.findUnique({
            where: {
              official_report_id_user_id: {
                official_report_id: reportId,
                user_id: user.id,
              },
            },
            select: { id: true },
          }),
          prisma.officialReports.findUnique({
            where: { id: reportId },
            select: { thanks_count: true },
          }),
          prisma.users.findUnique({
            where: { id: user.id },
            select: { action_points: true, collaboration_level: true },
          }),
        ]);

        if (thanks && report && updatedUser) {
          return NextResponse.json(
            {
              thanksCount: report.thanks_count,
              actionPoints: updatedUser.action_points,
              collaborationLevel: updatedUser.collaboration_level,
              hasThanked: true,
              newlyUnlockedBadges: [],
            },
            { status: 200 }
          );
        }
      }
      throw error;
    }

    if (result.kind === 'not-found') {
      return NextResponse.json(
        { error: 'El cierre oficial solicitado no existe.' },
        { status: 404 }
      );
    }
    if (result.kind === 'closed') {
      return NextResponse.json(
        { error: 'Este cierre oficial ya no acepta agradecimientos.' },
        { status: 409 }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error(
      '[POST /official-reports/:reportId/thanks] Error recording thanks:',
      error
    );
    return NextResponse.json(
      { error: 'No se pudo registrar el agradecimiento.' },
      { status: 500 }
    );
  }
}
