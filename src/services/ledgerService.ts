import { UserFeedback } from '../types';

export const ledgerService = {
  async submitFeedback(data: Omit<UserFeedback, 'id' | 'submittedAt'>): Promise<UserFeedback> {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve({
          id: `fb_${Date.now()}`,
          ...data,
          submittedAt: new Date().toLocaleString('vi-VN')
        });
      }, 600);
    });
  },
  resetDemo() {
    console.log('Demo reset');
  }
};
