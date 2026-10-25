import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import type { SourceResolver } from './index.js';

/**
 * A resolver over the file system.
 *
 * The path of an include is resolved relative to the directory of the
 * document that names it (Spec-4.47), and the result is absolute, so the
 * same file named two ways is one file.
 */
export const nodeResolver: SourceResolver = {
  resolve: (from, target) => resolve(dirname(from), target),
  read: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return undefined;
    }
  },
};
