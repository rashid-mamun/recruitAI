import { useQuery } from '@tanstack/react-query';
import { countToday, getToday } from '@/services/api';
import type { TodayData } from '@/types';

export const useToday = () =>
    useQuery({ queryKey: ['today'], queryFn: getToday, refetchInterval: 120_000 });

/** The number next to Today in the menu. Every page shows it, so it does not load the page itself. */
export const useTodayCount = () =>
    useQuery({
        queryKey: ['today', 'count'],
        queryFn: countToday,
        refetchInterval: 120_000,
        select: (data) => data.count,
    });

/** The same number, for the sentence at the top of the page. */
export const needsYou = (data: TodayData) =>
    (data.replied ? data.replied.total : data.reviews.length) + data.toReviewTotal;
