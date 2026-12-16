import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Discipline, LeadSource, LeadStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  buildPaginatedResult,
  PaginationParams,
} from '../../common/utils/pagination.util';

export interface CreateLeadInput {
  fullName: string;
  phone: string;
  whatsappPhone?: string;
  discipline?: Discipline;
  source?: LeadSource;
  status?: LeadStatus;
  notes?: string;
  followUpAt?: string | null;
  assignedToId?: string;
}

export interface UpdateLeadInput {
  fullName?: string;
  phone?: string;
  whatsappPhone?: string | null;
  discipline?: Discipline | null;
  source?: LeadSource;
  status?: LeadStatus;
  notes?: string | null;
  followUpAt?: string | null;
  lastContactedAt?: string | null;
  assignedToId?: string | null;
}

export interface AddLeadNoteInput {
  content: string;
  status?: LeadStatus;
  followUpAt?: string | null;
  markContacted?: boolean;
}

const LEAD_INCLUDE = {
  createdBy: { select: { id: true, fullName: true, fullNameAr: true } },
  assignedTo: { select: { id: true, fullName: true, fullNameAr: true } },
  convertedTrainee: { select: { id: true, code: true, fullName: true } },
  leadNotes: {
    include: {
      createdBy: { select: { id: true, fullName: true, fullNameAr: true } },
    },
    orderBy: { createdAt: 'desc' as const },
  },
};

@Injectable()
export class LeadsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    // Ensure leads permissions exist and are attached to RECEPTIONIST in live DB
    try {
      const leadPerms = [
        {
          code: 'leads:read',
          module: 'LEADS',
          labelEn: 'View New Leads & Follow-ups',
          labelAr: 'عرض العملاء الجدد والمتابعات',
        },
        {
          code: 'leads:write',
          module: 'LEADS',
          labelEn: 'Manage New Leads & Reminders',
          labelAr: 'إدارة العملاء الجدد والتذكيرات',
        },
      ];

      const receptionist = await this.prisma.role.findUnique({
        where: { key: 'RECEPTIONIST' },
      });

      for (const permData of leadPerms) {
        const perm = await this.prisma.permission.upsert({
          where: { code: permData.code },
          update: permData,
          create: permData,
        });
        if (receptionist) {
          await this.prisma.rolePermission.upsert({
            where: {
              roleId_permissionId: {
                roleId: receptionist.id,
                permissionId: perm.id,
              },
            },
            update: {},
            create: {
              roleId: receptionist.id,
              permissionId: perm.id,
            },
          });
        }
      }
    } catch {
      // Ignore during build-time or when DB tables aren't ready yet
    }
  }

  async list(params: {
    status?: LeadStatus;
    source?: LeadSource;
    search?: string;
    dueOnly?: boolean;
    pagination?: PaginationParams | null;
  }) {
    const where: Prisma.LeadWhereInput = {};

    if (params.status) {
      where.status = params.status;
    }
    if (params.source) {
      where.source = params.source;
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { whatsappPhone: { contains: q } },
        { notes: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (params.dueOnly) {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);
      where.followUpAt = { lte: endOfToday };
      where.status = {
        in: [LeadStatus.NEW, LeadStatus.FOLLOW_UP, LeadStatus.ACCEPTED],
      };
    }

    if (!params.pagination) {
      return this.prisma.lead.findMany({
        where,
        include: LEAD_INCLUDE,
        orderBy: [{ followUpAt: 'asc' }, { createdAt: 'desc' }],
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: LEAD_INCLUDE,
        orderBy: [{ followUpAt: 'asc' }, { createdAt: 'desc' }],
        skip: params.pagination.skip,
        take: params.pagination.take,
      }),
      this.prisma.lead.count({ where }),
    ]);

    return buildPaginatedResult(items, total, params.pagination);
  }

  async stats() {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const [
      total,
      newCount,
      followUpCount,
      acceptedCount,
      rejectedCount,
      convertedCount,
      dueCount,
    ] = await Promise.all([
      this.prisma.lead.count(),
      this.prisma.lead.count({ where: { status: LeadStatus.NEW } }),
      this.prisma.lead.count({ where: { status: LeadStatus.FOLLOW_UP } }),
      this.prisma.lead.count({ where: { status: LeadStatus.ACCEPTED } }),
      this.prisma.lead.count({ where: { status: LeadStatus.REJECTED } }),
      this.prisma.lead.count({ where: { status: LeadStatus.CONVERTED } }),
      this.prisma.lead.count({
        where: {
          followUpAt: { lte: endOfToday },
          status: {
            in: [LeadStatus.NEW, LeadStatus.FOLLOW_UP, LeadStatus.ACCEPTED],
          },
        },
      }),
    ]);

    return {
      total,
      newCount,
      followUpCount,
      acceptedCount,
      rejectedCount,
      convertedCount,
      dueCount,
    };
  }

  async create(input: CreateLeadInput, userId: string) {
    const lead = await this.prisma.lead.create({
      data: {
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        whatsappPhone: input.whatsappPhone?.trim() || null,
        discipline: input.discipline ?? null,
        source: input.source ?? LeadSource.PHONE_CALL,
        status:
          input.status ??
          (input.followUpAt ? LeadStatus.FOLLOW_UP : LeadStatus.NEW),
        notes: input.notes?.trim() || null,
        followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
        assignedToId: input.assignedToId || userId,
        createdById: userId,
        ...(input.notes?.trim()
          ? {
              leadNotes: {
                create: {
                  content: input.notes.trim(),
                  createdById: userId,
                },
              },
            }
          : {}),
      },
      include: LEAD_INCLUDE,
    });

    await this.audit.log({
      userId,
      action: 'LEAD_CREATED',
      entityType: 'Lead',
      entityId: lead.id,
      metadata: {
        fullName: lead.fullName,
        phone: lead.phone,
        source: lead.source,
        status: lead.status,
      },
    });

    return lead;
  }

  async update(id: string, input: UpdateLeadInput, userId: string) {
    const existing = await this.prisma.lead.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }

    const data: Prisma.LeadUncheckedUpdateInput = {};
    if (input.fullName !== undefined) data.fullName = input.fullName.trim();
    if (input.phone !== undefined) data.phone = input.phone.trim();
    if (input.whatsappPhone !== undefined)
      data.whatsappPhone = input.whatsappPhone?.trim() || null;
    if (input.discipline !== undefined) data.discipline = input.discipline;
    if (input.source !== undefined) data.source = input.source;
    if (input.status !== undefined) data.status = input.status;
    if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
    if (input.followUpAt !== undefined) {
      data.followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
    }
    if (input.lastContactedAt !== undefined) {
      data.lastContactedAt = input.lastContactedAt
        ? new Date(input.lastContactedAt)
        : null;
    }
    if (input.assignedToId !== undefined) {
      data.assignedToId = input.assignedToId || null;
    }

    const updated = await this.prisma.lead.update({
      where: { id },
      data,
      include: LEAD_INCLUDE,
    });

    await this.audit.log({
      userId,
      action:
        input.status && input.status !== existing.status
          ? 'LEAD_STATUS_CHANGED'
          : 'LEAD_UPDATED',
      entityType: 'Lead',
      entityId: id,
      metadata: {
        previousStatus: existing.status,
        newStatus: updated.status,
        followUpAt: updated.followUpAt,
      },
    });

    return updated;
  }

  async addNote(id: string, input: AddLeadNoteInput, userId: string) {
    const existing = await this.prisma.lead.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }

    await this.prisma.leadNote.create({
      data: {
        leadId: id,
        content: input.content.trim(),
        createdById: userId,
      },
    });

    const leadUpdateData: Prisma.LeadUncheckedUpdateInput = {
      notes: input.content.trim(),
    };
    if (input.markContacted !== false) {
      leadUpdateData.lastContactedAt = new Date();
    }
    if (input.status !== undefined) {
      leadUpdateData.status = input.status;
    }
    if (input.followUpAt !== undefined) {
      leadUpdateData.followUpAt = input.followUpAt
        ? new Date(input.followUpAt)
        : null;
    }

    const updated = await this.prisma.lead.update({
      where: { id },
      data: leadUpdateData,
      include: LEAD_INCLUDE,
    });

    await this.audit.log({
      userId,
      action: 'LEAD_NOTE_ADDED',
      entityType: 'Lead',
      entityId: id,
      metadata: {
        status: updated.status,
        followUpAt: updated.followUpAt,
      },
    });

    return updated;
  }

  async remove(id: string, userId: string) {
    const existing = await this.prisma.lead.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }

    await this.prisma.lead.delete({ where: { id } });

    await this.audit.log({
      userId,
      action: 'LEAD_DELETED',
      entityType: 'Lead',
      entityId: id,
      metadata: { fullName: existing.fullName, phone: existing.phone },
    });

    return { deleted: true };
  }
}
