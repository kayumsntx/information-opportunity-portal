import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SearchService } from './search.service.js';
import { SearchQueryDto, SearchSuggestionsDto } from './dto/search-query.dto.js';

@Controller('api/v1/search')
@Throttle({ default: { limit: 30, ttl: 60000 } })
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  search(@Query() query: SearchQueryDto) {
    return this.searchService.search(query);
  }

  @Get('suggestions')
  suggestions(@Query() query: SearchSuggestionsDto) {
    return this.searchService.getSuggestions(query);
  }
}
