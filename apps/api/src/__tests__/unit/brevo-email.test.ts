import axios from 'axios';
import { env } from '@/config/env';

jest.mock('axios');
const { sendTransactionalEmail } = jest.requireActual<typeof import('@/services/email.service')>(
    '@/services/email.service'
);

it('sends through the Brevo API with the workspace name and attachments', async () => {
    Object.assign(env, {
        EMAIL_DELIVERY_MODE: 'brevo',
        BREVO_API_KEY: 'test-key',
        EMAIL_FROM: 'jobs@example.com',
    });
    jest.mocked(axios.post).mockResolvedValue({ data: { messageId: '<1@brevo>' } });
    const sent = await sendTransactionalEmail({
        to: 'rahim@example.com',
        subject: 'Hello',
        html: '<p>Hello</p>',
        fromName: 'Demo Ltd',
        replyTo: 'nadia@example.com',
        attachments: [{ filename: 'invite.ics', content: 'BEGIN' }],
    });
    expect(sent).toEqual({ provider: 'brevo', messageId: '<1@brevo>' });
    const [url, body, options] = jest.mocked(axios.post).mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(body).toMatchObject({
        sender: { name: 'Demo Ltd', email: 'jobs@example.com' },
        to: [{ email: 'rahim@example.com' }],
        replyTo: { email: 'nadia@example.com' },
        attachment: [{ name: 'invite.ics', content: Buffer.from('BEGIN').toString('base64') }],
    });
    expect(options?.headers).toMatchObject({ 'api-key': 'test-key' });
});
