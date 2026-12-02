import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  QuestionDifficulty,
  QuestionType,
} from '../../../common/entities/question.entity';
import { EXPLANATION_MAX_LENGTH, IsExplanationWithinPolicy } from '../explanation-policy';

const BooleanQuery = () =>
  Transform(({ obj, key }) => {
    // Implicit conversion treats every nonempty string (including "false")
    // as true before transforms run. Parse the original request value instead.
    const value = obj[key];
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  });

export class CreateQuestionDto {
  @IsUUID() topic_id: string;
  @IsEnum(QuestionType) question_type: QuestionType;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsString() @IsNotEmpty() question_text: string;
  @IsOptional() @IsString() explanation?: string;
  @IsOptional() @IsString() hint?: string;
  @IsOptional() @IsString() reference?: string;
  @IsEnum(QuestionDifficulty) difficulty: QuestionDifficulty;
  @IsOptional() @IsInt() @Min(1) estimated_time_seconds?: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999.99) marks: number;
}

export class UpdateQuestionDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @IsNotEmpty() question_text?: string;
  @IsOptional() @IsString() explanation?: string;
  @IsOptional() @IsString() hint?: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsEnum(QuestionDifficulty) difficulty?: QuestionDifficulty;
  @IsOptional() @IsInt() @Min(1) estimated_time_seconds?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999.99)
  marks?: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class QuestionQueryDto {
  @IsOptional() @BooleanQuery() @IsBoolean() has_explanation?: boolean;
  @IsOptional() @IsUUID() course_id?: string;
  @IsOptional() @IsUUID() week_id?: string;
  @IsOptional() @IsUUID() lecture_id?: string;
  @IsOptional() @IsUUID() topic_id?: string;
  @IsOptional() @IsEnum(QuestionType) question_type?: QuestionType;
  @IsOptional() @IsEnum(QuestionDifficulty) difficulty?: QuestionDifficulty;
  @IsOptional() @IsUUID() tag_id?: string;
  @IsOptional() @BooleanQuery() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsString() @MaxLength(200) search?: string;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) limit?: number;
}

export class SearchQuestionsDto {
  @IsString() @IsNotEmpty() @MaxLength(200) q: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) limit?: number;
}

export class CreateMcqOptionDto {
  @IsString() @IsNotEmpty() option_text: string;
  @IsOptional() @IsString() explanation?: string;
  @IsBoolean() is_correct: boolean;
  @IsInt() @Min(1) display_order: number;
}

export class UpdateMcqOptionDto {
  @IsOptional() @IsString() @IsNotEmpty() option_text?: string;
  @IsOptional() @IsString() explanation?: string;
  @IsOptional() @IsBoolean() is_correct?: boolean;
  @IsOptional() @IsInt() @Min(1) display_order?: number;
}

export class EssayConfigurationDto {
  @IsOptional() @IsInt() @Min(0) minimum_word_count?: number;
  @IsOptional() @IsInt() @Min(1) maximum_word_count?: number;
  @IsOptional() @IsString() @IsNotEmpty() model_answer?: string;
  @IsOptional() @IsString() @IsNotEmpty() grading_rubric?: string;
}

export class CreateTagDto {
  @IsString() @IsNotEmpty() @MaxLength(100) tag_name: string;
}

export class InspectQuestionImportDto {
  @IsUUID() topic_id: string;
  @BooleanQuery() @IsBoolean() copyright_confirmed: boolean;
}

export class EnrichQuestionImportOptionDto {
  @IsString() @IsNotEmpty() @MaxLength(4) label: string;
  @IsString() @IsNotEmpty() @MaxLength(2000) option_text: string;
  @IsBoolean() is_correct: boolean;
  @IsOptional()
  @IsString()
  @MaxLength(EXPLANATION_MAX_LENGTH)
  @IsExplanationWithinPolicy()
  explanation?: string;
}

export class EnrichQuestionImportMetadataDto {
  @IsOptional() @IsString() @MaxLength(32) provider?: string;
  @IsOptional() @IsString() @MaxLength(160) model?: string;
  @IsOptional() @IsString() @MaxLength(160) prompt_version?: string;
  @IsOptional() @IsString() @MaxLength(64) content_hash?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1) confidence?: number;
  @IsOptional() @IsString() @MaxLength(32) answer_consistency?: string;
  @IsOptional() @IsString() @MaxLength(32) status?: string;
}

export class EnrichQuestionImportCandidateDto {
  @IsString() @IsNotEmpty() @MaxLength(200) candidate_id: string;
  @IsString() @IsNotEmpty() @MaxLength(12000) question_text: string;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => EnrichQuestionImportOptionDto)
  options: EnrichQuestionImportOptionDto[];
  @IsOptional()
  @IsString()
  @MaxLength(EXPLANATION_MAX_LENGTH)
  @IsExplanationWithinPolicy()
  explanation?: string;
  @IsOptional() @IsEnum(QuestionDifficulty) difficulty?: QuestionDifficulty;
  @IsOptional() @IsString() @MaxLength(150) source_section?: string;
  @IsOptional() @IsBoolean() allow_four_options?: boolean;
  @IsOptional() @ValidateNested() @Type(() => EnrichQuestionImportMetadataDto)
  ai_enrichment?: EnrichQuestionImportMetadataDto;
}

export class EnrichQuestionImportDto {
  @IsOptional() @IsString() @MaxLength(255) topic_name?: string;
  @IsOptional() @IsBoolean() force?: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => EnrichQuestionImportCandidateDto)
  candidates: EnrichQuestionImportCandidateDto[];
}

export class PublishImportedOptionDto {
  @IsString() @IsNotEmpty() @MaxLength(2000) option_text: string;
  @IsOptional()
  @IsString()
  @MaxLength(EXPLANATION_MAX_LENGTH)
  @IsExplanationWithinPolicy()
  explanation?: string;
  @IsBoolean() is_correct: boolean;
}

export class PublishImportedQuestionDto {
  @IsBoolean() approved: boolean;
  @IsString() @IsNotEmpty() question_text: string;
  @IsOptional()
  @IsString()
  @MaxLength(EXPLANATION_MAX_LENGTH)
  @IsExplanationWithinPolicy()
  explanation?: string;
  @IsEnum(QuestionDifficulty) difficulty: QuestionDifficulty;
  @IsInt() @Min(1) @Max(999) marks: number;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => PublishImportedOptionDto)
  options: PublishImportedOptionDto[];
  @IsOptional() @IsInt() @Min(1) source_page?: number;
  @IsOptional() @IsString() @MaxLength(255) source_section?: string;
  @IsOptional() @IsUUID() reuse_question_id?: string;
  @IsOptional() @IsBoolean() allow_topic_override?: boolean;
  @IsOptional() @IsBoolean() allow_duplicate?: boolean;
  @IsOptional() @IsBoolean() allow_four_options?: boolean;
}

export class PublishQuestionImportDto {
  @IsUUID() topic_id: string;
  @IsString() @IsNotEmpty() @MaxLength(255) original_filename: string;
  @IsString() @IsNotEmpty() @MaxLength(64) file_sha256: string;
  @IsBoolean() copyright_confirmed: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PublishImportedQuestionDto)
  candidates: PublishImportedQuestionDto[];
}

export class SaveMcqExplanationOptionDto {
  @IsUUID() id: string;
  @IsString() @IsNotEmpty() option_text: string;
  @IsBoolean() is_correct: boolean;
  @IsString() @IsNotEmpty() @MaxLength(EXPLANATION_MAX_LENGTH) @IsExplanationWithinPolicy() explanation: string;
}
export class SaveMcqExplanationsDto {
  @IsString() @IsNotEmpty() question_text: string;
  @IsString() @IsNotEmpty() @MaxLength(EXPLANATION_MAX_LENGTH) @IsExplanationWithinPolicy() explanation: string;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => SaveMcqExplanationOptionDto)
  options: SaveMcqExplanationOptionDto[];
}

export class EditMcqOptionDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() option_text: string;
  @IsBoolean() is_correct: boolean;
  @IsOptional() @IsString() explanation?: string;
}
export class EditMcqDto {
  @IsOptional() @IsInt() @Min(1) expected_version?: number;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsString() @IsNotEmpty() question_text: string;
  @IsString() explanation: string;
  @IsEnum(QuestionDifficulty) difficulty: QuestionDifficulty;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999.99) marks: number;
  @IsArray() @ArrayMinSize(4) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => EditMcqOptionDto)
  options: EditMcqOptionDto[];
}
