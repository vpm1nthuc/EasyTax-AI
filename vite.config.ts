import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import {defineConfig} from 'vite';

// Read firebase-applet-config.json as source of truth
let appletConfig: Record<string, string> = {};
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    appletConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }
} catch (e) {
  // ignore
}

export default defineConfig(() => {
  const authDomain = appletConfig.authDomain || 'smooth-clone-2xctm-69626.firebaseapp.com';
  const projectId = appletConfig.projectId || 'smooth-clone-2xctm';
  const storageBucket = appletConfig.storageBucket || 'smooth-clone-2xctm.firebasestorage.app';
  const messagingSenderId = appletConfig.messagingSenderId || '383419786538';
  const appId = appletConfig.appId || '1:383419786538:web:a31a0c819c62133a2e2a53';
  const apiKey = appletConfig.apiKey || 'AIzaSyDVHv8FbX4-euBheqq2ckvO8y6YMzwFTIQ';
  const firestoreDatabaseId = appletConfig.firestoreDatabaseId || 'ai-studio-airiserproject-951cb6bb-1c0c-49fa-8991-ccee1c88d77a';

  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify(authDomain),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify(projectId),
      'import.meta.env.VITE_FIREBASE_STORAGE_BUCKET': JSON.stringify(storageBucket),
      'import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID': JSON.stringify(messagingSenderId),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify(appId),
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify(apiKey),
      'import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID': JSON.stringify(firestoreDatabaseId),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
