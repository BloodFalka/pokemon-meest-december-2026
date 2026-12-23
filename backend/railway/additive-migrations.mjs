import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {backup, DatabaseSync} from 'node:sqlite';
import {checkedTransaction} from './schema.mjs';
import {retainVerifiedBackup} from './verified-backup.mjs';

export async function migrateTables(filename, name, migrations) {
  const database = new DatabaseSync(filename, {timeout: 5000});
  try {
    if (database.prepare('PRAGMA user_version').get().user_version !== 10) {
      throw new Error('The Railway volume needs a verified collector database');
    }
    const tableExists = database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?");
    const sql = migrations.filter(([table]) => !tableExists.get(table))
      .map(([, migration]) => readFileSync(new URL('../drizzle/' + migration, import.meta.url), 'utf8')).join('\n');
    if (!sql) return;
    const backupDir = mkdtempSync(join(dirname(filename), 'before-' + name + '-'));
    try {
      const backupFile = join(backupDir, 'collector.sqlite');
      await backup(database, backupFile);
      const copy = new DatabaseSync(backupFile);
      try {
        copy.exec('PRAGMA foreign_keys = ON; SAVEPOINT rehearsal');
        copy.exec(sql);
        if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok'
          || copy.prepare('PRAGMA foreign_key_check').get()) {
          throw new Error('Migration failed verification on the backup: ' + name);
        }
        copy.exec('ROLLBACK TO rehearsal; RELEASE rehearsal');
      } finally {
        copy.close();
      }
      retainVerifiedBackup(filename, backupFile);
      checkedTransaction(database, () => database.exec(sql));
    } finally {
      rmSync(backupDir, {recursive: true, force: true});
    }
    console.log('Verified the SQLite backup and applied the ' + name + ' migration.');
  } finally {
    database.close();
  }
}
