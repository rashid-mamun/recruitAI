import { useDeferredValue, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { search } from '@/services/api';
import { Dialog, Empty, Loaded, SearchInput } from '@/ui';

export function SearchDialog({ onClose }: { onClose: () => void }) {
    const [text, setText] = useState('');
    const list = useRef<HTMLDivElement>(null);
    const query = useDeferredValue(text.trim());
    const results = useQuery({
        queryKey: ['search', query],
        // A short wait, so typing a name does not send a request per letter.
        queryFn: async ({ signal }) => {
            await new Promise((resolve) => setTimeout(resolve, 200));
            if (signal.aborted) throw new Error('Replaced by a newer search');
            return search(query);
        },
        enabled: query.length >= 2,
    });

    const move = (event: KeyboardEvent<HTMLDivElement>) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        const links = [...(list.current?.querySelectorAll('a') ?? [])];
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) links[0]?.click();
        if (!step || !links.length) return;
        event.preventDefault();
        const index = links.indexOf(document.activeElement as HTMLAnchorElement);
        links[Math.min(links.length - 1, Math.max(0, index + step))].focus();
    };

    return (
        <Dialog title="Search" onClose={onClose} look="wide">
            <div className="dialog__body stack" onKeyDown={move}>
                <SearchInput
                    label="Search people, roles and interviews"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    autoFocus
                />
                <div ref={list} aria-live="polite">
                    {query.length < 2 ? (
                        <p className="muted">Type two letters or more.</p>
                    ) : (
                        <Loaded query={results} rows={4}>
                            {(found) => {
                                const groups = [
                                    {
                                        title: 'Candidates',
                                        items: found.candidates.map((item) => ({
                                            to: `/candidates/${item._id}`,
                                            name: item.name,
                                            detail: item.headline || item.email,
                                        })),
                                    },
                                    {
                                        title: 'Roles',
                                        items: found.jobs.map((item) => ({
                                            to: `/jobs/${item._id}`,
                                            name: item.title,
                                            detail: item.location,
                                        })),
                                    },
                                    {
                                        title: 'Interviews',
                                        items: found.interviews.map((item) => ({
                                            to: `/interviews/${item._id}`,
                                            name: item.title,
                                            detail: null,
                                        })),
                                    },
                                    {
                                        title: 'Said in interviews',
                                        items: found.transcriptSegments.map((item) => ({
                                            to: `/interviews/${item.interviewId}?line=${item._id}`,
                                            name: item.text,
                                            detail: item.speaker,
                                        })),
                                    },
                                ].filter((group) => group.items.length > 0);
                                if (!groups.length) {
                                    return (
                                        <Empty compact title={`Nothing matches “${query}”`}>
                                            Try part of a name, a skill or a role title.
                                        </Empty>
                                    );
                                }
                                return groups.map((group) => (
                                    <section key={group.title} className="search-group">
                                        <h3 className="caption">{group.title}</h3>
                                        <ul>
                                            {group.items.map((item) => (
                                                <li key={item.to}>
                                                    <Link
                                                        className="search-hit"
                                                        to={item.to}
                                                        onClick={onClose}
                                                    >
                                                        <span className="truncate strong">
                                                            {item.name}
                                                        </span>
                                                        {item.detail && (
                                                            <span className="truncate caption">
                                                                {item.detail}
                                                            </span>
                                                        )}
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                ));
                            }}
                        </Loaded>
                    )}
                </div>
            </div>
        </Dialog>
    );
}
