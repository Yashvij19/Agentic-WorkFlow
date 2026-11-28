import crypto from 'crypto';
import { prisma } from '../utils/db';

export interface CreateApiKeyOptions {
    name: string;
    orgId: string;
    userId?: string;
    workflowId?: string;
}

export interface ApiKeyVerificationResult {
    isValid: boolean;
    apiKey?: {
        id: string;
        name: string;
        organizationId: string;
        workflowId: string | null;
    };
    error?: string;
}

export class ApiKeyService {
    /**
     * 🔐 Generates a high-entropy API key.
     * Raw key format: ak_live_<48 hex chars>
     * Only the SHA-256 hash is saved to the database (Stripe/OpenAI pattern).
     */
    static async createApiKey(options: CreateApiKeyOptions) {
        const { name, orgId, userId, workflowId } = options;

        if (!name || name.trim() === '') {
            throw new Error('A descriptive name is required for the API Key.');
        }

        // If workflowId is provided, verify it belongs to this organization
        if (workflowId) {
            const workflow = await prisma.workflow.findFirst({
                where: { id: workflowId, organizationId: orgId }
            });
            if (!workflow) {
                throw new Error('Workflow not found in this organization.');
            }
        }

        // 1. Generate 24 cryptographically random bytes (48 hex characters)
        const randomEntropy = crypto.randomBytes(24).toString('hex');
        const rawKey = `ak_live_${randomEntropy}`;

        // 2. Hash using SHA-256 for secure storage at rest
        const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

        // 3. Store prefix for safe identification in UI (e.g. "ak_live_7f8a9b...d1e2")
        const keyPrefix = `ak_live_${randomEntropy.slice(0, 6)}...${randomEntropy.slice(-4)}`;

        const record = await prisma.apiKey.create({
            data: {
                name: name.trim(),
                keyHash,
                keyPrefix,
                organizationId: orgId,
                workflowId: workflowId || null,
                createdByUserId: userId || null,
                isActive: true,
            },
            select: {
                id: true,
                name: true,
                keyPrefix: true,
                organizationId: true,
                workflowId: true,
                createdAt: true,
                isActive: true,
            }
        });

        // ⚠️ Return rawKey ONLY upon creation. It can never be recovered again.
        return {
            ...record,
            rawKey,
        };
    }

    /**
     * 🛡️ Verifies an incoming Bearer API Key against stored hashes.
     * Updates lastUsedAt asynchronously.
     */
    static async verifyApiKey(rawKey: string): Promise<ApiKeyVerificationResult> {
        if (!rawKey || typeof rawKey !== 'string') {
            return { isValid: false, error: 'API key is missing or invalid format.' };
        }

        const trimmedKey = rawKey.trim();
        if (!trimmedKey.startsWith('ak_live_')) {
            return { isValid: false, error: 'Invalid API key format. Expected ak_live_...' };
        }

        const hash = crypto.createHash('sha256').update(trimmedKey).digest('hex');

        const keyRecord = await prisma.apiKey.findUnique({
            where: { keyHash: hash },
            select: {
                id: true,
                name: true,
                organizationId: true,
                workflowId: true,
                isActive: true,
            }
        });

        if (!keyRecord) {
            return { isValid: false, error: 'API key not recognized or invalid.' };
        }

        if (!keyRecord.isActive) {
            return { isValid: false, error: 'API key has been revoked.' };
        }

        // Update lastUsedAt in the background without blocking request pipeline
        prisma.apiKey.update({
            where: { id: keyRecord.id },
            data: { lastUsedAt: new Date() }
        }).catch(err => console.warn(`Failed to update apiKey lastUsedAt: ${err.message}`));

        return {
            isValid: true,
            apiKey: {
                id: keyRecord.id,
                name: keyRecord.name,
                organizationId: keyRecord.organizationId,
                workflowId: keyRecord.workflowId,
            }
        };
    }

    /**
     * Lists active and revoked API keys for an organization (never returns hashes).
     */
    static async listApiKeys(orgId: string, workflowId?: string) {
        const whereClause: any = { organizationId: orgId };
        if (workflowId) {
            whereClause.OR = [
                { workflowId: null },
                { workflowId }
            ];
        }

        return prisma.apiKey.findMany({
            where: whereClause,
            select: {
                id: true,
                name: true,
                keyPrefix: true,
                organizationId: true,
                workflowId: true,
                workflow: {
                    select: {
                        id: true,
                        name: true,
                    }
                },
                isActive: true,
                lastUsedAt: true,
                createdAt: true,
            },
            orderBy: { createdAt: 'desc' }
        });
    }

    /**
     * Revokes an API Key with immediate effect.
     */
    static async revokeApiKey(id: string, orgId: string) {
        const res = await prisma.apiKey.updateMany({
            where: { id, organizationId: orgId },
            data: { isActive: false }
        });
        if (res.count === 0) {
            throw new Error('API key not found or does not belong to your organization.');
        }
        return { success: true, message: 'API key revoked successfully.' };
    }

    /**
     * Permanently deletes an API Key.
     */
    static async deleteApiKey(id: string, orgId: string) {
        const res = await prisma.apiKey.deleteMany({
            where: { id, organizationId: orgId }
        });
        if (res.count === 0) {
            throw new Error('API key not found or does not belong to your organization.');
        }
        return { success: true, message: 'API key permanently removed.' };
    }
}
