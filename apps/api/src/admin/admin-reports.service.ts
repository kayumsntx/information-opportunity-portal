import { Injectable, NotFoundException } from '@nestjs/common';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../database/prisma.service.js';
import { ReportStatus, ReportTargetType } from '../generated/prisma/enums.js';

export class ReviewChatReportDto {
  @IsEnum(ReportStatus)
  status!: ReportStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}

@Injectable()
export class AdminReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async listChatReports(status?: ReportStatus) {
    return this.prisma.chatReport.findMany({
      where: {
        targetType: { in: [ReportTargetType.USER, ReportTargetType.PRIVATE_MESSAGE] },
        ...(status ? { status } : {}),
      },
      include: {
        reporter: { select: { id: true, email: true } },
        reportedUser: { select: { id: true, email: true } },
        message: { select: { id: true, content: true, isDeleted: true, createdAt: true } },
        reviewedBy: { select: { id: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listGroupReports(status?: ReportStatus) {
    return this.prisma.chatReport.findMany({
      where: {
        targetType: { in: [ReportTargetType.GROUP, ReportTargetType.GROUP_MESSAGE] },
        ...(status ? { status } : {}),
      },
      include: {
        reporter: { select: { id: true, email: true } },
        group: { select: { id: true, name: true, slug: true } },
        groupMessage: { select: { id: true, content: true, isDeleted: true, createdAt: true } },
        reviewedBy: { select: { id: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewReport(reportId: string, adminId: string, dto: ReviewChatReportDto) {
    const report = await this.prisma.chatReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');

    return this.prisma.chatReport.update({
      where: { id: reportId },
      data: {
        status: dto.status,
        resolutionNote: dto.resolutionNote,
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });
  }
}
