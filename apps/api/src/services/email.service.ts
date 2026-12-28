import axios from 'axios';
import nodemailer, { Transporter } from 'nodemailer';
import { env } from '@/config/env';
import { logger } from '@/config/logger';

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
    if (transporter) return transporter;

    transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
        // Nodemailer waits minutes by default, far longer than a page does.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
    });

    return transporter;
}

/** Many providers sign in with something that is not an address, such as "apikey". */
function fromAddress(): string {
    return env.EMAIL_FROM || env.SMTP_USER || 'no-reply@localhost';
}

export function isEmailDeliveryConfigured(): boolean {
    if (env.EMAIL_DELIVERY_MODE === 'brevo') return !!env.BREVO_API_KEY;
    return env.EMAIL_DELIVERY_MODE === 'smtp' && !!env.SMTP_HOST;
}

export type EmailProvider = 'smtp' | 'brevo' | 'preview';

export interface OutgoingEmail {
    to: string;
    subject: string;
    html: string;
    text?: string;
    /** Name shown as the sender, usually the workspace. */
    fromName?: string;
    replyTo?: string;
    attachments?: { filename: string; content: string; contentType?: string }[];
}

export async function sendTransactionalEmail(
    payload: OutgoingEmail
): Promise<{ provider: EmailProvider; messageId?: string }> {
    if (!isEmailDeliveryConfigured()) {
        logger.info('EmailService: preview recorded because email is not set up', {
            subject: payload.subject,
        });
        return { provider: 'preview' };
    }
    if (env.EMAIL_DELIVERY_MODE === 'brevo') return sendWithBrevo(payload);
    const { fromName, ...message } = payload;
    const result = await getTransporter().sendMail({
        ...message,
        from: { name: fromName ?? 'RecruitAI', address: fromAddress() },
    });
    return { provider: 'smtp', messageId: result.messageId };
}

async function sendWithBrevo(payload: OutgoingEmail) {
    try {
        const { data } = await axios.post<{ messageId?: string }>(
            'https://api.brevo.com/v3/smtp/email',
            {
                // Brevo accepts names of up to 70 characters.
                sender: {
                    name: (payload.fromName ?? 'RecruitAI').slice(0, 70),
                    email: fromAddress(),
                },
                to: [{ email: payload.to }],
                ...(payload.replyTo ? { replyTo: { email: payload.replyTo } } : {}),
                subject: payload.subject,
                htmlContent: payload.html,
                ...(payload.text ? { textContent: payload.text } : {}),
                ...(payload.attachments?.length
                    ? {
                          attachment: payload.attachments.map(file => ({
                              name: file.filename,
                              content: Buffer.from(file.content).toString('base64'),
                          })),
                      }
                    : {}),
            },
            { headers: { 'api-key': env.BREVO_API_KEY }, timeout: 20_000 }
        );
        return { provider: 'brevo' as const, messageId: data.messageId };
    } catch (error) {
        // Axios keeps the request, with the key in it, on the error. Pass on only the reason.
        const reason = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
        throw new Error(reason ?? 'Brevo could not be reached');
    }
}

function taskFailedTemplate(payload: {
    taskType: string;
    taskId: string;
    error: string;
    attempts: number;
}) {
    return {
        subject: `❌ Recruiting Task Failed: ${payload.taskType}`,
        html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #ef4444; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0;">❌ Task Failed</h2>
        </div>
        <div style="background: #f9fafb; padding: 24px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 8px 8px;">
          <p style="color: #374151;"><strong>Task Type:</strong> ${payload.taskType.toUpperCase()}</p>
          <p style="color: #374151;"><strong>Task ID:</strong> <code style="background:#e5e7eb; padding: 2px 6px; border-radius: 4px;">${payload.taskId}</code></p>
          <p style="color: #374151;"><strong>Attempts Made:</strong> ${payload.attempts}</p>
          <h4 style="color: #374151;">Error:</h4>
          <pre style="background: #1f2937; color: #fca5a5; padding: 16px; border-radius: 6px; overflow-x: auto;">${payload.error}</pre>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;"/>
          <p style="color: #9ca3af; font-size: 0.85rem;">Recruiting Automation System — Background Worker</p>
        </div>
      </div>
    `,
    };
}

export async function sendTaskFailedEmail(payload: {
    taskType: string;
    taskId: string;
    error: string;
    attempts: number;
}): Promise<void> {
    if (!isEmailDeliveryConfigured() || !env.ALERT_EMAIL_TO) {
        logger.debug('EmailService: email is not set up, skipping task failed email');
        return;
    }

    try {
        const { subject, html } = taskFailedTemplate(payload);
        await sendTransactionalEmail({
            to: env.ALERT_EMAIL_TO,
            subject,
            html,
        });
        logger.info('EmailService: task failed email sent', { taskId: payload.taskId });
    } catch (err) {
        logger.warn('EmailService: failed to send task failed email', {
            error: err instanceof Error ? err.message : String(err),
        });
    }
}

export async function sendPublicLeadEmail(payload: {
    type: 'demo' | 'contact';
    name: string;
    email: string;
    company?: string;
    role?: string;
    message: string;
}): Promise<void> {
    if (!isEmailDeliveryConfigured() || !env.ALERT_EMAIL_TO) {
        logger.debug('EmailService: email is not set up, skipping public lead email');
        return;
    }

    try {
        const safe = {
            name: escapeHtml(payload.name),
            email: escapeHtml(payload.email),
            company: escapeHtml(payload.company || 'N/A'),
            role: escapeHtml(payload.role || 'N/A'),
            message: escapeHtml(payload.message),
        };

        await sendTransactionalEmail({
            to: env.ALERT_EMAIL_TO,
            subject:
                payload.type === 'demo'
                    ? `New demo request from ${payload.name}`
                    : `New contact message from ${payload.name}`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">
                    <h2>New ${payload.type} submission</h2>
                    <p><strong>Name:</strong> ${safe.name}</p>
                    <p><strong>Email:</strong> ${safe.email}</p>
                    <p><strong>Company:</strong> ${safe.company}</p>
                    <p><strong>Role:</strong> ${safe.role}</p>
                    <p><strong>Message:</strong></p>
                    <pre style="white-space: pre-wrap; background: #f3f4f6; padding: 12px; border-radius: 6px;">${safe.message}</pre>
                </div>
            `,
        });
        logger.info('EmailService: public lead email sent', { email: payload.email });
    } catch (err) {
        logger.warn('EmailService: failed to send public lead email', {
            error: err instanceof Error ? err.message : String(err),
        });
    }
}

export async function sendInviteEmail(payload: {
    to: string;
    inviterName: string;
    workspaceName: string;
    role: string;
    acceptUrl: string;
}): Promise<boolean> {
    if (!isEmailDeliveryConfigured()) return false;
    const { to, inviterName, workspaceName, role, acceptUrl } = payload;
    try {
        await sendTransactionalEmail({
            to,
            subject: `${inviterName} invited you to ${workspaceName} on RecruitAI`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">
                    <h2>Join ${escapeHtml(workspaceName)}</h2>
                    <p>${escapeHtml(inviterName)} invited you to join as ${escapeHtml(role)}.</p>
                    <p><a href="${escapeHtml(acceptUrl)}">Accept the invitation</a></p>
                    <p>The link works for 7 days and only for ${escapeHtml(to)}.</p>
                </div>
            `,
            text: `${inviterName} invited you to join ${workspaceName} as ${role}.\n\nAccept: ${acceptUrl}\n\nThe link works for 7 days and only for ${to}.`,
        });
        return true;
    } catch (error) {
        logger.warn('EmailService: failed to send invite email', {
            error: error instanceof Error ? error.message : String(error),
        });
        return false;
    }
}

export async function sendVerificationEmail(payload: {
    email: string;
    name: string;
    verifyUrl: string;
}): Promise<boolean> {
    const { email, name, verifyUrl } = payload;
    try {
        await sendTransactionalEmail({
            to: email,
            subject: 'Confirm your email for RecruitAI',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">
                    <p>Hello ${escapeHtml(name)},</p>
                    <p>Confirm this address so you can invite your team and write to candidates.</p>
                    <p><a href="${escapeHtml(verifyUrl)}">Confirm my email</a></p>
                    <p>The link works for 7 days. If you did not sign up, you can ignore this email.</p>
                </div>
            `,
            text: `Hello ${name},\n\nConfirm this address so you can invite your team and write to candidates:\n${verifyUrl}\n\nThe link works for 7 days. If you did not sign up, you can ignore this email.`,
        });
        return true;
    } catch (error) {
        logger.warn('EmailService: failed to send verification email', {
            error: error instanceof Error ? error.message : String(error),
        });
        return false;
    }
}

export async function sendPasswordResetEmail(payload: {
    email: string;
    name: string;
    resetUrl: string;
}): Promise<void> {
    if (!isEmailDeliveryConfigured()) {
        // The link grants account access, so it is only ever printed on a developer machine.
        if (env.NODE_ENV === 'development') {
            logger.info(
                `EmailService: password reset link (development only): ${payload.resetUrl}`
            );
        } else {
            logger.warn('EmailService: email is not set up, password reset email not sent');
        }
        return;
    }

    try {
        await sendTransactionalEmail({
            to: payload.email,
            subject: 'Reset your RecruitAI password',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto;">
                    <h2>Password reset requested</h2>
                    <p>Hello ${escapeHtml(payload.name)},</p>
                    <p>Use this link to reset your password. It expires in 30 minutes.</p>
                    <p><a href="${escapeHtml(payload.resetUrl)}">Reset password</a></p>
                    <p>If you did not request this, you can ignore this email.</p>
                </div>
            `,
        });
        logger.info('EmailService: password reset email sent', { email: payload.email });
    } catch (err) {
        logger.warn('EmailService: failed to send password reset email', {
            error: err instanceof Error ? err.message : String(err),
        });
    }
}

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
