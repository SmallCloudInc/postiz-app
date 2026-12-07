import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { IdeasService } from '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.service';
import {
  CreateIdeaDto,
  CreateIdeaNoteDto,
  DeleteIdeaNotesDto,
  MoveIdeaDto,
  RequestIdeaNotesDto,
  RequestIdeaVariationsDto,
  UpdateIdeaDto,
  UpdateIdeaNoteDto,
} from '@gitroom/nestjs-libraries/dtos/ideas/ideas.dto';

// The Ideas board (SMA-105), for the signed-in user. The API key's routes are
// in PublicIdeasController: they can't change an idea.
@ApiTags('Ideas')
@Controller('/ideas')
export class IdeasController {
  constructor(private _ideasService: IdeasService) {}

  @Get('/')
  getIdeas(@GetOrgFromRequest() org: Organization) {
    return this._ideasService.getIdeas(org.id);
  }

  @Post('/')
  createIdea(
    @GetOrgFromRequest() org: Organization,
    @Body() body: CreateIdeaDto
  ) {
    return this._ideasService.createIdea(org.id, body);
  }

  @Get('/:id')
  getIdea(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._ideasService.getIdea(org.id, id);
  }

  // the idea a post was started from
  @Get('/post/:postId')
  getIdeaOfPost(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._ideasService.getIdeaOfPost(org.id, postId);
  }

  @Patch('/:id')
  updateIdea(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: UpdateIdeaDto
  ) {
    return this._ideasService.updateIdea(org.id, id, body);
  }

  @Put('/:id/move')
  moveIdea(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: MoveIdeaDto
  ) {
    return this._ideasService.moveIdea(org.id, id, body);
  }

  @Delete('/:id')
  deleteIdea(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._ideasService.deleteIdea(org.id, id);
  }

  @Post('/:id/restore')
  restoreIdea(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._ideasService.restoreIdea(org.id, id);
  }

  @Post('/:id/notes')
  createNote(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: CreateIdeaNoteDto
  ) {
    return this._ideasService.createNote(org.id, id, body);
  }

  @Patch('/:id/notes/:noteId')
  updateNote(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('noteId') noteId: string,
    @Body() body: UpdateIdeaNoteDto
  ) {
    return this._ideasService.updateNote(org.id, id, noteId, body);
  }

  @Delete('/:id/notes/:noteId')
  deleteNote(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('noteId') noteId: string
  ) {
    return this._ideasService.deleteNote(org.id, id, noteId);
  }

  // Remove all, on one run's notes
  @Delete('/:id/notes')
  deleteNotes(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Query() query: DeleteIdeaNotesDto
  ) {
    return this._ideasService.deleteNotes(org.id, id, query);
  }

  // Gather notes, and its Cancel
  @Post('/:id/notes-request')
  requestNotes(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: RequestIdeaNotesDto
  ) {
    return this._ideasService.requestNotes(org.id, id, body);
  }

  @Delete('/:id/notes-request')
  cancelNotes(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._ideasService.cancelNotes(org.id, id);
  }

  // Get variations, and its Cancel
  @Post('/:id/variations-request')
  requestVariations(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: RequestIdeaVariationsDto
  ) {
    return this._ideasService.requestVariations(org.id, id, body);
  }

  @Delete('/:id/variations-request')
  cancelVariations(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._ideasService.cancelVariations(org.id, id);
  }
}
