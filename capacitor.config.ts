import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tuskronometre.app',
  appName: 'TUS Kronometre',
  webDir: 'dist',
  android: {
    backgroundColor: '#000000',
    allowMixedContent: true,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#000000',
    },
  },
};

export default config;
