import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class MarkNotificationReadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  notificationKey!: string;
}

export class MarkAllNotificationsReadDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  notificationKeys?: string[];
}
