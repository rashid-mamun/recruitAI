import { Membership } from '@/modules/organizations/membership.model';
import { Notification } from './notification.model';

export async function createNotification(input: {
    organizationId: string;
    recipientUserId?: string | null;
    type: string;
    message: string;
    link?: string | null;
}) {
    return (await Notification.create(input)).toJSON();
}
/** Tell people about work given to them, but not about what they did themselves. */
export async function notifyPeople(
    userIds: Array<string | null | undefined>,
    actorUserId: string | null | undefined,
    input: { organizationId: string; type: string; message: string; link?: string }
) {
    const recipients = [...new Set(userIds)].filter(id => id && id !== actorUserId);
    await Notification.insertMany(recipients.map(id => ({ ...input, recipientUserId: id })));
}

/** Tell everyone who works on hiring here. Interviewers and viewers have nothing to do with it. */
export async function notifyRecruiters(input: {
    organizationId: string;
    type: string;
    message: string;
    link: string;
}) {
    const members = await Membership.find({
        organizationId: input.organizationId,
        role: { $in: ['owner', 'admin', 'recruiter'] },
        status: 'active',
    })
        .select('userId')
        .lean();
    await notifyPeople(
        members.map(member => member.userId.toString()),
        null,
        input
    );
}

export async function listNotifications(organizationId: string, userId: string) {
    return Notification.find({
        organizationId,
        $or: [{ recipientUserId: userId }, { recipientUserId: null }],
    })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
}
export async function markRead(organizationId: string, userId: string, id: string) {
    return Notification.findOneAndUpdate(
        { _id: id, organizationId, $or: [{ recipientUserId: userId }, { recipientUserId: null }] },
        { $set: { read: true, readAt: new Date() } },
        { returnDocument: 'after' }
    ).lean();
}
export async function markAllRead(organizationId: string, userId: string) {
    await Notification.updateMany(
        {
            organizationId,
            $or: [{ recipientUserId: userId }, { recipientUserId: null }],
            read: false,
        },
        { $set: { read: true, readAt: new Date() } }
    );
}
export async function clearNotifications(organizationId: string, userId: string) {
    await Notification.deleteMany({ organizationId, recipientUserId: userId });
}
