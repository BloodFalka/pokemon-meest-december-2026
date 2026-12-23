import {migrateTables} from './additive-migrations.mjs';

export const migrateCollectionShares = filename => migrateTables(filename, 'collection-shares', [
  ['collector_collection_shares', '0011_collector_collection_shares.sql'],
]);
