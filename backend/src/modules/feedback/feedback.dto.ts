import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum FeedbackChannel {
  FEEDBACK = 'FEEDBACK',
  SUPPORT = 'SUPPORT',
}
export enum SupportCategory {
  PAYMENT_ACCESS = 'PAYMENT_ACCESS',
  DEVICE_APPROVAL = 'DEVICE_APPROVAL',
  PASSWORD_RECOVERY = 'PASSWORD_RECOVERY',
  LOGIN = 'LOGIN',
  CONTENT_ACCESS = 'CONTENT_ACCESS',
  OTHER = 'OTHER',
}
export enum SupportImpact {
  BLOCKED = 'BLOCKED',
  LIMITED = 'LIMITED',
  QUESTION = 'QUESTION',
}
export enum FeedbackKind {
  BUG = 'BUG',
  IDEA = 'IDEA',
  IMPROVEMENT = 'IMPROVEMENT',
  CONTENT = 'CONTENT',
  OTHER = 'OTHER',
}
export enum FeedbackStatus {
  OPEN = 'OPEN',
  IN_REVIEW = 'IN_REVIEW',
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  NEEDS_INFO = 'NEEDS_INFO',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}
export enum FeedbackArea {
  GENERAL = 'GENERAL',
  HOME_AUTH = 'HOME_AUTH',
  COURSES = 'COURSES',
  PRACTICE = 'PRACTICE',
  EXAMS = 'EXAMS',
  FLASHCARDS = 'FLASHCARDS',
  STUDY_PLAN = 'STUDY_PLAN',
  UI_UX = 'UI_UX',
  PERFORMANCE = 'PERFORMANCE',
  OTHER = 'OTHER',
}
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const optional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class FeedbackFieldsDto {
  @IsOptional() @IsEnum(FeedbackChannel) channel: FeedbackChannel =
    FeedbackChannel.FEEDBACK;
  @IsOptional() @IsEnum(SupportCategory) category?: SupportCategory;
  @IsOptional() @IsEnum(SupportImpact) impact?: SupportImpact;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
  @IsEnum(FeedbackKind) kind: FeedbackKind;
  @IsEnum(FeedbackArea) area: FeedbackArea;
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(160) title: string;
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(8000)
  description: string;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  steps?: string;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  expected?: string;
}
export class CreateFeedbackDto extends FeedbackFieldsDto {
  @IsUUID('4') client_id: string;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(/^\/(?!\/)[^\\?#\s\u0000-\u001F]*$/)
  source_path?: string;
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(512)
  user_agent?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  viewport_width?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20000)
  viewport_height?: number;
  @Transform(optional) @IsOptional() @IsString() @MaxLength(30) locale?: string;
}
export class EditFeedbackDto extends FeedbackFieldsDto {
  @Type(() => Number) @IsInt() @Min(1) version: number;
}
export class GuestSupportDto extends CreateFeedbackDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  contact_name: string;
  @Transform(trim) @IsEmail() @MaxLength(254) contact_email: string;
}
export class FeedbackAssignmentDto {
  @IsOptional() @IsUUID('4') assigned_to?: string;
  @Type(() => Number) @IsInt() @Min(1) version: number;
}
export class FeedbackQueryDto {
  @IsOptional() @IsEnum(FeedbackChannel) channel?: FeedbackChannel;
  @IsOptional() @IsEnum(FeedbackStatus) status?: FeedbackStatus;
  @IsOptional() @IsEnum(FeedbackKind) kind?: FeedbackKind;
  @IsOptional() @IsIn(['true']) waiting?: 'true';
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}
export class FeedbackReplyDto {
  @IsUUID('4') client_id: string;
  @Transform(optional) @IsOptional() @IsString() @MaxLength(8000) body?: string;
  @IsOptional() @IsEnum(FeedbackStatus) status?: FeedbackStatus;
}
export class FeedbackStatusDto {
  @IsEnum(FeedbackStatus) status: FeedbackStatus;
  @Type(() => Number) @IsInt() @Min(1) version: number;
}
export class EditFeedbackMessageDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(8000) body: string;
  @Type(() => Number) @IsInt() @Min(1) version: number;
}
export class FeedbackMessagesDto {
  @IsOptional() @IsUUID('4') before?: string;
}
