import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {migrateTables} from './additive-migrations.mjs';

const coverSeed = readFileSync(new URL('./naruto-covers.json', import.meta.url), 'utf8');

export function seedNarutoCovers(database) {
  database.prepare(`
    INSERT INTO naruto_release_covers (release_id, object_key, source_url)
    SELECT r.id, json_extract(photo.value, '$.key'), json_extract(photo.value, '$.source')
    FROM json_each(?) photo JOIN naruto_releases r ON r.id = json_extract(photo.value, '$.id')
    ON CONFLICT (release_id) DO UPDATE SET object_key = excluded.object_key, source_url = excluded.source_url
    WHERE naruto_release_covers.object_key <> excluded.object_key OR naruto_release_covers.source_url <> excluded.source_url
  `).run(coverSeed);
}

export async function migrateNarutoCollection(filename) {
  await migrateTables(filename, 'naruto-collection', [
    ['naruto_prints', '0012_naruto_catalog.sql'],
    ['naruto_collection', '0013_naruto_collection.sql'],
    ['naruto_release_covers', '0014_naruto_release_covers.sql'],
    ['naruto_favorites', '0015_naruto_favorites.sql'],
  ]);
  const database = new DatabaseSync(filename, {timeout: 5000});
  try {
    seedNarutoCovers(database);
  } finally {
    database.close();
  }
}
