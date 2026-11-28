import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { ApiKeyService } from "../services/apiKeyService";
import { prisma } from "../utils/db";
import { enqueWorkflowJob } from "../queues/workflowQueue";

interface TriggerBody {
    inputs?: Record<string, any>;
    webhookUrl?: string;
}

export async function integrationRoutes(server: FastifyInstance) {

    /**
     * 🛡️ Helper: Authenticate an incoming request via Bearer API Key or x-api-key header.
     * Enforces organization boundaries and key validity.
     */
    async function authenticateApiKey(request: FastifyRequest, reply: FastifyReply) {
        const authHeader = request.headers['authorization'];
        const customHeader = request.headers['x-api-key'];

        let rawKey: string | undefined;

        if (typeof customHeader === 'string' && customHeader.trim()) {
            rawKey = customHeader.trim();
        } else if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
            rawKey = authHeader.slice(7).trim();
        }

        if (!rawKey) {
            return reply.code(401).send({
                success: false,
                error: 'Unauthorized: Missing API Key. Provide via Authorization header (Bearer ak_live_...) or x-api-key header.'
            });
        }

        const verification = await ApiKeyService.verifyApiKey(rawKey);
        if (!verification.isValid || !verification.apiKey) {
            return reply.code(401).send({
                success: false,
                error: `Unauthorized: ${verification.error || 'Invalid or revoked API Key'}`
            });
        }

        // Attach verified apiKey info to request for route handlers
        (request as any).apiKey = verification.apiKey;
    }

    // 1. Headless Workflow Trigger Endpoint (Public API for external systems)
    server.post('/api/v1/workflows/:id/trigger', {
        config: {
            rateLimit: {
                max: 60, // 60 requests per minute per key
                timeWindow: '1 minute',
                keyGenerator: (req: any) => req.apiKey?.id || req.ip,
            }
        },
        preHandler: authenticateApiKey
    }, async (request: FastifyRequest, reply: FastifyReply) => {
        const { id: workflowId } = request.params as { id: string };
        const apiKey = (request as any).apiKey;
        const body = (request.body as TriggerBody) || {};
        const { inputs = {}, webhookUrl } = body;
        const query = request.query as { sync?: string; timeout?: string };
        const isSync = query?.sync === 'true' || query?.sync === '1';
        const syncTimeoutSec = Math.min(30, Math.max(5, parseInt(query?.timeout || '25', 10)));

        // 1. Verify Scope: If key is locked to a specific workflow, forbid other flows
        if (apiKey.workflowId && apiKey.workflowId !== workflowId) {
            return reply.code(403).send({
                success: false,
                error: 'Forbidden: This API Key is restricted to a different workflow.'
            });
        }

        // 2. Multi-tenant Check: Verify workflow exists in the API Key's organization
        const workflow = await prisma.workflow.findFirst({
            where: {
                id: workflowId,
                organizationId: apiKey.organizationId
            }
        });

        if (!workflow) {
            return reply.code(404).send({
                success: false,
                error: 'Workflow not found or does not belong to your organization.'
            });
        }

        if (workflow.status === 'PAUSED') {
            return reply.code(400).send({
                success: false,
                error: 'Cannot trigger execution: Workflow is currently PAUSED. Please activate it first.'
            });
        }

        if (webhookUrl && typeof webhookUrl === 'string') {
            try {
                const parsedUrl = new URL(webhookUrl);
                if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
                    return reply.code(400).send({ success: false, error: 'Invalid webhookUrl protocol. Must be http: or https:' });
                }
            } catch {
                return reply.code(400).send({ success: false, error: 'Invalid webhookUrl format.' });
            }
        }

        // 3. Create execution record with initial inputs and webhook details
        const execution = await prisma.workflowExecution.create({
            data: {
                workflowId,
                organizationId: apiKey.organizationId,
                status: 'PENDING',
                initialInput: inputs,
                webhookUrl: webhookUrl || null,
                webhookStatus: webhookUrl ? 'PENDING' : null,
                triggeredByApiKeyId: apiKey.id,
            }
        });

        // 4. Enqueue into BullMQ
        await enqueWorkflowJob(execution.id, workflowId, apiKey.organizationId);

        // 5. If caller requested synchronous response, poll until done or timeout
        if (isSync) {
            const startTime = Date.now();
            const pollIntervalMs = 500;
            const maxWaitMs = syncTimeoutSec * 1000;

            while (Date.now() - startTime < maxWaitMs) {
                await new Promise(resolve => setTimeout(resolve, pollIntervalMs));

                const current = await prisma.workflowExecution.findUnique({
                    where: { id: execution.id },
                    select: {
                        id: true,
                        status: true,
                        finalOutput: true,
                        completedAt: true,
                    }
                });

                if (current && (current.status === 'COMPLETED' || current.status === 'FAILED')) {
                    return reply.code(current.status === 'COMPLETED' ? 200 : 500).send({
                        success: current.status === 'COMPLETED',
                        executionId: current.id,
                        status: current.status,
                        output: current.finalOutput,
                        completedAt: current.completedAt,
                    });
                }
            }

            // If timeout reached, gracefully return 202 with execution ID to poll
            return reply.code(202).send({
                success: true,
                message: `Workflow accepted and is executing. Execution timed out after ${syncTimeoutSec}s of waiting. Poll /api/v1/executions/${execution.id} for the final output.`,
                executionId: execution.id,
                status: 'RUNNING',
            });
        }

        // 6. Default Asynchronous response
        return reply.code(202).send({
            success: true,
            message: 'Workflow execution triggered successfully.',
            executionId: execution.id,
            status: execution.status,
            pollUrl: `/api/v1/executions/${execution.id}`,
            webhookConfigured: !!webhookUrl,
        });
    });

    // 2. Poll Execution Status and Output (Public API for external systems)
    server.get('/api/v1/executions/:id', {
        preHandler: authenticateApiKey
    }, async (request: FastifyRequest, reply: FastifyReply) => {
        const { id: executionId } = request.params as { id: string };
        const apiKey = (request as any).apiKey;

        const execution = await prisma.workflowExecution.findFirst({
            where: {
                id: executionId,
                organizationId: apiKey.organizationId
            },
            select: {
                id: true,
                workflowId: true,
                status: true,
                initialInput: true,
                finalOutput: true,
                webhookUrl: true,
                webhookStatus: true,
                webhookResponseCode: true,
                startedAt: true,
                completedAt: true,
                logs: {
                    select: {
                        nodeId: true,
                        status: true,
                        outputData: true,
                        createdAt: true,
                    },
                    orderBy: { createdAt: 'asc' }
                }
            }
        });

        if (!execution) {
            return reply.code(404).send({
                success: false,
                error: 'Execution not found or does not belong to your organization.'
            });
        }

        return reply.send({
            success: true,
            execution
        });
    });
}
