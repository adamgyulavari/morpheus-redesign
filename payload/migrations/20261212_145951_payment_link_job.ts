import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// The `paymentLink` job: the order page's link e-mailed a few minutes after the order (unless paid).

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'paymentLink';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'paymentLink';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // its jobs (queued or done) can't keep a slug the type no longer has
  await db.execute(sql`
   DELETE FROM "payload_jobs_log" WHERE "task_slug" = 'paymentLink';
  DELETE FROM "payload_jobs" WHERE "task_slug" = 'paymentLink';
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'revalidateDates', 'workshopCutoff', 'orderPaid');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'revalidateDates', 'workshopCutoff', 'orderPaid');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";`)
}
