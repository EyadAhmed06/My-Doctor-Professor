import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const optional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class AddVideoDto {
  @Transform(optional)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  url: string;
  /** Only needed when YouTube does not answer; otherwise its own title is used. */
  @Transform(optional)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}
