import { UserFeedback } from '../types';
import { dataService } from './dataService';

export const ledgerService = {
  async submitFeedback(data: Omit<UserFeedback, 'id' | 'submittedAt'>): Promise<UserFeedback> {
    return dataService.submitFeedback({
      rating: data.rating,
      feedbackText: data.feedbackText || data.comment || '',
      category: data.category,
    });
  },
  resetDemo() {
    console.log('Demo reset');
  },
};

