import { FastifyInstance } from "fastify";
import { ApiKeyService } from "../services/apiKeyService";

export async function apiKeyRoutes(server: FastifyInstance) {
    // Authenticate logged-in dashboard users
    server.addHook('preValidation', async (request, reply) => {
        await server.authenticate(request, reply);
    });

    // 1. List API Keys for the current organization
    server.get('/api/api-keys', async (request, reply) => {
        const orgId = request.user.organizationId;
        const { workflowId } = request.query as { workflowId?: string };

        try {
            const keys = await ApiKeyService.listApiKeys(orgId, workflowId);
            return reply.send({ success: true, keys });
        } catch (err: any) {
            return reply.code(400).send({ success: false, error: err.message });
        }
    });

    // 2. Generate a new API Key
    server.post('/api/api-keys', async (request, reply) => {
        const orgId = request.user.organizationId;
        const userId = request.user.id;
        const { name, workflowId } = request.body as { name: string; workflowId?: string };

        try {
            const keyRecord = await ApiKeyService.createApiKey({
                name,
                orgId,
                userId,
                workflowId,
            });

            return reply.code(201).send({
                success: true,
                message: 'API Key generated successfully. Please copy it now as it will not be shown again.',
                apiKey: keyRecord,
            });
        } catch (err: any) {
            return reply.code(400).send({ success: false, error: err.message });
        }
    });

    // 3. Revoke an API Key
    server.patch('/api/api-keys/:id/revoke', async (request, reply) => {
        const orgId = request.user.organizationId;
        const { id } = request.params as { id: string };

        try {
            const result = await ApiKeyService.revokeApiKey(id, orgId);
            return reply.send(result);
        } catch (err: any) {
            return reply.code(400).send({ success: false, error: err.message });
        }
    });

    // 4. Delete an API Key
    server.delete('/api/api-keys/:id', async (request, reply) => {
        const orgId = request.user.organizationId;
        const { id } = request.params as { id: string };

        try {
            const result = await ApiKeyService.deleteApiKey(id, orgId);
            return reply.send(result);
        } catch (err: any) {
            return reply.code(400).send({ success: false, error: err.message });
        }
    });
}
