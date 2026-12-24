import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.campana.propaganda',
  appName: 'Interface de propaganda',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
