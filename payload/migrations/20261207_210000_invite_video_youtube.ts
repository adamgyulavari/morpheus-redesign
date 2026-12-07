import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres';

// The director's (invitation) video may be a YouTube link instead of an upload.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "productions" ADD COLUMN IF NOT EXISTS "invite_video_youtube_url" varchar;
  ALTER TABLE "_productions_v" ADD COLUMN IF NOT EXISTS "version_invite_video_youtube_url" varchar;`);
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "productions" DROP COLUMN IF EXISTS "invite_video_youtube_url";
  ALTER TABLE "_productions_v" DROP COLUMN IF EXISTS "version_invite_video_youtube_url";`);
}
