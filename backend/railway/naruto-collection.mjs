import {migrateTables} from './additive-migrations.mjs';

export const migrateNarutoCollection = filename => migrateTables(filename, 'naruto-collection', [
  ['naruto_prints', '0012_naruto_catalog.sql'],
  ['naruto_collection', '0013_naruto_collection.sql'],
]);
