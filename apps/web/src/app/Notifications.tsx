import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { Empty, IconButton, Menu, MenuItem, MenuLine } from '@/ui';
import { timeAgo } from '@/utils/dates';
import type { AppNotification } from '@/types';

const KEY = ['notifications'];

export function Notifications({ side }: { side?: 'top' }) {
    const navigate = useNavigate();
    const { data: items = [] } = useQuery({
        queryKey: KEY,
        queryFn: () =>
            api
                .get<{ data: AppNotification[] }>('/api/notifications')
                .then((response) => response.data.data),
        refetchInterval: 60_000,
    });
    const unread = items.filter((item) => !item.read).length;
    const read = useMutation({
        mutationFn: (id: string) => api.patch(`/api/notifications/${id}/read`),
    });
    const readAll = useMutation({
        mutationFn: () => api.patch('/api/notifications/read-all'),
        onMutate: () =>
            queryClient.setQueryData<AppNotification[]>(KEY, (current) =>
                current?.map((item) => ({ ...item, read: true })),
            ),
    });

    return (
        <Menu
            side={side}
            trigger={
                <IconButton
                    label={unread ? `Notifications, ${unread} new` : 'Notifications'}
                    icon={<Bell size={18} />}
                    className={unread ? 'has-dot' : ''}
                />
            }
        >
            {items.length === 0 ? (
                <Empty compact title="No notifications">
                    Replies, finished searches and work given to you show here.
                </Empty>
            ) : (
                <>
                    {items.slice(0, 20).map((item) => (
                        <MenuItem
                            key={item._id}
                            onSelect={() => {
                                if (!item.read) read.mutate(item._id);
                                if (item.link) navigate(item.link);
                            }}
                        >
                            <span className="stack stack--4 grow">
                                <span className={item.read ? 'muted' : 'strong'}>
                                    {item.message}
                                </span>
                                <span className="caption">{timeAgo(item.createdAt)}</span>
                            </span>
                        </MenuItem>
                    ))}
                    {unread > 0 && (
                        <>
                            <MenuLine />
                            <MenuItem onSelect={() => readAll.mutate()}>Mark all as read</MenuItem>
                        </>
                    )}
                </>
            )}
        </Menu>
    );
}
