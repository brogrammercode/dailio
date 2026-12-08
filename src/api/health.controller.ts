import { Controller, Get, Header } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from "@nestjs/swagger";

class HealthResponse {
  @ApiProperty({ enum: ["ok"] })
  readonly status = "ok";
}

@ApiTags("operations")
@Controller({ path: "health", version: "1" })
export class HealthController {
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    operationId: "getLiveness",
    summary: "Check API process liveness",
  })
  @ApiOkResponse({ type: HealthResponse })
  getLiveness(): HealthResponse {
    return new HealthResponse();
  }
}
