import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

if (fs.existsSync(publicDir)) {
  const entries = fs.readdirSync(publicDir);
  for (const entry of entries) {
    const fullPath = path.join(publicDir, entry);
    try {
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        try {
          fs.statSync(fullPath);
        } catch {
          console.log(`[clean-public] Removing dangling symlink: ${entry}`);
          fs.unlinkSync(fullPath);
          continue;
        }
      }
      if (entry.endsWith('.apk')) {
        console.log(`[clean-public] Removing unmanaged APK file from public: ${entry}`);
        fs.unlinkSync(fullPath);
      }
    } catch (err) {
      console.warn(`[clean-public] Error inspecting ${entry}:`, err);
    }
  }
}
