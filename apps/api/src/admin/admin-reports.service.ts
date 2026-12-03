import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Model } from 'mongoose';
import { ReportStatus, ReportTargetType } from '../database/enums.js';
import { ChatReport, ChatReportDocument } from '../database/schemas/community.schema.js';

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
  constructor(
    @InjectModel(ChatReport.name)
    private readonly chatReportModel: Model<ChatReportDocument>,
  ) {}

  async listChatReports(status?: ReportStatus) {
    return this.chatReportModel
      .find({
        targetType: { $in: [ReportTargetType.USER, ReportTargetType.PRIVATE_MESSAGE] },
        ...(status ? { status } : {}),
      })
      .populate('reporterId', 'email')
      .populate('reportedUserId', 'email')
      .populate('messageId', 'content deletedAt createdAt')
      .populate('reviewedById', 'email')
      .sort({ createdAt: -1 })
      .lean({ virtuals: true });
  }

  async listGroupReports(status?: ReportStatus) {
    return this.chatReportModel
      .find({
        targetType: { $in: [ReportTargetType.GROUP, ReportTargetType.GROUP_MESSAGE] },
        ...(status ? { status } : {}),
      })
      .populate('reporterId', 'email')
      .populate('groupId', 'name slug')
      .populate('groupMessageId', 'content deletedAt createdAt')
      .populate('reviewedById', 'email')
      .sort({ createdAt: -1 })
      .lean({ virtuals: true });
  }

  async reviewReport(reportId: string, adminId: string, dto: ReviewChatReportDto) {
    const report = await this.chatReportModel.findByIdAndUpdate(
      reportId,
      {
        $set: {
          status: dto.status,
          resolutionNotes: dto.resolutionNote ?? null,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      },
      { new: true },
    );

    if (!report) throw new NotFoundException('Report not found');
    return report;
  }
}
