/**
 * NABRA — profiling DTOs (Phase 2.2-D).
 *
 * The engine run endpoint takes NO body: its inputs are collected
 * server-side from the registry (confirmed-PRESENT current evidence) and the
 * clinic's clinically activated correspondences — the client can never
 * inject or fabricate evidence. Only the orthophoniste's decision carries a
 * validated body.
 */
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ProfilingDecisionDto {
  @IsIn(['VALIDATED', 'MODIFIED', 'REFUSED'])
  decision!: 'VALIDATED' | 'MODIFIED' | 'REFUSED';

  @IsOptional()
  @IsString()
  @MaxLength(8)
  decidedTypeCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string | null;
}
