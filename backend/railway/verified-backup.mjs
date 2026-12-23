import {lstatSync, realpathSync, renameSync} from 'node:fs';
import {dirname, join} from 'node:path';

export function retainVerifiedBackup(database, stagedBackup, directory = dirname(database)) {
  const retained = join(realpathSync(directory), 'collector-last-verified.sqlite');
  const live = realpathSync(database);
  const staged = lstatSync(stagedBackup);
  const previous = lstatSync(retained, {throwIfNoEntry: false});
  if (retained === live || realpathSync(stagedBackup) === live
    || !staged.isFile() || !staged.size || staged.nlink !== 1
    || (previous && (!previous.isFile() || previous.nlink !== 1))) {
    throw new Error('Unsafe SQLite backup path');
  }
  for (const suffix of ['-wal', '-journal', '-shm']) {
    const stagedSidecar = lstatSync(stagedBackup + suffix, {throwIfNoEntry: false});
    if (lstatSync(retained + suffix, {throwIfNoEntry: false})
      || (suffix !== '-shm' && stagedSidecar?.size > 0)) {
      throw new Error('SQLite backup has open sidecar files');
    }
  }
  renameSync(stagedBackup, retained);
  return retained;
}
