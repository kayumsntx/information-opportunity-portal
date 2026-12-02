import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { AdvertisementsService } from './advertisements.service.js';
import {
  CreateCampaignDto,
  CreatePlacementDto,
  UpdateAdSettingsDto,
  UpdateCampaignDto,
  UpdatePlacementDto,
  UpsertProviderDto,
} from './dto/advertisements.dto.js';

@Controller('api/v1/admin/advertisements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(SystemRole.SUPER_ADMIN)
export class AdminAdvertisementsController {
  constructor(private readonly adsService: AdvertisementsService) {}

  @Get('providers')
  listProviders() {
    return this.adsService.listProviders();
  }

  @Post('providers')
  upsertProvider(
    @Body() dto: UpsertProviderDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.upsertProvider(dto, user.id);
  }

  @Get('placements')
  listPlacements() {
    return this.adsService.listPlacements();
  }

  @Post('placements')
  createPlacement(
    @Body() dto: CreatePlacementDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.createPlacement(dto, user.id);
  }

  @Patch('placements/:id')
  updatePlacement(
    @Param('id') id: string,
    @Body() dto: UpdatePlacementDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.updatePlacement(id, dto, user.id);
  }

  @Delete('placements/:id')
  deletePlacement(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.deletePlacement(id, user.id);
  }

  @Get('campaigns')
  listCampaigns() {
    return this.adsService.listCampaigns();
  }

  @Post('campaigns')
  createCampaign(
    @Body() dto: CreateCampaignDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.createCampaign(dto, user.id);
  }

  @Patch('campaigns/:id')
  updateCampaign(
    @Param('id') id: string,
    @Body() dto: UpdateCampaignDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.updateCampaign(id, dto, user.id);
  }

  @Delete('campaigns/:id')
  deleteCampaign(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.deleteCampaign(id, user.id);
  }

  @Get('settings')
  getSettings() {
    return this.adsService.getSettings();
  }

  @Patch('settings')
  updateSettings(
    @Body() dto: UpdateAdSettingsDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adsService.updateSettings(dto, user.id);
  }

  @Get('reports')
  getReports() {
    return this.adsService.getReports();
  }
}
