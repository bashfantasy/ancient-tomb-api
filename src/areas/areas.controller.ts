import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AreasService } from './areas.service.js';
import { UpdateAreaDto } from './dto/update-area.dto.js';

@ApiTags('Areas')
@ApiBearerAuth()
@Controller('api/v1/areas')
export class AreasController {
  constructor(private readonly areasService: AreasService) {}

  @Get()
  async search(@Query('keyword') keyword?: string) {
    const areas = await this.areasService.searchByKeyword(keyword);
    return {
      success: areas.length > 0,
      message: areas.length > 0 ? undefined : '查無區域資料',
      areas,
    };
  }

  @Patch(':areaId/:areaNo')
  async update(
    @Param('areaId') areaId: string,
    @Param('areaNo', ParseIntPipe) areaNo: number,
    @Body() dto: UpdateAreaDto,
  ) {
    if (!areaId.trim() || areaNo < 0) {
      throw new BadRequestException('無效的區碼參數');
    }
    const area = await this.areasService.updateArea(areaId, areaNo, dto);
    return {
      success: true,
      area,
    };
  }

  @Post(':areaId/:areaNo/reset')
  async reset(
    @Param('areaId') areaId: string,
    @Param('areaNo', ParseIntPipe) areaNo: number,
  ) {
    if (!areaId.trim() || areaNo < 0) {
      throw new BadRequestException('無效的區碼參數');
    }
    const area = await this.areasService.resetArea(areaId, areaNo);
    return {
      success: true,
      area,
    };
  }
}
