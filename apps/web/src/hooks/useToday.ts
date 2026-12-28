import { useQuery } from '@tanstack/react-query';
import { getToday } from '@/services/api';
import type { TodayData } from '@/types';

export const useToday = () =>
    useQuery({ queryKey: ['today'], queryFn: getToday, refetchInterval: 120_000 });

/** The number next to Today in the menu, and in the sentence at the top of that page. */
export const needsYou = (data: TodayData) =>
    (data.replied ? data.replied.total : data.reviews.length) + data.toReviewTotal;
