import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { DeskImagesService } from '@gitroom/nestjs-libraries/database/prisma/desk-images/desk-images.service';
import { GenerateDeskImagesDto } from '@gitroom/nestjs-libraries/dtos/desk-images/desk.images.dto';

// Generate in the desk's image picker (SMA-86), for the signed-in user only
@ApiTags('Desk images')
@Controller('/desk-images')
export class DeskImagesController {
  constructor(private _deskImagesService: DeskImagesService) {}

  // whether the picker shows Generate
  @Get('/')
  getConfig(@GetOrgFromRequest() org: Organization) {
    return this._deskImagesService.getConfig(org.id);
  }

  @Post('/')
  generate(
    @GetOrgFromRequest() org: Organization,
    @Body() body: GenerateDeskImagesDto
  ) {
    return this._deskImagesService.generate(org.id, body);
  }

  @Get('/quote/:postId')
  getQuote(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._deskImagesService.getQuote(org.id, postId);
  }

  @Get('/:id')
  getRun(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._deskImagesService.getRun(org.id, id);
  }
}
