import { IsUUID } from 'class-validator';

export class TransferOwnershipDto {
  @IsUUID('all')
  targetMembershipId!: string;
}
