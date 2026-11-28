import crypto from 'crypto';
import { prisma } from './db';

export interface WebhookPayload {
    event: 'workflow.completed' | 'workflow.failed';
    executionId: string;
    workflowId: string;
    organizationId: string;
    status: 'COMPLETED' | 'FAILED';
    output?: any;
    error?: string;
    completedAt: string;
}

/**
 * 🚀 Dispatches an HTTP Webhook with an HMAC-SHA256 signature for security.
 * Records the delivery status and HTTP response code in WorkflowExecution.
 */
export async function dispatchWebhook(
    webhookUrl: string,
    payload: WebhookPayload,
    executionId: string
) {
    if (!webhookUrl || typeof webhookUrl !== 'string') return;

    const signingSecret = process.env.WEBHOOK_SECRET || process.env.JWT_SECRET || 'agentic-flow-secret';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payloadString = JSON.stringify(payload);

    // Compute HMAC signature: HMAC-SHA256(timestamp + "." + payload)
    const signature = crypto
        .createHmac('sha256', signingSecret)
        .update(`${timestamp}.${payloadString}`)
        .digest('hex');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

    try {
        console.log(`📡 [Webhook] Dispatching event '${payload.event}' to ${webhookUrl}...`);
        const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'AgenticWorkflow-Webhook/1.0',
                'X-Workflow-Signature': `t=${timestamp},v1=${signature}`,
                'X-Workflow-Timestamp': timestamp,
            },
            body: payloadString,
            signal: controller.signal,
        });

        clearTimeout(timeout);

        const isSuccess = response.status >= 200 && response.status < 300;
        console.log(`📡 [Webhook] Response: HTTP ${response.status} (${isSuccess ? 'DELIVERED' : 'FAILED'})`);

        await prisma.workflowExecution.update({
            where: { id: executionId },
            data: {
                webhookStatus: isSuccess ? 'DELIVERED' : 'FAILED',
                webhookResponseCode: response.status,
            }
        }).catch(e => console.warn(`Failed to update webhook status: ${e.message}`));

    } catch (err: any) {
        clearTimeout(timeout);
        console.error(`❌ [Webhook] Delivery failed to ${webhookUrl}: ${err.message}`);

        await prisma.workflowExecution.update({
            where: { id: executionId },
            data: {
                webhookStatus: 'FAILED',
                webhookResponseCode: err.name === 'AbortError' ? 408 : 500,
            }
        }).catch(e => console.warn(`Failed to update webhook status: ${e.message}`));
    }
}
