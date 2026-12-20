const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('node:crypto');
const { canonicalPath, withFileLock, writeFile, isWindowsOS } = require('./filesystem');
const { isPathInsideFolder } = require('./workspace-config');

// A failed in-place write can truncate the last saved request before reporting ENOSPC.
// Stage beside the target so rename stays on the same filesystem, including for symlinks.
const writeRequestFile = (pathname, content, collectionPath) => withFileLock(canonicalPath(pathname), async () => {
  const [target, root] = await Promise.all([fs.realpath(pathname), fs.realpath(collectionPath)]);
  if (!isPathInsideFolder(root, target)) {
    throw new Error(`Path: ${pathname} should be inside the collection`);
  }

  const original = await fs.stat(target);
  if (!original.isFile()) {
    throw new Error(`Expected a request file at ${target}`);
  }

  // A rename would split hard links or transfer ownership of shared files.
  // Keep the existing in-place behavior for these cases, without atomic replacement.
  if (original.nlink > 1 || (!isWindowsOS() && original.uid !== process.geteuid())) {
    return writeFile(target, content);
  }

  // A writable directory alone must not allow replacing a read-only request.
  const existing = await fs.open(target, fs.constants.O_WRONLY);
  await existing.close();
  const tempPath = path.join(path.dirname(target), `.bruno-${randomUUID()}.tmp`);
  const temp = await fs.open(tempPath, 'wx', 0o600);
  try {
    try {
      await fs.writeFile(temp, content);
      if (!isWindowsOS()) {
        const staged = await temp.stat();
        if (staged.gid !== original.gid) {
          await temp.chown(-1, original.gid);
        }
        await temp.chmod(original.mode & 0o777);
      }
      await temp.sync();
    } finally {
      await temp.close();
    }

    // Don't recreate a deleted request or overwrite a replacement while the save was pending.
    const current = await fs.lstat(target);
    if (current.dev !== original.dev || current.ino !== original.ino || current.ctimeMs !== original.ctimeMs || current.size !== original.size) {
      throw new Error(`Request file changed while saving: ${target}`);
    }
    await fs.rename(tempPath, target);
  } catch (err) {
    await fs.unlink(tempPath).catch((cleanupError) => {
      console.error(`Error cleaning up temporary request file at ${tempPath}:`, cleanupError);
    });
    throw err;
  }
});

module.exports = { writeRequestFile };
