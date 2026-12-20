import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const EXTENSIONS = ['.js', '.jsx', '.mjs', '.json'];

/**
 * Vite resolves extensionless relative imports; Node does not. This hook lets
 * the emulator test scripts import the application modules unchanged.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      context.parentURL
      && (specifier.startsWith('./') || specifier.startsWith('../'))
      && !/\.[a-z0-9]+$/i.test(specifier)
    ) {
      for (const extension of EXTENSIONS) {
        const candidate = new URL(`${specifier}${extension}`, context.parentURL);
        if (existsSync(fileURLToPath(candidate))) {
          return { url: candidate.href, shortCircuit: true };
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
