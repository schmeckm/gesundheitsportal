import { registerPlugin } from '@capacitor/core';

export const PortalHealth = registerPlugin('PortalHealth', {
  web: () => ({
    async requestPermissions() {
      throw new Error('HealthKit und Health Connect gibt es nur in der iOS- oder Android-App.');
    },
    async readDaily() {
      throw new Error('HealthKit und Health Connect gibt es nur in der iOS- oder Android-App.');
    },
  }),
});
