import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum LectureHelperAccess {
  OFF = 'OFF',
  ADMIN = 'ADMIN',
  STAFF = 'STAFF',
  STUDENTS = 'STUDENTS',
}
export const MAX_WORDS_CHARACTERS = 120_000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const optional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class CreateLectureDto {
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(MAX_WORDS_CHARACTERS)
  words?: string;
}
export class AskLectureDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(1000) question: string;
}
export class LectureHelperSettingsDto {
  @IsEnum(LectureHelperAccess) access: LectureHelperAccess;
  @Type(() => Number) @IsInt() @Min(1) @Max(50) daily_lectures: number;
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  monthly_budget_usd: number;
}
