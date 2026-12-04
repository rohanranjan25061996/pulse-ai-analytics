import {
  IsDateString,
  IsInt,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Max,
  Min,
} from "class-validator";

export class IngestEventDto {
  @IsUUID()
  eventId!: string;

  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/)
  eventName!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  schemaVersion?: number;

  @IsDateString()
  occurredAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  anonymousId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @IsOptional()
  @IsIn(["web", "ios", "android", "server"])
  platform?: "web" | "ios" | "android" | "server";

  @IsOptional()
  @IsString()
  @MaxLength(80)
  browser?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceType?: string;

  @IsOptional()
  @Matches(/^[A-Z]{2}$/)
  country?: string;

  @IsObject()
  properties!: Record<string, unknown>;
}
