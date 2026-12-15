import { freshDatabase } from './db';

/** Every run starts from the seed (a running server is reused locally: its data is reset). */
export default async function globalSetup() {
  await freshDatabase();
}
